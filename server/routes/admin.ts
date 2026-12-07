import { Router } from 'express';
import { getDbEngineName, query } from '../db/client.js';
import { decryptAtRest } from '../lib/crypto.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  computeEndOfDayForTimezone,
  ensureAutonomousEngineTick,
  finalizeVerifiedAssignment,
  getAutomationControllerState,
  logActivity,
  recalculateLeaderboards,
  runAccountabilityStatusEngine,
  runDailyAssignmentCycleForAll,
  updateAutomationControllerState,
} from '../services/engine.js';
import { getYouTubeIntegrationStatus } from '../services/youtube.js';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole('admin_moderator', 'community_admin'));

function slugify(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

async function recordAdminAction(
  adminId: string,
  actionType: string,
  targetUserId: string | null,
  targetEntity: string,
  reason: string,
  metadata: Record<string, any> = {}
) {
  await query(
    `INSERT INTO admin_actions (admin_user_id, action_type, target_user_id, target_entity, reason, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [adminId, actionType, targetUserId, targetEntity, reason, JSON.stringify(metadata)]
  );
  await logActivity(adminId, 'ADMIN_ACTION', { actionType, targetUserId, targetEntity, reason });
}

// 1. Admin Dashboard Overview, Autonomous Engine State & Live Activity Logs
adminRouter.get('/admin/overview', async (_req, res) => {
  await ensureAutonomousEngineTick(false);
  const todayStr = new Date().toISOString().slice(0, 10);

  const [dailyStatsRes, cohortStatsRes, rankDistRes, logsRes, adminActionsRes, autoCtrl] = await Promise.all([
    query<any>(
      `SELECT
         COUNT(*)::int AS total_today,
         COUNT(*) FILTER (WHERE status = 'VERIFIED')::int AS verified_today,
         COUNT(*) FILTER (WHERE status = 'SUBMITTED_PROOF')::int AS pending_proof_today,
         COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending_today,
         COUNT(*) FILTER (WHERE status IN ('FAILED', 'EXPIRED'))::int AS failed_today
       FROM assignments
       WHERE cycle_date = $1::date`,
      [todayStr]
    ),
    query<any>(
      `SELECT
         (SELECT COUNT(*)::int FROM creator_profiles) AS total_enrolled,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'ACTIVE') AS active_members,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'WARNING') AS warning_members,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'PAUSED') AS paused_members,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'SUSPENDED') AS suspended_members,
         (SELECT COUNT(*)::int FROM pods WHERE is_active = TRUE) AS active_pods,
         (SELECT COUNT(*)::int FROM pods) AS total_pods,
         (SELECT COALESCE(SUM(subscribers_count), 0)::int FROM youtube_channels) AS total_subscribers,
         (SELECT COALESCE(SUM(subscribers_gained_total), 0)::int FROM analytics) AS subscribers_gained_cohort,
         (SELECT COUNT(*)::int FROM reports WHERE status IN ('OPEN', 'UNDER_REVIEW')) AS open_reports,
         (SELECT COUNT(*)::int FROM appeals WHERE status IN ('OPEN', 'UNDER_REVIEW')) AS open_appeals,
         0 AS pending_proof_reviews`
    ),
    query<any>(
      `SELECT current_rank, COUNT(*)::int AS count
       FROM creator_profiles
       WHERE member_status <> 'EVICTED'
       GROUP BY current_rank`
    ),
    query<any>(
      `SELECT al.id, al.event_type, al.metadata, al.created_at, p.display_name, u.email
       FROM activity_logs al
       LEFT JOIN users u ON u.id = al.user_id
       LEFT JOIN profiles p ON p.user_id = al.user_id
       ORDER BY al.created_at DESC
       LIMIT 60`
    ),
    query<any>(
      `SELECT aa.id, aa.action_type, aa.target_entity, aa.reason, aa.created_at, p.display_name AS admin_name
       FROM admin_actions aa
       LEFT JOIN profiles p ON p.user_id = aa.admin_user_id
       ORDER BY aa.created_at DESC
       LIMIT 25`
    ),
    getAutomationControllerState(),
  ]);

  const daily = dailyStatsRes.rows[0];
  const completionRate =
    daily.total_today > 0
      ? Number((((daily.verified_today + daily.pending_proof_today) / daily.total_today) * 100).toFixed(1))
      : 100;

  res.json({
    dailyActivity: { ...daily, completionRate },
    cohort: cohortStatsRes.rows[0],
    rankDistribution: rankDistRes.rows,
    automationController: autoCtrl,
    systemHealth: {
      databaseEngine: getDbEngineName(),
      rlsEnabled: true,
      encryptionAtRest: 'AES-256-GCM Active',
      automationStatus: autoCtrl.pausedByAdmin
        ? 'PAUSED BY SUPERVISOR OVERRIDE'
        : 'AUTONOMOUS — Running on Schedule',
      ...getYouTubeIntegrationStatus(),
    },
    recentActivityLogs: logsRes.rows,
    recentAdminActions: adminActionsRes.rows,
  });
});

// Live System Activity Log stream (read-only automatic system records)
adminRouter.get('/admin/activity-logs', async (req, res) => {
  const { eventType, search } = req.query;
  const params: any[] = [];
  const clauses: string[] = ['1=1'];

  if (eventType && eventType !== 'ALL') {
    params.push(String(eventType));
    clauses.push(`al.event_type = $${params.length}`);
  }
  if (search && String(search).trim()) {
    params.push(`%${String(search).trim()}%`);
    clauses.push(
      `(al.event_type ILIKE $${params.length} OR COALESCE(p.display_name, '') ILIKE $${params.length} OR al.metadata::text ILIKE $${params.length})`
    );
  }

  const logsRes = await query<any>(
    `SELECT al.id, al.event_type, al.metadata, al.created_at, p.display_name, u.email
     FROM activity_logs al
     LEFT JOIN users u ON u.id = al.user_id
     LEFT JOIN profiles p ON p.user_id = al.user_id
     WHERE ${clauses.join(' AND ')}
     ORDER BY al.created_at DESC
     LIMIT 100`,
    params
  );

  res.json({ logs: logsRes.rows });
});

// Supervisor Controller for Autonomous Engine (monitor, configure sub-engines, pause/interrupt, or resume)
adminRouter.put(
  '/admin/automation/controller',
  requireRole('community_admin', 'founder'),
  async (req, res) => {
    const {
      pausedByAdmin,
      overrideReason,
      dailyDistributionEnabled,
      accountabilityEnforcementEnabled,
      leaderboardSyncEnabled,
      quarterlyAuditAlertsEnabled,
    } = req.body || {};

    const patch: Record<string, any> = {};
    if (typeof pausedByAdmin === 'boolean') patch.pausedByAdmin = pausedByAdmin;
    if (overrideReason !== undefined) patch.overrideReason = String(overrideReason).trim();
    if (typeof dailyDistributionEnabled === 'boolean') patch.dailyDistributionEnabled = dailyDistributionEnabled;
    if (typeof accountabilityEnforcementEnabled === 'boolean') {
      patch.accountabilityEnforcementEnabled = accountabilityEnforcementEnabled;
    }
    if (typeof leaderboardSyncEnabled === 'boolean') patch.leaderboardSyncEnabled = leaderboardSyncEnabled;
    if (typeof quarterlyAuditAlertsEnabled === 'boolean') {
      patch.quarterlyAuditAlertsEnabled = quarterlyAuditAlertsEnabled;
    }

    const updated = await updateAutomationControllerState(patch, req.user!.id);
    await recordAdminAction(
      req.user!.id,
      updated.pausedByAdmin ? 'AUTOMATION_PAUSED_OVERRIDE' : 'AUTOMATION_SUPERVISOR_UPDATED',
      null,
      'automation_controller',
      updated.overrideReason || (updated.pausedByAdmin ? 'Supervisor paused autonomous engine' : 'Supervisor updated automation config'),
      patch
    );

    res.json({
      automationController: updated,
      message: updated.pausedByAdmin
        ? 'Autonomous engine paused by supervisor override.'
        : 'Autonomous engine configuration updated and active.',
    });
  }
);

// 2. Member Management (Search, Filter, Status, Freeze/Unfreeze, Role, Pod, Balance)
adminRouter.get('/admin/members', async (req, res) => {
  const { search, status, podId } = req.query;
  const params: any[] = [];
  const clauses: string[] = ['1=1'];

  if (status && status !== 'ALL') {
    params.push(String(status));
    clauses.push(`cp.member_status = $${params.length}`);
  }
  if (podId && podId !== 'ALL') {
    params.push(String(podId));
    clauses.push(`pm.pod_id = $${params.length}`);
  }
  if (search && String(search).trim()) {
    params.push(`%${String(search).trim()}%`);
    clauses.push(
      `(p.display_name ILIKE $${params.length} OR p.full_name ILIKE $${params.length} OR u.email ILIKE $${params.length} OR yc.channel_name ILIKE $${params.length})`
    );
  }

  const membersRes = await query<any>(
    `SELECT
       u.id AS user_id,
       u.email,
       u.is_demo,
       u.created_at,
       p.full_name,
       p.display_name,
       p.city,
       p.country,
       p.phone_encrypted,
       cp.member_status,
       cp.current_rank,
       cp.current_streak,
       cp.reciprocity_balance,
       cp.warnings_90d_count,
       cp.membership_status,
       n.name AS niche_name,
       yc.channel_name,
       yc.channel_handle,
       yc.channel_url,
       yc.verification_mode,
       yc.subscribers_count,
       pm.pod_id,
       pods.name AS pod_name,
       ARRAY(
         SELECT r.slug FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id
         WHERE ur.user_id = u.id
       ) AS roles
     FROM users u
     JOIN profiles p ON p.user_id = u.id
     JOIN creator_profiles cp ON cp.user_id = u.id
     LEFT JOIN niches n ON n.id = cp.primary_niche_id
     LEFT JOIN youtube_channels yc ON yc.user_id = u.id
     LEFT JOIN pod_members pm ON pm.user_id = u.id
     LEFT JOIN pods ON pods.id = pm.pod_id
     WHERE ${clauses.join(' AND ')}
     ORDER BY cp.created_at ASC`,
    params
  );

  const members = membersRes.rows.map((m) => {
    const { phone_encrypted, ...rest } = m;
    return {
      ...rest,
      phone: decryptAtRest(phone_encrypted) || '—',
    };
  });

  res.json({ members });
});

adminRouter.post('/admin/members/:userId/status', async (req, res) => {
  const targetUserId = req.params.userId;
  const { newStatus, reason = 'Manual status override by Administration' } = req.body || {};
  const validStatuses = ['ACTIVE', 'WARNING', 'PAUSED', 'SUSPENDED', 'EVICTED'];
  if (!validStatuses.includes(newStatus)) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }

  // Prevent ordinary Admins from altering Founder accounts
  const targetRolesCheck = await query<{ slug: string }>(
    `SELECT r.slug FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1`,
    [targetUserId]
  );
  if (
    targetRolesCheck.rows.some((r) => r.slug === 'founder') &&
    !req.user!.roles.includes('founder')
  ) {
    res.status(403).json({ error: 'Founder accounts cannot be modified by ordinary Administrators.' });
    return;
  }

  if (
    newStatus === 'EVICTED' &&
    !req.user!.roles.includes('community_admin') &&
    !req.user!.roles.includes('founder')
  ) {
    res.status(403).json({ error: 'Only a Community Admin or Founder can permanently remove a member.' });
    return;
  }

  const prevRes = await query<{ member_status: string }>(
    `SELECT member_status FROM creator_profiles WHERE user_id = $1`,
    [targetUserId]
  );
  if (prevRes.rows.length === 0) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }
  const previousStatus = prevRes.rows[0].member_status;

  await query(
    `UPDATE creator_profiles
     SET member_status = $2,
         paused_at = CASE WHEN $2 = 'PAUSED' THEN NOW() ELSE NULL END,
         pause_reason = CASE WHEN $2 = 'PAUSED' THEN $3 ELSE NULL END,
         warning_started_at = CASE WHEN $2 = 'WARNING' THEN NOW() WHEN $2 = 'ACTIVE' THEN NULL ELSE warning_started_at END,
         updated_at = NOW()
     WHERE user_id = $1`,
    [targetUserId, newStatus, String(reason)]
  );

  const triggerActor = req.user!.roles.includes('community_admin') ? 'ADMIN' : 'MODERATOR';
  await query(
    `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by, actor_user_id)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [targetUserId, previousStatus, newStatus, String(reason), triggerActor, req.user!.id]
  );

  await query(
    `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
     VALUES ($1, 'ACCOUNT_STATUS', $2, $3, 'dashboard')`,
    [targetUserId, `Account Status Updated: ${newStatus}`, String(reason)]
  );

  await recordAdminAction(req.user!.id, `SET_STATUS_${newStatus}`, targetUserId, 'creator_profiles', String(reason), {
    previousStatus,
    newStatus,
  });

  res.json({ message: `Member status updated from ${previousStatus} to ${newStatus}.` });
});

adminRouter.post(
  '/admin/members/:userId/roles',
  requireRole('community_admin', 'founder'),
  async (req, res) => {
    const targetUserId = String(req.params.userId);
    const { roles } = req.body || {};
    if (!Array.isArray(roles) || roles.length === 0) {
      res.status(400).json({ error: 'At least one role is required.' });
      return;
    }

    const isFounderCaller = req.user!.roles.includes('founder');
    const existingRolesRes = await query<{ slug: string; permission_tier: string }>(
      `SELECT r.slug, r.permission_tier
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = $1`,
      [targetUserId]
    );
    const existingSlugs = existingRolesRes.rows.map((r) => r.slug);

    if (!isFounderCaller) {
      if (existingSlugs.includes('founder')) {
        res.status(403).json({ error: 'Only Founders can modify Founder accounts.' });
        return;
      }
      // Appointing or removing Admins is reserved for Founders
      const hadAdmin = existingSlugs.includes('community_admin');
      const wantsAdmin = roles.includes('community_admin');
      if (hadAdmin !== wantsAdmin || roles.includes('founder')) {
        res.status(403).json({
          error: 'Appointing or removing Community Admins and Founders requires Founders authority.',
        });
        return;
      }
    }

    await query(`DELETE FROM user_roles WHERE user_id = $1`, [targetUserId]);
    for (const slug of roles) {
      const rRes = await query<{ id: number }>(`SELECT id FROM roles WHERE slug = $1`, [slug]);
      if (rRes.rows[0]) {
        await query(
          `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
          [targetUserId, rRes.rows[0].id, req.user!.id]
        );
      }
    }

    await recordAdminAction(
      req.user!.id,
      'UPDATE_ROLES',
      targetUserId,
      'user_roles',
      `Assigned roles: ${roles.join(', ')}`
    );
    res.json({ message: 'Member roles updated.' });
  }
);

adminRouter.post('/admin/members/:userId/pod', async (req, res) => {
  const targetUserId = req.params.userId;
  const { podId, makeLeader = false } = req.body || {};
  if (!podId) {
    res.status(400).json({ error: 'Target pod is required.' });
    return;
  }

  await query(
    `INSERT INTO pod_members (pod_id, user_id, role_in_pod)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE SET
       pod_id = EXCLUDED.pod_id,
       role_in_pod = EXCLUDED.role_in_pod`,
    [podId, targetUserId, makeLeader ? 'POD_LEADER' : 'MEMBER']
  );

  if (makeLeader) {
    await query(`UPDATE pods SET leader_user_id = $2, is_active = TRUE WHERE id = $1`, [podId, targetUserId]);
    const plRole = await query<{ id: number }>(`SELECT id FROM roles WHERE slug = 'pod_leader'`);
    if (plRole.rows[0]) {
      await query(
        `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [targetUserId, plRole.rows[0].id, req.user!.id]
      );
    }
  }

  await recordAdminAction(req.user!.id, 'MOVE_POD', targetUserId, 'pod_members', `Moved member to pod ${podId}`);
  await recalculateLeaderboards();
  res.json({ message: 'Pod assignment updated!' });
});

adminRouter.post(
  '/admin/members/:userId/ledger',
  requireRole('community_admin'),
  async (req, res) => {
    const targetUserId = String(req.params.userId);
    const { delta, reason } = req.body || {};
    const numDelta = Number(delta);
    if (!numDelta || !reason) {
      res.status(400).json({ error: 'Non-zero credit delta and reason are required.' });
      return;
    }

    const upd = await query<{ reciprocity_balance: number }>(
      `UPDATE creator_profiles
       SET reciprocity_balance = reciprocity_balance + $2, updated_at = NOW()
       WHERE user_id = $1
       RETURNING reciprocity_balance`,
      [targetUserId, numDelta]
    );
    const bal = upd.rows[0]?.reciprocity_balance ?? 0;

    await query(
      `INSERT INTO reciprocity_ledger (user_id, delta, balance_after, entry_type, description)
       VALUES ($1, $2, $3, 'ADMIN_ADJUSTMENT', $4)`,
      [targetUserId, numDelta, bal, String(reason).trim()]
    );

    await recordAdminAction(
      req.user!.id,
      'LEDGER_ADJUSTMENT',
      targetUserId,
      'reciprocity_ledger',
      String(reason),
      { delta: numDelta, balanceAfter: bal }
    );

    res.json({ message: `Adjusted reciprocity balance by ${numDelta > 0 ? `+${numDelta}` : numDelta}. New balance: ${bal}.` });
  }
);

// 3. Pods Management (All 30 Pods)
adminRouter.get('/admin/pods', async (_req, res) => {
  const podsRes = await query<any>(
    `SELECT
       pods.*,
       lp.display_name AS leader_name,
       COUNT(pm.id)::int AS member_count,
       COUNT(pm.id) FILTER (WHERE pm.flagged_inactive = TRUE)::int AS flagged_count
     FROM pods
     LEFT JOIN profiles lp ON lp.user_id = pods.leader_user_id
     LEFT JOIN pod_members pm ON pm.pod_id = pods.id
     GROUP BY pods.id, lp.display_name
     ORDER BY pods.pod_number ASC`
  );
  res.json({ pods: podsRes.rows });
});

adminRouter.put('/admin/pods/:podId', async (req, res) => {
  const { name, description, capacity, whatsappLink, isActive } = req.body || {};
  await query(
    `UPDATE pods
     SET name = COALESCE($2, name),
         description = COALESCE($3, description),
         capacity = COALESCE($4, capacity),
         whatsapp_link = COALESCE($5, whatsapp_link),
         is_active = COALESCE($6, is_active)
     WHERE id = $1`,
    [
      req.params.podId,
      name ? String(name).trim() : null,
      description !== undefined ? String(description).trim() : null,
      capacity ? Number(capacity) : null,
      whatsappLink !== undefined ? String(whatsappLink).trim() : null,
      isActive !== undefined ? Boolean(isActive) : null,
    ]
  );
  res.json({ message: 'Pod settings saved!' });
});

// 4. Assignments & Automation Engine Controls (MVP.pdf §15 & §18)
adminRouter.get('/admin/assignments', async (req, res) => {
  const { status } = req.query;
  const params: any[] = [];
  let filterSql = '';
  if (status && status !== 'ALL') {
    params.push(String(status));
    filterSql = `WHERE a.status = $1`;
  }

  const list = await query<any>(
    `SELECT
       a.id,
       a.cycle_date::text,
       a.slot_number,
       a.match_reason,
       a.status,
       a.deadline_utc,
       a.completed_at,
       sp.display_name AS subscriber_name,
       tp.display_name AS target_name,
       tyc.channel_name AS target_channel_name,
       vr.method AS verification_method,
       vr.status AS verification_status
     FROM assignments a
     JOIN profiles sp ON sp.user_id = a.subscriber_user_id
     JOIN profiles tp ON tp.user_id = a.target_user_id
     LEFT JOIN youtube_channels tyc ON tyc.user_id = a.target_user_id
     LEFT JOIN verification_records vr ON vr.assignment_id = a.id
     ${filterSql}
     ORDER BY a.created_at DESC
     LIMIT 80`,
    params
  );
  res.json({ assignments: list.rows });
});

adminRouter.post('/admin/assignments/manual', async (req, res) => {
  const { subscriberUserId, targetUserId } = req.body || {};
  if (!subscriberUserId || !targetUserId || subscriberUserId === targetUserId) {
    res.status(400).json({ error: 'Select two distinct creators for subscriber and target.' });
    return;
  }

  const chRes = await query<{ id: string }>(`SELECT id FROM youtube_channels WHERE user_id = $1`, [
    targetUserId,
  ]);
  const todayStr = new Date().toISOString().slice(0, 10);
  const deadline = computeEndOfDayForTimezone(todayStr, 'Africa/Lagos');

  await query(
    `INSERT INTO assignments (
       cycle_date, slot_number, subscriber_user_id, target_user_id, target_channel_id,
       match_reason, status, deadline_utc, assigned_by
     ) VALUES ($1::date, 4, $2, $3, $4, 'MANUAL_ADMIN', 'PENDING', $5::timestamptz, $6)`,
    [todayStr, subscriberUserId, targetUserId, chRes.rows[0]?.id || null, deadline, req.user!.id]
  );

  await recordAdminAction(
    req.user!.id,
    'MANUAL_ASSIGNMENT',
    subscriberUserId,
    'assignments',
    `Manually assigned target ${targetUserId}`
  );
  res.status(201).json({ message: 'Manual assignment created and dispatched to member!' });
});

adminRouter.post('/admin/assignments/:id/verify', async (req, res) => {
  const assignmentId = req.params.id;
  await query(
    `INSERT INTO verification_records (assignment_id, method, proof_reference, status, reviewed_by, reviewed_at)
     VALUES ($1, 'ADMIN_OVERRIDE', 'Verified directly by Platform Admin', 'APPROVED', $2, NOW())
     ON CONFLICT (assignment_id) DO UPDATE SET
       status = 'APPROVED',
       reviewed_by = EXCLUDED.reviewed_by,
       reviewed_at = NOW()`,
    [assignmentId, req.user!.id]
  );
  await finalizeVerifiedAssignment(assignmentId, req.user!.id);
  await recalculateLeaderboards();
  res.json({ message: 'Assignment force-verified and reciprocity credits synced!' });
});

adminRouter.post('/admin/assignments/:id/cancel', async (req, res) => {
  await query(`UPDATE assignments SET status = 'CANCELLED' WHERE id = $1`, [req.params.id]);
  res.json({ message: 'Assignment cancelled.' });
});

// Trigger Scheduled Automation Jobs on demand (MVP.pdf §18)
adminRouter.post('/admin/automation/run', async (req, res) => {
  const { job } = req.body || {}; // 'DAILY_CYCLE' | 'ACCOUNTABILITY_48H' | 'WEEKLY_LEADERBOARDS'
  if (job === 'DAILY_CYCLE') {
    const result = await runDailyAssignmentCycleForAll();
    await recordAdminAction(
      req.user!.id,
      'RUN_DAILY_ASSIGNMENT_CYCLE',
      null,
      'automation_engine',
      `Processed ${result.membersProcessed} members, created ${result.assignmentsCreated} assignments`
    );
    res.json({
      message: `Daily Assignment Cycle complete: checked ${result.membersProcessed} eligible members and generated ${result.assignmentsCreated} new assignments.`,
      result,
    });
    return;
  }

  if (job === 'ACCOUNTABILITY_48H') {
    const result = await runAccountabilityStatusEngine();
    await recordAdminAction(
      req.user!.id,
      'RUN_ACCOUNTABILITY_ENGINE',
      null,
      'automation_engine',
      `Warnings: ${result.warningsIssued}, Paused: ${result.pausedIssued}, Suspended: ${result.suspendedIssued}`
    );
    res.json({
      message: `Accountability Check complete: ${result.warningsIssued} warnings, ${result.pausedIssued} pauses, ${result.suspendedIssued} suspensions processed.`,
      result,
    });
    return;
  }

  await recalculateLeaderboards();
  res.json({ message: 'Pod & Community Consistency Leaderboards recalculated!' });
});

// 5. Moderation Queue: Confidential Reports & Appeals (MVP.pdf §15)
adminRouter.get('/admin/reports', async (_req, res) => {
  const [reportsRes, appealsRes] = await Promise.all([
    query<any>(
      `SELECT
         r.*,
         rp.display_name AS reporter_name,
         tp.display_name AS target_name,
         tcp.member_status AS target_status,
         mp.display_name AS moderator_name
       FROM reports r
       JOIN profiles rp ON rp.user_id = r.reporter_user_id
       JOIN profiles tp ON tp.user_id = r.target_user_id
       JOIN creator_profiles tcp ON tcp.user_id = r.target_user_id
       LEFT JOIN profiles mp ON mp.user_id = r.assigned_moderator_id
       ORDER BY
         CASE WHEN r.status = 'OPEN' THEN 0 WHEN r.status = 'UNDER_REVIEW' THEN 1 ELSE 2 END ASC,
         r.sla_due_at ASC`
    ),
    query<any>(
      `SELECT
         ap.*,
         p.display_name AS appellant_name,
         cp.member_status AS current_status,
         cp.warnings_90d_count
       FROM appeals ap
       JOIN profiles p ON p.user_id = ap.user_id
       JOIN creator_profiles cp ON cp.user_id = ap.user_id
       ORDER BY
         CASE WHEN ap.status = 'OPEN' THEN 0 ELSE 1 END ASC,
         ap.created_at DESC`
    ),
  ]);

  res.json({ reports: reportsRes.rows, appeals: appealsRes.rows });
});

adminRouter.post('/admin/reports/:id/resolve', async (req, res) => {
  const { status, resolutionNote = '' } = req.body || {}; // 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED'
  if (!['UNDER_REVIEW', 'RESOLVED', 'DISMISSED'].includes(status)) {
    res.status(400).json({ error: 'Invalid report status.' });
    return;
  }

  await query(
    `UPDATE reports
     SET status = $2,
         assigned_moderator_id = $3,
         resolution_note = $4,
         resolved_at = CASE WHEN $2 IN ('RESOLVED', 'DISMISSED') THEN NOW() ELSE NULL END
     WHERE id = $1`,
    [req.params.id, status, req.user!.id, String(resolutionNote).trim()]
  );

  await recordAdminAction(
    req.user!.id,
    `REPORT_${status}`,
    null,
    'reports',
    String(resolutionNote || `Updated report ${req.params.id} to ${status}`)
  );
  res.json({ message: `Report marked ${status}.` });
});

adminRouter.post('/admin/appeals/:id/decide', async (req, res) => {
  const { decision, decisionNote = '' } = req.body || {}; // 'APPROVED' | 'DENIED'
  if (!['APPROVED', 'DENIED'].includes(decision)) {
    res.status(400).json({ error: 'Decision must be APPROVED or DENIED.' });
    return;
  }

  const apRes = await query<{ user_id: string }>(
    `UPDATE appeals
     SET status = $2, decided_by = $3, decision_note = $4, decided_at = NOW()
     WHERE id = $1
     RETURNING user_id`,
    [req.params.id, decision, req.user!.id, String(decisionNote).trim()]
  );

  if (apRes.rows[0] && decision === 'APPROVED') {
    const uid = apRes.rows[0].user_id;
    await query(
      `UPDATE creator_profiles
       SET member_status = 'ACTIVE', paused_at = NULL, pause_reason = NULL, warning_started_at = NULL, updated_at = NOW()
       WHERE user_id = $1`,
      [uid]
    );
    await query(
      `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by, actor_user_id)
       VALUES ($1, 'PAUSED', 'ACTIVE', $2, 'MODERATOR', $3)`,
      [uid, `Appeal approved: ${decisionNote}`, req.user!.id]
    );
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'ACCOUNT_STATUS', 'Your Appeal Was Approved!', $2, 'dashboard')`,
      [uid, `Moderator note: ${decisionNote || 'Account restored to ACTIVE status.'}`]
    );
  }

  res.json({ message: `Appeal ${decision.toLowerCase()}!` });
});

// 6. Unlimited Custom Categories, Niches & Sub-Niches Editor (MVP.pdf §15)
adminRouter.post('/admin/niches', requireRole('community_admin'), async (req, res) => {
  const { name, categoryGroup = 'Custom Category' } = req.body || {};
  if (!name || !String(name).trim()) {
    res.status(400).json({ error: 'Niche name is required.' });
    return;
  }
  const trimmed = String(name).trim();
  const ins = await query<{ id: number }>(
    `INSERT INTO niches (name, slug, category_group) VALUES ($1, $2, $3) RETURNING id`,
    [trimmed, slugify(trimmed), String(categoryGroup).trim()]
  );
  res.status(201).json({ id: ins.rows[0].id, message: `Niche "${trimmed}" added!` });
});

adminRouter.post(
  '/admin/niches/:nicheId/sub-niches',
  requireRole('community_admin'),
  async (req, res) => {
    const { name } = req.body || {};
    if (!name || !String(name).trim()) {
      res.status(400).json({ error: 'Sub-niche name is required.' });
      return;
    }
    const trimmed = String(name).trim();
    await query(
      `INSERT INTO sub_niches (niche_id, name, slug) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [Number(req.params.nicheId), trimmed, slugify(trimmed)]
    );
    res.status(201).json({ message: `Sub-niche "${trimmed}" created!` });
  }
);

// 7. Broadcast & Direct Admin Messaging + Event Creator (MVP.pdf §15)
adminRouter.post('/admin/broadcast', async (req, res) => {
  const {
    recipientScope = 'ALL_CREATORS', // 'INDIVIDUAL' | 'POD' | 'ALL_CREATORS' | 'POD_LEADERS'
    recipientUserId = null,
    recipientPodId = null,
    messageType = 'BROADCAST',
    subject,
    body,
  } = req.body || {};

  if (!subject || !body) {
    res.status(400).json({ error: 'Message subject and body are required.' });
    return;
  }

  await query(
    `INSERT INTO messages (sender_user_id, recipient_scope, recipient_user_id, recipient_pod_id, subject, body, message_type)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      req.user!.id,
      recipientScope,
      recipientUserId || null,
      recipientPodId || null,
      String(subject).trim(),
      String(body).trim(),
      messageType,
    ]
  );

  // Deliver in-app notifications to matching recipients!
  let targetsSql = `SELECT user_id FROM creator_profiles WHERE member_status <> 'EVICTED'`;
  let targetParams: any[] = [];

  if (recipientScope === 'INDIVIDUAL' && recipientUserId) {
    targetsSql = `SELECT $1::uuid AS user_id`;
    targetParams = [recipientUserId];
  } else if (recipientScope === 'POD' && recipientPodId) {
    targetsSql = `SELECT user_id FROM pod_members WHERE pod_id = $1`;
    targetParams = [recipientPodId];
  } else if (recipientScope === 'POD_LEADERS') {
    targetsSql = `SELECT ur.user_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.slug = 'pod_leader'`;
  }

  const recipients = await query<{ user_id: string }>(targetsSql, targetParams);
  for (const rec of recipients.rows) {
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'ADMIN_MESSAGE', $2, $3, 'notifications')`,
      [rec.user_id, `[${messageType}] ${subject}`, String(body).trim()]
    );
  }

  await recordAdminAction(
    req.user!.id,
    'SEND_MESSAGE',
    recipientUserId || null,
    'messages',
    `${recipientScope}: ${subject} (${recipients.rows.length} recipients)`
  );

  res.json({
    message: `Message dispatched to ${recipients.rows.length} member(s)!`,
  });
});

adminRouter.post('/admin/events', async (req, res) => {
  const { title, eventType = 'WORKSHOP', locationOrLink, city = 'Virtual', daysFromNow = 7, hostName, capacity = 500, description } =
    req.body || {};
  if (!title || !locationOrLink || !description) {
    res.status(400).json({ error: 'Event title, location/link, and description are required.' });
    return;
  }
  await query(
    `INSERT INTO events (title, event_type, location_or_link, city, starts_at, ends_at, host_name, capacity, description, is_featured)
     VALUES ($1, $2, $3, $4, NOW() + ($5::int || ' days')::interval, NOW() + ($5::int || ' days')::interval + INTERVAL '2 hours', $6, $7, $8, TRUE)`,
    [
      String(title).trim(),
      eventType,
      String(locationOrLink).trim(),
      String(city).trim(),
      Number(daysFromNow) || 7,
      String(hostName || req.user!.displayName).trim(),
      Number(capacity) || 500,
      String(description).trim(),
    ]
  );
  res.status(201).json({ message: 'Conference / Workshop published to Community Hub!' });
});

// 8. System Settings & API Configuration (MVP.pdf §10, §15, §22)
adminRouter.get('/admin/settings', requireRole('community_admin'), async (_req, res) => {
  const rows = await query<{ key: string; value_json: any; description: string; updated_at: string }>(
    `SELECT key, value_json, description, updated_at FROM system_settings ORDER BY key ASC`
  );
  res.json({
    settings: rows.rows,
    integration: getYouTubeIntegrationStatus(),
  });
});

adminRouter.put('/admin/settings', requireRole('community_admin'), async (req, res) => {
  const { updates, runtimeYoutubeApiKey } = req.body || {};
  if (updates && typeof updates === 'object') {
    for (const [key, val] of Object.entries(updates)) {
      await query(
        `UPDATE system_settings
         SET value_json = $2::jsonb, updated_by = $3, updated_at = NOW()
         WHERE key = $1`,
        [key, JSON.stringify({ value: Number(val) }), req.user!.id]
      );
    }
  }

  if (runtimeYoutubeApiKey !== undefined && String(runtimeYoutubeApiKey).trim()) {
    process.env.YOUTUBE_API_KEY = String(runtimeYoutubeApiKey).trim();
  }

  await recordAdminAction(
    req.user!.id,
    'UPDATE_SYSTEM_SETTINGS',
    null,
    'system_settings',
    'Updated platform engine thresholds / API configuration'
  );

  res.json({
    message: 'Platform settings & engine thresholds saved!',
    integration: getYouTubeIntegrationStatus(),
  });
});
