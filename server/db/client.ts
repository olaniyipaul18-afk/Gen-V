import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { RLS_SQL, SCHEMA_SQL } from './sqlStrings.js';

export interface QueryResult<T = Record<string, any>> {
  rows: T[];
  rowCount: number;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_LOCAL_DIR = path.resolve(__dirname, '../../data/pgdata_live');
const DATA_DIR = process.env.PGLITE_DATA_DIR
  ? path.resolve(process.env.PGLITE_DATA_DIR)
  : process.env.VERCEL
  ? '/tmp/genv-pgdata'
  : DEFAULT_LOCAL_DIR;

const SCHEMA_SQL_PATH = path.resolve(__dirname, './schema.sql');
const RLS_SQL_PATH = path.resolve(__dirname, './rls.sql');

let pgliteInstance: PGlite | null = null;
let pgPool: pg.Pool | null = null;
let initPromise: Promise<void> | null = null;

function resolveExternalDbUrl(): string | undefined {
  const url =
    process.env.DATABASE_URL?.trim() ||
    process.env.SUPABASE_DB_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    process.env.POSTGRES_URL_NON_POOLING?.trim();
  return url || undefined;
}

export function isExternalDatabaseConfigured(): boolean {
  return Boolean(resolveExternalDbUrl());
}

export function getDbEngineName(): string {
  if (resolveExternalDbUrl()) {
    return 'Supabase PostgreSQL (Production Cloud Pool)';
  }
  return process.env.VERCEL
    ? 'PostgreSQL 19 (Ephemeral Serverless PGlite — Set DATABASE_URL for Supabase Persistence)'
    : 'PostgreSQL 19 (Local Persistent PGlite)';
}

function buildPgPoolConfig(connectionString: string): pg.PoolConfig {
  if (process.env.DATABASE_SSL === 'false') {
    return { connectionString, ssl: false };
  }
  if (process.env.DATABASE_SSL === 'true') {
    return { connectionString, ssl: { rejectUnauthorized: false } };
  }

  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    const isLocalOrInternal =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      !host.includes('.') ||
      connectionString.includes('sslmode=disable');

    return {
      connectionString,
      ssl: isLocalOrInternal ? false : { rejectUnauthorized: false },
    };
  } catch {
    return { connectionString };
  }
}

async function ensureRawEngine(): Promise<void> {
  const extUrl = resolveExternalDbUrl();
  if (extUrl) {
    if (!pgPool) {
      pgPool = new pg.Pool(buildPgPoolConfig(extUrl));
    }
  } else {
    if (!pgliteInstance) {
      try {
        fs.mkdirSync(path.dirname(DATA_DIR), { recursive: true });
        pgliteInstance = new PGlite(DATA_DIR);
        await pgliteInstance.waitReady;
      } catch {
        // Fallback to pure in-memory PGlite if serverless /tmp lock occurs
        pgliteInstance = new PGlite();
        await pgliteInstance.waitReady;
      }
    }
  }
}

export async function execMultiSql(sql: string): Promise<void> {
  await ensureRawEngine();
  if (pgPool) {
    await pgPool.query(sql);
  } else if (pgliteInstance) {
    await pgliteInstance.exec(sql);
  }
}

export async function query<T = Record<string, any>>(
  text: string,
  params: any[] = []
): Promise<QueryResult<T>> {
  await ensureRawEngine();
  if (pgPool) {
    const res = await pgPool.query(text, params);
    return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
  }
  if (!pgliteInstance) throw new Error('Database engine not initialized');
  const res = await pgliteInstance.query<T>(text, params);
  return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
}

export async function withRlsContext<T>(
  userId: string | null,
  primaryRole: string,
  fn: (q: typeof query) => Promise<T>
): Promise<T> {
  await ensureRawEngine();
  if (pgPool) {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userId || '']);
      await client.query(`SELECT set_config('app.current_user_role', $1, true)`, [primaryRole]);
      const scopedQuery: typeof query = async <R = Record<string, any>>(sql: string, p: any[] = []) => {
        const res = await client.query(sql, p);
        return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
      };
      const result = await fn(scopedQuery);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  if (!pgliteInstance) throw new Error('Database engine not initialized');
  return pgliteInstance.transaction(async (tx) => {
    await tx.query(`SELECT set_config('app.current_user_id', $1, true)`, [userId || '']);
    await tx.query(`SELECT set_config('app.current_user_role', $1, true)`, [primaryRole]);
    const scopedQuery: typeof query = async <R = Record<string, any>>(sql: string, p: any[] = []) => {
      const res = await tx.query<R>(sql, p);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    };
    return fn(scopedQuery);
  });
}

export async function withTransaction<T>(fn: (txQuery: typeof query) => Promise<T>): Promise<T> {
  await ensureRawEngine();
  if (pgPool) {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const txQuery: typeof query = async <R = Record<string, any>>(sql: string, p: any[] = []) => {
        const res = await client.query(sql, p);
        return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
      };
      const result = await fn(txQuery);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  if (!pgliteInstance) throw new Error('Database engine not initialized');
  return pgliteInstance.transaction(async (tx) => {
    const txQuery: typeof query = async <R = Record<string, any>>(sql: string, p: any[] = []) => {
      const res = await tx.query<R>(sql, p);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    };
    return fn(txQuery);
  });
}

const SAFE_MIGRATIONS_SQL = `
ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_slug_check;
ALTER TABLE roles ADD COLUMN IF NOT EXISTS permission_tier TEXT NOT NULL DEFAULT 'creator';
ALTER TABLE roles ADD COLUMN IF NOT EXISTS is_system_role BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE roles ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE users ADD COLUMN IF NOT EXISTS primary_account_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_sequence INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN IF NOT EXISTS supabase_auth_id UUID UNIQUE;

CREATE TABLE IF NOT EXISTS google_identities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT TRUE,
  full_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  scopes_granted TEXT NOT NULL DEFAULT 'openid email profile',
  last_authenticated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS alt_phone_encrypted TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS phone_hash TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS referred_by_phone TEXT;

ALTER TABLE creator_profiles ADD COLUMN IF NOT EXISTS referral_value_earned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE creator_profiles ADD COLUMN IF NOT EXISTS subscription_plan TEXT NOT NULL DEFAULT 'MONTHLY';
ALTER TABLE creator_profiles ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ;
ALTER TABLE creator_profiles ALTER COLUMN membership_status SET DEFAULT 'PENDING_VERIFICATION';
ALTER TABLE creator_profiles DROP CONSTRAINT IF EXISTS creator_profiles_membership_status_check;
ALTER TABLE creator_profiles ADD CONSTRAINT creator_profiles_membership_status_check
  CHECK (membership_status IN ('PENDING', 'PENDING_VERIFICATION', 'REJECTED', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'WAIVED', 'IN_PROGRESS'));

ALTER TABLE youtube_channels ADD COLUMN IF NOT EXISTS google_oauth_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE youtube_channels ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE youtube_channels ADD COLUMN IF NOT EXISTS baseline_subscribers INTEGER NOT NULL DEFAULT 0;
ALTER TABLE youtube_channels ADD COLUMN IF NOT EXISTS baseline_at TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS idx_youtube_channels_channel_id ON youtube_channels(channel_id) WHERE channel_id IS NOT NULL;

-- GEN V programme progress: track verified GEN V-attributed subscriber acquisitions separately
-- from the creator's total YouTube channel subscriber count.
ALTER TABLE creator_goals ADD COLUMN IF NOT EXISTS genv_subscribers_acquired INTEGER NOT NULL DEFAULT 0;

-- Migrate existing accounts to the fixed 1,000-subscriber GEN V programme milestone.
-- Existing YouTube subscriber counts must NOT be credited towards GEN V progress.
UPDATE creator_goals SET target_subscribers = 1000 WHERE target_subscribers <> 1000;
UPDATE creator_goals SET genv_subscribers_acquired = 0;

-- Capture the initial YouTube subscriber baseline for existing connected channels
-- (using the current stored count as the baseline for channels that never had one).
UPDATE youtube_channels
SET baseline_subscribers = subscribers_count,
    baseline_at = COALESCE(baseline_at, verified_at, created_at, NOW())
WHERE baseline_subscribers = 0;

ALTER TABLE pods ADD COLUMN IF NOT EXISTS supervising_admin_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE pods ADD COLUMN IF NOT EXISTS next_policy_audit_due_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '90 days');
ALTER TABLE pods ALTER COLUMN capacity SET DEFAULT 40;

ALTER TABLE referrals ADD COLUMN IF NOT EXISTS placed_in_referrer_pod BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS plan_code TEXT NOT NULL DEFAULT 'MONTHLY';
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS duration_days INTEGER NOT NULL DEFAULT 30;
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS base_amount_ngn INTEGER NOT NULL DEFAULT 1000;
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS savings_ngn INTEGER NOT NULL DEFAULT 0;
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0;
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS discount_amount_ngn INTEGER NOT NULL DEFAULT 0;
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE subscription_payments ALTER COLUMN amount_ngn SET DEFAULT 1000;
ALTER TABLE subscription_payments ALTER COLUMN provider SET DEFAULT 'MANUAL_BANK_TRANSFER';
ALTER TABLE subscription_payments DROP CONSTRAINT IF EXISTS subscription_payments_provider_check;
ALTER TABLE subscription_payments ADD CONSTRAINT subscription_payments_provider_check
  CHECK (provider IN ('MANUAL_BANK_TRANSFER', 'MANUAL_ADMIN'));
ALTER TABLE subscription_payments DROP CONSTRAINT IF EXISTS subscription_payments_status_check;
ALTER TABLE subscription_payments ADD CONSTRAINT subscription_payments_status_check
  CHECK (status IN ('PENDING', 'SUCCESSFUL', 'PAID', 'FAILED', 'EXPIRED'));

CREATE TABLE IF NOT EXISTS payment_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL,
  plan_code TEXT NOT NULL CHECK (plan_code IN ('MONTHLY', 'QUARTERLY', 'SIX_MONTHS', 'ANNUAL')),
  plan_label TEXT NOT NULL,
  duration_days INTEGER NOT NULL DEFAULT 30 CHECK (duration_days > 0),
  base_amount_ngn INTEGER NOT NULL DEFAULT 1000,
  savings_ngn INTEGER NOT NULL DEFAULT 0,
  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  discount_amount_ngn INTEGER NOT NULL DEFAULT 0,
  amount_ngn INTEGER NOT NULL CHECK (amount_ngn >= 0),
  currency TEXT NOT NULL DEFAULT 'NGN',
  bank_name_snapshot TEXT NOT NULL,
  bank_account_name_snapshot TEXT NOT NULL,
  bank_account_number_snapshot TEXT NOT NULL,
  receipt_storage_bucket TEXT NOT NULL DEFAULT 'payment-receipts',
  receipt_storage_path TEXT NOT NULL,
  receipt_file_name TEXT NOT NULL,
  receipt_mime_type TEXT NOT NULL CHECK (receipt_mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  receipt_size_bytes INTEGER NOT NULL CHECK (receipt_size_bytes > 0 AND receipt_size_bytes <= 5242880),
  verification_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION' CHECK (verification_status IN ('PENDING_VERIFICATION', 'APPROVED', 'REJECTED')),
  rejection_reason TEXT,
  reviewed_by_founder_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((verification_status <> 'REJECTED') OR (rejection_reason IS NOT NULL AND length(btrim(rejection_reason)) > 0)),
  CHECK ((verification_status = 'PENDING_VERIFICATION') OR (reviewed_by_founder_id IS NOT NULL AND reviewed_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS payment_verification_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_submission_id UUID NOT NULL REFERENCES payment_submissions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('SUBMITTED', 'RESUBMITTED', 'APPROVED', 'REJECTED')),
  previous_status TEXT,
  new_status TEXT NOT NULL CHECK (new_status IN ('PENDING_VERIFICATION', 'APPROVED', 'REJECTED')),
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_receipt_blobs (
  payment_submission_id UUID PRIMARY KEY REFERENCES payment_submissions(id) ON DELETE CASCADE,
  encrypted_base64 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_pending_payment_submission_per_user ON payment_submissions(user_id) WHERE verification_status = 'PENDING_VERIFICATION';
CREATE INDEX IF NOT EXISTS idx_payment_submissions_status_submitted ON payment_submissions(verification_status, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_submissions_user ON payment_submissions(user_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_verification_history_submission ON payment_verification_history(payment_submission_id, created_at DESC);

ALTER TABLE reports ADD COLUMN IF NOT EXISTS tagged_pod_leader_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS tagged_pod_id UUID REFERENCES pods(id) ON DELETE SET NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS tagged_at TIMESTAMPTZ;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS tagged_by_admin_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS contacted_pod_leader_at TIMESTAMPTZ;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS deferred_at TIMESTAMPTZ;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS pod_leader_response TEXT;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS pod_leader_responded_at TIMESTAMPTZ;
ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_status_check;
ALTER TABLE reports ADD CONSTRAINT reports_status_check
  CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'DEFERRED', 'ESCALATED_TO_POD_LEADER', 'RESOLVED', 'DISMISSED'));

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_notif_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_notif_type_check
  CHECK (notif_type IN ('DAILY_ASSIGNMENTS', 'DEADLINE_APPROACHING', 'MILESTONE_REACHED', 'WEEKLY_COMMITMENT', 'ACCOUNT_STATUS', 'ADMIN_MESSAGE', 'POD_ALERT', 'POD_ROTATION', 'REPORT_TAGGED', 'BROADCAST_APPROVAL', 'REFERRAL_REWARD', 'EVENT_REMINDER', 'LEADER_ALERT'));

ALTER TABLE messages ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL';
ALTER TABLE messages ADD COLUMN IF NOT EXISTS approved_by_founder_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS dispatched_at TIMESTAMPTZ;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS recipient_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS email_delivery TEXT NOT NULL DEFAULT 'in_app' CHECK (email_delivery IN ('in_app', 'email', 'both'));
ALTER TABLE messages ADD COLUMN IF NOT EXISTS email_dispatched_at TIMESTAMPTZ;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS email_dispatch_status TEXT;
ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_recipient_scope_check;
ALTER TABLE messages ADD CONSTRAINT messages_recipient_scope_check
  CHECK (recipient_scope IN ('INDIVIDUAL', 'INDIVIDUAL_CREATOR', 'INDIVIDUAL_POD_LEADER', 'POD', 'ALL_CREATORS', 'POD_LEADERS', 'ALL_POD_LEADERS', 'ADMINS'));

ALTER TABLE verification_records DROP CONSTRAINT IF EXISTS verification_records_method_check;
ALTER TABLE verification_records ADD CONSTRAINT verification_records_method_check
  CHECK (method IN ('YOUTUBE_OAUTH_API', 'YOUTUBE_PUBLIC_API', 'CENTRAL_SYSTEM_VERIFIED', 'SCREENSHOT_PROOF', 'ADMIN_OVERRIDE'));
ALTER TABLE member_status_history DROP CONSTRAINT IF EXISTS member_status_history_triggered_by_check;
ALTER TABLE member_status_history ADD CONSTRAINT member_status_history_triggered_by_check
  CHECK (triggered_by IN ('AUTOMATION_ENGINE', 'ADMIN', 'MODERATOR', 'FOUNDER', 'POD_LEADER_FLAG', 'LEAVE_OF_ABSENCE', 'AUTO_RECOVERY'));

-- Waitlist payment-intent + account linking (pay-now flow)
ALTER TABLE waitlist_submissions ADD COLUMN IF NOT EXISTS payment_intent TEXT NOT NULL DEFAULT 'SKIP' CHECK (payment_intent IN ('SKIP', 'PAY_NOW'));
ALTER TABLE waitlist_submissions ADD COLUMN IF NOT EXISTS linked_user_id UUID REFERENCES users(id) ON DELETE SET NULL;

-- Launch-hold flag (founder-controlled activity freeze) + early-access payment cap
INSERT INTO system_settings (key, value_json, description)
VALUES ('activities_frozen', '{"value":true}', 'Founder-controlled launch hold. When TRUE, no daily assignments are generated and no member activity can be submitted until activities launch.')
ON CONFLICT (key) DO NOTHING;
INSERT INTO system_settings (key, value_json, description)
VALUES ('early_access_payment_limit', '{"value":50}', 'Maximum number of early-access creators allowed to pay before the waitlist payment window closes.')
ON CONFLICT (key) DO NOTHING;

-- Financial Records Archive (NDPA retention: payment/financial records retained
-- for 6 years after account deletion, with personal identifiers minimized).
-- This table intentionally has NO foreign key to users(id), so it survives the
-- account-deletion cascade. Directly-identifying fields (email, bank account
-- name/number, user_id) are NOT stored here — only the financial facts and the
-- storage reference to the receipt image (the audit proof).
CREATE TABLE IF NOT EXISTS financial_records_archive (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  record_kind TEXT NOT NULL CHECK (record_kind IN ('PAYMENT_SUBMISSION', 'SUBSCRIPTION_PAYMENT')),
  source_table TEXT NOT NULL,
  source_id UUID NOT NULL,
  archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  plan_code TEXT,
  plan_label TEXT,
  duration_days INTEGER,
  amount_ngn INTEGER,
  currency TEXT,
  provider TEXT,
  reference TEXT,
  verification_status TEXT,
  rejection_reason TEXT,
  submitted_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  billing_period_start DATE,
  billing_period_end DATE,
  receipt_storage_bucket TEXT,
  receipt_storage_path TEXT,
  receipt_file_name TEXT,
  receipt_mime_type TEXT,
  receipt_size_bytes INTEGER
);
CREATE INDEX IF NOT EXISTS idx_financial_records_archive_archived_at ON financial_records_archive (archived_at);

-- Monthly Randomized Daily Assignment System
-- Relax fixed video-review day constraint so video days can be derived from the subscriber calendar.
ALTER TABLE weekly_video_reviews DROP CONSTRAINT IF EXISTS weekly_video_reviews_scheduled_day_of_week_check;
ALTER TABLE weekly_video_reviews ADD CONSTRAINT weekly_video_reviews_scheduled_day_of_week_check
  CHECK (scheduled_day_of_week BETWEEN 1 AND 7);

CREATE TABLE IF NOT EXISTS monthly_assignment_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cycle_month TEXT NOT NULL,
  cycle_start DATE NOT NULL,
  cycle_end DATE NOT NULL,
  total_target INTEGER NOT NULL DEFAULT 90 CHECK (total_target = 90),
  fingerprint TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, cycle_month),
  UNIQUE (cycle_month, fingerprint)
);

CREATE TABLE IF NOT EXISTS schedule_day_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL REFERENCES monthly_assignment_schedules(id) ON DELETE CASCADE,
  day_date DATE NOT NULL,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  week_number INTEGER NOT NULL,
  is_complete_week_day BOOLEAN NOT NULL DEFAULT TRUE,
  subscriber_target INTEGER NOT NULL CHECK (subscriber_target BETWEEN 0 AND 5),
  is_off_day BOOLEAN NOT NULL DEFAULT FALSE,
  is_video_day BOOLEAN NOT NULL DEFAULT FALSE,
  video_slot INTEGER CHECK (video_slot IN (1, 2)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (schedule_id, day_date),
  CHECK ((is_off_day AND subscriber_target = 0 AND is_video_day = FALSE)
      OR (NOT is_off_day AND subscriber_target BETWEEN 1 AND 5)),
  CHECK ((is_video_day AND video_slot IN (1, 2)) OR (NOT is_video_day AND video_slot IS NULL))
);

CREATE INDEX IF NOT EXISTS idx_monthly_schedules_user_cycle ON monthly_assignment_schedules(user_id, cycle_month);
CREATE INDEX IF NOT EXISTS idx_schedule_day_targets_schedule ON schedule_day_targets(schedule_id, day_date);
CREATE INDEX IF NOT EXISTS idx_schedule_day_targets_schedule_week ON schedule_day_targets(schedule_id, week_number);
`;

export async function initializeDatabase(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    await ensureRawEngine();
    const schemaSql = fs.existsSync(SCHEMA_SQL_PATH)
      ? fs.readFileSync(SCHEMA_SQL_PATH, 'utf8')
      : SCHEMA_SQL;
    const rlsSql = fs.existsSync(RLS_SQL_PATH)
      ? fs.readFileSync(RLS_SQL_PATH, 'utf8')
      : RLS_SQL;
    await execMultiSql(schemaSql);
    await execMultiSql(SAFE_MIGRATIONS_SQL);
    await execMultiSql(rlsSql);
  })();
  return initPromise;
}

export async function closeDatabase(): Promise<void> {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (pgliteInstance) {
    await pgliteInstance.close();
    pgliteInstance = null;
  }
  initPromise = null;
}
