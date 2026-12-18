import { query } from '../db/client.js';

/**
 * Retention policy (NDPA — Nigeria Data Protection Act).
 *
 * Personal data is retained no longer than necessary for the purposes for
 * which it was collected. Defined retention periods:
 *
 *  - Account & profile / YouTube / growth / community data: while account active;
 *    permanently deleted on account deletion.
 *  - In-app notifications: 90 days.
 *  - Waitlist submissions (pre-account leads): 12 months.
 *  - Payment & financial records: 6 years (legal/accounting retention). These
 *    SURVIVE account deletion, but all directly-identifying personal identifiers
 *    (email, bank account name/number, user id) are minimized/removed — only
 *    the financial facts and the receipt storage reference are archived.
 *  - Security/audit logs (activity_logs, admin_actions): 24 months.
 */

const NOTIFICATION_RETENTION_DAYS = 90;
const WAITLIST_RETENTION_MONTHS = 12;
const FINANCIAL_RETENTION_YEARS = 6;
const AUDIT_LOG_RETENTION_MONTHS = 24;

/**
 * Archive the financial records of a user before their account is deleted.
 * Copies minimized payment data (payment_submissions + subscription_payments)
 * into the financial_records_archive table, which has no FK to users and
 * therefore survives the account-deletion cascade. Directly-identifying fields
 * (user_email, bank_account_name_snapshot, bank_account_number_snapshot, user_id)
 * are deliberately NOT copied — the receipt image in storage remains the proof.
 *
 * Must be called BEFORE `DELETE FROM users` so the source rows still exist.
 */
export async function archiveFinancialRecords(userId: string): Promise<number> {
  let archived = 0;

  // Archive payment submissions (verified/pending/rejected payment records).
  const psResult = await query(
    `INSERT INTO financial_records_archive
       (record_kind, source_table, source_id, plan_code, plan_label, duration_days,
        amount_ngn, currency, verification_status, rejection_reason, submitted_at,
        reviewed_at, receipt_storage_bucket, receipt_storage_path, receipt_file_name,
        receipt_mime_type, receipt_size_bytes)
     SELECT
       'PAYMENT_SUBMISSION', 'payment_submissions', id, plan_code, plan_label, duration_days,
        amount_ngn, currency, verification_status, rejection_reason, submitted_at,
        reviewed_at, receipt_storage_bucket, receipt_storage_path, receipt_file_name,
        receipt_mime_type, receipt_size_bytes
     FROM payment_submissions
     WHERE user_id = $1`,
    [userId]
  );
  archived += psResult.rowCount || 0;

  // Archive subscription payment billing records.
  const spResult = await query(
    `INSERT INTO financial_records_archive
       (record_kind, source_table, source_id, plan_code, duration_days,
        amount_ngn, currency, provider, reference, billing_period_start, billing_period_end)
     SELECT
       'SUBSCRIPTION_PAYMENT', 'subscription_payments', id, plan_code, duration_days,
        amount_ngn, currency, provider, reference, billing_period_start, billing_period_end
     FROM subscription_payments
     WHERE user_id = $1`,
    [userId]
  );
  archived += spResult.rowCount || 0;

  return archived;
}

/**
 * Periodic retention cleanup. Removes data that has exceeded its retention
 * window. Idempotent — safe to run on every tick.
 *
 * Returns a summary of deleted row counts per category.
 */
export async function runRetentionCleanup(): Promise<Record<string, number>> {
  const summary: Record<string, number> = {};

  try {
    // 1. In-app notifications older than 90 days.
    const notif = await query(
      `DELETE FROM notifications WHERE created_at < NOW() - INTERVAL '${NOTIFICATION_RETENTION_DAYS} days'`
    );
    summary.notifications = notif.rowCount || 0;
  } catch (e) {
    console.error('[Retention] notifications cleanup failed:', e);
  }

  try {
    // 2. Waitlist submissions older than 12 months (unconverted leads).
    const waitlist = await query(
      `DELETE FROM waitlist_submissions WHERE created_at < NOW() - INTERVAL '${WAITLIST_RETENTION_MONTHS} months'`
    );
    summary.waitlist = waitlist.rowCount || 0;
  } catch (e) {
    console.error('[Retention] waitlist cleanup failed:', e);
  }

  try {
    // 3. Financial records archive older than 6 years.
    const financial = await query(
      `DELETE FROM financial_records_archive WHERE archived_at < NOW() - INTERVAL '${FINANCIAL_RETENTION_YEARS} years'`
    );
    summary.financialArchive = financial.rowCount || 0;
  } catch (e) {
    console.error('[Retention] financial archive cleanup failed:', e);
  }

  try {
    // 4. Security/audit logs older than 24 months.
    const activity = await query(
      `DELETE FROM activity_logs WHERE created_at < NOW() - INTERVAL '${AUDIT_LOG_RETENTION_MONTHS} months'`
    );
    summary.activityLogs = activity.rowCount || 0;

    const admin = await query(
      `DELETE FROM admin_actions WHERE created_at < NOW() - INTERVAL '${AUDIT_LOG_RETENTION_MONTHS} months'`
    );
    summary.adminActions = admin.rowCount || 0;
  } catch (e) {
    console.error('[Retention] audit log cleanup failed:', e);
  }

  return summary;
}
