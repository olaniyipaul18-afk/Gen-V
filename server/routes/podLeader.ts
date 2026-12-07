import { Router } from 'express';
import { query } from '../db/client.js';
import { decryptAtRest } from '../lib/crypto.js';
import { buildWhatsAppOutreachUrl } from '../lib/validation.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { logActivity } from '../services/engine.js';

export const podLeaderRouter = Router();

podLeaderRouter.use(requireAuth, requireRole('pod_leader', 'admin_moderator', 'community_admin', 'founder'));

async function resolveManagedPodId(userId: string, roles: string[], requestedPodId?: string) {
  const isAdmin =
    roles.includes('admin_moderator') ||
    roles.includes('community_admin') ||
    roles.includes('founder');
  if (requestedPodId && isAdmin) {
    return requestedPodId;
  }
  const ownLead = await query<{ id: string }>(
    `SELECT id FROM pods WHERE leader_user_id = $1 ORDER BY pod_number ASC LIMIT 1`,
    [userId]
  );
  if (ownLead.rows[0]?.id) return ownLead.rows[0].id;

  if (isAdmin) {
    const firstActive = await query<{ id: string }>(
      `SELECT id FROM pods WHERE is_active = TRUE ORDER BY pod_number ASC LIMIT 1`
    );
    return firstActive.rows[0]?.id || null;
  }
  return null;
}

// Pod Leader Studio Overview (no manual verification proofs, no pause permissions, no Balance/Leader Action columns)
podLeaderRouter.get('/pod-leader/overview', async (req, res) => {
  const podId = await resolveManagedPodId(
    req.user!.id,
    req.user!.roles,
    req.query.podId as string | undefined
  );

  if (!podId) {
    res.json({ pod: null, members: [] });
    return;
  }

  const [podRes, membersRes] = await Promise.all([
    query<any>(
      `SELECT
         pods.*,
         COALESCE(
           pods.next_policy_audit_due_at,
           COALESCE(pods.last_policy_audit_at, pods.created_at) + INTERVAL '90 days'
         ) AS computed_next_audit_due_at
       FROM pods
       WHERE id = $1`,
      [podId]
    ),
    query<any>(
      `SELECT
         u.id AS user_id,
         u.is_demo,
         p.display_name,
         p.city,
         p.phone_encrypted,
         pm.role_in_pod,
         cp.member_status,
         cp.current_rank,
         cp.current_streak,
         cp.posting_frequency_monthly,
         n.name AS niche_name,
         yc.channel_name,
         yc.channel_handle,
         yc.channel_url,
         yc.subscribers_count,
         COALESCE(cm.daily_actions_completed, 0)::int AS weekly_actions_done,
         COALESCE(cm.daily_actions_target, 21)::int AS weekly_actions_target,
         COALESCE(cm.videos_published, 0)::int AS weekly_videos_published,
         COALESCE(cm.completion_pct, 0)::float AS weekly_completion_pct
       FROM pod_members pm
       JOIN users u ON u.id = pm.user_id
       JOIN profiles p ON p.user_id = pm.user_id
       JOIN creator_profiles cp ON cp.user_id = pm.user_id
       LEFT JOIN niches n ON n.id = cp.primary_niche_id
       LEFT JOIN youtube_channels yc ON yc.user_id = pm.user_id
       LEFT JOIN commitments cm ON cm.user_id = pm.user_id AND cm.week_start = date_trunc('week', CURRENT_DATE)::date
       WHERE pm.pod_id = $1
       ORDER BY
         CASE WHEN cp.member_status = 'PAUSED' THEN 0 WHEN cp.member_status = 'WARNING' THEN 1 ELSE 2 END ASC,
         cp.current_streak DESC`,
      [podId]
    ),
  ]);

  const pod = podRes.rows[0] || null;
  const podName = pod?.name;

  // Never expose raw phone numbers; provide functional WhatsApp outreach URL strictly for PAUSED accounts
  const sanitizedMembers = membersRes.rows.map((m) => {
    const { phone_encrypted, ...rest } = m;
    const whatsappOutreachUrl =
      m.member_status === 'PAUSED'
        ? buildWhatsAppOutreachUrl(decryptAtRest(phone_encrypted), m.display_name, podName)
        : null;
    return {
      ...rest,
      whatsappOutreachUrl,
    };
  });

  res.json({
    pod,
    members: sanitizedMembers,
  });
});

// Explicitly block any attempt by Pod Leaders to pause or modify member account status
podLeaderRouter.post('/pod-leader/members/:userId/status', (_req, res) => {
  res.status(403).json({
    error: 'Account pausing is managed automatically by the system. Pod Leaders cannot pause member accounts.',
  });
});

// Quarterly Pod Channel Policy Audit (90-day recurrence)
podLeaderRouter.post('/pod-leader/audit', async (req, res) => {
  const { podId: reqPodId, auditNotes, flaggedTargetUserId, violationDescription } = req.body || {};
  const podId = await resolveManagedPodId(req.user!.id, req.user!.roles, reqPodId);
  if (!podId) {
    res.status(404).json({ error: 'Managed pod not found.' });
    return;
  }

  const notes = String(
    auditNotes || 'Quarterly review completed: pod channels align with GEN V content standards.'
  ).trim();

  const upd = await query<{ next_policy_audit_due_at: string }>(
    `UPDATE pods
     SET last_policy_audit_at = NOW(),
         next_policy_audit_due_at = NOW() + INTERVAL '90 days',
         last_policy_audit_notes = $2
     WHERE id = $1
     RETURNING next_policy_audit_due_at`,
    [podId, notes]
  );

  if (flaggedTargetUserId && violationDescription && String(violationDescription).trim().length >= 5) {
    await query(
      `INSERT INTO reports (reporter_user_id, target_user_id, category, description, status, sla_due_at)
       VALUES ($1, $2, 'POD_AUDIT_FLAG', $3, 'OPEN', NOW() + INTERVAL '72 hours')`,
      [req.user!.id, flaggedTargetUserId, String(violationDescription).trim()]
    );
  }

  await logActivity(req.user!.id, 'QUARTERLY_POD_AUDIT_COMPLETED', {
    podId,
    nextAuditDueAt: upd.rows[0]?.next_policy_audit_due_at,
    reportedChannel: Boolean(flaggedTargetUserId && violationDescription),
  });

  res.json({
    nextAuditDueAt: upd.rows[0]?.next_policy_audit_due_at,
    message: 'Quarterly Pod Channel Policy Audit recorded. Next audit scheduled in 90 days.',
  });
});

// Update Pod WhatsApp Group Link
podLeaderRouter.put('/pod-leader/whatsapp', async (req, res) => {
  const { podId: reqPodId, whatsappLink } = req.body || {};
  const podId = await resolveManagedPodId(req.user!.id, req.user!.roles, reqPodId);
  if (!podId) {
    res.status(404).json({ error: 'Managed pod not found.' });
    return;
  }

  await query(`UPDATE pods SET whatsapp_link = $2 WHERE id = $1`, [
    podId,
    String(whatsappLink || '').trim(),
  ]);
  await logActivity(req.user!.id, 'POD_WHATSAPP_LINK_UPDATED', { podId });
  res.json({ message: 'Pod WhatsApp invite link updated.' });
});
