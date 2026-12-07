import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db/client.js';
import { decryptAtRest } from '../lib/crypto.js';
import { validateEmail } from '../lib/validation.js';
import { requireFounderPortal } from '../middleware/auth.js';
import { issueFoundersSessionToken } from '../services/sessionSnapshot.js';
import {
  checkQuarterlyPodAudits,
  ensureAutonomousEngineTick,
  getAutomationControllerState,
  logActivity,
  recalculateLeaderboards,
  runAccountabilityStatusEngine,
  runDailyAssignmentCycleForAll,
  updateAutomationControllerState,
} from '../services/engine.js';
import { getYouTubeIntegrationStatus } from '../services/youtube.js';

export const foundersRouter = Router();

function slugifyRole(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

async function recordFounderAction(
  founderId: string,
  actionType: string,
  targetUserId: string | null,
  targetEntity: string,
  reason: string,
  metadata: Record<string, any> = {}
) {
  await query(
    `INSERT INTO admin_actions (admin_user_id, action_type, target_user_id, target_entity, reason, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [founderId, `FOUNDER_${actionType}`, targetUserId, targetEntity, reason, JSON.stringify(metadata)]
  );
  await logActivity(founderId, `FOUNDER_${actionType}`, {
    targetUserId,
    targetEntity,
    reason,
    ...metadata,
  });
}

// 1. Isolated Founders Authentication (POST /api/founders/auth/login)
foundersRouter.post('/founders/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  const emailCheck = validateEmail(email);
  if (!emailCheck.valid || !password) {
    res.status(400).json({ error: 'Enter your Founder email and password.' });
    return;
  }

  const uRes = await query<{
    id: string;
    email: string;
    password_hash: string;
    display_name: string | null;
    full_name: string | null;
    roles: string[];
  }>(
    `SELECT
       u.id,
       u.email,
       u.password_hash,
       p.display_name,
       p.full_name,
       COALESCE(
         ARRAY(
           SELECT r.slug FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
           WHERE ur.user_id = u.id
         ),
         ARRAY[]::text[]
       ) AS roles
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE u.email = $1`,
    [emailCheck.normalized]
  );

  if (uRes.rows.length === 0) {
    res.status(401).json({ error: 'Invalid Founder credentials.' });
    return;
  }

  const row = uRes.rows[0];
  const validPass = await bcrypt.compare(String(password), row.password_hash);
  if (!validPass) {
    res.status(401).json({ error: 'Invalid Founder credentials.' });
    return;
  }

  if (!row.roles.includes('founder')) {
    await logActivity(row.id, 'FOUNDER_PORTAL_ACCESS_DENIED', { email: row.email });
    res.status(403).json({
      error: 'Access denied. Only authorized Founders may sign in to the Founders Portal.',
    });
    return;
  }

  await query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [row.id]);
  const token = await issueFoundersSessionToken(res, row.id);
  await logActivity(row.id, 'FOUNDER_PORTAL_LOGIN', { email: row.email });

  res.json({
    token,
    founder: {
      id: row.id,
      email: row.email,
      fullName: row.full_name || row.display_name || 'Founder',
      displayName: row.display_name || 'Founder',
      roles: row.roles,
    },
  });
});

foundersRouter.post('/founders/auth/logout', (_req, res) => {
  res.clearCookie('genv_founders_session', { path: '/' });
  res.json({ message: 'Signed out of Founders Portal.' });
});

// All subsequent /api/founders/* routes strictly enforce isolated Founder authorization
foundersRouter.use('/founders', requireFounderPortal);

foundersRouter.get('/founders/me', async (req, res) => {
  const f = req.founderUser!;
  res.json({
    founder: {
      id: f.id,
      email: f.email,
      displayName: f.displayName,
      roles: f.roles,
    },
  });
});

// 2. Comprehensive Founders Platform Command Overview
foundersRouter.get('/founders/overview', async (_req, res) => {
  await ensureAutonomousEngineTick(false);
  const todayStr = new Date().toISOString().slice(0, 10);

  const [
    metricsRes,
    rolesRes,
    usersRes,
    podsRes,
    settingsRes,
    logsRes,
    actionsRes,
    autoCtrl,
  ] = await Promise.all([
    query<any>(
      `SELECT
         (SELECT COUNT(*)::int FROM users) AS total_users,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'ACTIVE') AS active_creators,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'WARNING') AS warning_creators,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'PAUSED') AS paused_creators,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'SUSPENDED') AS suspended_creators,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'EVICTED') AS evicted_creators,
         (SELECT COUNT(DISTINCT ur.user_id)::int FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.permission_tier IN ('admin_moderator', 'community_admin')) AS total_admins,
         (SELECT COUNT(DISTINCT ur.user_id)::int FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.slug = 'pod_leader') AS total_pod_leaders,
         (SELECT COUNT(*)::int FROM pods WHERE is_active = TRUE) AS active_pods,
         (SELECT COUNT(*)::int FROM pods) AS total_pods,
         (SELECT COUNT(*)::int FROM assignments WHERE cycle_date = $1::date) AS assignments_today,
         (SELECT COUNT(*)::int FROM assignments WHERE cycle_date = $1::date AND status = 'VERIFIED') AS verified_today,
         (SELECT COALESCE(SUM(amount_ngn), 0)::int FROM subscription_payments WHERE status = 'PAID') AS total_revenue_ngn,
         (SELECT COUNT(*)::int FROM subscription_payments WHERE status = 'PAID') AS paid_subscriptions_count,
         (SELECT COUNT(*)::int FROM reports WHERE status IN ('OPEN', 'UNDER_REVIEW')) AS open_reports,
         (SELECT COUNT(*)::int FROM appeals WHERE status IN ('OPEN', 'UNDER_REVIEW')) AS open_appeals`,
      [todayStr]
    ),
    query<any>(
      `SELECT
         r.id,
         r.slug,
         r.name,
         r.description,
         r.permission_tier,
         r.is_system_role,
         r.created_at,
         COUNT(ur.id)::int AS assigned_count
       FROM roles r
       LEFT JOIN user_roles ur ON ur.role_id = r.id
       GROUP BY r.id
       ORDER BY r.is_system_role DESC, r.id ASC`
    ),
    query<any>(
      `SELECT
         u.id AS user_id,
         u.email,
         u.is_demo,
         u.created_at,
         p.full_name,
         p.display_name,
         p.city,
         p.country,
         p.timezone,
         p.phone_encrypted,
         p.alt_phone_encrypted,
         cp.member_status,
         cp.current_rank,
         cp.current_streak,
         cp.reciprocity_balance,
         cp.membership_status,
         n.name AS niche_name,
         yc.channel_name,
         yc.channel_handle,
         yc.subscribers_count,
         pm.pod_id,
         pods.pod_number,
         pods.name AS pod_name,
         COALESCE(
           ARRAY(
             SELECT r.slug FROM user_roles ur
             JOIN roles r ON r.id = ur.role_id
             WHERE ur.user_id = u.id
             ORDER BY r.id ASC
           ),
           ARRAY[]::text[]
         ) AS roles
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       LEFT JOIN creator_profiles cp ON cp.user_id = u.id
       LEFT JOIN niches n ON n.id = cp.primary_niche_id
       LEFT JOIN youtube_channels yc ON yc.user_id = u.id
       LEFT JOIN pod_members pm ON pm.user_id = u.id
       LEFT JOIN pods ON pods.id = pm.pod_id
       ORDER BY
         CASE WHEN EXISTS (
           SELECT 1 FROM user_roles ur2 JOIN roles r2 ON r2.id = ur2.role_id
           WHERE ur2.user_id = u.id AND r2.slug = 'founder'
         ) THEN 0 ELSE 1 END ASC,
         u.created_at ASC`
    ),
    query<any>(
      `SELECT
         pods.*,
         lp.display_name AS leader_name,
         COUNT(pm.id)::int AS member_count
       FROM pods
       LEFT JOIN profiles lp ON lp.user_id = pods.leader_user_id
       LEFT JOIN pod_members pm ON pm.pod_id = pods.id
       GROUP BY pods.id, lp.display_name
       ORDER BY pods.pod_number ASC`
    ),
    query<any>(`SELECT key, value_json, description, updated_at FROM system_settings ORDER BY key ASC`),
    query<any>(
      `SELECT al.id, al.event_type, al.metadata, al.created_at, p.display_name, u.email
       FROM activity_logs al
       LEFT JOIN users u ON u.id = al.user_id
       LEFT JOIN profiles p ON p.user_id = al.user_id
       ORDER BY al.created_at DESC
       LIMIT 100`
    ),
    query<any>(
      `SELECT aa.id, aa.action_type, aa.target_entity, aa.reason, aa.metadata, aa.created_at, p.display_name AS actor_name
       FROM admin_actions aa
       LEFT JOIN profiles p ON p.user_id = aa.admin_user_id
       ORDER BY aa.created_at DESC
       LIMIT 50`
    ),
    getAutomationControllerState(),
  ]);

  const users = usersRes.rows.map((u) => {
    const { phone_encrypted, alt_phone_encrypted, ...rest } = u;
    return {
      ...rest,
      whatsappPhone: decryptAtRest(phone_encrypted) || '',
      altPhone: decryptAtRest(alt_phone_encrypted) || '',
    };
  });

  res.json({
    metrics: metricsRes.rows[0],
    roles: rolesRes.rows,
    users,
    pods: podsRes.rows,
    settings: settingsRes.rows,
    integration: getYouTubeIntegrationStatus(),
    automationController: autoCtrl,
    activityLogs: logsRes.rows,
    adminActions: actionsRes.rows,
  });
});

// 3. Create Custom Administrative Role (POST /api/founders/roles)
foundersRouter.post('/founders/roles', async (req, res) => {
  const founderId = req.founderUser!.id;
  const { name, slug, permissionTier = 'admin_moderator', description, assignToUserId } = req.body || {};

  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (!cleanName || cleanName.length < 2) {
    res.status(400).json({ error: 'Role name is required.' });
    return;
  }

  const validTiers = ['creator', 'pod_leader', 'admin_moderator', 'community_admin'];
  if (!validTiers.includes(String(permissionTier))) {
    res.status(400).json({ error: 'Select a valid permission tier for the administrative role.' });
    return;
  }

  const cleanSlug = slugifyRole(slug ? String(slug) : cleanName);
  if (!cleanSlug || cleanSlug.length < 2) {
    res.status(400).json({ error: 'Role identifier must contain valid letters or numbers.' });
    return;
  }

  const exists = await query(`SELECT id FROM roles WHERE slug = $1`, [cleanSlug]);
  if (exists.rows.length > 0) {
    res.status(409).json({ error: `A role with identifier "${cleanSlug}" already exists.` });
    return;
  }

  const cleanDesc =
    typeof description === 'string' && description.trim()
      ? description.trim()
      : `${cleanName} (${permissionTier} permissions)`;

  const ins = await query<{ id: number }>(
    `INSERT INTO roles (slug, name, description, permission_tier, is_system_role)
     VALUES ($1, $2, $3, $4, FALSE)
     RETURNING id`,
    [cleanSlug, cleanName, cleanDesc, permissionTier]
  );

  if (assignToUserId) {
    await query(
      `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [String(assignToUserId), ins.rows[0].id, founderId]
    );
  }

  await recordFounderAction(
    founderId,
    'CREATE_ADMIN_ROLE',
    assignToUserId ? String(assignToUserId) : null,
    'roles',
    `Created role "${cleanName}" (${cleanSlug}) with tier ${permissionTier}`,
    { slug: cleanSlug, permissionTier }
  );

  res.status(201).json({
    roleId: ins.rows[0].id,
    slug: cleanSlug,
    message: `Administrative role "${cleanName}" created.`,
  });
});

// 4. Remove Administrative Role (DELETE /api/founders/roles/:roleId)
foundersRouter.delete('/founders/roles/:roleId', async (req, res) => {
  const founderId = req.founderUser!.id;
  const roleId = Number(req.params.roleId);

  const rRes = await query<{ id: number; slug: string; name: string; is_system_role: boolean }>(
    `SELECT id, slug, name, is_system_role FROM roles WHERE id = $1`,
    [roleId]
  );
  if (rRes.rows.length === 0) {
    res.status(404).json({ error: 'Role not found.' });
    return;
  }
  if (rRes.rows[0].is_system_role) {
    res.status(400).json({
      error: `"${rRes.rows[0].name}" is a core platform role and cannot be deleted. You can unassign it from individual users instead.`,
    });
    return;
  }

  await query(`DELETE FROM roles WHERE id = $1`, [roleId]);
  await recordFounderAction(
    founderId,
    'DELETE_ADMIN_ROLE',
    null,
    'roles',
    `Removed administrative role "${rRes.rows[0].name}" (${rRes.rows[0].slug})`
  );

  res.json({ message: `Administrative role "${rRes.rows[0].name}" removed.` });
});

// 5. Assign, Change, Promote, Demote, Appoint Admin, or Remove Admin on Any User
foundersRouter.post('/founders/users/:userId/roles', async (req, res) => {
  const founderId = req.founderUser!.id;
  const targetUserId = String(req.params.userId);
  const { roles, reason = 'Role assignment updated by Founder' } = req.body || {};

  if (!Array.isArray(roles) || roles.length === 0) {
    res.status(400).json({ error: 'Select at least one role for the user.' });
    return;
  }

  // Prevent accidentally removing 'founder' from your own active account
  if (targetUserId === founderId && !roles.includes('founder')) {
    res.status(400).json({ error: 'You cannot remove the Founder role from your own active account.' });
    return;
  }

  const prevRes = await query<{ slug: string }>(
    `SELECT r.slug FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1`,
    [targetUserId]
  );
  const previousRoles = prevRes.rows.map((r) => r.slug);

  await query(`DELETE FROM user_roles WHERE user_id = $1`, [targetUserId]);
  for (const slug of roles) {
    const rRes = await query<{ id: number }>(`SELECT id FROM roles WHERE slug = $1`, [String(slug)]);
    if (rRes.rows[0]) {
      await query(
        `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [targetUserId, rRes.rows[0].id, founderId]
      );
    }
  }

  await recordFounderAction(
    founderId,
    'UPDATE_USER_ROLES',
    targetUserId,
    'user_roles',
    String(reason),
    { previousRoles, newRoles: roles }
  );

  res.json({
    message: `Updated user roles: ${roles.join(', ')}.`,
  });
});

// 6. Founder Account Status Intervention on Any User
foundersRouter.post('/founders/users/:userId/status', async (req, res) => {
  const founderId = req.founderUser!.id;
  const targetUserId = String(req.params.userId);
  const { newStatus, reason = 'Executive status intervention by Founder' } = req.body || {};

  const validStatuses = ['ACTIVE', 'WARNING', 'PAUSED', 'SUSPENDED', 'EVICTED'];
  if (!validStatuses.includes(String(newStatus))) {
    res.status(400).json({ error: 'Select a valid member status.' });
    return;
  }

  const prevRes = await query<{ member_status: string }>(
    `SELECT member_status FROM creator_profiles WHERE user_id = $1`,
    [targetUserId]
  );
  if (prevRes.rows.length === 0) {
    res.status(404).json({ error: 'User profile not found.' });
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
     VALUES ($1, $2, $3, $4, 'FOUNDER', $5)`,
    [targetUserId, previousStatus, newStatus, String(reason), founderId]
  );

  await query(
    `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
     VALUES ($1, 'ACCOUNT_STATUS', $2, $3, 'dashboard')`,
    [targetUserId, `Account Status Updated: ${newStatus}`, String(reason)]
  );

  await recordFounderAction(founderId, `SET_STATUS_${newStatus}`, targetUserId, 'creator_profiles', String(reason), {
    previousStatus,
    newStatus,
  });

  res.json({ message: `Status updated from ${previousStatus} to ${newStatus}.` });
});

// 7. Founder Pod Governance & Pod Leader Assignment
foundersRouter.put('/founders/pods/:podId', async (req, res) => {
  const founderId = req.founderUser!.id;
  const podId = String(req.params.podId);
  const { name, capacity, whatsappLink, isActive, leaderUserId } = req.body || {};

  await query(
    `UPDATE pods
     SET name = COALESCE($2, name),
         capacity = COALESCE($3, capacity),
         whatsapp_link = COALESCE($4, whatsapp_link),
         is_active = COALESCE($5, is_active),
         leader_user_id = CASE WHEN $6::text IS NOT NULL THEN NULLIF($6::text, '')::uuid ELSE leader_user_id END
     WHERE id = $1`,
    [
      podId,
      name ? String(name).trim() : null,
      capacity ? Number(capacity) : null,
      whatsappLink !== undefined ? String(whatsappLink).trim() : null,
      isActive !== undefined ? Boolean(isActive) : null,
      leaderUserId !== undefined ? String(leaderUserId || '') : null,
    ]
  );

  if (leaderUserId) {
    await query(
      `INSERT INTO pod_members (pod_id, user_id, role_in_pod)
       VALUES ($1, $2, 'POD_LEADER')
       ON CONFLICT (user_id) DO UPDATE SET pod_id = EXCLUDED.pod_id, role_in_pod = 'POD_LEADER'`,
      [podId, String(leaderUserId)]
    );
    const plRole = await query<{ id: number }>(`SELECT id FROM roles WHERE slug = 'pod_leader'`);
    if (plRole.rows[0]) {
      await query(
        `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [String(leaderUserId), plRole.rows[0].id, founderId]
      );
    }
  }

  await recordFounderAction(founderId, 'UPDATE_POD', leaderUserId || null, 'pods', `Updated Pod ${podId}`);
  res.json({ message: 'Pod configuration saved.' });
});

// 8. Founder Automation Controls & System Interventions
foundersRouter.put('/founders/automation', async (req, res) => {
  const founderId = req.founderUser!.id;
  const {
    enabled,
    pausedByAdmin,
    overrideReason,
    dailyDistributionEnabled,
    accountabilityEnforcementEnabled,
    leaderboardSyncEnabled,
    quarterlyAuditAlertsEnabled,
  } = req.body || {};

  const patch: Record<string, any> = {};
  if (typeof enabled === 'boolean') patch.enabled = enabled;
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

  const updated = await updateAutomationControllerState(patch, founderId);
  await recordFounderAction(
    founderId,
    'AUTOMATION_CONFIG_CHANGED',
    null,
    'automation_controller',
    updated.overrideReason || 'Founder updated automation supervisor settings',
    patch
  );

  res.json({
    automationController: updated,
    message: 'Automation controls updated.',
  });
});

foundersRouter.post('/founders/interventions/run', async (req, res) => {
  const founderId = req.founderUser!.id;
  const { action } = req.body || {};

  if (action === 'FORCE_DAILY_DISTRIBUTION') {
    const result = await runDailyAssignmentCycleForAll();
    await recordFounderAction(
      founderId,
      'INTERVENTION_DAILY_DISTRIBUTION',
      null,
      'assignments',
      `Distributed ${result.assignmentsCreated} assignments across ${result.membersProcessed} members`
    );
    res.json({
      message: `Distributed ${result.assignmentsCreated} new assignments across ${result.membersProcessed} eligible creators.`,
    });
    return;
  }

  if (action === 'FORCE_ACCOUNTABILITY_SCAN') {
    const result = await runAccountabilityStatusEngine();
    const audits = await checkQuarterlyPodAudits();
    await recordFounderAction(
      founderId,
      'INTERVENTION_ACCOUNTABILITY_SCAN',
      null,
      'creator_profiles',
      `Warnings: ${result.warningsIssued}, Paused: ${result.pausedIssued}, Suspended: ${result.suspendedIssued}, Audit alerts: ${audits}`
    );
    res.json({
      message: `Status & Quarterly Audit scan complete (${result.warningsIssued} warnings, ${result.pausedIssued} pauses, ${result.suspendedIssued} suspensions, ${audits} audit alerts).`,
    });
    return;
  }

  if (action === 'RECALCULATE_LEADERBOARDS') {
    await recalculateLeaderboards();
    await recordFounderAction(
      founderId,
      'INTERVENTION_RECALCULATE_RANKINGS',
      null,
      'ranking',
      'Recalculated community and pod consistency rankings'
    );
    res.json({ message: 'Community and Pod rankings recalculated.' });
    return;
  }

  res.status(400).json({ error: 'Unknown intervention action.' });
});

// 9. Founder Platform Settings & Executive Broadcast
foundersRouter.put('/founders/settings', async (req, res) => {
  const founderId = req.founderUser!.id;
  const { updates, runtimeYoutubeApiKey } = req.body || {};

  if (updates && typeof updates === 'object') {
    for (const [key, val] of Object.entries(updates)) {
      if (key === 'automation_controller' || key === 'organization_meta') continue;
      const numVal = Number(val);
      if (Number.isFinite(numVal)) {
        await query(
          `UPDATE system_settings
           SET value_json = $2::jsonb, updated_by = $3, updated_at = NOW()
           WHERE key = $1`,
          [key, JSON.stringify({ value: numVal }), founderId]
        );
      }
    }
  }

  if (runtimeYoutubeApiKey !== undefined && String(runtimeYoutubeApiKey).trim()) {
    process.env.YOUTUBE_API_KEY = String(runtimeYoutubeApiKey).trim();
  }

  await recordFounderAction(founderId, 'UPDATE_SETTINGS', null, 'system_settings', 'Updated platform settings');
  res.json({
    message: 'Platform settings updated.',
    integration: getYouTubeIntegrationStatus(),
  });
});

foundersRouter.post('/founders/broadcast', async (req, res) => {
  const founderId = req.founderUser!.id;
  const { recipientScope = 'ALL_CREATORS', subject, body } = req.body || {};

  if (!subject || !body) {
    res.status(400).json({ error: 'Subject and message body are required.' });
    return;
  }

  let targetsSql = `SELECT user_id FROM creator_profiles WHERE member_status <> 'EVICTED'`;
  if (recipientScope === 'POD_LEADERS') {
    targetsSql = `SELECT DISTINCT ur.user_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.slug = 'pod_leader'`;
  } else if (recipientScope === 'ADMINS') {
    targetsSql = `SELECT DISTINCT ur.user_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.permission_tier IN ('admin_moderator', 'community_admin')`;
  }

  const recipients = await query<{ user_id: string }>(targetsSql);
  for (const rec of recipients.rows) {
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'ADMIN_MESSAGE', $2, $3, 'dashboard')`,
      [rec.user_id, `[Founders Notice] ${String(subject).trim()}`, String(body).trim()]
    );
  }

  await recordFounderAction(
    founderId,
    'EXECUTIVE_BROADCAST',
    null,
    'notifications',
    `${recipientScope}: ${String(subject).trim()} (${recipients.rows.length} recipients)`
  );

  res.json({ message: `Directive sent to ${recipients.rows.length} recipient(s).` });
});
