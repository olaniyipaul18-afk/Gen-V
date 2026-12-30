import { query } from '../db/client.js';
import {
  ensureMonthlySchedule,
  getDaySubscriberTarget,
  getWeekVideoDays,
} from './scheduleService.js';
import { refreshYouTubeChannelStats, fetchYouTubeChannelStatsByApiKey } from './youtube.js';

export type RankName = 'New' | 'Spark' | 'Riser' | 'Builder' | 'Trailblazer' | 'Icon';

/**
 * Resolves the root primary account id for a user. A user's root is its own
 * id when it is a primary account, otherwise the primary account it belongs to.
 */
export async function getRootPrimaryAccountId(userId: string): Promise<string> {
  const res = await query<{ root_id: string }>(
    `SELECT COALESCE(primary_account_id, id)::text AS root_id FROM users WHERE id = $1`,
    [userId]
  );
  return res.rows[0]?.root_id || userId;
}

/**
 * Validates that two accounts may be paired. Accounts belonging to the same
 * primary account (same root) cannot be paired together.
 */
export async function canPairAccounts(
  accountA: string,
  accountB: string
): Promise<{ allowed: boolean; reason?: string }> {
  if (accountA === accountB) {
    return { allowed: false, reason: 'You cannot pair an account with itself.' };
  }
  const roots = await getRootPrimaryAccountIds([accountA, accountB]);
  if (roots.size <= 1) {
    return {
      allowed: false,
      reason: 'These channels belong to the same primary account and cannot be paired together.',
    };
  }

  // §1.7 Data integrity: only fully registered (ACTIVE/WAIVED) accounts may pair.
  // IN PROGRESS and other non-activated registrations cannot participate in pairing.
  const memberships = await query<{ user_id: string; membership_status: string | null }>(
    `SELECT u.id::text AS user_id, cp.membership_status
     FROM users u
     LEFT JOIN creator_profiles cp ON cp.user_id = u.id
     WHERE u.id = ANY($1::uuid[])`,
    [[accountA, accountB]]
  );
  for (const m of memberships.rows) {
    if (m.membership_status !== 'ACTIVE' && m.membership_status !== 'WAIVED') {
      return {
        allowed: false,
        reason: 'This channel is not yet an active account (registration incomplete) and cannot be paired.',
      };
    }
  }
  return { allowed: true };
}

/**
 * Returns the root primary account ids for a list of user ids. Used to
 * exclude pairing candidates that belong to the same primary account.
 */
export async function getRootPrimaryAccountIds(userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const res = await query<{ user_id: string; root_id: string }>(
    `SELECT id::text AS user_id, COALESCE(primary_account_id, id)::text AS root_id
     FROM users
     WHERE id = ANY($1::uuid[])`,
    [userIds]
  );
  const map = new Map<string, string>();
  for (const r of res.rows) map.set(r.user_id, r.root_id);
  return new Set([...map.values()]);
}

export const MILESTONE_TIERS: Array<{ threshold: 100 | 250 | 500 | 750 | 1000; rank: RankName }> = [
  { threshold: 100, rank: 'Spark' },
  { threshold: 250, rank: 'Riser' },
  { threshold: 500, rank: 'Builder' },
  { threshold: 750, rank: 'Trailblazer' },
  { threshold: 1000, rank: 'Icon' },
];

export type SubscriptionPlanCode = 'MONTHLY' | 'QUARTERLY' | 'SIX_MONTHS' | 'ANNUAL';

export interface SubscriptionPlanOption {
  code: SubscriptionPlanCode;
  label: string;
  toggleLabel: string;
  durationDays: number;
  amountNgn: number;
  regularAmountNgn: number;
  savingsNgn: number;
  savingsLabel: string | null;
}

export interface MultiAccountDiscountTier {
  accountNumber: number;
  discountPct: number;
}

export interface MultiAccountDiscountConfig {
  enabled: boolean;
  tiers: MultiAccountDiscountTier[];
}

export interface ReferralConfig {
  enabled: boolean;
  valuePerReferral: number;
  futureCategoriesEnabled: boolean;
}

export interface PodRotationConfig {
  autoRotationEnabled: boolean;
  intervalDays: number;
  maxPodCapacity: number;
  lastRotationAt: string | null;
  nextRotationDueAt: string;
}

export interface BankTransferConfig {
  accountName: string;
  bankName: string;
  accountNumber: string;
  instructions: string;
}

export const DEFAULT_BANK_TRANSFER_CONFIG: BankTransferConfig = {
  accountName: 'House Of Creations Business Network',
  bankName: 'Moniepoint',
  accountNumber: '6289509752',
  instructions:
    'Make payment to the bank account displayed above. After completing your transfer, upload a screenshot of your successful payment for verification.',
};

export const DEFAULT_SUBSCRIPTION_PLANS: SubscriptionPlanOption[] = [
  {
    code: 'MONTHLY',
    label: 'Monthly Plan',
    toggleLabel: 'One Month',
    durationDays: 30,
    amountNgn: 1000,
    regularAmountNgn: 1000,
    savingsNgn: 0,
    savingsLabel: null,
  },
  {
    code: 'QUARTERLY',
    label: 'Quarterly Plan',
    toggleLabel: 'Three Months',
    durationDays: 90,
    amountNgn: 2500,
    regularAmountNgn: 3000,
    savingsNgn: 500,
    savingsLabel: 'Save ₦500',
  },
  {
    code: 'SIX_MONTHS',
    label: 'Six Months Plan',
    toggleLabel: 'Six Months',
    durationDays: 180,
    amountNgn: 5000,
    regularAmountNgn: 6000,
    savingsNgn: 1000,
    savingsLabel: 'Save ₦1,000',
  },
  {
    code: 'ANNUAL',
    label: 'Annual Plan',
    toggleLabel: 'Annual',
    durationDays: 365,
    amountNgn: 10000,
    regularAmountNgn: 12000,
    savingsNgn: 2000,
    savingsLabel: 'Save ₦2,000',
  },
];

export const MAX_POD_CAPACITY = 40;
export const POD_LEADER_DIRECT_REFERRAL_SLOTS = 20;

export function computeRankFromSubscribers(subscribers: number): RankName {
  if (subscribers >= 1000) return 'Icon';
  if (subscribers >= 750) return 'Trailblazer';
  if (subscribers >= 500) return 'Builder';
  if (subscribers >= 250) return 'Riser';
  if (subscribers >= 100) return 'Spark';
  return 'New';
}

export async function getSystemConfig() {
  const res = await query<{ key: string; value_json: any }>('SELECT key, value_json FROM system_settings');
  const map: Record<string, any> = {};
  for (const r of res.rows) {
    map[r.key] = r.value_json;
  }
  const rawPodCap = Number(map.pod_capacity?.value ?? MAX_POD_CAPACITY);
  // Launch-hold flag: TRUE freezes all member activities (assignments + submissions)
  // until the platform officially launches in January. Founders toggle this in the
  // Founder Portal. Defaults to TRUE (frozen) so no activity runs pre-launch.
  const activitiesFrozen =
    map.activities_frozen?.value === undefined
      ? true
      : Boolean(map.activities_frozen.value);
  return {
    dailyAssignmentsCount: Number(map.daily_assignments_count?.value ?? 1),
    cooldownDays: Number(map.cooldown_days?.value ?? 30),
    creditFloor: Number(map.credit_floor?.value ?? -6),
    warningHours: Number(map.warning_hours?.value ?? 24),
    pauseHours: Number(map.pause_hours?.value ?? 48),
    suspendDays: Number(map.suspend_days?.value ?? 4),
    podCapacity: Math.min(MAX_POD_CAPACITY, Math.max(1, rawPodCap)),
    totalPodsTarget: Number(map.total_pods_target?.value ?? 30),
    tribeTargetMembers: Number(map.tribe_target_members?.value ?? 1000),
    tribeEnrolledCap: Number(map.tribe_enrolled_cap?.value ?? 1200),
    monthlyFeeNgn: Number(map.monthly_fee_ngn?.value ?? 1000),
    cycleDays: Number(map.cycle_days?.value ?? 360),
    auditIntervalDays: Number(map.audit_interval_days?.value ?? 90),
    activitiesFrozen,
    earlyAccessPaymentLimit: Number(map.early_access_payment_limit?.value ?? 50),
  };
}

/**
 * Returns TRUE when the platform is in launch-hold mode: no daily assignments are
 * generated and no member activity (assignment engagement/completion, video logs)
 * can be submitted. Founders toggle this off in the Founder Portal to launch
 * activities for January.
 */
export async function isActivitiesFrozen(): Promise<boolean> {
  const cfg = await getSystemConfig();
  return cfg.activitiesFrozen === true;
}

export async function getSubscriptionPlansConfig(): Promise<SubscriptionPlanOption[]> {
  const res = await query<{ value_json: any }>(
    `SELECT value_json FROM system_settings WHERE key = 'subscription_plans_config'`
  );
  const stored = res.rows[0]?.value_json?.plans;
  if (Array.isArray(stored) && stored.length === 4) {
    return stored as SubscriptionPlanOption[];
  }
  return DEFAULT_SUBSCRIPTION_PLANS;
}

export async function getBankTransferConfig(): Promise<BankTransferConfig> {
  const res = await query<{ value_json: any }>(
    `SELECT value_json FROM system_settings WHERE key = 'bank_transfer_config'`
  );
  const stored = res.rows[0]?.value_json || {};
  return {
    accountName:
      String(stored.accountName || '').trim() ||
      process.env.BANK_ACCOUNT_NAME?.trim() ||
      DEFAULT_BANK_TRANSFER_CONFIG.accountName,
    bankName:
      String(stored.bankName || '').trim() ||
      process.env.BANK_NAME?.trim() ||
      DEFAULT_BANK_TRANSFER_CONFIG.bankName,
    accountNumber:
      String(stored.accountNumber || '').trim() ||
      process.env.BANK_ACCOUNT_NUMBER?.trim() ||
      DEFAULT_BANK_TRANSFER_CONFIG.accountNumber,
    instructions:
      String(stored.instructions || '').trim() ||
      process.env.BANK_TRANSFER_INSTRUCTIONS?.trim() ||
      DEFAULT_BANK_TRANSFER_CONFIG.instructions,
  };
}

export async function updateBankTransferConfig(
  patch: Partial<BankTransferConfig>,
  updatedByUserId?: string | null
): Promise<BankTransferConfig> {
  const current = await getBankTransferConfig();
  const next: BankTransferConfig = {
    accountName: String(patch.accountName ?? current.accountName).trim() || DEFAULT_BANK_TRANSFER_CONFIG.accountName,
    bankName: String(patch.bankName ?? current.bankName).trim() || DEFAULT_BANK_TRANSFER_CONFIG.bankName,
    accountNumber: String(patch.accountNumber ?? current.accountNumber).trim() || DEFAULT_BANK_TRANSFER_CONFIG.accountNumber,
    instructions: String(patch.instructions ?? current.instructions).trim() || DEFAULT_BANK_TRANSFER_CONFIG.instructions,
  };
  await query(
    `INSERT INTO system_settings (key, value_json, description, updated_by, updated_at)
     VALUES ('bank_transfer_config', $1::jsonb, 'Configurable manual bank transfer destination account details', $2, NOW())
     ON CONFLICT (key) DO UPDATE SET
       value_json = EXCLUDED.value_json,
       updated_by = $2,
       updated_at = NOW()`,
    [JSON.stringify(next), updatedByUserId || null]
  );
  return next;
}

export async function getMultiAccountDiscountConfig(): Promise<MultiAccountDiscountConfig> {
  const res = await query<{ value_json: any }>(
    `SELECT value_json FROM system_settings WHERE key = 'multi_account_discount_config'`
  );
  const raw = res.rows[0]?.value_json;
  if (raw && typeof raw === 'object') {
    return {
      enabled: Boolean(raw.enabled),
      tiers: Array.isArray(raw.tiers)
        ? raw.tiers.map((t: any) => ({
            accountNumber: Math.max(2, Number(t.accountNumber || 2)),
            discountPct: Math.min(100, Math.max(0, Number(t.discountPct || 0))),
          }))
        : [
            { accountNumber: 2, discountPct: 0 },
            { accountNumber: 3, discountPct: 0 },
            { accountNumber: 4, discountPct: 0 },
          ],
    };
  }
  return {
    enabled: false,
    tiers: [
      { accountNumber: 2, discountPct: 0 },
      { accountNumber: 3, discountPct: 0 },
      { accountNumber: 4, discountPct: 0 },
    ],
  };
}

export async function calculateSubscriptionQuote(userId: string, planCode: string) {
  const plans = await getSubscriptionPlansConfig();
  const plan =
    plans.find((p) => p.code === planCode) ||
    plans.find((p) => p.code === 'MONTHLY') ||
    DEFAULT_SUBSCRIPTION_PLANS[0];

  const userRes = await query<{ primary_account_id: string | null; account_sequence: number }>(
    `SELECT primary_account_id, account_sequence FROM users WHERE id = $1`,
    [userId]
  );
  const u = userRes.rows[0];
  const isSecondaryAccount = Boolean(u?.primary_account_id);
  const accountSequence = Math.max(1, Number(u?.account_sequence || (isSecondaryAccount ? 2 : 1)));

  let discountPct = 0;
  if (isSecondaryAccount && accountSequence >= 2) {
    const discCfg = await getMultiAccountDiscountConfig();
    if (discCfg.enabled && discCfg.tiers.length > 0) {
      const sorted = [...discCfg.tiers].sort((a, b) => b.accountNumber - a.accountNumber);
      const matched = sorted.find((t) => accountSequence >= t.accountNumber);
      if (matched) {
        discountPct = Math.min(100, Math.max(0, Number(matched.discountPct || 0)));
      }
    }
  }

  const discountAmountNgn = Math.round((plan.amountNgn * discountPct) / 100);
  const finalAmountNgn = Math.max(0, plan.amountNgn - discountAmountNgn);

  return {
    plan,
    accountSequence,
    isPrimaryAccount: !isSecondaryAccount,
    baseAmountNgn: plan.amountNgn,
    planSavingsNgn: plan.savingsNgn,
    multiAccountDiscountPct: discountPct,
    multiAccountDiscountNgn: discountAmountNgn,
    payableAmountNgn: finalAmountNgn,
  };
}

export async function getReferralConfig(): Promise<ReferralConfig> {
  const res = await query<{ value_json: any }>(
    `SELECT value_json FROM system_settings WHERE key = 'referral_config'`
  );
  const raw = res.rows[0]?.value_json;
  return {
    enabled: raw?.enabled !== false,
    valuePerReferral: Math.max(1, Number(raw?.valuePerReferral ?? 1)),
    futureCategoriesEnabled: false, // Locked inactive until Founders explicitly expand
  };
}

export async function getPodRotationConfig(): Promise<PodRotationConfig> {
  const res = await query<{ value_json: any }>(
    `SELECT value_json FROM system_settings WHERE key = 'pod_rotation_config'`
  );
  const raw = res.rows[0]?.value_json || {};
  const fallbackNext = new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString();
  return {
    autoRotationEnabled: raw.autoRotationEnabled !== false,
    intervalDays: Math.max(30, Number(raw.intervalDays || 90)),
    maxPodCapacity: Math.min(MAX_POD_CAPACITY, Math.max(2, Number(raw.maxPodCapacity || MAX_POD_CAPACITY))),
    lastRotationAt: raw.lastRotationAt ? String(raw.lastRotationAt) : null,
    nextRotationDueAt: raw.nextRotationDueAt ? String(raw.nextRotationDueAt) : fallbackNext,
  };
}

export async function updatePodRotationConfig(
  patch: Partial<PodRotationConfig>,
  actorUserId?: string | null
): Promise<PodRotationConfig> {
  const current = await getPodRotationConfig();
  const next: PodRotationConfig = {
    ...current,
    ...patch,
    maxPodCapacity: Math.min(
      MAX_POD_CAPACITY,
      Math.max(2, Number(patch.maxPodCapacity ?? current.maxPodCapacity))
    ),
  };
  await query(
    `INSERT INTO system_settings (key, value_json, description, updated_by, updated_at)
     VALUES ('pod_rotation_config', $1::jsonb, 'Automatic Quarterly Pod Rotation configuration (90 days, 40 members/Pod)', $2, NOW())
     ON CONFLICT (key) DO UPDATE SET
       value_json = EXCLUDED.value_json,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()`,
    [JSON.stringify(next), actorUserId || null]
  );
  return next;
}

export interface AutomationControllerState {
  enabled: boolean;
  pausedByAdmin: boolean;
  overrideReason: string;
  dailyDistributionEnabled: boolean;
  accountabilityEnforcementEnabled: boolean;
  leaderboardSyncEnabled: boolean;
  quarterlyAuditAlertsEnabled: boolean;
  quarterlyPodRotationEnabled?: boolean;
  lastAutoCycleDate: string;
  lastHeartbeatAt: string;
}

export async function getAutomationControllerState(): Promise<AutomationControllerState> {
  const res = await query<{ value_json: any }>(
    `SELECT value_json FROM system_settings WHERE key = 'automation_controller'`
  );
  const raw = res.rows[0]?.value_json || {};
  return {
    enabled: raw.enabled !== false,
    pausedByAdmin: Boolean(raw.pausedByAdmin),
    overrideReason: String(raw.overrideReason || ''),
    dailyDistributionEnabled: raw.dailyDistributionEnabled !== false,
    accountabilityEnforcementEnabled: raw.accountabilityEnforcementEnabled !== false,
    leaderboardSyncEnabled: raw.leaderboardSyncEnabled !== false,
    quarterlyAuditAlertsEnabled: raw.quarterlyAuditAlertsEnabled !== false,
    quarterlyPodRotationEnabled: raw.quarterlyPodRotationEnabled !== false,
    lastAutoCycleDate: String(raw.lastAutoCycleDate || ''),
    lastHeartbeatAt: String(raw.lastHeartbeatAt || new Date(0).toISOString()),
  };
}

export async function updateAutomationControllerState(
  patch: Partial<AutomationControllerState>,
  actorUserId?: string | null
): Promise<AutomationControllerState> {
  const current = await getAutomationControllerState();
  const next: AutomationControllerState = { ...current, ...patch };
  await query(
    `INSERT INTO system_settings (key, value_json, description, updated_by, updated_at)
     VALUES ('automation_controller', $1::jsonb, 'Autonomous Assignment & Accountability Engine supervisor state', $2, NOW())
     ON CONFLICT (key) DO UPDATE SET
       value_json = EXCLUDED.value_json,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()`,
    [JSON.stringify(next), actorUserId || null]
  );
  return next;
}

export function computeEndOfDayForTimezone(dateStr: string, timezone: string): string {
  try {
    const probe = new Date(`${dateStr}T12:00:00Z`);
    const utcStr = probe.toLocaleString('en-US', { timeZone: 'UTC' });
    const tzStr = probe.toLocaleString('en-US', { timeZone: timezone || 'Africa/Lagos' });
    const diffMs = new Date(tzStr).getTime() - new Date(utcStr).getTime();
    const localMidnightEndUtc = new Date(new Date(`${dateStr}T23:59:59Z`).getTime() - diffMs);
    return localMidnightEndUtc.toISOString();
  } catch {
    return `${dateStr}T22:59:59.000Z`;
  }
}

export async function logActivity(
  userId: string | null | undefined,
  eventType: string,
  metadata: Record<string, any> = {}
) {
  await query(
    `INSERT INTO activity_logs (user_id, event_type, metadata) VALUES ($1, $2, $3::jsonb)`,
    [userId || null, eventType, JSON.stringify(metadata)]
  );
}

/**
 * Syncs creator's rank and awards any newly crossed milestones (100, 250, 500, 750, 1000).
 */
export async function syncMilestonesAndRank(userId: string, currentSubs: number): Promise<RankName> {
  const rank = computeRankFromSubscribers(currentSubs);
  await query(
    `UPDATE creator_profiles SET current_rank = $2, updated_at = NOW() WHERE user_id = $1`,
    [userId, rank]
  );

  for (const tier of MILESTONE_TIERS) {
    if (currentSubs >= tier.threshold) {
      const inserted = await query<{ id: string }>(
        `INSERT INTO milestones (user_id, threshold, rank_name)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, threshold) DO NOTHING
         RETURNING id`,
        [userId, tier.threshold, tier.rank]
      );
      if (inserted.rows.length > 0) {
        await query(
          `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
           VALUES ($1, 'MILESTONE_REACHED', $2, $3, 'growth')`,
          [
            userId,
            `Milestone Unlocked: ${tier.threshold} Subscribers (${tier.rank})!`,
            `Congratulations! You crossed ${tier.threshold} subscribers and earned the ${tier.rank} rank in GEN V.`,
          ]
        );
      }
    }
  }
  return rank;
}

/**
 * Single Source of Truth for Video Count (Part 14):
 * Total videos_count = creator_goals.baseline_videos_count + COUNT(video_logs for user).
 * Keeps youtube_channels.videos_count, analytics, and weekly commitments 100% synchronized.
 */
export async function syncCreatorVideoCount(userId: string): Promise<{
  totalVideos: number;
  loggedVideosCount: number;
  videosLast30d: number;
}> {
  const [goalRes, logsStatRes] = await Promise.all([
    query<{ baseline_videos_count: number }>(
      `SELECT baseline_videos_count FROM creator_goals WHERE user_id = $1`,
      [userId]
    ),
    query<{ total_logged: number; last_30d: number; this_week: number }>(
      `SELECT
         COUNT(*)::int AS total_logged,
         COUNT(*) FILTER (WHERE published_at >= CURRENT_DATE - INTERVAL '30 days')::int AS last_30d,
         COUNT(*) FILTER (WHERE published_at >= date_trunc('week', CURRENT_DATE)::date)::int AS this_week
       FROM video_logs
       WHERE user_id = $1`,
      [userId]
    ),
  ]);

  const baseline = Math.max(0, Number(goalRes.rows[0]?.baseline_videos_count ?? 0));
  const totalLogged = Number(logsStatRes.rows[0]?.total_logged ?? 0);
  const last30d = Number(logsStatRes.rows[0]?.last_30d ?? 0);
  const thisWeek = Number(logsStatRes.rows[0]?.this_week ?? 0);
  const totalVideos = baseline + totalLogged;

  await query(
    `UPDATE youtube_channels
     SET videos_count = $2, last_synced_at = NOW()
     WHERE user_id = $1`,
    [userId, totalVideos]
  );

  await query(
    `INSERT INTO analytics (user_id, videos_published_total, videos_published_30d, updated_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (user_id) DO UPDATE SET
       videos_published_total = EXCLUDED.videos_published_total,
       videos_published_30d = EXCLUDED.videos_published_30d,
       updated_at = NOW()`,
    [userId, totalVideos, last30d]
  );

  await query(
    `UPDATE commitments
     SET videos_published = $2
     WHERE user_id = $1 AND week_start = date_trunc('week', CURRENT_DATE)::date`,
    [userId, thisWeek]
  );

  return {
    totalVideos,
    loggedVideosCount: totalLogged,
    videosLast30d: last30d,
  };
}

/**
 * GEN V Programme Progress — Single Source of Truth.
 * The GEN V progress bar is driven ONLY by verified GEN V-attributed subscriber
 * acquisitions. Existing, external, and organic YouTube subscribers do NOT
 * contribute. The fixed milestone is 1,000.
 *
 * Returns the current GEN V-attributed acquisition count.
 */
export async function syncGenVProgress(userId: string): Promise<number> {
  const res = await query<{ genv_subscribers_acquired: number; target_subscribers: number }>(
    `SELECT genv_subscribers_acquired, target_subscribers FROM creator_goals WHERE user_id = $1`,
    [userId]
  );
  const acquired = Math.max(0, Number(res.rows[0]?.genv_subscribers_acquired ?? 0));
  // Ensure the target is the fixed 1,000 programme milestone.
  await query(
    `UPDATE creator_goals SET target_subscribers = 1000 WHERE user_id = $1 AND target_subscribers <> 1000`,
    [userId]
  );
  return acquired;
}

/**
 * Records verified GEN V-attributed subscriber acquisitions for a creator.
 * This is the ONLY mechanism that advances the GEN V progress bar.
 * It does NOT inflate the YouTube channel subscriber count — that is synced
 * separately from the YouTube API and reflects ALL subscriber sources.
 *
 * @param userId The creator who received verified GEN V-attributed subscribers.
 * @param count  Number of verified acquisitions to add (defaults to 1).
 */
export async function recordGenVAcquiredSubscribers(
  userId: string,
  count = 1
): Promise<{ genvAcquired: number; targetSubs: number }> {
  const added = Math.max(0, Math.floor(count) || 1);
  const res = await query<{ genv_subscribers_acquired: number; target_subscribers: number }>(
    `UPDATE creator_goals
       SET genv_subscribers_acquired = GREATEST(0, COALESCE(genv_subscribers_acquired, 0) + $2),
           target_subscribers = 1000,
           updated_at = NOW()
     WHERE user_id = $1
     RETURNING genv_subscribers_acquired, target_subscribers`,
    [userId, added]
  );
  const row = res.rows[0];
  const genvAcquired = Math.max(0, Number(row?.genv_subscribers_acquired ?? 0));
  const targetSubs = Math.max(0, Number(row?.target_subscribers ?? 1000));

  // Re-evaluate rank + milestones based on GEN V progress (1,000 is the Icon tier).
  await syncMilestonesAndRank(userId, genvAcquired);

  return { genvAcquired, targetSubs };
}

/**
 * Syncs the YouTube channel's current subscriber count from the stored
 * youtube_channels.subscribers_count (updated by OAuth / admin override / API
 * sync). The initial baseline is NEVER overwritten — net growth is computed as
 * current count minus the fixed baseline.
 *
 * Returns the current count, baseline, and net growth.
 */
export async function syncYouTubeSubscriberCount(userId: string): Promise<{
  currentCount: number;
  baseline: number;
  netGrowth: number;
}> {
  const res = await query<{
    subscribers_count: number;
    baseline_subscribers: number;
  }>(
    `SELECT subscribers_count, baseline_subscribers FROM youtube_channels WHERE user_id = $1`,
    [userId]
  );
  const currentCount = Math.max(0, Number(res.rows[0]?.subscribers_count ?? 0));
  const baseline = Math.max(0, Number(res.rows[0]?.baseline_subscribers ?? 0));
  const netGrowth = currentCount - baseline;
  return { currentCount, baseline, netGrowth };
}

/**
 * Daily re-sync of verified YouTube channels' live statistics from the YouTube
 * Data API v3.
 *
 * Updates `subscribers_count` and `videos_count` (+ `last_synced_at`) so a creator's
 * external/organic growth reflects on their YouTube Channel Progress bar and on the
 * discovery-pod subscriber counts. This runs INDEPENDENTLY of the GEN V activity
 * hold — un-freezing activities is not required for outside-GEN V growth to show.
 *
 * Two fetch paths, in priority order:
 *   1. YouTube Data API v3 with a plain API key (YOUTUBE_API_KEY) — preferred, no
 *      OAuth dependency, works for any public channel by its stored `channel_id`.
 *   2. The stored OAuth refresh token — fallback when no API key is configured.
 *      (Note: Google Testing-mode OAuth refresh tokens expire after 7 days, so the
 *      API-key path is the robust long-term option.)
 *
 * Throttled to ~once per 24h via a `system_settings` timestamp (persisted, so it
 * survives serverless cold starts). Per-channel failures are logged and skipped so
 * one bad channel never breaks the batch. YouTube API quota: a single `channels.list`
 * call = 1 unit, so the daily cadence keeps usage well within limits.
 */
const YOUTUBE_RESYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
const YOUTUBE_RESYNC_SETTING_KEY = 'youtube_stats_last_resync_at';

export async function resyncYouTubeChannelStats(force = false): Promise<{
  synced: number;
  failed: number;
  skipped: boolean;
}> {
  // Check the persisted last-run timestamp so the throttle survives cold starts.
  const lastRunRes = await query<{ value_json: any }>(
    `SELECT value_json FROM system_settings WHERE key = $1`,
    [YOUTUBE_RESYNC_SETTING_KEY]
  );
  const lastRunIso = lastRunRes.rows[0]?.value_json?.value;
  const lastRunMs = lastRunIso ? Date.parse(String(lastRunIso)) : 0;
  if (!force && lastRunMs > 0 && Date.now() - lastRunMs < YOUTUBE_RESYNC_INTERVAL_MS) {
    return { synced: 0, failed: 0, skipped: true };
  }

  const channels = await query<{
    id: string;
    channel_id: string;
    oauth_token_encrypted: string | null;
  }>(
    `SELECT id, channel_id, oauth_token_encrypted
     FROM youtube_channels
     WHERE google_oauth_verified = TRUE
       AND channel_id IS NOT NULL
     ORDER BY id ASC`
  );

  // Prefer the API-key path (no OAuth token dependency). Fall back to the stored
  // OAuth refresh token when no API key is configured.
  const apiKeyConfigured = Boolean(process.env.YOUTUBE_API_KEY?.trim());

  let synced = 0;
  let failed = 0;

  for (const ch of channels.rows) {
    try {
      let stats;
      if (apiKeyConfigured) {
        stats = await fetchYouTubeChannelStatsByApiKey(ch.channel_id);
      } else if (ch.oauth_token_encrypted) {
        stats = await refreshYouTubeChannelStats({
          channelId: ch.channel_id,
          refreshTokenEncrypted: ch.oauth_token_encrypted,
        });
      } else {
        // No API key and no stored refresh token — cannot re-sync this channel.
        failed++;
        continue;
      }
      await query(
        `UPDATE youtube_channels
         SET subscribers_count = $2, videos_count = $3, last_synced_at = NOW()
         WHERE id = $1`,
        [ch.id, stats.subscribersCount, stats.videosCount]
      );
      synced++;
    } catch (err: any) {
      console.error(
        `[YouTube Resync] channel ${ch.channel_id} re-sync failed:`,
        err?.message || err
      );
      failed++;
    }
  }

  // Persist the run timestamp so the next invocation respects the 24h throttle.
  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ($1, $2::jsonb, 'Last successful YouTube channel statistics re-sync timestamp')
     ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_at = NOW()`,
    [YOUTUBE_RESYNC_SETTING_KEY, JSON.stringify({ value: new Date().toISOString() })]
  );

  if (synced > 0) {
    console.log(`[YouTube Resync] synced ${synced} channel(s), ${failed} failed.`);
  }
  return { synced, failed, skipped: false };
}

/**
 * Qualifies a pending Referral (1 successful referral = 1 value) ONLY when the referred user
 * has completed onboarding, verified payment, and verified Google OAuth channel ownership.
 */
export async function finalizeReferralIfEligible(referredUserId: string): Promise<boolean> {
  const refCfg = await getReferralConfig();
  if (!refCfg.enabled) return false;

  const pendingRes = await query<{
    id: string;
    referrer_user_id: string;
    status: string;
  }>(
    `SELECT r.id, r.referrer_user_id, r.status
     FROM referrals r
     JOIN profiles p ON p.user_id = r.referred_user_id
     JOIN creator_profiles cp ON cp.user_id = r.referred_user_id
     WHERE r.referred_user_id = $1
       AND r.status = 'PENDING'
       AND p.onboarding_completed = TRUE
       AND cp.membership_status IN ('ACTIVE', 'WAIVED')`,
    [referredUserId]
  );

  if (pendingRes.rows.length === 0) return false;
  const refRow = pendingRes.rows[0];
  if (refRow.referrer_user_id === referredUserId) return false;

  const awardVal = refCfg.valuePerReferral;
  const upd = await query<{ id: string }>(
    `UPDATE referrals
     SET status = 'SUCCESSFUL',
         value_awarded = $2,
         qualified_at = NOW()
     WHERE id = $1 AND status = 'PENDING'
     RETURNING id`,
    [refRow.id, awardVal]
  );

  if (upd.rows.length === 0) return false;

  await query(
    `UPDATE creator_profiles
     SET referral_value_earned = COALESCE(referral_value_earned, 0) + $2,
         updated_at = NOW()
     WHERE user_id = $1`,
    [refRow.referrer_user_id, awardVal]
  );

  const referredProf = await query<{ display_name: string }>(
    `SELECT display_name FROM profiles WHERE user_id = $1`,
    [referredUserId]
  );
  const referredName = referredProf.rows[0]?.display_name || 'A new creator';

  await query(
    `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
     VALUES ($1, 'REFERRAL_REWARD', $2, $3, 'growth')`,
    [
      refRow.referrer_user_id,
      `Successful Referral: +${awardVal} Value Earned!`,
      `${referredName} completed GEN V verification and joined a Pod using your referral phone number.`,
    ]
  );

  await logActivity(refRow.referrer_user_id, 'REFERRAL_QUALIFIED', {
    referredUserId,
    valueAwarded: awardVal,
  });

  return true;
}

/**
 * System-controlled Pod Allocation (40 members/Pod across 30 Pods = 30 Pod Leaders):
 * - Pod Leaders have a dedicated slot of 20 direct referrals into their own Pod.
 * - After a Pod Leader fills their 20 direct-referral slots, they can keep referring indefinitely
 *   (earning full Referral Value points on every referral), while referred creators beyond 20
 *   are automatically distributed to available Pods (< 40 capacity) by the system.
 */
export async function assignCreatorToOptimalPod(userId: string): Promise<string | null> {
  // Founders do not occupy regular 40-member creator Pod slots
  const founderCheck = await query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM user_roles ur JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = $1 AND r.slug = 'founder'`,
    [userId]
  );
  if ((founderCheck.rows[0]?.cnt ?? 0) > 0) return null;

  const existing = await query<{ pod_id: string }>(
    `SELECT pod_id FROM pod_members WHERE user_id = $1`,
    [userId]
  );
  if (existing.rows.length > 0) return existing.rows[0].pod_id;

  const rotCfg = await getPodRotationConfig();
  const maxCap = Math.min(MAX_POD_CAPACITY, rotCfg.maxPodCapacity || MAX_POD_CAPACITY);

  // 1. Check if creator was referred by a Pod Leader who still has direct-to-Pod referral slots (< 20)
  let overflowLeaderPodId: string | null = null;
  const refRes = await query<{ id: string; referrer_user_id: string }>(
    `SELECT id, referrer_user_id FROM referrals WHERE referred_user_id = $1 LIMIT 1`,
    [userId]
  );

  if (refRes.rows.length > 0) {
    const refRow = refRes.rows[0];
    const leaderPodRes = await query<{
      id: string;
      pod_number: number;
      name: string;
      capacity: number;
      is_active: boolean;
      member_count: number;
    }>(
      `SELECT
         p.id,
         p.pod_number,
         p.name,
         LEAST(40, p.capacity)::int AS capacity,
         p.is_active,
         COUNT(pm.id)::int AS member_count
       FROM pods p
       LEFT JOIN pod_members pm ON pm.pod_id = p.id
       WHERE p.leader_user_id = $1
          OR EXISTS (
            SELECT 1 FROM pod_members pm_lead
            WHERE pm_lead.pod_id = p.id
              AND pm_lead.user_id = $1
              AND pm_lead.role_in_pod = 'POD_LEADER'
          )
       GROUP BY p.id
       ORDER BY p.pod_number ASC
       LIMIT 1`,
      [refRow.referrer_user_id]
    );

    if (leaderPodRes.rows.length > 0) {
      const leaderPod = leaderPodRes.rows[0];
      const usedSlotsRes = await query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt
         FROM referrals
         WHERE referrer_user_id = $1
           AND placed_in_referrer_pod = TRUE`,
        [refRow.referrer_user_id]
      );
      const usedSlots = Number(usedSlotsRes.rows[0]?.cnt || 0);
      const podCapLimit = Math.min(MAX_POD_CAPACITY, leaderPod.capacity, maxCap);

      if (usedSlots < POD_LEADER_DIRECT_REFERRAL_SLOTS && leaderPod.member_count < podCapLimit) {
        if (!leaderPod.is_active) {
          await query(`UPDATE pods SET is_active = TRUE, capacity = 40 WHERE id = $1`, [
            leaderPod.id,
          ]);
        }

        await query(
          `INSERT INTO pod_members (pod_id, user_id, role_in_pod)
           VALUES ($1, $2, 'MEMBER')
           ON CONFLICT (user_id) DO NOTHING`,
          [leaderPod.id, userId]
        );

        await query(`UPDATE referrals SET placed_in_referrer_pod = TRUE WHERE id = $1`, [
          refRow.id,
        ]);

        await query(
          `INSERT INTO ranking (user_id, pod_id, consistency_score)
           VALUES ($1, $2, 50)
           ON CONFLICT (user_id) DO UPDATE SET pod_id = EXCLUDED.pod_id`,
          [userId, leaderPod.id]
        );

        await logActivity(userId, 'POD_ASSIGNED', {
          podId: leaderPod.id,
          podNumber: leaderPod.pod_number,
          podName: leaderPod.name,
          assignmentMode: 'POD_LEADER_REFERRAL_SLOT',
          podLeaderReferralSlot: usedSlots + 1,
        });
        return leaderPod.id;
      } else {
        // Pod Leader's 20 direct-referral slots are filled (or Pod is at 40/40):
        // Referrer still earns full Value points, and creator is distributed to another available Pod!
        overflowLeaderPodId = leaderPod.id;
      }
    }
  }

  // 2. Standard System Creator-Pod Distribution (< 40 members per Pod across the 30 Pods)
  let podsRes = await query<{
    id: string;
    pod_number: number;
    name: string;
    capacity: number;
    member_count: number;
  }>(
    `SELECT p.id, p.pod_number, p.name, LEAST(40, p.capacity)::int AS capacity, COUNT(pm.id)::int AS member_count
     FROM pods p
     LEFT JOIN pod_members pm ON pm.pod_id = p.id
     WHERE p.is_active = TRUE
       AND ($2::uuid IS NULL OR p.id <> $2::uuid)
     GROUP BY p.id
     HAVING COUNT(pm.id) < LEAST(40, p.capacity, $1)
     ORDER BY COUNT(pm.id) ASC, p.pod_number ASC
     LIMIT 1`,
    [maxCap, overflowLeaderPodId]
  );

  if (podsRes.rows.length === 0) {
    const nextStandby = await query<{ id: string }>(
      `UPDATE pods
       SET is_active = TRUE, capacity = 40
       WHERE id = (
         SELECT p2.id FROM pods p2
         LEFT JOIN pod_members pm2 ON pm2.pod_id = p2.id
         WHERE p2.is_active = FALSE
           AND ($1::uuid IS NULL OR p2.id <> $1::uuid)
         GROUP BY p2.id
         HAVING COUNT(pm2.id) < 40
         ORDER BY p2.pod_number ASC
         LIMIT 1
       )
       RETURNING id`,
      [overflowLeaderPodId]
    );
    if (nextStandby.rows.length > 0) {
      podsRes = await query(
        `SELECT p.id, p.pod_number, p.name, LEAST(40, p.capacity)::int AS capacity, COUNT(pm.id)::int AS member_count
         FROM pods p
         LEFT JOIN pod_members pm ON pm.pod_id = p.id
         WHERE p.id = $1
         GROUP BY p.id`,
        [nextStandby.rows[0].id]
      );
    }
  }

  // Fallback if all other 29 Pods are at 40/40 and only overflowLeaderPodId still has < 40 room
  if (podsRes.rows.length === 0 && overflowLeaderPodId) {
    podsRes = await query(
      `SELECT p.id, p.pod_number, p.name, LEAST(40, p.capacity)::int AS capacity, COUNT(pm.id)::int AS member_count
       FROM pods p
       LEFT JOIN pod_members pm ON pm.pod_id = p.id
       WHERE p.is_active = TRUE
       GROUP BY p.id
       HAVING COUNT(pm.id) < LEAST(40, p.capacity, $1)
       ORDER BY COUNT(pm.id) ASC, p.pod_number ASC
       LIMIT 1`,
      [maxCap]
    );
  }

  if (podsRes.rows.length === 0) return null;
  const chosenPod = podsRes.rows[0];

  await query(
    `INSERT INTO pod_members (pod_id, user_id, role_in_pod)
     VALUES ($1, $2, 'MEMBER')
     ON CONFLICT (user_id) DO NOTHING`,
    [chosenPod.id, userId]
  );

  await query(
    `INSERT INTO ranking (user_id, pod_id, consistency_score)
     VALUES ($1, $2, 50)
     ON CONFLICT (user_id) DO UPDATE SET pod_id = EXCLUDED.pod_id`,
    [userId, chosenPod.id]
  );

  await logActivity(userId, 'POD_ASSIGNED', {
    podId: chosenPod.id,
    podNumber: chosenPod.pod_number,
    podName: chosenPod.name,
    assignmentMode: overflowLeaderPodId ? 'SYSTEM_OVERFLOW_DISTRIBUTION' : 'SYSTEM_BALANCED',
  });
  return chosenPod.id;
}

/**
 * Rebalances any over-40 Pods and ensures every onboarded non-evicted creator is assigned to a Pod.
 */
export async function rebalanceAllPodsAndAssignUnassigned(): Promise<void> {
  await query(`UPDATE pods SET capacity = 40 WHERE capacity <> 40 OR capacity IS NULL`);

  // Move any overflow members (> 40 in any Pod, keeping POD_LEADER first)
  const overPods = await query<{ id: string }>(
    `SELECT p.id FROM pods p
     JOIN pod_members pm ON pm.pod_id = p.id
     GROUP BY p.id
     HAVING COUNT(pm.id) > 40`
  );

  for (const op of overPods.rows) {
    const overflowMembers = await query<{ user_id: string }>(
      `SELECT user_id FROM pod_members
       WHERE pod_id = $1
       ORDER BY CASE WHEN role_in_pod = 'POD_LEADER' THEN 0 ELSE 1 END ASC, joined_at ASC
       OFFSET 40`,
      [op.id]
    );
    for (const m of overflowMembers.rows) {
      await query(`DELETE FROM pod_members WHERE user_id = $1`, [m.user_id]);
      await assignCreatorToOptimalPod(m.user_id);
    }
  }

  // Assign any unassigned onboarded creators with APPROVED/ACTIVE membership (excluding Founders, Pending Verification, Rejected, and Evicted users)
  const unassigned = await query<{ user_id: string }>(
    `SELECT cp.user_id
     FROM creator_profiles cp
     JOIN profiles p ON p.user_id = cp.user_id
     LEFT JOIN pod_members pm ON pm.user_id = cp.user_id
     WHERE p.onboarding_completed = TRUE
       AND cp.membership_status IN ('ACTIVE', 'WAIVED')
       AND cp.member_status <> 'EVICTED'
       AND pm.id IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
         WHERE ur.user_id = cp.user_id AND r.slug = 'founder'
       )`
  );

  for (const row of unassigned.rows) {
    await assignCreatorToOptimalPod(row.user_id);
  }
}

/**
 * Automatic Quarterly Pod Rotation Engine (Part 5.2):
 * Executes every 90 days automatically (or via Founder executive trigger).
 * - Strictly respects <= 40 members per Pod (including Pod Leader) across 30 Pods
 * - Rotates creators into different Pods so members are not stuck in the same Pod
 * - Updates pod_members, ranking, Pod Leader rosters, notifies all rotated members, and logs rotation history.
 */
export async function runQuarterlyPodRotation(options: {
  triggeredBy?: 'AUTOMATION_SCHEDULE' | 'FOUNDER_EXECUTIVE';
  actorUserId?: string | null;
} = {}): Promise<{
  rotationId: string;
  membersRotated: number;
  podsUsed: number;
  nextScheduledAt: string;
}> {
  const rotCfg = await getPodRotationConfig();
  const maxCap = Math.min(MAX_POD_CAPACITY, rotCfg.maxPodCapacity || MAX_POD_CAPACITY);

  // Fetch all active Pods (and activate enough Pods if needed to hold everyone at <= 40/Pod)
  const eligibleMembersRes = await query<{
    user_id: string;
    current_pod_id: string | null;
    role_in_pod: string | null;
    primary_niche_id: number | null;
  }>(
    `SELECT
       cp.user_id,
       pm.pod_id AS current_pod_id,
       pm.role_in_pod,
       cp.primary_niche_id
     FROM creator_profiles cp
     JOIN profiles p ON p.user_id = cp.user_id
     LEFT JOIN pod_members pm ON pm.user_id = cp.user_id
     WHERE p.onboarding_completed = TRUE
       AND cp.member_status <> 'EVICTED'
       AND NOT EXISTS (
         SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
         WHERE ur.user_id = cp.user_id AND r.slug = 'founder'
       )
     ORDER BY cp.primary_niche_id NULLS LAST, cp.user_id ASC`
  );

  const totalMembers = eligibleMembersRes.rows.length;
  const minPodsNeeded = Math.max(4, Math.ceil(Math.max(1, totalMembers) / maxCap));

  await query(
    `UPDATE pods SET is_active = TRUE, capacity = 40 WHERE pod_number <= $1`,
    [Math.min(30, minPodsNeeded)]
  );

  const podsRes = await query<{
    id: string;
    pod_number: number;
    name: string;
    leader_user_id: string | null;
  }>(
    `SELECT id, pod_number, name, leader_user_id
     FROM pods
     WHERE is_active = TRUE
     ORDER BY pod_number ASC`
  );

  const activePods = podsRes.rows;
  if (activePods.length === 0) {
    throw new Error('No active Pods available for rotation.');
  }

  const cycleCountRes = await query<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM pod_rotations`);
  const nextCycleNum = (cycleCountRes.rows[0]?.cnt ?? 0) + 1;
  const nextScheduledIso = new Date(
    Date.now() + rotCfg.intervalDays * 24 * 3600 * 1000
  ).toISOString();

  const rotInsert = await query<{ id: string }>(
    `INSERT INTO pod_rotations (
       rotation_cycle_number, executed_at, next_scheduled_at, triggered_by, actor_user_id
     ) VALUES ($1, NOW(), $2::timestamptz, $3, $4)
     RETURNING id`,
    [
      nextCycleNum,
      nextScheduledIso,
      options.triggeredBy || 'AUTOMATION_SCHEDULE',
      options.actorUserId || null,
    ]
  );
  const rotationId = rotInsert.rows[0].id;

  // Anchor Pod Leaders to their led Pods first (occupies 1 slot in that Pod)
  const podCounts = new Map<string, number>();
  const leaderSet = new Set<string>();
  for (const p of activePods) {
    podCounts.set(p.id, 0);
    if (p.leader_user_id) {
      leaderSet.add(p.leader_user_id);
      podCounts.set(p.id, 1);
      await query(
        `INSERT INTO pod_members (pod_id, user_id, role_in_pod)
         VALUES ($1, $2, 'POD_LEADER')
         ON CONFLICT (user_id) DO UPDATE SET pod_id = EXCLUDED.pod_id, role_in_pod = 'POD_LEADER'`,
        [p.id, p.leader_user_id]
      );
    }
  }

  // Rotate all regular members deterministically with round-robin offset so each member moves to a NEW Pod (< maxCap)
  const regularMembers = eligibleMembersRes.rows.filter((m) => !leaderSet.has(m.user_id));
  let rotatedCount = 0;

  for (let idx = 0; idx < regularMembers.length; idx++) {
    const member = regularMembers[idx];
    // Pick active Pod with lowest current count that is NOT member.current_pod_id (whenever >1 Pod has room)
    const candidatePods = activePods.filter((p) => (podCounts.get(p.id) || 0) < maxCap);
    const differentPods = candidatePods.filter((p) => p.id !== member.current_pod_id);
    const pool = differentPods.length > 0 ? differentPods : candidatePods;

    if (pool.length === 0) break;

    // Offset by rotation cycle + index for cross-niche mixing while keeping balanced Pod sizes
    pool.sort((a, b) => {
      const diff = (podCounts.get(a.id) || 0) - (podCounts.get(b.id) || 0);
      if (diff !== 0) return diff;
      return ((a.pod_number + nextCycleNum + idx) % 31) - ((b.pod_number + nextCycleNum + idx) % 31);
    });

    const targetPod = pool[0];
    podCounts.set(targetPod.id, (podCounts.get(targetPod.id) || 0) + 1);

    await query(
      `INSERT INTO pod_members (pod_id, user_id, role_in_pod, joined_at)
       VALUES ($1, $2, 'MEMBER', NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         pod_id = EXCLUDED.pod_id,
         role_in_pod = 'MEMBER',
         joined_at = NOW()`,
      [targetPod.id, member.user_id]
    );

    await query(
      `INSERT INTO ranking (user_id, pod_id, consistency_score)
       VALUES ($1, $2, 50)
       ON CONFLICT (user_id) DO UPDATE SET pod_id = EXCLUDED.pod_id`,
      [member.user_id, targetPod.id]
    );

    await query(
      `INSERT INTO pod_rotation_history (rotation_id, user_id, previous_pod_id, new_pod_id)
       VALUES ($1, $2, $3, $4)`,
      [rotationId, member.user_id, member.current_pod_id, targetPod.id]
    );

    if (member.current_pod_id !== targetPod.id) {
      rotatedCount++;
      await query(
        `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
         VALUES ($1, 'POD_ROTATION', $2, $3, 'pod')`,
        [
          member.user_id,
          `Quarterly Pod Rotation: Welcome to Pod ${String(targetPod.pod_number).padStart(2, '0')}!`,
          `You have been rotated into ${targetPod.name} for the new 90-day creator cycle.`,
        ]
      );
    }
  }

  const podsUsed = Array.from(podCounts.values()).filter((c) => c > 0).length;
  const summary = {
    cycleNumber: nextCycleNum,
    maxPodCapacity: maxCap,
    membersRotated: rotatedCount,
    totalEligible: totalMembers,
    podsUsed,
  };

  await query(
    `UPDATE pod_rotations
     SET members_rotated_count = $2, pods_used_count = $3, summary_json = $4::jsonb
     WHERE id = $1`,
    [rotationId, rotatedCount, podsUsed, JSON.stringify(summary)]
  );

  await updatePodRotationConfig(
    {
      lastRotationAt: new Date().toISOString(),
      nextRotationDueAt: nextScheduledIso,
    },
    options.actorUserId || null
  );

  await recalculateLeaderboards();
  await logActivity(options.actorUserId || null, 'QUARTERLY_POD_ROTATION_COMPLETED', summary);

  return {
    rotationId,
    membersRotated: rotatedCount,
    podsUsed,
    nextScheduledAt: nextScheduledIso,
  };
}

/**
 * Generates up to 3 daily policy-compliant Creator Channel Discovery assignments.
 * Never coerces subscriptions or artificial engagement.
 */
export async function generateDailyAssignmentsForMember(
  subscriberUserId: string,
  cycleDate?: string
): Promise<number> {
  const cfg = await getSystemConfig();

  // Launch-hold: no assignments are generated while activities are frozen.
  if (cfg.activitiesFrozen) return 0;

  const todayStr = cycleDate || new Date().toISOString().slice(0, 10);

  const memberRes = await query<{
    user_id: string;
    member_status: string;
    membership_status: string;
    primary_niche_id: number | null;
    timezone: string;
    onboarding_completed: boolean;
  }>(
    `SELECT cp.user_id, cp.member_status, cp.membership_status, cp.primary_niche_id, p.timezone, p.onboarding_completed
     FROM creator_profiles cp
     JOIN profiles p ON p.user_id = cp.user_id
     WHERE cp.user_id = $1`,
    [subscriberUserId]
  );

  if (memberRes.rows.length === 0) return 0;
  const member = memberRes.rows[0];
  if (!member.onboarding_completed) return 0;
  if (!['ACTIVE', 'WAIVED'].includes(member.membership_status)) return 0;
  if (member.member_status === 'SUSPENDED' || member.member_status === 'EVICTED') return 0;

  // Monthly Randomized Daily Assignment System: the creator's schedule sets the
  // EXPECTED subscriber count for today. On an off-day the target is 0 → no
  // assignments are generated. This only sets expected counts — actual progress
  // still increases exclusively through verified acquisitions.
  const dayTarget = await getDaySubscriberTarget(subscriberUserId, todayStr);
  const dailyTarget = dayTarget === null ? cfg.dailyAssignmentsCount : dayTarget;
  if (dailyTarget === 0) return 0;

  const existingRes = await query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM assignments
     WHERE subscriber_user_id = $1 AND cycle_date = $2::date AND status <> 'CANCELLED'`,
    [subscriberUserId, todayStr]
  );
  const existingCount = existingRes.rows[0]?.cnt || 0;
  const needed = Math.max(0, dailyTarget - existingCount);
  if (needed === 0) return 0;

  const rootPrimaryId = await getRootPrimaryAccountId(subscriberUserId);

  const candidatesRes = await query<{
    user_id: string;
    channel_id: string;
    primary_niche_id: number | null;
    inbound_today: number;
  }>(
    `SELECT
       cp.user_id,
       yc.id AS channel_id,
       cp.primary_niche_id,
       (SELECT COUNT(*)::int FROM assignments a2
        WHERE a2.target_user_id = cp.user_id AND a2.cycle_date = $2::date) AS inbound_today
     FROM creator_profiles cp
     JOIN youtube_channels yc ON yc.user_id = cp.user_id
     JOIN users u ON u.id = cp.user_id
     WHERE cp.user_id <> $1
       AND cp.member_status = 'ACTIVE'
       AND cp.membership_status IN ('ACTIVE', 'WAIVED')
       AND yc.google_oauth_verified = TRUE
       -- Pairing restriction: never pair with an account under the same primary account.
       AND COALESCE(u.primary_account_id, u.id) <> $6::uuid
       AND NOT EXISTS (
         SELECT 1 FROM assignments prev
         WHERE prev.subscriber_user_id = $1
           AND prev.target_user_id = cp.user_id
           AND prev.status <> 'CANCELLED'
           AND prev.cycle_date >= ($2::date - ($3::int || ' days')::interval)
       )
     ORDER BY
       CASE WHEN cp.primary_niche_id = $4 THEN 0 ELSE 1 END ASC,
       inbound_today ASC,
       RANDOM()
     LIMIT $5`,
    [subscriberUserId, todayStr, cfg.cooldownDays, member.primary_niche_id, needed, rootPrimaryId]
  );

  const deadlineUtc = computeEndOfDayForTimezone(todayStr, member.timezone);
  let created = 0;

  for (let i = 0; i < candidatesRes.rows.length; i++) {
    const target = candidatesRes.rows[i];
    const slotNumber = existingCount + i + 1;
    const matchReason =
      member.primary_niche_id && target.primary_niche_id === member.primary_niche_id
        ? 'NICHE_ADJACENT'
        : i % 2 === 0
          ? 'POD_CROSS_POLLINATION'
          : 'FAIR_ROTATION';

    await query(
      `INSERT INTO assignments (
         cycle_date, slot_number, subscriber_user_id, target_user_id, target_channel_id,
         match_reason, status, deadline_utc
       ) VALUES ($1::date, $2, $3, $4, $5, $6, 'PENDING', $7::timestamptz)`,
      [
        todayStr,
        slotNumber,
        subscriberUserId,
        target.user_id,
        target.channel_id,
        matchReason,
        deadlineUtc,
      ]
    );
    created++;
  }

  if (created > 0) {
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'DAILY_ASSIGNMENTS', $2, $3, 'actions')`,
      [
        subscriberUserId,
        `${created} Daily Creator Discovery Check-Ins Ready`,
        `Explore today's assigned peer channels and record your creator study notes before 11:59 PM (${member.timezone}).`,
      ]
    );
  }

  return created;
}

/**
 * Weekly Video Review Scheduler (Part 6.2):
 * Assigns exactly 2 system-selected video reviews per week:
 *   - Day 1 of week: First video review (review_slot = 1, scheduled_day_of_week = 1)
 *   - Days 2 & 3: None
 *   - Day 4 of week: Second video review (review_slot = 2, scheduled_day_of_week = 4)
 *   - Days 5, 6 & 7: None
 * Fairly rotates across active creators using review history so no creator is skipped or repeated unfairly.
 */
export async function ensureWeeklyVideoReviewsForMember(reviewerUserId: string): Promise<{
  weekStart: string;
  currentDayOfWeek: number; // 1 (Mon) .. 7 (Sun)
  reviews: any[];
}> {
  // Launch-hold: no weekly reviews generated while activities are frozen.
  if (await isActivitiesFrozen()) {
    return { weekStart: '', currentDayOfWeek: 1, reviews: [] };
  }

  const wkRes = await query<{ wk: string; iso_dow: number }>(
    `SELECT
       date_trunc('week', CURRENT_DATE)::date::text AS wk,
       EXTRACT(ISODOW FROM CURRENT_DATE)::int AS iso_dow`
  );
  const weekStart = wkRes.rows[0].wk;
  const currentDayOfWeek = Number(wkRes.rows[0].iso_dow || 1); // 1..7

  const profCheck = await query<{ onboarding_completed: boolean; member_status: string }>(
    `SELECT p.onboarding_completed, cp.member_status
     FROM profiles p
     JOIN creator_profiles cp ON cp.user_id = p.user_id
     WHERE p.user_id = $1`,
    [reviewerUserId]
  );

  if (
    profCheck.rows.length > 0 &&
    profCheck.rows[0].onboarding_completed &&
    !['SUSPENDED', 'EVICTED'].includes(profCheck.rows[0].member_status)
  ) {
    const existingSlotsRes = await query<{ review_slot: number; target_user_id: string }>(
      `SELECT review_slot, target_user_id
       FROM weekly_video_reviews
       WHERE reviewer_user_id = $1 AND week_start = $2::date`,
      [reviewerUserId, weekStart]
    );
    const existingSlots = new Set(existingSlotsRes.rows.map((r) => Number(r.review_slot)));
    const usedTargets = new Set(existingSlotsRes.rows.map((r) => r.target_user_id));

    // Monthly Randomized Daily Assignment System: video-watching days are derived
    // directly from the creator's subscriber assignment calendar — the 2 lowest
    // subscriber-target active days of the complete week. The off-day is never
    // selected. Falls back to the legacy fixed days (1 & 4) for boundary/partial
    // weeks or when no schedule exists yet, preserving existing behaviour.
    const scheduleVideoDays = await getWeekVideoDays(reviewerUserId, weekStart);
    const slotSpecs = scheduleVideoDays
      ? [
          { slot: 1, day: scheduleVideoDays[0]?.day_of_week ?? 1 },
          { slot: 2, day: scheduleVideoDays[1]?.day_of_week ?? 4 },
        ]
      : [
          { slot: 1, day: 1 },
          { slot: 2, day: 4 },
        ];

    for (const slotSpec of slotSpecs) {
      if (existingSlots.has(slotSpec.slot)) continue;

      const candRes = await query<{
        user_id: string;
        channel_id: string;
        latest_video_id: string | null;
      }>(
        `SELECT
           cp.user_id,
           yc.id AS channel_id,
           (SELECT vl.id FROM video_logs vl WHERE vl.user_id = cp.user_id ORDER BY vl.published_at DESC, vl.created_at DESC LIMIT 1) AS latest_video_id,
           (SELECT COUNT(*)::int FROM weekly_video_reviews w2 WHERE w2.target_user_id = cp.user_id AND w2.week_start = $2::date) AS inbound_week_reviews
         FROM creator_profiles cp
         JOIN profiles p ON p.user_id = cp.user_id
         JOIN youtube_channels yc ON yc.user_id = cp.user_id
         WHERE cp.user_id <> $1
           AND p.onboarding_completed = TRUE
           AND cp.member_status = 'ACTIVE'
           AND NOT EXISTS (
             SELECT 1 FROM weekly_video_reviews prev
             WHERE prev.reviewer_user_id = $1
               AND prev.target_user_id = cp.user_id
               AND prev.week_start >= ($2::date - INTERVAL '28 days')
           )
         ORDER BY inbound_week_reviews ASC, RANDOM()
         LIMIT 5`,
        [reviewerUserId, weekStart]
      );

      const chosen = candRes.rows.find((c) => !usedTargets.has(c.user_id)) || candRes.rows[0];
      if (chosen) {
        usedTargets.add(chosen.user_id);
        await query(
          `INSERT INTO weekly_video_reviews (
             week_start, review_slot, scheduled_day_of_week, reviewer_user_id,
             target_user_id, target_channel_id, target_video_id, status
           ) VALUES ($1::date, $2, $3, $4, $5, $6, $7, 'PENDING')
           ON CONFLICT (reviewer_user_id, week_start, review_slot) DO NOTHING`,
          [
            weekStart,
            slotSpec.slot,
            slotSpec.day,
            reviewerUserId,
            chosen.user_id,
            chosen.channel_id,
            chosen.latest_video_id || null,
          ]
        );
      }
    }
  }

  const listRes = await query<any>(
    `SELECT
       w.id,
       w.week_start::text,
       w.review_slot,
       w.scheduled_day_of_week,
       w.status,
       w.watched_video_title,
       w.constructive_feedback,
       w.key_takeaway,
       w.completed_at,
       tp.display_name AS target_display_name,
       yc.channel_name AS target_channel_name,
       yc.channel_handle AS target_channel_handle,
       yc.channel_url AS target_channel_url,
       n.name AS target_niche,
       vl.video_title AS suggested_video_title,
       vl.video_url AS suggested_video_url
     FROM weekly_video_reviews w
     JOIN profiles tp ON tp.user_id = w.target_user_id
     LEFT JOIN creator_profiles tcp ON tcp.user_id = w.target_user_id
     LEFT JOIN niches n ON n.id = tcp.primary_niche_id
     LEFT JOIN youtube_channels yc ON yc.id = w.target_channel_id
     LEFT JOIN video_logs vl ON vl.id = w.target_video_id
     WHERE w.reviewer_user_id = $1 AND w.week_start = $2::date
     ORDER BY w.review_slot ASC`,
    [reviewerUserId, weekStart]
  );

  return {
    weekStart,
    currentDayOfWeek,
    reviews: listRes.rows,
  };
}

/**
 * Ensures a creator has a monthly randomized schedule for the current cycle.
 * Generates one only if none exists (never regenerates within a cycle). Safe to
 * call repeatedly — idempotent. Only eligible, onboarded, non-suspended creators
 * receive a schedule.
 */
export async function ensureMonthlyScheduleForMember(userId: string): Promise<void> {
  const profCheck = await query<{ onboarding_completed: boolean; member_status: string; membership_status: string }>(
    `SELECT p.onboarding_completed, cp.member_status, cp.membership_status
     FROM profiles p
     JOIN creator_profiles cp ON cp.user_id = p.user_id
     WHERE p.user_id = $1`,
    [userId]
  );
  if (profCheck.rows.length === 0) return;
  const m = profCheck.rows[0];
  if (!m.onboarding_completed) return;
  if (!['ACTIVE', 'WAIVED'].includes(m.membership_status)) return;
  if (['SUSPENDED', 'EVICTED'].includes(m.member_status)) return;

  await ensureMonthlySchedule(userId);
}

export async function runDailyAssignmentCycleForAll(cycleDate?: string): Promise<{
  membersProcessed: number;
  assignmentsCreated: number;
}> {
  // Launch-hold: skip the entire cycle while activities are frozen.
  if (await isActivitiesFrozen()) {
    return { membersProcessed: 0, assignmentsCreated: 0 };
  }

  const eligible = await query<{ user_id: string }>(
    `SELECT cp.user_id
     FROM creator_profiles cp
     JOIN profiles p ON p.user_id = cp.user_id
     WHERE p.onboarding_completed = TRUE
       AND cp.member_status IN ('ACTIVE', 'WARNING', 'PAUSED')`
  );

  let totalCreated = 0;
  for (const row of eligible.rows) {
    // Ensure the monthly schedule exists before generating daily assignments so
    // the randomized daily target is available. Idempotent — never regenerates.
    await ensureMonthlyScheduleForMember(row.user_id);
    totalCreated += await generateDailyAssignmentsForMember(row.user_id, cycleDate);
    await ensureWeeklyVideoReviewsForMember(row.user_id);
  }
  return { membersProcessed: eligible.rows.length, assignmentsCreated: totalCreated };
}

/**
 * Policy-Compliant Daily Discovery Check-In Finalizer (Part 6.3):
 * Records creator participation & accountability completion WITHOUT artificially inflating
 * YouTube subscriber counts or rewarding sub-for-sub exchanges.
 */
export async function finalizeVerifiedAssignment(
  assignmentId: string,
  reviewerUserId?: string
): Promise<void> {
  const aRes = await query<{
    id: string;
    subscriber_user_id: string;
    target_user_id: string;
    status: string;
    cycle_date: string;
  }>(
    `SELECT id, subscriber_user_id, target_user_id, status, cycle_date::text FROM assignments WHERE id = $1`,
    [assignmentId]
  );
  if (aRes.rows.length === 0) return;
  const assignment = aRes.rows[0];
  if (assignment.status === 'VERIFIED') return;

  await query(
    `UPDATE assignments SET status = 'VERIFIED', completed_at = COALESCE(completed_at, NOW()) WHERE id = $1`,
    [assignmentId]
  );

  // Record a verified GEN V-attributed subscriber acquisition for the TARGET creator.
  // This is the only mechanism that advances the GEN V progress bar. It does NOT
  // inflate the YouTube channel subscriber count — that reflects the real API count
  // and is synced separately. Existing/external/organic subs never contribute here.
  await recordGenVAcquiredSubscribers(assignment.target_user_id, 1);

  const subProf = await query<{ member_status: string }>(
    `SELECT member_status FROM creator_profiles WHERE user_id = $1`,
    [assignment.subscriber_user_id]
  );
  const priorStatus = subProf.rows[0]?.member_status ?? 'ACTIVE';

  const weekStartRes = await query<{ wk: string }>(
    `SELECT date_trunc('week', CURRENT_DATE)::date::text AS wk`
  );
  const weekStart = weekStartRes.rows[0].wk;

  await query(
    `INSERT INTO commitments (user_id, week_start, daily_actions_target, daily_actions_completed, completion_pct, status)
     VALUES ($1, $2::date, 21, 1, 4.76, 'ON_TRACK')
     ON CONFLICT (user_id, week_start) DO UPDATE SET
       daily_actions_completed = LEAST(21, commitments.daily_actions_completed + 1),
       completion_pct = LEAST(100, ROUND(((commitments.daily_actions_completed + 1)::numeric / commitments.daily_actions_target) * 100, 2)),
       status = CASE WHEN commitments.daily_actions_completed + 1 >= commitments.daily_actions_target THEN 'COMPLETED' ELSE 'ON_TRACK' END`,
    [assignment.subscriber_user_id, weekStart]
  );

  // Auto-Recovery Check: If WARNING or PAUSED and all pending daily check-ins are cleared, restore to ACTIVE
  if (priorStatus === 'WARNING' || priorStatus === 'PAUSED') {
    const overdueRes = await query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM assignments
       WHERE subscriber_user_id = $1 AND status IN ('PENDING', 'FAILED', 'EXPIRED')`,
      [assignment.subscriber_user_id]
    );
    if ((overdueRes.rows[0]?.cnt ?? 0) === 0) {
      await query(
        `UPDATE creator_profiles
         SET member_status = 'ACTIVE', warning_started_at = NULL, paused_at = NULL, pause_reason = NULL, updated_at = NOW()
         WHERE user_id = $1`,
        [assignment.subscriber_user_id]
      );
      await query(
        `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by, actor_user_id)
         VALUES ($1, $2, 'ACTIVE', 'Completed required daily check-in recovery tasks', 'AUTO_RECOVERY', $3)`,
        [assignment.subscriber_user_id, priorStatus, reviewerUserId || assignment.subscriber_user_id]
      );
      await query(
        `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
         VALUES ($1, 'ACCOUNT_STATUS', 'Account Restored to ACTIVE!', 'You completed your pending creator check-ins and returned to Active standing.', 'dashboard')`,
        [assignment.subscriber_user_id]
      );
    }
  }

  await logActivity(assignment.subscriber_user_id, 'DAILY_DISCOVERY_COMPLETED', {
    assignmentId,
    reviewerUserId: reviewerUserId || null,
  });
}

export async function runAccountabilityStatusEngine(): Promise<{
  warningsIssued: number;
  pausedIssued: number;
  suspendedIssued: number;
}> {
  const cfg = await getSystemConfig();
  let warningsIssued = 0;
  let pausedIssued = 0;
  let suspendedIssued = 0;

  // Expire overdue subscriptions
  await query(
    `UPDATE subscription_payments
     SET status = 'EXPIRED'
     WHERE status IN ('SUCCESSFUL', 'PAID') AND billing_period_end < CURRENT_DATE`
  );
  await query(
    `UPDATE creator_profiles
     SET membership_status = 'EXPIRED', updated_at = NOW()
     WHERE membership_status = 'ACTIVE'
       AND subscription_expires_at IS NOT NULL
       AND subscription_expires_at < NOW()`
  );

  await query(
    `UPDATE assignments SET status = 'EXPIRED'
     WHERE status = 'PENDING' AND deadline_utc < NOW()`
  );

  const toWarn = await query<{ user_id: string }>(
    `SELECT DISTINCT cp.user_id
     FROM creator_profiles cp
     JOIN assignments a ON a.subscriber_user_id = cp.user_id
     WHERE cp.member_status = 'ACTIVE'
       AND a.status IN ('EXPIRED', 'FAILED')
       AND a.deadline_utc < (NOW() - ($1::int || ' hours')::interval)
       AND NOT EXISTS (
         SELECT 1 FROM leave_requests lr
         WHERE lr.user_id = cp.user_id AND lr.status = 'APPROVED'
           AND CURRENT_DATE BETWEEN lr.start_date AND lr.end_date
       )`,
    [cfg.warningHours]
  );

  for (const row of toWarn.rows) {
    await query(
      `UPDATE creator_profiles
       SET member_status = 'WARNING',
           warning_started_at = NOW(),
           warnings_90d_count = warnings_90d_count + 1,
           updated_at = NOW()
       WHERE user_id = $1`,
      [row.user_id]
    );
    await query(
      `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by)
       VALUES ($1, 'ACTIVE', 'WARNING', 'Missed daily accountability check-in after 24 hours', 'AUTOMATION_ENGINE')`,
      [row.user_id]
    );
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'ACCOUNT_STATUS', 'Warning: Overdue Daily Actions', 'Complete your pending daily actions to avoid an account pause at 48 hours.', 'actions')`,
      [row.user_id]
    );
    warningsIssued++;
  }

  const toPause = await query<{ user_id: string; display_name: string }>(
    `SELECT cp.user_id, p.display_name
     FROM creator_profiles cp
     JOIN profiles p ON p.user_id = cp.user_id
     WHERE cp.member_status = 'WARNING'
       AND cp.warning_started_at IS NOT NULL
       AND cp.warning_started_at < (NOW() - ($1::int || ' hours')::interval)`,
    [cfg.pauseHours - cfg.warningHours]
  );

  for (const row of toPause.rows) {
    await query(
      `UPDATE creator_profiles
       SET member_status = 'PAUSED',
           paused_at = NOW(),
           pause_reason = 'No required daily actions completed for 48 hours. Complete pending tasks to return to ACTIVE.',
           updated_at = NOW()
       WHERE user_id = $1`,
      [row.user_id]
    );
    await query(
      `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by)
       VALUES ($1, 'WARNING', 'PAUSED', '48 hours without completing required daily actions', 'AUTOMATION_ENGINE')`,
      [row.user_id]
    );

    const podLeaderRes = await query<{ leader_user_id: string; pod_name: string }>(
      `SELECT p.leader_user_id, p.name AS pod_name
       FROM pod_members pm
       JOIN pods p ON p.id = pm.pod_id
       WHERE pm.user_id = $1 AND p.leader_user_id IS NOT NULL`,
      [row.user_id]
    );
    if (podLeaderRes.rows[0]?.leader_user_id) {
      await query(
        `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
         VALUES ($1, 'POD_ALERT', $2, $3, 'pod-leader')`,
        [
          podLeaderRes.rows[0].leader_user_id,
          `Pod Member Paused: ${row.display_name}`,
          `${row.display_name} in ${podLeaderRes.rows[0].pod_name} has been paused after 48h of missed tasks. Please reach out via WhatsApp.`,
        ]
      );
    }
    pausedIssued++;
  }

  const toSuspend = await query<{ user_id: string }>(
    `SELECT user_id FROM creator_profiles
     WHERE member_status = 'PAUSED'
       AND warning_started_at IS NOT NULL
       AND warning_started_at < (NOW() - ($1::int || ' days')::interval)`,
    [cfg.suspendDays]
  );

  for (const row of toSuspend.rows) {
    await query(
      `UPDATE creator_profiles SET member_status = 'SUSPENDED', updated_at = NOW() WHERE user_id = $1`,
      [row.user_id]
    );
    await query(
      `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by)
       VALUES ($1, 'PAUSED', 'SUSPENDED', 'Unresolved after 4 days from Warning start; escalated to Admin review', 'AUTOMATION_ENGINE')`,
      [row.user_id]
    );
    suspendedIssued++;
  }

  return { warningsIssued, pausedIssued, suspendedIssued };
}

/**
 * Policy-Compliant Leaderboard Calculation (Part 6.3 & Part 7.1):
 * Ranks creators by legitimate accountability habits:
 * - Weekly check-in completion rate
 * - Constructive Weekly Video Reviews completed
 * - Original YouTube videos published (30d)
 * - Clean compliance standing
 * Zero points for coordinated subscriptions, views, or engagement exchanges.
 */
export async function recalculateLeaderboards(): Promise<void> {
  const members = await query<{
    user_id: string;
    pod_id: string | null;
    warnings_90d_count: number;
    completion_rate_pct: number;
    videos_published_30d: number;
    reviews_completed_30d: number;
  }>(
    `SELECT
       cp.user_id,
       pm.pod_id,
       cp.warnings_90d_count,
       COALESCE(cm.completion_pct, COALESCE(an.completion_rate_pct, 80))::float AS completion_rate_pct,
       COALESCE(an.videos_published_30d, 0)::int AS videos_published_30d,
       (SELECT COUNT(*)::int FROM weekly_video_reviews w
        WHERE w.reviewer_user_id = cp.user_id AND w.status = 'COMPLETED'
          AND w.created_at >= NOW() - INTERVAL '30 days') AS reviews_completed_30d
     FROM creator_profiles cp
     LEFT JOIN pod_members pm ON pm.user_id = cp.user_id
     LEFT JOIN analytics an ON an.user_id = cp.user_id
     LEFT JOIN commitments cm ON cm.user_id = cp.user_id AND cm.week_start = date_trunc('week', CURRENT_DATE)::date
     WHERE cp.member_status <> 'EVICTED'`
  );

  const scored = members.rows.map((m) => {
    const checkInPoints = (Math.min(100, Math.max(0, m.completion_rate_pct)) / 100) * 55;
    const reviewPoints = Math.min(30, m.reviews_completed_30d * 5);
    const uploadPoints = Math.min(40, m.videos_published_30d * 6);
    const cleanBonus = m.warnings_90d_count === 0 ? 15 : Math.max(0, 10 - m.warnings_90d_count * 3);
    const score = Number((checkInPoints + reviewPoints + uploadPoints + cleanBonus).toFixed(2));
    return { ...m, score };
  });

  scored.sort((a, b) => b.score - a.score);

  const podCounters = new Map<string, number>();
  for (let idx = 0; idx < scored.length; idx++) {
    const item = scored[idx];
    const commPos = idx + 1;
    let podPos = 1;
    if (item.pod_id) {
      podPos = (podCounters.get(item.pod_id) || 0) + 1;
      podCounters.set(item.pod_id, podPos);
    }

    await query(
      `INSERT INTO ranking (user_id, pod_id, consistency_score, community_rank_pos, pod_rank_pos, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         pod_id = EXCLUDED.pod_id,
         consistency_score = EXCLUDED.consistency_score,
         community_rank_pos = EXCLUDED.community_rank_pos,
         pod_rank_pos = EXCLUDED.pod_rank_pos,
         updated_at = NOW()`,
      [item.user_id, item.pod_id, item.score, commPos, podPos]
    );
  }
}

export async function checkQuarterlyPodAudits(): Promise<number> {
  const duePods = await query<{
    id: string;
    pod_number: number;
    name: string;
    leader_user_id: string | null;
  }>(
    `SELECT id, pod_number, name, leader_user_id
     FROM pods
     WHERE is_active = TRUE
       AND leader_user_id IS NOT NULL
       AND COALESCE(next_policy_audit_due_at, COALESCE(last_policy_audit_at, created_at) + INTERVAL '90 days') <= NOW()`
  );

  let alerted = 0;
  for (const pod of duePods.rows) {
    if (!pod.leader_user_id) continue;
    const recentAlert = await query<{ id: string }>(
      `SELECT id FROM notifications
       WHERE user_id = $1
         AND notif_type = 'POD_ALERT'
         AND title LIKE 'Quarterly Pod Channel Policy Audit Due%'
         AND created_at >= NOW() - INTERVAL '7 days'
       LIMIT 1`,
      [pod.leader_user_id]
    );
    if (recentAlert.rows.length === 0) {
      await query(
        `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
         VALUES ($1, 'POD_ALERT', $2, $3, 'pod-leader')`,
        [
          pod.leader_user_id,
          `Quarterly Pod Channel Policy Audit Due — ${pod.name}`,
          `Your 90-day Quarterly Pod Channel Policy Audit for ${pod.name} is due. Submit your review in Pod Leader Studio.`,
        ]
      );
      await logActivity(pod.leader_user_id, 'QUARTERLY_AUDIT_DUE_ALERT', {
        podId: pod.id,
        podNumber: pod.pod_number,
        podName: pod.name,
      });
      alerted++;
    }
  }
  return alerted;
}

let lastAutoTickMemoryMs = 0;
let autoTickInFlight: Promise<void> | null = null;

export async function ensureAutonomousEngineTick(force = false): Promise<{
  skipped: boolean;
  reason?: string;
  assignmentsCreated?: number;
  statusChanges?: { warningsIssued: number; pausedIssued: number; suspendedIssued: number };
}> {
  const nowMs = Date.now();
  if (!force && nowMs - lastAutoTickMemoryMs < 60_000) {
    return { skipped: true, reason: 'throttled_60s' };
  }
  if (autoTickInFlight && !force) {
    await autoTickInFlight;
    return { skipped: true, reason: 'in_flight' };
  }

  let resultSummary: any = { skipped: false };
  const runner = (async () => {
    try {
      lastAutoTickMemoryMs = nowMs;
      const ctrl = await getAutomationControllerState();
      if (!ctrl.enabled || ctrl.pausedByAdmin) {
        resultSummary = {
          skipped: true,
          reason: ctrl.pausedByAdmin ? 'paused_by_supervisor' : 'disabled',
        };
        return;
      }

      // Launch-hold: freeze all activity generation while activities are frozen.
      if (await isActivitiesFrozen()) {
        resultSummary = { skipped: true, reason: 'activities_frozen' };
        return;
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      const lastBeatMs = Date.parse(ctrl.lastHeartbeatAt || '') || 0;
      const isNewDay = ctrl.lastAutoCycleDate !== todayIso;
      const isHeartbeatDue = force || isNewDay || nowMs - lastBeatMs >= 15 * 60 * 1000;

      // Ensure no onboarded creator is left Unassigned and no Pod exceeds 40 members
      if (isHeartbeatDue) {
        await rebalanceAllPodsAndAssignUnassigned();
      }

      // Automatic Quarterly Pod Rotation Check (every 90 days)
      if (ctrl.quarterlyPodRotationEnabled !== false && isHeartbeatDue) {
        const rotCfg = await getPodRotationConfig();
        const dueMs = Date.parse(rotCfg.nextRotationDueAt || '');
        if (rotCfg.autoRotationEnabled && dueMs > 0 && nowMs >= dueMs) {
          await runQuarterlyPodRotation({ triggeredBy: 'AUTOMATION_SCHEDULE' });
        }
      }

      let unservedActiveCount = 0;
      if (ctrl.dailyDistributionEnabled) {
        const unservedRes = await query<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt
           FROM creator_profiles cp
           JOIN profiles p ON p.user_id = cp.user_id
           WHERE cp.member_status IN ('ACTIVE', 'WARNING')
             AND p.onboarding_completed = TRUE
             AND NOT EXISTS (
               SELECT 1 FROM assignments a
               WHERE a.subscriber_user_id = cp.user_id AND a.cycle_date = CURRENT_DATE
             )`
        );
        unservedActiveCount = Number(unservedRes.rows[0]?.cnt || 0);
      }

      if (!isHeartbeatDue && unservedActiveCount === 0) {
        resultSummary = { skipped: true, reason: 'up_to_date' };
        return;
      }

      let assignmentsCreated = 0;
      if (ctrl.dailyDistributionEnabled && (isNewDay || force || unservedActiveCount > 0)) {
        const dist = await runDailyAssignmentCycleForAll();
        assignmentsCreated = dist.assignmentsCreated;
        if (assignmentsCreated > 0 || isNewDay || force) {
          await logActivity(null, 'AUTOMATION_DAILY_CYCLE', {
            mode: force ? 'SUPERVISOR_SYNC' : 'AUTONOMOUS_SCHEDULE',
            cycleDate: todayIso,
            membersProcessed: dist.membersProcessed,
            assignmentsCreated: dist.assignmentsCreated,
          });
        }
      }

      let statusChanges = { warningsIssued: 0, pausedIssued: 0, suspendedIssued: 0 };
      if (ctrl.accountabilityEnforcementEnabled && isHeartbeatDue) {
        statusChanges = await runAccountabilityStatusEngine();
        if (
          statusChanges.warningsIssued > 0 ||
          statusChanges.pausedIssued > 0 ||
          statusChanges.suspendedIssued > 0 ||
          force
        ) {
          await logActivity(null, 'AUTOMATION_STATUS_CHECK', {
            mode: force ? 'SUPERVISOR_SYNC' : 'AUTONOMOUS_SCHEDULE',
            ...statusChanges,
          });
        }
      }

      if (ctrl.quarterlyAuditAlertsEnabled && isHeartbeatDue) {
        await checkQuarterlyPodAudits();
      }

      if (ctrl.leaderboardSyncEnabled && isHeartbeatDue) {
        await recalculateLeaderboards();
      }

      await updateAutomationControllerState({
        lastAutoCycleDate: todayIso,
        lastHeartbeatAt: new Date().toISOString(),
      });

      resultSummary = {
        skipped: false,
        assignmentsCreated,
        statusChanges,
      };
    } catch (err) {
      console.error('[GEN V Autonomous Engine Warning]:', err);
    } finally {
      autoTickInFlight = null;
    }
  })();

  autoTickInFlight = runner;
  await runner;
  return resultSummary;
}
