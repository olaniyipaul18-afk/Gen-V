import { Router } from 'express';
import { getDbEngineName, query } from '../db/client.js';
import { decryptAtRest } from '../lib/crypto.js';
import { buildWhatsAppOutreachUrl } from '../lib/validation.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  ensureAutonomousEngineTick,
  getAutomationControllerState,
  logActivity,
  recalculateLeaderboards,
  runAccountabilityStatusEngine,
  runDailyAssignmentCycleForAll,
} from '../services/engine.js';
import { getYouTubeIntegrationStatus } from '../services/youtube.js';

export const adminRouter = Router();

adminRouter.use('/admin', requireAuth, requireRole('admin_moderator', 'community_admin', 'founder'));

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

// 1. Admin Dashboard Overview (Scoped to Admin's 6 Supervised Pods; NO Admin Actions returned — Part 12)
adminRouter.get('/admin/overview', async (req, res) => {
  await ensureAutonomousEngineTick(false);
  const adminId = req.user!.id;
  const todayStr = new Date().toISOString().slice(0, 10);

  const [dailyStatsRes, cohortStatsRes, rankDistRes, logsRes, supervisedPodsRes, autoCtrl] = await Promise.all([
    query<any>(
      `SELECT
         COUNT(*)::int AS total_today,
         COUNT(*) FILTER (WHERE status = 'VERIFIED')::int AS verified_today,
         COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending_today,
         COUNT(*) FILTER (WHERE status IN ('FAILED', 'EXPIRED'))::int AS failed_today
       FROM assignments
       WHERE cycle_date = $1::date`,
      [todayStr]
    ),
    query<any>(
      `SELECT
         (SELECT COUNT(*)::int FROM creator_profiles cp WHERE NOT EXISTS (
            SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = cp.user_id AND r.slug = 'founder'
          )) AS total_enrolled,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'ACTIVE') AS active_members,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'WARNING') AS warning_members,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'PAUSED') AS paused_members,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'SUSPENDED') AS suspended_members,
         (SELECT COUNT(*)::int FROM pods WHERE supervising_admin_id = $1) AS supervised_pods_count,
         (SELECT COUNT(*)::int FROM pods WHERE is_active = TRUE) AS active_pods,
         (SELECT COUNT(*)::int FROM pods) AS total_pods,
         (SELECT COALESCE(SUM(subscribers_count), 0)::int FROM youtube_channels) AS total_subscribers,
         (SELECT COUNT(*)::int FROM reports WHERE status IN ('OPEN', 'UNDER_REVIEW', 'DEFERRED')) AS open_reports,
         (SELECT COUNT(*)::int FROM appeals WHERE status IN ('OPEN', 'UNDER_REVIEW')) AS open_appeals,
         (SELECT COUNT(*)::int FROM messages WHERE sender_user_id = $1 AND approval_status = 'PENDING_APPROVAL') AS my_pending_broadcasts`,
      [adminId]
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
       WHERE al.event_type NOT LIKE 'FOUNDER_%'
         AND al.event_type <> 'ADMIN_ACTION'
       ORDER BY al.created_at DESC
       LIMIT 60`
    ),
    query<any>(
      `SELECT
         pods.id,
         pods.pod_number,
         pods.name,
         LEAST(40, pods.capacity)::int AS capacity,
         pods.is_active,
         lp.display_name AS leader_name,
         COUNT(pm.id)::int AS member_count
       FROM pods
       LEFT JOIN profiles lp ON lp.user_id = pods.leader_user_id
       LEFT JOIN pod_members pm ON pm.pod_id = pods.id
       WHERE pods.supervising_admin_id = $1
       GROUP BY pods.id, lp.display_name
       ORDER BY pods.pod_number ASC`,
      [adminId]
    ),
    getAutomationControllerState(),
  ]);

  const daily = dailyStatsRes.rows[0];
  const completionRate =
    daily.total_today > 0
      ? Number(((daily.verified_today / daily.total_today) * 100).toFixed(1))
      : 100;

  res.json({
    dailyActivity: { ...daily, completionRate },
    cohort: cohortStatsRes.rows[0],
    supervisedPods: supervisedPodsRes.rows,
    rankDistribution: rankDistRes.rows,
    systemHealth: {
      databaseEngine: getDbEngineName(),
      rlsEnabled: true,
      encryptionAtRest: 'AES-256-GCM Active',
      automationStatus: autoCtrl.pausedByAdmin
        ? 'PAUSED BY FOUNDERS'
        : 'AUTONOMOUS — Running on Schedule',
      ...getYouTubeIntegrationStatus(),
    },
    recentActivityLogs: logsRes.rows,
  });
});

// Explicitly block Admins from reading Founder-only Admin Actions & Report Audit Logs (Part 12)
adminRouter.get('/admin/admin-actions', (req, res) => {
  if (!req.user!.roles.includes('founder')) {
    res.status(403).json({
      error: 'Admin Actions and executive escalation logs are restricted exclusively to Founders.',
    });
    return;
  }
  res.json({ message: 'Use /api/founders/overview to inspect executive Admin Actions.' });
});

adminRouter.get('/admin/report-audit-logs', (req, res) => {
  if (!req.user!.roles.includes('founder')) {
    res.status(403).json({
      error: 'Report escalation audit logs are restricted exclusively to Founders.',
    });
    return;
  }
  res.json({ message: 'Use /api/founders/overview to inspect report escalation logs.' });
});

// Permitted System Activity Logs for Admins (excludes Founder-only executive & Admin Actions logs)
adminRouter.get('/admin/activity-logs', async (req, res) => {
  const { eventType, search } = req.query;
  const params: any[] = [];
  const clauses: string[] = [
    `al.event_type NOT LIKE 'FOUNDER_%'`,
    `al.event_type <> 'ADMIN_ACTION'`,
  ];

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

// Block Admins from global automation override, settings, subscriber edits, Pod moves, role edits, and Pod rotation (Part 1.3)
adminRouter.put('/admin/automation/controller', (req, res) => {
  if (!req.user!.roles.includes('founder')) {
    res.status(403).json({
      error: 'Global automation supervisor settings are restricted exclusively to Founders.',
    });
    return;
  }
  res.status(400).json({ error: 'Use Founders Portal (/founders) to update global automation controls.' });
});

adminRouter.get('/admin/settings', (_req, res) => {
  res.status(403).json({
    error: 'Global system settings, subscription plans, and discount configurations are restricted exclusively to Founders.',
  });
});

adminRouter.put('/admin/settings', (_req, res) => {
  res.status(403).json({
    error: 'Global system settings, subscription plans, and discount configurations are restricted exclusively to Founders.',
  });
});

adminRouter.post('/admin/members/:userId/subscribers', (_req, res) => {
  res.status(403).json({
    error: 'Subscriber count overrides are restricted exclusively to Founders.',
  });
});

adminRouter.post('/admin/members/:userId/pod', (_req, res) => {
  res.status(403).json({
    error: 'Manual Pod assignment changes are restricted exclusively to Founders.',
  });
});

adminRouter.post('/admin/pods/rotate', (_req, res) => {
  res.status(403).json({
    error: '90-day Pod rotation is system-scheduled and overseen exclusively by Founders.',
  });
});

adminRouter.post('/admin/members/:userId/roles', (_req, res) => {
  res.status(403).json({
    error: 'Appointing or modifying Admin and platform roles is restricted exclusively to Founders.',
  });
});

// 2. Member Directory Inspection & Permitted Status Support
adminRouter.get('/admin/members', async (req, res) => {
  const { search, status, podId, supervisedOnly } = req.query;
  const params: any[] = [];
  const clauses: string[] = [
    `NOT EXISTS (
       SELECT 1 FROM user_roles urf JOIN roles rf ON rf.id = urf.role_id
       WHERE urf.user_id = u.id AND rf.slug = 'founder'
     )`,
  ];

  if (supervisedOnly === 'true' && !req.user!.roles.includes('founder')) {
    params.push(req.user!.id);
    clauses.push(`pods.supervising_admin_id = $${params.length}`);
  }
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
       u.created_at,
       p.full_name,
       p.display_name,
       p.city,
       p.country,
       cp.member_status,
       cp.current_rank,
       cp.warnings_90d_count,
       cp.membership_status,
       cp.subscription_plan,
       cp.subscription_expires_at,
       cp.referral_value_earned,
       n.name AS niche_name,
       yc.channel_name,
       yc.channel_handle,
       yc.channel_url,
       yc.verification_mode,
       yc.google_oauth_verified,
       yc.subscribers_count,
       yc.videos_count,
       pm.pod_id,
       pods.pod_number,
       pods.name AS pod_name,
       pods.supervising_admin_id,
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
     ORDER BY pods.pod_number ASC NULLS LAST, cp.created_at ASC`,
    params
  );

  res.json({ members: membersRes.rows });
});

adminRouter.post('/admin/members/:userId/status', async (req, res) => {
  const targetUserId = req.params.userId;
  const { newStatus, reason = 'Status updated by Admin' } = req.body || {};
  const validStatuses = ['ACTIVE', 'WARNING', 'PAUSED', 'SUSPENDED'];
  if (!validStatuses.includes(newStatus)) {
    res.status(400).json({
      error:
        newStatus === 'EVICTED'
          ? 'Permanent account eviction requires Founders authority.'
          : 'Invalid status.',
    });
    return;
  }

  const targetRolesCheck = await query<{ slug: string }>(
    `SELECT r.slug FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1`,
    [targetUserId]
  );
  if (targetRolesCheck.rows.some((r) => r.slug === 'founder')) {
    res.status(403).json({ error: 'Founder accounts cannot be modified by Admins.' });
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

  await query(
    `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by, actor_user_id)
     VALUES ($1, $2, $3, $4, 'ADMIN', $5)`,
    [targetUserId, previousStatus, newStatus, String(reason), req.user!.id]
  );

  await query(
    `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
     VALUES ($1, 'ACCOUNT_STATUS', $2, $3, 'dashboard')`,
    [targetUserId, `Account Status Updated: ${newStatus}`, String(reason)]
  );

  await recordAdminAction(
    req.user!.id,
    `SET_STATUS_${newStatus}`,
    targetUserId,
    'creator_profiles',
    String(reason),
    { previousStatus, newStatus }
  );

  res.json({ message: `Member status updated from ${previousStatus} to ${newStatus}.` });
});

// 3. Supervised Pods View (5 Admins overseeing 6 Pods each — Part 1.1 & Part 5)
adminRouter.get('/admin/pods', async (req, res) => {
  const adminId = req.user!.id;
  const showAll = req.query.scope === 'all' || req.user!.roles.includes('founder');

  const podsRes = await query<any>(
    `SELECT
       pods.*,
       LEAST(40, pods.capacity)::int AS capacity,
       lp.display_name AS leader_name,
       sap.display_name AS supervising_admin_name,
       COUNT(pm.id)::int AS member_count,
       COUNT(pm.id) FILTER (WHERE pm.flagged_inactive = TRUE)::int AS flagged_count
     FROM pods
     LEFT JOIN profiles lp ON lp.user_id = pods.leader_user_id
     LEFT JOIN profiles sap ON sap.user_id = pods.supervising_admin_id
     LEFT JOIN pod_members pm ON pm.pod_id = pods.id
     WHERE ($1::boolean = TRUE OR pods.supervising_admin_id = $2)
     GROUP BY pods.id, lp.display_name, sap.display_name
     ORDER BY pods.pod_number ASC`,
    [showAll, adminId]
  );
  res.json({ pods: podsRes.rows, supervisedByAdminId: adminId });
});

adminRouter.put('/admin/pods/:podId', async (req, res) => {
  const adminId = req.user!.id;
  const podId = String(req.params.podId);
  const { description, whatsappLink } = req.body || {};

  const podCheck = await query<{ supervising_admin_id: string | null }>(
    `SELECT supervising_admin_id FROM pods WHERE id = $1`,
    [podId]
  );
  if (podCheck.rows.length === 0) {
    res.status(404).json({ error: 'Pod not found.' });
    return;
  }
  if (
    !req.user!.roles.includes('founder') &&
    podCheck.rows[0].supervising_admin_id !== adminId
  ) {
    res.status(403).json({
      error: 'You may only update Pod coordination details for the 6 Pods assigned to your Admin account.',
    });
    return;
  }

  await query(
    `UPDATE pods
     SET description = COALESCE($2, description),
         whatsapp_link = COALESCE($3, whatsapp_link)
     WHERE id = $1`,
    [
      podId,
      description !== undefined ? String(description).trim() : null,
      whatsappLink !== undefined ? String(whatsappLink).trim() : null,
    ]
  );

  await recordAdminAction(adminId, 'UPDATE_SUPERVISED_POD', null, 'pods', `Updated Pod ${podId} notes/link`);
  res.json({ message: 'Supervised Pod details saved!' });
});

// 4. Daily Discovery & Accountability Monitoring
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

adminRouter.post('/admin/automation/run', async (req, res) => {
  const { job } = req.body || {};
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
      message: `Daily Discovery Cycle complete: checked ${result.membersProcessed} eligible members and generated ${result.assignmentsCreated} check-ins.`,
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
  res.json({ message: 'Pod & Community Leaderboards recalculated!' });
});

// 5. Reports Queue & 5-Action Escalation Workflow (Part 10 — Dismiss, Resolve, Tag Pod Leader, Contact Pod Leader, Attend to This Later)
adminRouter.get('/admin/reports', async (_req, res) => {
  const [reportsRes, appealsRes] = await Promise.all([
    query<any>(
      `SELECT
         r.*,
         rp.display_name AS reporter_name,
         tp.display_name AS target_name,
         tcp.member_status AS target_status,
         ap.display_name AS admin_name,
         pods.id AS target_pod_id,
         pods.pod_number AS target_pod_number,
         pods.name AS target_pod_name,
         pods.leader_user_id AS current_pod_leader_id,
         plp.display_name AS current_pod_leader_name,
         tplp.display_name AS tagged_pod_leader_name
       FROM reports r
       JOIN profiles rp ON rp.user_id = r.reporter_user_id
       JOIN profiles tp ON tp.user_id = r.target_user_id
       JOIN creator_profiles tcp ON tcp.user_id = r.target_user_id
       LEFT JOIN profiles ap ON ap.user_id = r.assigned_moderator_id
       LEFT JOIN pod_members pm ON pm.user_id = r.target_user_id
       LEFT JOIN pods ON pods.id = pm.pod_id
       LEFT JOIN profiles plp ON plp.user_id = pods.leader_user_id
       LEFT JOIN profiles tplp ON tplp.user_id = r.tagged_pod_leader_id
       ORDER BY
         CASE
           WHEN r.status = 'OPEN' THEN 0
           WHEN r.status = 'UNDER_REVIEW' THEN 1
           WHEN r.status = 'DEFERRED' THEN 2
           ELSE 3
         END ASC,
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

async function executeAdminReportAction(
  adminId: string,
  adminDisplayName: string,
  reportId: string,
  actionType: string,
  note: string
) {
  const repRes = await query<{
    id: string;
    reporter_user_id: string;
    target_user_id: string;
    category: string;
    status: string;
    target_name: string;
    pod_id: string | null;
    pod_number: number | null;
    pod_name: string | null;
    leader_user_id: string | null;
    leader_name: string | null;
    leader_phone_encrypted: string | null;
  }>(
    `SELECT
       r.id,
       r.reporter_user_id,
       r.target_user_id,
       r.category,
       r.status,
       tp.display_name AS target_name,
       pods.id AS pod_id,
       pods.pod_number,
       pods.name AS pod_name,
       pods.leader_user_id,
       plp.display_name AS leader_name,
       plp.phone_encrypted AS leader_phone_encrypted
     FROM reports r
     JOIN profiles tp ON tp.user_id = r.target_user_id
     LEFT JOIN pod_members pm ON pm.user_id = r.target_user_id
     LEFT JOIN pods ON pods.id = pm.pod_id
     LEFT JOIN profiles plp ON plp.user_id = pods.leader_user_id
     WHERE r.id = $1`,
    [reportId]
  );

  if (repRes.rows.length === 0) {
    return { statusCode: 404, body: { error: 'Report not found.' } };
  }

  const rep = repRes.rows[0];
  const prevStatus = rep.status;
  const cleanNote = String(note || '').trim();

  if (actionType === 'RESOLVE' || actionType === 'DISMISS') {
    const newStatus = actionType === 'RESOLVE' ? 'RESOLVED' : 'DISMISSED';
    await query(
      `UPDATE reports
       SET status = $2,
           assigned_moderator_id = $3,
           resolution_note = CASE WHEN $4 <> '' THEN $4 ELSE resolution_note END,
           resolved_at = NOW()
       WHERE id = $1`,
      [reportId, newStatus, adminId, cleanNote]
    );

    await query(
      `INSERT INTO report_audit_logs (
         report_id, reporter_user_id, reported_user_id, action_type, admin_user_id,
         previous_status, new_status, note
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        reportId,
        rep.reporter_user_id,
        rep.target_user_id,
        actionType,
        adminId,
        prevStatus,
        newStatus,
        cleanNote || `Report marked ${newStatus}`,
      ]
    );

    await recordAdminAction(adminId, `REPORT_${newStatus}`, rep.target_user_id, 'reports', cleanNote || `Report ${newStatus}`);
    return { statusCode: 200, body: { ok: true, status: newStatus, newStatus, message: `Report marked ${newStatus}.` } };
  }

  if (actionType === 'TAG_POD_LEADER') {
    if (!rep.leader_user_id) {
      return {
        statusCode: 400,
        body: { error: 'Reported creator is in a Pod without an assigned Pod Leader yet.' },
      };
    }

    const newStatus = prevStatus === 'OPEN' ? 'UNDER_REVIEW' : prevStatus;
    await query(
      `UPDATE reports
       SET tagged_pod_leader_id = $2,
           tagged_at = NOW(),
           assigned_moderator_id = $3,
           status = $4,
           resolution_note = CASE
             WHEN $5 = '' THEN resolution_note
             WHEN COALESCE(resolution_note, '') = '' THEN $5
             ELSE resolution_note || ' | ' || $5
           END
       WHERE id = $1`,
      [reportId, rep.leader_user_id, adminId, newStatus, cleanNote]
    );

    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'REPORT_TAGGED', $2, $3, 'pod_studio')`,
      [
        rep.leader_user_id,
        `Report Tagged to You (${rep.pod_name || 'Your Pod'})`,
        `Admin ${adminDisplayName} tagged you as current Pod Leader on a report involving ${rep.target_name} (${rep.category}). Open Pod Leader Studio to review.${cleanNote ? ` Note: ${cleanNote}` : ''}`,
      ]
    );

    await query(
      `INSERT INTO report_audit_logs (
         report_id, reporter_user_id, reported_user_id, action_type, tagged_pod_leader_id,
         admin_user_id, previous_status, new_status, note
       ) VALUES ($1, $2, $3, 'TAG_POD_LEADER', $4, $5, $6, $7, $8)`,
      [
        reportId,
        rep.reporter_user_id,
        rep.target_user_id,
        rep.leader_user_id,
        adminId,
        prevStatus,
        newStatus,
        cleanNote || `Tagged current Pod Leader ${rep.leader_name || ''} (${rep.pod_name || ''})`,
      ]
    );

    await recordAdminAction(
      adminId,
      'REPORT_TAG_POD_LEADER',
      rep.target_user_id,
      'reports',
      `Tagged current Pod Leader ${rep.leader_name || rep.leader_user_id}`,
      { reportId, targetPodLeaderId: rep.leader_user_id }
    );

    return {
      statusCode: 200,
      body: {
        ok: true,
        status: newStatus,
        newStatus,
        taggedPodLeaderId: rep.leader_user_id,
        taggedPodLeaderName: rep.leader_name,
        message: `Tagged ${rep.leader_name || 'current Pod Leader'} (${rep.pod_name || 'Pod'}) and sent notification.`,
      },
    };
  }

  if (actionType === 'CONTACT_POD_LEADER') {
    if (!rep.leader_user_id) {
      return {
        statusCode: 400,
        body: { error: 'Reported creator does not have an assigned Pod Leader to contact.' },
      };
    }

    // Preserves report status unchanged (Part 10.1)
    await query(
      `UPDATE reports
       SET contacted_pod_leader_at = NOW(),
           assigned_moderator_id = $2
       WHERE id = $1`,
      [reportId, adminId]
    );

    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'ADMIN_MESSAGE', $2, $3, 'pod_studio')`,
      [
        rep.leader_user_id,
        `Admin Follow-Up Request (${rep.pod_name || 'Your Pod'})`,
        `Admin ${adminDisplayName} initiated follow-up outreach regarding ${rep.target_name} in ${rep.pod_name || 'your Pod'}.${cleanNote ? ` Message: ${cleanNote}` : ''}`,
      ]
    );

    const whatsappOutreachUrl = buildWhatsAppOutreachUrl(
      decryptAtRest(rep.leader_phone_encrypted),
      rep.leader_name || 'Pod Leader',
      rep.pod_name || 'GEN V Pod'
    );

    await query(
      `INSERT INTO report_audit_logs (
         report_id, reporter_user_id, reported_user_id, action_type, tagged_pod_leader_id,
         admin_user_id, previous_status, new_status, note
       ) VALUES ($1, $2, $3, 'CONTACT_POD_LEADER', $4, $5, $6, $6, $7)`,
      [
        reportId,
        rep.reporter_user_id,
        rep.target_user_id,
        rep.leader_user_id,
        adminId,
        prevStatus,
        cleanNote || `Outreach intent logged for Pod Leader ${rep.leader_name || ''} (report status preserved as ${prevStatus})`,
      ]
    );

    await recordAdminAction(
      adminId,
      'REPORT_CONTACT_POD_LEADER',
      rep.target_user_id,
      'reports',
      `Contacted Pod Leader ${rep.leader_name || rep.leader_user_id} (status kept ${prevStatus})`,
      { reportId, targetPodLeaderId: rep.leader_user_id }
    );

    return {
      statusCode: 200,
      body: {
        ok: true,
        status: prevStatus,
        newStatus: prevStatus,
        podLeaderName: rep.leader_name,
        whatsappOutreachUrl,
        message: `Outreach to ${rep.leader_name || 'Pod Leader'} logged with timestamp. Report status remains ${prevStatus}.`,
      },
    };
  }

  if (actionType === 'ATTEND_LATER') {
    const newStatus = 'DEFERRED';
    await query(
      `UPDATE reports
       SET status = 'DEFERRED',
           deferred_at = NOW(),
           assigned_moderator_id = $2,
           resolution_note = CASE
             WHEN $3 = '' THEN resolution_note
             WHEN COALESCE(resolution_note, '') = '' THEN $3
             ELSE resolution_note || ' | ' || $3
           END
       WHERE id = $1`,
      [reportId, adminId, cleanNote]
    );

    await query(
      `INSERT INTO report_audit_logs (
         report_id, reporter_user_id, reported_user_id, action_type, admin_user_id,
         previous_status, new_status, note
       ) VALUES ($1, $2, $3, 'ATTEND_LATER', $4, $5, 'DEFERRED', $6)`,
      [
        reportId,
        rep.reporter_user_id,
        rep.target_user_id,
        adminId,
        prevStatus,
        cleanNote || 'Deferred via Attend to This Later',
      ]
    );

    await recordAdminAction(
      adminId,
      'REPORT_ATTEND_LATER',
      rep.target_user_id,
      'reports',
      cleanNote || `Deferred report ${reportId} for later attention`
    );

    return {
      statusCode: 200,
      body: {
        ok: true,
        status: newStatus,
        newStatus,
        message: 'Report marked "Attend to This Later" and kept open in your queue.',
      },
    };
  }

  return { statusCode: 400, body: { error: 'Unsupported report action.' } };
}

adminRouter.post('/admin/reports/:id/action', async (req, res) => {
  const { action, note = '' } = req.body || {};
  const normalized = String(action || '').toUpperCase();
  const outcome = await executeAdminReportAction(
    req.user!.id,
    req.user!.displayName,
    String(req.params.id),
    normalized,
    String(note || '')
  );
  res.status(outcome.statusCode).json(outcome.body);
});

adminRouter.post('/admin/reports/:id/resolve', async (req, res) => {
  const { status, resolutionNote = '' } = req.body || {};
  const mapped =
    status === 'RESOLVED'
      ? 'RESOLVE'
      : status === 'DISMISSED'
      ? 'DISMISS'
      : status === 'DEFERRED'
      ? 'ATTEND_LATER'
      : '';
  if (!mapped) {
    res.status(400).json({ error: 'Invalid report resolution action.' });
    return;
  }
  const outcome = await executeAdminReportAction(
    req.user!.id,
    req.user!.displayName,
    String(req.params.id),
    mapped,
    String(resolutionNote || '')
  );
  res.status(outcome.statusCode).json(outcome.body);
});

adminRouter.post('/admin/appeals/:id/decide', async (req, res) => {
  const { decision, decisionNote = '' } = req.body || {};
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
       VALUES ($1, 'PAUSED', 'ACTIVE', $2, 'ADMIN', $3)`,
      [uid, `Appeal approved: ${decisionNote}`, req.user!.id]
    );
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'ACCOUNT_STATUS', 'Your Appeal Was Approved!', $2, 'dashboard')`,
      [uid, `Admin note: ${decisionNote || 'Account restored to ACTIVE status.'}`]
    );
  }

  res.json({ message: `Appeal ${decision.toLowerCase()}!` });
});

// 6. Custom Niches & Sub-Niches
adminRouter.post('/admin/niches', async (req, res) => {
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

adminRouter.post('/admin/niches/:nicheId/sub-niches', async (req, res) => {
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
});

// 7. Broadcast & Messages Composer — Mandatory Founder Approval Before Delivery (Part 11)
adminRouter.get('/admin/broadcast-recipients', async (_req, res) => {
  const [creatorsRes, podLeadersRes] = await Promise.all([
    query<any>(
      `SELECT u.id AS user_id, p.display_name, u.email, pods.pod_number, pods.name AS pod_name
       FROM creator_profiles cp
       JOIN users u ON u.id = cp.user_id
       JOIN profiles p ON p.user_id = cp.user_id
       LEFT JOIN pod_members pm ON pm.user_id = cp.user_id
       LEFT JOIN pods ON pods.id = pm.pod_id
       WHERE cp.member_status <> 'EVICTED'
         AND NOT EXISTS (
           SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
           WHERE ur.user_id = u.id AND r.slug = 'founder'
         )
       ORDER BY p.display_name ASC`
    ),
    query<any>(
      `SELECT DISTINCT u.id AS user_id, p.display_name, u.email, pods.pod_number, pods.name AS pod_name
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       JOIN users u ON u.id = ur.user_id
       JOIN profiles p ON p.user_id = u.id
       LEFT JOIN pods ON pods.leader_user_id = u.id
       WHERE r.slug = 'pod_leader'
       ORDER BY p.display_name ASC`
    ),
  ]);

  res.json({
    creators: creatorsRes.rows,
    podLeaders: podLeadersRes.rows,
  });
});

adminRouter.get('/admin/broadcasts', async (req, res) => {
  const list = await query<any>(
    `SELECT
       m.id,
       m.recipient_scope,
       m.recipient_user_id,
       m.subject,
       m.body,
       m.message_type,
       m.approval_status,
       m.approved_at,
       m.rejection_reason,
       m.dispatched_at AS delivered_at,
       m.recipient_count,
       m.created_at,
       rp.display_name AS recipient_name,
       fp.display_name AS reviewed_by_founder_name
     FROM messages m
     LEFT JOIN profiles rp ON rp.user_id = m.recipient_user_id
     LEFT JOIN profiles fp ON fp.user_id = m.approved_by_founder_id
     WHERE m.sender_user_id = $1
     ORDER BY m.created_at DESC
     LIMIT 40`,
    [req.user!.id]
  );

  res.json({ broadcasts: list.rows });
});

adminRouter.post('/admin/broadcast', async (req, res) => {
  const {
    recipientScope = 'ALL_CREATORS',
    recipientUserId = null,
    messageType = 'BROADCAST',
    subject,
    body,
    emailDelivery = 'in_app',
  } = req.body || {};

  const validEmailDelivery = ['in_app', 'email', 'both'];
  const cleanEmailDelivery = validEmailDelivery.includes(String(emailDelivery))
    ? String(emailDelivery)
    : 'in_app';

  const validScopes = [
    'ALL_CREATORS',
    'INDIVIDUAL_CREATOR',
    'INDIVIDUAL_POD_LEADER',
    'ALL_POD_LEADERS',
  ];
  if (!validScopes.includes(String(recipientScope))) {
    res.status(400).json({
      error:
        'Select a valid target scope: All Creators, Individual Creator, Individual Pod Leader, or All Pod Leaders.',
    });
    return;
  }

  const cleanTitle = String(subject || '').trim();
  const cleanBody = String(body || '').trim();
  if (!cleanTitle || !cleanBody) {
    res.status(400).json({ error: 'Message title and message body are required.' });
    return;
  }

  if (
    (recipientScope === 'INDIVIDUAL_CREATOR' || recipientScope === 'INDIVIDUAL_POD_LEADER') &&
    !recipientUserId
  ) {
    res.status(400).json({ error: 'Select the individual recipient before submitting for approval.' });
    return;
  }

  if (recipientScope === 'INDIVIDUAL_POD_LEADER' && recipientUserId) {
    const plCheck = await query<{ ok: number }>(
      `SELECT 1 AS ok FROM user_roles ur JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = $1 AND r.slug = 'pod_leader' LIMIT 1`,
      [recipientUserId]
    );
    if (plCheck.rows.length === 0) {
      res.status(400).json({ error: 'Selected recipient is not an active Pod Leader.' });
      return;
    }
  }

  const ins = await query<{ id: string }>(
    `INSERT INTO messages (
       sender_user_id, recipient_scope, recipient_user_id, subject, body,
       message_type, approval_status, recipient_count, email_delivery
     ) VALUES ($1, $2, $3, $4, $5, $6, 'PENDING_APPROVAL', 0, $7)
     RETURNING id`,
    [
      req.user!.id,
      recipientScope,
      recipientUserId || null,
      cleanTitle,
      cleanBody,
      messageType === 'WARNING' || messageType === 'DIRECT' ? messageType : 'BROADCAST',
      cleanEmailDelivery,
    ]
  );

  await recordAdminAction(
    req.user!.id,
    'SUBMIT_BROADCAST_FOR_APPROVAL',
    recipientUserId || null,
    'messages',
    `${recipientScope}: "${cleanTitle}" submitted for Founder approval (email delivery: ${cleanEmailDelivery})`,
    { messageId: ins.rows[0].id, recipientScope, emailDelivery: cleanEmailDelivery }
  );

  res.status(201).json({
    id: ins.rows[0].id,
    approvalStatus: 'PENDING_APPROVAL',
    emailDelivery: cleanEmailDelivery,
    message:
      'Broadcast submitted for Founder approval. It will ONLY be delivered to recipients once approved by a Founder.',
  });
});
