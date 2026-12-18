import { query } from '../db/client.js';

interface LeaderNotificationConfig {
  /** Event types that leaders should be notified about (in-app). Empty/undefined = all. */
  eventTypes: string[];
  /** Explicit recipient user IDs. Empty/undefined = all founders + admins. */
  recipientUserIds: string[];
}

const DEFAULT_CONFIG: LeaderNotificationConfig = { eventTypes: [], recipientUserIds: [] };

const CONFIG_KEY = 'leader_notification_config';

async function readConfig(): Promise<LeaderNotificationConfig> {
  try {
    const res = await query<{ value_json: any }>(
      `SELECT value_json FROM system_settings WHERE key = $1`,
      [CONFIG_KEY]
    );
    const v = res.rows[0]?.value_json as Partial<LeaderNotificationConfig> | undefined;
    if (!v) return { ...DEFAULT_CONFIG };
    return {
      eventTypes: Array.isArray(v.eventTypes) ? v.eventTypes : [],
      recipientUserIds: Array.isArray(v.recipientUserIds) ? v.recipientUserIds : [],
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export async function updateLeaderNotificationConfig(
  patch: Partial<LeaderNotificationConfig>,
  founderUserId: string
): Promise<LeaderNotificationConfig> {
  const existing = await readConfig();
  const next: LeaderNotificationConfig = {
    eventTypes:
      patch.eventTypes !== undefined ? patch.eventTypes : existing.eventTypes,
    recipientUserIds:
      patch.recipientUserIds !== undefined ? patch.recipientUserIds : existing.recipientUserIds,
  };
  await query(
    `INSERT INTO system_settings (key, value_json, description, updated_by, updated_at)
     VALUES ($1, $2::jsonb, 'Configurable leadership in-app notification recipients and event types', $3, NOW())
     ON CONFLICT (key) DO UPDATE SET
       value_json = EXCLUDED.value_json,
       updated_by = $3,
       updated_at = NOW()`,
    [CONFIG_KEY, JSON.stringify(next), founderUserId]
  );
  return next;
}

export async function getLeaderNotificationConfig(): Promise<LeaderNotificationConfig> {
  return readConfig();
}

/** Resolve the set of leadership user IDs that should receive a given event's in-app notification. */
export async function resolveLeaderRecipients(eventType: string): Promise<
  Array<{ user_id: string; email: string; display_name: string }>
> {
  const config = await readConfig();

  // If explicit recipients are configured, use them.
  if (config.recipientUserIds.length > 0) {
    const res = await query<{ user_id: string; email: string; display_name: string }>(
      `SELECT u.id AS user_id, u.email, p.display_name
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id = ANY($1::uuid[])`,
      [config.recipientUserIds]
    );
    return res.rows;
  }

  // Default: all founders + community_admin + admin_moderator (the leadership hierarchy).
  const res = await query<{ user_id: string; email: string; display_name: string }>(
    `SELECT DISTINCT u.id AS user_id, u.email, p.display_name
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     JOIN users u ON u.id = ur.user_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE r.slug IN ('founder', 'community_admin', 'admin_moderator')
       AND u.email IS NOT NULL
       AND u.email <> ''`
  );
  return res.rows;
}

/**
 * Dispatch leader notifications for an event.
 *
 * Leader/founder alerts are delivered as IN-APP notifications on the Founders
 * Portal (bell drawer) — NOT via email. This keeps automated platform emails
 * (waitlist confirmations, payment verification emails, etc.) reserved for the
 * recipients who need them, avoiding unnecessary multi-recipient email bursts.
 *
 * Safe to call from any workflow.
 */
export async function notifyLeaders(params: {
  eventType: string;
  eventLabel: string;
  details: string;
  appOrigin?: string;
}): Promise<Array<{ to: string; status: string }>> {
  const config = await readConfig();
  if (
    config.eventTypes.length > 0 &&
    !config.eventTypes.includes(params.eventType)
  ) {
    return []; // event type not opted-in
  }

  const recipients = await resolveLeaderRecipients(params.eventType);
  const results: Array<{ to: string; status: string }> = [];

  for (const r of recipients) {
    // Leader alerts are in-app notifications only — no email is sent.
    const actionTab = params.eventType.startsWith('payment') ? 'payments' : 'dashboard';
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'LEADER_ALERT', $2, $3, $4)`,
      [r.user_id, params.eventLabel, params.details, actionTab]
    );
    results.push({ to: r.email, status: 'IN_APP_NOTIFICATION' });
  }

  return results;
}
