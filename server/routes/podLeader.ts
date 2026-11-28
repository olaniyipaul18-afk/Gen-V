import { Router } from 'express';
import { query } from '../db/client.js';
import { decryptAtRest } from '../lib/crypto.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { finalizeVerifiedAssignment, logActivity, recalculateLeaderboards } from '../services/engine.js';

export const podLeaderRouter = Router();

podLeaderRouter.use(requireAuth, requireRole('pod_leader', 'admin_moderator', 'community_admin'));

async function resolveManagedPodId(userId: string, roles: string[], requestedPodId?: string) {
  const isAdmin = roles.includes('admin_moderator') || roles.includes('community_admin');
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

podLeaderRouter.get('/pod-leader/overview', async (req, res) => {
  const podId = await resolveManagedPodId(
    req.user!.id,
    req.user!.roles,
    req.query.podId as string | undefined
  );

  if (!podId) {
    res.json({ pod: null, members: [], pendingVerifications: [] });
    return;
  }

  const [podRes, membersRes, verificationsRes] = await Promise.all([
    query<any>(`SELECT * FROM pods WHERE id = $1`, [podId]),
    query<any>(
      `SELECT
         u.id AS user_id,
         u.email,
         u.is_demo,
         p.display_name,
         p.full_name,
         p.city,
         p.phone_encrypted,
         pm.role_in_pod,
         pm.flagged_inactive,
         pm.flag_note,
         cp.member_status,
         cp.current_rank,
         cp.current_streak,
         cp.reciprocity_balance,
         cp.warnings_90d_count,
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
       ORDER BY pm.flagged_inactive DESC, cp.member_status ASC, cp.current_streak DESC`,
      [podId]
    ),
    query<any>(
      `SELECT
         vr.id AS verification_id,
         vr.assignment_id,
         vr.method,
         vr.proof_reference,
         vr.watched_video_title,
         vr.comment_excerpt,
         vr.screenshot_data_url,
         vr.status,
         vr.created_at,
         sp.display_name AS subscriber_name,
         syc.channel_handle AS subscriber_handle,
         tp.display_name AS target_name,
         tyc.channel_name AS target_channel_name,
         tyc.channel_url AS target_channel_url
       FROM verification_records vr
       JOIN assignments a ON a.id = vr.assignment_id
       JOIN pod_members pm ON pm.user_id = a.subscriber_user_id
       JOIN profiles sp ON sp.user_id = a.subscriber_user_id
       LEFT JOIN youtube_channels syc ON syc.user_id = a.subscriber_user_id
       JOIN profiles tp ON tp.user_id = a.target_user_id
       LEFT JOIN youtube_channels tyc ON tyc.user_id = a.target_user_id
       WHERE pm.pod_id = $1 AND vr.status = 'PENDING_REVIEW'
       ORDER BY vr.created_at ASC`,
      [podId]
    ),
  ]);

  const membersWithPhone = membersRes.rows.map((m) => {
    const { phone_encrypted, ...rest } = m;
    return {
      ...rest,
      phone: decryptAtRest(phone_encrypted) || 'Not provided',
    };
  });

  res.json({
    pod: podRes.rows[0] || null,
    members: membersWithPhone,
    pendingVerifications: verificationsRes.rows,
  });
});

// Approve or Reject Screenshot Verification Proof (MVP.pdf §9)
podLeaderRouter.post('/pod-leader/verifications/:id/review', async (req, res) => {
  const verificationId = req.params.id;
  const { decision, rejectionReason = '' } = req.body || {}; // 'APPROVE' | 'REJECT'

  const vrRes = await query<{
    id: string;
    assignment_id: string;
    subscriber_user_id: string;
    pod_id: string;
  }>(
    `SELECT vr.id, vr.assignment_id, a.subscriber_user_id, pm.pod_id
     FROM verification_records vr
     JOIN assignments a ON a.id = vr.assignment_id
     JOIN pod_members pm ON pm.user_id = a.subscriber_user_id
     WHERE vr.id = $1`,
    [verificationId]
  );

  if (vrRes.rows.length === 0) {
    res.status(404).json({ error: 'Verification record not found.' });
    return;
  }

  const vr = vrRes.rows[0];
  const managedPodId = await resolveManagedPodId(req.user!.id, req.user!.roles, vr.pod_id);
  if (managedPodId !== vr.pod_id) {
    res.status(403).json({ error: 'You can only review proofs belonging to your assigned Pod.' });
    return;
  }

  if (decision === 'APPROVE') {
    await query(
      `UPDATE verification_records
       SET status = 'APPROVED', reviewed_by = $2, reviewed_at = NOW()
       WHERE id = $1`,
      [verificationId, req.user!.id]
    );
    await finalizeVerifiedAssignment(vr.assignment_id, req.user!.id);
    await recalculateLeaderboards();

    res.json({
      message:
        'Proof approved! +1 Reciprocity Credit awarded to subscriber and +1 verified subscriber synced to target channel.',
    });
    return;
  }

  await query(
    `UPDATE verification_records
     SET status = 'REJECTED', reviewed_by = $2, reviewed_at = NOW(), rejection_reason = $3
     WHERE id = $1`,
    [verificationId, req.user!.id, String(rejectionReason || 'Screenshot unclear — please resubmit valid proof.')]
  );
  await query(`UPDATE assignments SET status = 'FAILED' WHERE id = $1`, [vr.assignment_id]);
  await query(
    `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
     VALUES ($1, 'POD_ALERT', 'Proof Needs Resubmission', $2, 'actions')`,
    [vr.subscriber_user_id, `Your Pod Leader requested clearer proof: ${rejectionReason || 'Please re-verify your subscription.'}`]
  );

  res.json({ message: 'Proof marked rejected and member notified to resubmit.' });
});

// Flag / Unflag Inactive Pod Member & Escalate to Community Managers (MVP.pdf §3)
podLeaderRouter.post('/pod-leader/members/:userId/flag', async (req, res) => {
  const targetUserId = req.params.userId;
  const { flagged = true, note = '' } = req.body || {};

  const pmRes = await query<{ pod_id: string }>(
    `SELECT pod_id FROM pod_members WHERE user_id = $1`,
    [targetUserId]
  );
  if (pmRes.rows.length === 0) {
    res.status(404).json({ error: 'Pod member not found.' });
    return;
  }

  const managedPodId = await resolveManagedPodId(req.user!.id, req.user!.roles, pmRes.rows[0].pod_id);
  if (managedPodId !== pmRes.rows[0].pod_id) {
    res.status(403).json({ error: 'Scope error: member is outside your assigned Pod.' });
    return;
  }

  await query(
    `UPDATE pod_members
     SET flagged_inactive = $2,
         flag_note = $3,
         flagged_at = CASE WHEN $2 = TRUE THEN NOW() ELSE NULL END
     WHERE user_id = $1`,
    [targetUserId, Boolean(flagged), String(note || '').trim()]
  );

  await logActivity(req.user!.id, 'ADMIN_ACTION', {
    action: flagged ? 'POD_LEADER_FLAG_MEMBER' : 'POD_LEADER_UNFLAG_MEMBER',
    targetUserId,
    note,
  });

  res.json({
    message: flagged
      ? 'Member flagged as inactive and reported to Community Managers.'
      : 'Inactive flag cleared for member.',
  });
});

// Bi-Monthly Pod Channel Policy Audit Duty (MVP.pdf §3 Extra Duty!)
podLeaderRouter.post('/pod-leader/audit', async (req, res) => {
  const { podId: reqPodId, auditNotes, flaggedTargetUserId, violationDescription } = req.body || {};
  const podId = await resolveManagedPodId(req.user!.id, req.user!.roles, reqPodId);
  if (!podId) {
    res.status(404).json({ error: 'Managed pod not found.' });
    return;
  }

  await query(
    `UPDATE pods
     SET last_policy_audit_at = NOW(),
         last_policy_audit_notes = $2
     WHERE id = $1`,
    [podId, String(auditNotes || 'All channels reviewed against GEN V Community Rulebook.').trim()]
  );

  if (flaggedTargetUserId && violationDescription) {
    await query(
      `INSERT INTO reports (reporter_user_id, target_user_id, category, description, status, sla_due_at)
       VALUES ($1, $2, 'POD_AUDIT_FLAG', $3, 'OPEN', NOW() + INTERVAL '72 hours')`,
      [req.user!.id, flaggedTargetUserId, String(violationDescription).trim()]
    );
  }

  res.json({
    message: 'Bi-monthly Pod Channel Policy Audit logged successfully!',
  });
});

// Update Pod WhatsApp Group Link (MVP.pdf §11 & §21)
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
  res.json({ message: 'Pod WhatsApp invite link updated!' });
});
