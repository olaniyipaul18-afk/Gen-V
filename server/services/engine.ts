import { query } from '../db/client.js';

export type RankName = 'Seed' | 'Spark' | 'Riser' | 'Builder' | 'Trailblazer' | 'Icon';

export const MILESTONE_TIERS: Array<{ threshold: 100 | 250 | 500 | 750 | 1000; rank: RankName }> = [
  { threshold: 100, rank: 'Spark' },
  { threshold: 250, rank: 'Riser' },
  { threshold: 500, rank: 'Builder' },
  { threshold: 750, rank: 'Trailblazer' },
  { threshold: 1000, rank: 'Icon' },
];

export function computeRankFromSubscribers(subscribers: number): RankName {
  if (subscribers >= 1000) return 'Icon';
  if (subscribers >= 750) return 'Trailblazer';
  if (subscribers >= 500) return 'Builder';
  if (subscribers >= 250) return 'Riser';
  if (subscribers >= 100) return 'Spark';
  return 'Seed';
}

export async function getSystemConfig() {
  const res = await query<{ key: string; value_json: any }>('SELECT key, value_json FROM system_settings');
  const map: Record<string, any> = {};
  for (const r of res.rows) {
    map[r.key] = r.value_json;
  }
  return {
    dailyAssignmentsCount: Number(map.daily_assignments_count?.value ?? 3),
    cooldownDays: Number(map.cooldown_days?.value ?? 30),
    creditFloor: Number(map.credit_floor?.value ?? -6),
    warningHours: Number(map.warning_hours?.value ?? 24),
    pauseHours: Number(map.pause_hours?.value ?? 48),
    suspendDays: Number(map.suspend_days?.value ?? 4),
    podCapacity: Number(map.pod_capacity?.value ?? 40),
    totalPodsTarget: Number(map.total_pods_target?.value ?? 30),
    tribeTargetMembers: Number(map.tribe_target_members?.value ?? 1000),
    tribeEnrolledCap: Number(map.tribe_enrolled_cap?.value ?? 1200),
    monthlyFeeNgn: Number(map.monthly_fee_ngn?.value ?? 1000),
    cycleDays: Number(map.cycle_days?.value ?? 360),
    auditIntervalDays: Number(map.audit_interval_days?.value ?? 90),
  };
}

export interface AutomationControllerState {
  enabled: boolean;
  pausedByAdmin: boolean;
  overrideReason: string;
  dailyDistributionEnabled: boolean;
  accountabilityEnforcementEnabled: boolean;
  leaderboardSyncEnabled: boolean;
  quarterlyAuditAlertsEnabled: boolean;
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

/**
 * Computes end-of-day (23:59:59) UTC timestamp corresponding to 11:59 PM in the member's own timezone (MVP.pdf §8).
 */
export function computeEndOfDayForTimezone(dateStr: string, timezone: string): string {
  try {
    // Determine offset in minutes for the given timezone on dateStr
    const probe = new Date(`${dateStr}T12:00:00Z`);
    const utcStr = probe.toLocaleString('en-US', { timeZone: 'UTC' });
    const tzStr = probe.toLocaleString('en-US', { timeZone: timezone || 'Africa/Lagos' });
    const diffMs = new Date(tzStr).getTime() - new Date(utcStr).getTime();
    const localMidnightEndUtc = new Date(new Date(`${dateStr}T23:59:59Z`).getTime() - diffMs);
    return localMidnightEndUtc.toISOString();
  } catch {
    // Africa/Lagos is UTC+1 -> 22:59:59Z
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
 * Assigns a creator into the optimal Pod (MVP.pdf §11):
 * - Prefers active pods below capacity (40) where creator's primary niche increases niche diversity (~5 niches)
 *   or fills the pod with the most available room for late joiners.
 */
export async function assignCreatorToOptimalPod(userId: string): Promise<string | null> {
  const existing = await query<{ pod_id: string }>(
    `SELECT pod_id FROM pod_members WHERE user_id = $1`,
    [userId]
  );
  if (existing.rows.length > 0) return existing.rows[0].pod_id;

  const podsRes = await query<{
    id: string;
    name: string;
    capacity: number;
    member_count: number;
  }>(
    `SELECT p.id, p.name, p.capacity, COUNT(pm.id)::int AS member_count
     FROM pods p
     LEFT JOIN pod_members pm ON pm.pod_id = p.id
     WHERE p.is_active = TRUE
     GROUP BY p.id
     HAVING COUNT(pm.id) < p.capacity
     ORDER BY COUNT(pm.id) ASC, p.pod_number ASC
     LIMIT 1`
  );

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

  await logActivity(userId, 'POD_CHANGED', { podId: chosenPod.id, podName: chosenPod.name });
  return chosenPod.id;
}

/**
 * Generates up to 3 daily creator-subscription assignments for one active/warning/paused creator (MVP.pdf §9 & §10).
 * Note per §10: PAUSED members still receive/complete outbound tasks to return to ACTIVE,
 * while PAUSED/SUSPENDED/EVICTED members NEVER appear as inbound targets so peers aren't stuck waiting!
 */
export async function generateDailyAssignmentsForMember(
  subscriberUserId: string,
  cycleDate?: string
): Promise<number> {
  const cfg = await getSystemConfig();
  const todayStr = cycleDate || new Date().toISOString().slice(0, 10);

  const memberRes = await query<{
    user_id: string;
    member_status: string;
    primary_niche_id: number | null;
    timezone: string;
    onboarding_completed: boolean;
  }>(
    `SELECT cp.user_id, cp.member_status, cp.primary_niche_id, p.timezone, p.onboarding_completed
     FROM creator_profiles cp
     JOIN profiles p ON p.user_id = cp.user_id
     WHERE cp.user_id = $1`,
    [subscriberUserId]
  );

  if (memberRes.rows.length === 0) return 0;
  const member = memberRes.rows[0];
  if (!member.onboarding_completed) return 0;
  if (member.member_status === 'SUSPENDED' || member.member_status === 'EVICTED') return 0;

  // Check how many assignments already exist for this cycle_date
  const existingRes = await query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM assignments
     WHERE subscriber_user_id = $1 AND cycle_date = $2::date AND status <> 'CANCELLED'`,
    [subscriberUserId, todayStr]
  );
  const existingCount = existingRes.rows[0]?.cnt || 0;
  const needed = Math.max(0, cfg.dailyAssignmentsCount - existingCount);
  if (needed === 0) return 0;

  // Select eligible inbound target creators:
  // - Must be ACTIVE (never PAUSED, SUSPENDED, EVICTED)
  // - Must have a verified/active YouTube channel
  // - Must not be the subscriber themselves
  // - Must not have been assigned to this subscriber within cooldown_days (30d)
  // - Must be >= credit_floor on reciprocity_balance
  // - Ordered by: niche match/adjacency first, then fewest inbound assignments today for fairness!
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
     WHERE cp.user_id <> $1
       AND cp.member_status = 'ACTIVE'
       AND cp.reciprocity_balance >= $3
       AND NOT EXISTS (
         SELECT 1 FROM assignments prev
         WHERE prev.subscriber_user_id = $1
           AND prev.target_user_id = cp.user_id
           AND prev.status <> 'CANCELLED'
           AND prev.cycle_date >= ($2::date - ($4::int || ' days')::interval)
       )
     ORDER BY
       CASE WHEN cp.primary_niche_id = $5 THEN 0 ELSE 1 END ASC,
       inbound_today ASC,
       RANDOM()
     LIMIT $6`,
    [
      subscriberUserId,
      todayStr,
      cfg.creditFloor,
      cfg.cooldownDays,
      member.primary_niche_id,
      needed,
    ]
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

    const ins = await query<{ id: string }>(
      `INSERT INTO assignments (
         cycle_date, slot_number, subscriber_user_id, target_user_id, target_channel_id,
         match_reason, status, deadline_utc
       ) VALUES ($1::date, $2, $3, $4, $5, $6, 'PENDING', $7::timestamptz)
       RETURNING id`,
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

    const assignmentId = ins.rows[0].id;

    // Record pending inbound (-1 credit) on target's Reciprocity Ledger per MVP.pdf §10
    const targetBalRes = await query<{ reciprocity_balance: number }>(
      `UPDATE creator_profiles
       SET reciprocity_balance = reciprocity_balance - 1, updated_at = NOW()
       WHERE user_id = $1
       RETURNING reciprocity_balance`,
      [target.user_id]
    );
    const newTargetBal = targetBalRes.rows[0]?.reciprocity_balance ?? 0;

    await query(
      `INSERT INTO reciprocity_ledger (user_id, assignment_id, delta, balance_after, entry_type, description)
       VALUES ($1, $2, -1, $3, 'INBOUND_ASSIGNED', 'Inbound peer discovery slot assigned to fellow GEN V creator')`,
      [target.user_id, assignmentId, newTargetBal]
    );

    created++;
  }

  if (created > 0) {
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'DAILY_ASSIGNMENTS', $2, $3, 'actions')`,
      [
        subscriberUserId,
        `${created} New Daily Creator Assignments Ready`,
        `Complete your ${created} peer subscriptions before 11:59 PM (${member.timezone}) to fuel your streak and reciprocity balance.`,
      ]
    );
  }

  return created;
}

/**
 * Generates daily assignments for all eligible creators in the cohort (MVP.pdf §18 Daily Job).
 */
export async function runDailyAssignmentCycleForAll(cycleDate?: string): Promise<{
  membersProcessed: number;
  assignmentsCreated: number;
}> {
  const eligible = await query<{ user_id: string }>(
    `SELECT cp.user_id
     FROM creator_profiles cp
     JOIN profiles p ON p.user_id = cp.user_id
     WHERE p.onboarding_completed = TRUE
       AND cp.member_status IN ('ACTIVE', 'WARNING', 'PAUSED')`
  );

  let totalCreated = 0;
  for (const row of eligible.rows) {
    totalCreated += await generateDailyAssignmentsForMember(row.user_id, cycleDate);
  }
  return { membersProcessed: eligible.rows.length, assignmentsCreated: totalCreated };
}

/**
 * Applies verified reward effects:
 * +1 reciprocity credit to subscriber, +1 subscriber to target channel & analytics,
 * weekly commitment update, streak update, milestone check, and WARNING/PAUSED auto-recovery!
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
  }>(`SELECT id, subscriber_user_id, target_user_id, status, cycle_date::text FROM assignments WHERE id = $1`, [
    assignmentId,
  ]);
  if (aRes.rows.length === 0) return;
  const assignment = aRes.rows[0];
  if (assignment.status === 'VERIFIED') return;

  await query(
    `UPDATE assignments SET status = 'VERIFIED', completed_at = COALESCE(completed_at, NOW()) WHERE id = $1`,
    [assignmentId]
  );

  // 1. +1 Outbound Reciprocity Credit to subscriber
  const subBal = await query<{ reciprocity_balance: number; member_status: string }>(
    `UPDATE creator_profiles
     SET reciprocity_balance = reciprocity_balance + 1, updated_at = NOW()
     WHERE user_id = $1
     RETURNING reciprocity_balance, member_status`,
    [assignment.subscriber_user_id]
  );
  const balanceAfter = subBal.rows[0]?.reciprocity_balance ?? 1;
  const priorStatus = subBal.rows[0]?.member_status ?? 'ACTIVE';

  await query(
    `INSERT INTO reciprocity_ledger (user_id, assignment_id, delta, balance_after, entry_type, description)
     VALUES ($1, $2, 1, $3, 'OUTBOUND_COMPLETED', 'Verified outbound subscription & peer engagement completed')`,
    [assignment.subscriber_user_id, assignmentId, balanceAfter]
  );

  // 2. Increment target creator's subscriber count & sync milestones!
  const targetChannelUpdate = await query<{ subscribers_count: number }>(
    `UPDATE youtube_channels
     SET subscribers_count = subscribers_count + 1, last_synced_at = NOW()
     WHERE user_id = $1
     RETURNING subscribers_count`,
    [assignment.target_user_id]
  );
  const newTargetSubs = targetChannelUpdate.rows[0]?.subscribers_count ?? 1;

  await query(
    `UPDATE analytics
     SET current_subscribers = $2,
         subscribers_gained_30d = subscribers_gained_30d + 1,
         subscribers_gained_total = subscribers_gained_total + 1,
         updated_at = NOW()
     WHERE user_id = $1`,
    [assignment.target_user_id, newTargetSubs]
  );

  await syncMilestonesAndRank(assignment.target_user_id, newTargetSubs);

  // 3. Update subscriber's weekly commitment & streak if all 3 today are verified/completed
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

  const remToday = await query<{ rem: number }>(
    `SELECT COUNT(*)::int AS rem FROM assignments
     WHERE subscriber_user_id = $1 AND cycle_date = $2::date AND status NOT IN ('VERIFIED', 'SUBMITTED_PROOF', 'CANCELLED')`,
    [assignment.subscriber_user_id, assignment.cycle_date]
  );

  if ((remToday.rows[0]?.rem ?? 1) === 0) {
    const streakUpd = await query<{ current_streak: number }>(
      `UPDATE creator_profiles
       SET current_streak = current_streak + 1,
           longest_streak = GREATEST(longest_streak, current_streak + 1),
           updated_at = NOW()
       WHERE user_id = $1
       RETURNING current_streak`,
      [assignment.subscriber_user_id]
    );
    const newStreak = streakUpd.rows[0]?.current_streak ?? 1;
    if (newStreak >= 7) {
      await query(
        `INSERT INTO achievements (user_id, badge_slug, badge_name, badge_description)
         VALUES ($1, 'streak_7', '7-Day Consistency Flame', 'Completed all 3 daily creator actions for 7 consecutive days.')
         ON CONFLICT (user_id, badge_slug) DO NOTHING`,
        [assignment.subscriber_user_id]
      );
    }
    if (newStreak >= 30) {
      await query(
        `INSERT INTO achievements (user_id, badge_slug, badge_name, badge_description)
         VALUES ($1, 'streak_30', '30-Day Iron Builder', 'Unbroken 30-day peer growth & publishing consistency streak.')
         ON CONFLICT (user_id, badge_slug) DO NOTHING`,
        [assignment.subscriber_user_id]
      );
    }
  }

  // 4. Auto-Recovery Check (MVP.pdf §10): If WARNING or PAUSED and all pending outbound tasks are cleared, restore to ACTIVE!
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
         VALUES ($1, $2, 'ACTIVE', 'Completed all required outbound recovery assignments', 'AUTO_RECOVERY', $3)`,
        [assignment.subscriber_user_id, priorStatus, reviewerUserId || assignment.subscriber_user_id]
      );
      await query(
        `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
         VALUES ($1, 'ACCOUNT_STATUS', 'Account Restored to ACTIVE!', 'You completed your outbound assignments and are back in the inbound growth rotation.', 'dashboard')`,
        [assignment.subscriber_user_id]
      );
    }
  }

  await logActivity(assignment.subscriber_user_id, 'ASSIGNMENT_COMPLETED', {
    assignmentId,
    reviewerUserId: reviewerUserId || null,
  });
}

/**
 * Runs the 24h / 48h / Day-4 Accountability & Freeze Engine (MVP.pdf §10 & §18).
 */
export async function runAccountabilityStatusEngine(): Promise<{
  warningsIssued: number;
  pausedIssued: number;
  suspendedIssued: number;
}> {
  const cfg = await getSystemConfig();
  let warningsIssued = 0;
  let pausedIssued = 0;
  let suspendedIssued = 0;

  // Mark overdue pending assignments as EXPIRED if deadline passed
  await query(
    `UPDATE assignments SET status = 'EXPIRED'
     WHERE status = 'PENDING' AND deadline_utc < NOW()`
  );

  // 1. ACTIVE members with expired assignments > 24h -> WARNING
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
       VALUES ($1, 'ACTIVE', 'WARNING', 'Unfulfilled daily outbound assignments after 24 hours', 'AUTOMATION_ENGINE')`,
      [row.user_id]
    );
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'ACCOUNT_STATUS', 'Warning: Overdue Daily Actions', 'Complete your pending outbound assignments immediately to avoid an account pause at 48 hours.', 'actions')`,
      [row.user_id]
    );
    warningsIssued++;
  }

  // 2. WARNING members unresolved after 48h -> PAUSED + message Pod Leader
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
           pause_reason = 'No required outbound actions completed for 48 hours. Complete pending outbound tasks to return to ACTIVE.',
           updated_at = NOW()
       WHERE user_id = $1`,
      [row.user_id]
    );
    await query(
      `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by)
       VALUES ($1, 'WARNING', 'PAUSED', '48 hours without completing required outbound assignments', 'AUTOMATION_ENGINE')`,
      [row.user_id]
    );
    // Notify Pod Leader per §10!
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

  // 3. PAUSED members unresolved 4 days after warning_started_at -> SUSPENDED for Moderator review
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
       VALUES ($1, 'PAUSED', 'SUSPENDED', 'Unresolved after 4 days from Warning start; escalated to Moderator review', 'AUTOMATION_ENGINE')`,
      [row.user_id]
    );
    suspendedIssued++;
  }

  return { warningsIssued, pausedIssued, suspendedIssued };
}

/**
 * Recalculates Pod & Community Consistency Leaderboards (MVP.pdf §12: ranked by consistency, not raw subs!).
 */
export async function recalculateLeaderboards(): Promise<void> {
  const members = await query<{
    user_id: string;
    pod_id: string | null;
    current_streak: number;
    warnings_90d_count: number;
    completion_rate_pct: number;
    videos_published_30d: number;
  }>(
    `SELECT
       cp.user_id,
       pm.pod_id,
       cp.current_streak,
       cp.warnings_90d_count,
       COALESCE(an.completion_rate_pct, 100)::float AS completion_rate_pct,
       COALESCE(an.videos_published_30d, 4)::int AS videos_published_30d
     FROM creator_profiles cp
     LEFT JOIN pod_members pm ON pm.user_id = cp.user_id
     LEFT JOIN analytics an ON an.user_id = cp.user_id
     WHERE cp.member_status <> 'EVICTED'`
  );

  const scored = members.rows.map((m) => {
    const streakPoints = Math.min(60, m.current_streak * 2.2);
    const completionPoints = (m.completion_rate_pct / 100) * 50;
    const uploadPoints = Math.min(25, m.videos_published_30d * 4);
    const cleanBonus = m.warnings_90d_count === 0 ? 15 : Math.max(0, 10 - m.warnings_90d_count * 3);
    const score = Number((streakPoints + completionPoints + uploadPoints + cleanBonus).toFixed(2));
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

/**
 * Checks Quarterly Pod Channel Policy Audits (every 90 days) and alerts Pod Leaders when due.
 */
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

/**
 * Autonomous Engine Supervisor Tick:
 * Distributes daily assignments, enforces 24h/48h/Day-4 status rules, checks 90-day quarterly
 * pod audits, and recalculates leaderboards automatically without manual Admin initiation,
 * while honoring Admin/Founder pause/override controls.
 */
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

      const todayIso = new Date().toISOString().slice(0, 10);
      const lastBeatMs = Date.parse(ctrl.lastHeartbeatAt || '') || 0;
      const isNewDay = ctrl.lastAutoCycleDate !== todayIso;
      const isHeartbeatDue = force || isNewDay || nowMs - lastBeatMs >= 15 * 60 * 1000;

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
