import { Router } from 'express';
import { query } from '../db/client.js';
import { decryptAtRest } from '../lib/crypto.js';
import { buildWhatsAppOutreachUrl } from '../lib/validation.js';
import { requireActiveSubscription, requireRole } from '../middleware/auth.js';
import { logActivity } from '../services/engine.js';

export const podLeaderRouter = Router();

podLeaderRouter.use('/pod-leader', requireActiveSubscription, requireRole('pod_leader', 'admin_moderator', 'community_admin', 'founder'));

async function resolveManagedPodId(userId: string, roles: string[], requestedPodId?: string) {
  const isAdminOrFounder =
    roles.includes('admin_moderator') ||
    roles.includes('community_admin') ||
    roles.includes('founder');
  if (requestedPodId && isAdminOrFounder) {
    return requestedPodId;
  }
  const ownLead = await query<{ id: string }>(
    `SELECT id FROM pods WHERE leader_user_id = $1 ORDER BY pod_number ASC LIMIT 1`,
    [userId]
  );
  if (ownLead.rows[0]?.id) return ownLead.rows[0].id;

  if (isAdminOrFounder) {
    const firstActive = await query<{ id: string }>(
      `SELECT id FROM pods WHERE is_active = TRUE ORDER BY pod_number ASC LIMIT 1`
    );
    return firstActive.rows[0]?.id || null;
  }
  return null;
}

// Pod Leader Studio Overview (<= 20 capacity + Tagged Reports from Admins!)
podLeaderRouter.get('/pod-leader/overview', async (req, res) => {
  const userId = req.user!.id;
  const podId = await resolveManagedPodId(
    userId,
    req.user!.roles,
    req.query.podId as string | undefined
  );

  const taggedReportsRes = await query<any>(
    `SELECT
       r.id,
       r.target_user_id,
       r.category,
       r.description,
       r.evidence_url,
       r.status,
       r.resolution_note,
       r.tagged_at,
       r.created_at,
       tp.display_name AS target_name,
       tcp.member_status AS target_status,
       tyc.channel_name AS target_channel_name,
       tyc.channel_url AS target_channel_url,
       ap.display_name AS tagged_by_admin_name,
       pods.pod_number,
       pods.name AS pod_name
     FROM reports r
     JOIN profiles tp ON tp.user_id = r.target_user_id
     JOIN creator_profiles tcp ON tcp.user_id = r.target_user_id
     LEFT JOIN youtube_channels tyc ON tyc.user_id = r.target_user_id
     LEFT JOIN profiles ap ON ap.user_id = r.assigned_moderator_id
     LEFT JOIN pod_members pm ON pm.user_id = r.target_user_id
     LEFT JOIN pods ON pods.id = pm.pod_id
     WHERE r.tagged_pod_leader_id = $1
     ORDER BY COALESCE(r.tagged_at, r.created_at) DESC`,
    [userId]
  );

  if (!podId) {
    res.json({ pod: null, members: [], taggedReports: taggedReportsRes.rows });
    return;
  }

  const [podRes, membersRes, leaderRefRes, leaderProfRes] = await Promise.all([
    query<any>(
      `SELECT
         pods.*,
         LEAST(40, pods.capacity)::int AS capacity,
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
         p.display_name,
         p.city,
         p.phone_encrypted,
         pm.role_in_pod,
         cp.member_status,
         cp.current_rank,
         cp.posting_frequency_monthly,
         n.name AS niche_name,
         yc.channel_name,
         yc.channel_handle,
         yc.channel_url,
         yc.subscribers_count,
         yc.videos_count,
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
         yc.subscribers_count DESC`,
      [podId]
    ),
    query<any>(
      `SELECT
         COUNT(*) FILTER (WHERE placed_in_referrer_pod = TRUE)::int AS direct_pod_slots_used,
         COUNT(*) FILTER (WHERE status = 'SUCCESSFUL')::int AS total_successful_referrals,
         COALESCE(SUM(value_awarded), 0)::int AS total_value_earned
       FROM referrals
       WHERE referrer_user_id = (SELECT COALESCE(leader_user_id, $2) FROM pods WHERE id = $1)`,
      [podId, userId]
    ),
    query<{ phone_encrypted: string | null; referral_value_earned: number }>(
      `SELECT p.phone_encrypted, COALESCE(cp.referral_value_earned, 0)::int AS referral_value_earned
       FROM profiles p
       LEFT JOIN creator_profiles cp ON cp.user_id = p.user_id
       WHERE p.user_id = (SELECT COALESCE(leader_user_id, $2) FROM pods WHERE id = $1)`,
      [podId, userId]
    ),
  ]);

  const pod = podRes.rows[0] || null;
  const podName = pod?.name;
  const refStats = leaderRefRes.rows[0] || {};
  const leaderProf = leaderProfRes.rows[0] || { phone_encrypted: null, referral_value_earned: 0 };
  const directPodSlotsUsed = Number(refStats.direct_pod_slots_used || 0);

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
    taggedReports: taggedReportsRes.rows,
    referralSlots: {
      directPodSlotLimit: 20,
      directPodSlotsUsed,
      directPodSlotsRemaining: Math.max(0, 20 - directPodSlotsUsed),
      totalSuccessfulReferrals: Number(refStats.total_successful_referrals || 0),
      totalValueEarned: Math.max(
        Number(refStats.total_value_earned || 0),
        Number(leaderProf.referral_value_earned || 0)
      ),
      ownReferralPhone: decryptAtRest(leaderProf.phone_encrypted) || '',
    },
  });
});

// Open a specific report tagged to this Pod Leader (Confidentiality preserved — reporter identity hidden)
podLeaderRouter.get('/pod-leader/reports/:id', async (req, res) => {
  const userId = req.user!.id;
  const reportId = String(req.params.id);

  const repRes = await query<any>(
    `SELECT
       r.id,
       r.target_user_id,
       r.category,
       r.description,
       r.evidence_url,
       r.status,
       r.resolution_note,
       r.tagged_at,
       r.created_at,
       tp.display_name AS target_name,
       tcp.member_status AS target_status,
       tyc.channel_name AS target_channel_name,
       tyc.channel_url AS target_channel_url,
       ap.display_name AS tagged_by_admin_name,
       pods.pod_number,
       pods.name AS pod_name
     FROM reports r
     JOIN profiles tp ON tp.user_id = r.target_user_id
     JOIN creator_profiles tcp ON tcp.user_id = r.target_user_id
     LEFT JOIN youtube_channels tyc ON tyc.user_id = r.target_user_id
     LEFT JOIN profiles ap ON ap.user_id = r.assigned_moderator_id
     LEFT JOIN pod_members pm ON pm.user_id = r.target_user_id
     LEFT JOIN pods ON pods.id = pm.pod_id
     WHERE r.id = $1 AND r.tagged_pod_leader_id = $2`,
    [reportId, userId]
  );

  if (repRes.rows.length === 0) {
    res.status(403).json({
      error: 'You can only open reports specifically tagged to you as the current Pod Leader.',
    });
    return;
  }

  res.json({ report: repRes.rows[0] });
});

// Record Pod Leader Review Note on a Tagged Report (writes to Founder-only report_audit_logs)
podLeaderRouter.post('/pod-leader/reports/:id/review-note', async (req, res) => {
  const userId = req.user!.id;
  const reportId = String(req.params.id);
  const { note = '' } = req.body || {};

  const cleanNote = String(note).trim();
  if (!cleanNote || cleanNote.length < 4) {
    res.status(400).json({ error: 'Enter a review note for the Admin team.' });
    return;
  }

  const repRes = await query<{
    id: string;
    reporter_user_id: string;
    target_user_id: string;
    status: string;
    assigned_moderator_id: string | null;
  }>(
    `SELECT id, reporter_user_id, target_user_id, status, assigned_moderator_id
     FROM reports
     WHERE id = $1 AND tagged_pod_leader_id = $2`,
    [reportId, userId]
  );

  if (repRes.rows.length === 0) {
    res.status(403).json({ error: 'Report is not tagged to your Pod Leader account.' });
    return;
  }

  const rep = repRes.rows[0];
  await query(
    `UPDATE reports
     SET resolution_note = CASE
       WHEN COALESCE(resolution_note, '') = '' THEN $2
       ELSE resolution_note || ' | Pod Leader note: ' || $2
     END
     WHERE id = $1`,
    [reportId, cleanNote]
  );

  await query(
    `INSERT INTO report_audit_logs (
       report_id, reporter_user_id, reported_user_id, action_type, tagged_pod_leader_id,
       previous_status, new_status, note
     ) VALUES ($1, $2, $3, 'POD_LEADER_REVIEW_NOTE', $4, $5, $5, $6)`,
    [reportId, rep.reporter_user_id, rep.target_user_id, userId, rep.status, cleanNote]
  );

  if (rep.assigned_moderator_id) {
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'REPORT_TAGGED', 'Pod Leader Responded to Tagged Report', $2, 'admin')`,
      [rep.assigned_moderator_id, `${req.user!.displayName} added a review note: "${cleanNote}"`]
    );
  }

  res.json({ ok: true, message: 'Pod Leader review note recorded and shared with the Admin team.' });
});

// Explicitly block Pod Leaders from changing member status or Pod assignments (Part 1.2 & Part 5)
podLeaderRouter.post('/pod-leader/members/:userId/status', (_req, res) => {
  res.status(403).json({
    error: 'Account pausing is managed automatically by the system. Pod Leaders cannot pause member accounts.',
  });
});

podLeaderRouter.post('/pod-leader/members/:userId/pod', (_req, res) => {
  res.status(403).json({
    error: 'Pod assignments are managed automatically by the platform and Founders. Pod Leaders cannot manually reassign Pods.',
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
    const repIns = await query<{ id: string }>(
      `INSERT INTO reports (reporter_user_id, target_user_id, category, description, status, sla_due_at)
       VALUES ($1, $2, 'POD_AUDIT_FLAG', $3, 'OPEN', NOW() + INTERVAL '72 hours')
       RETURNING id`,
      [req.user!.id, flaggedTargetUserId, String(violationDescription).trim()]
    );
    await query(
      `INSERT INTO report_audit_logs (report_id, reporter_user_id, reported_user_id, action_type, previous_status, new_status, note)
       VALUES ($1, $2, $3, 'REPORT_SUBMITTED', NULL, 'OPEN', 'Quarterly Pod Channel Policy Audit flag')`,
      [repIns.rows[0].id, req.user!.id, flaggedTargetUserId]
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
