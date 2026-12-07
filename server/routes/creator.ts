import { Router } from 'express';
import { query, withRlsContext } from '../db/client.js';
import { decryptAtRest } from '../lib/crypto.js';
import { buildWhatsAppOutreachUrl } from '../lib/validation.js';
import { getHighestRoleForRls, requireAuth } from '../middleware/auth.js';
import {
  ensureAutonomousEngineTick,
  finalizeVerifiedAssignment,
  generateDailyAssignmentsForMember,
  logActivity,
  MILESTONE_TIERS,
  recalculateLeaderboards,
} from '../services/engine.js';
import { verifyCentralYouTubeSubscription } from '../services/youtube.js';

export const creatorRouter = Router();

// 1. Complete Creator Dashboard
creatorRouter.get('/dashboard', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const rlsRole = getHighestRoleForRls(req.user!.roles);

  // Trigger autonomous background schedule check without requiring manual Admin action
  await ensureAutonomousEngineTick(false);

  // Ensure active/warning/paused onboarded creator has today's 3 assignments ready
  if (req.user!.onboardingCompleted) {
    await generateDailyAssignmentsForMember(userId);
  }

  const todayStr = new Date().toISOString().slice(0, 10);

  const payload = await withRlsContext(userId, rlsRole, async (q) => {
    const [
      creatorRes,
      assignmentsRes,
      commitmentRes,
      analyticsRes,
      podRes,
      rulesRecordRes,
      notificationsRes,
      ledgerRes,
      statusHistoryRes,
    ] = await Promise.all([
      q<any>(
        `SELECT
           cp.*,
           p.full_name,
           p.display_name,
           p.city,
           p.country,
           p.timezone,
           p.bio,
           t.name AS track_name,
           n.name AS niche_name,
           yc.channel_name,
           yc.channel_handle,
           yc.channel_url,
           yc.verification_mode,
           yc.subscribers_count,
           yc.watch_hours,
           yc.shorts_views,
           yc.videos_count,
           cg.baseline_subscribers,
           cg.target_subscribers,
           cg.monthly_upload_goal,
           cg.target_date,
           cg.personal_why,
           rk.consistency_score,
           rk.community_rank_pos,
           rk.pod_rank_pos
         FROM creator_profiles cp
         JOIN profiles p ON p.user_id = cp.user_id
         LEFT JOIN tracks t ON t.id = cp.track_id
         LEFT JOIN niches n ON n.id = cp.primary_niche_id
         LEFT JOIN youtube_channels yc ON yc.user_id = cp.user_id
         LEFT JOIN creator_goals cg ON cg.user_id = cp.user_id
         LEFT JOIN ranking rk ON rk.user_id = cp.user_id
         WHERE cp.user_id = $1`,
        [userId]
      ),
      q<any>(
        `SELECT
           a.id,
           a.cycle_date,
           a.slot_number,
           a.match_reason,
           a.status,
           a.opened_channel,
           a.watched_sample,
           a.left_comment,
           a.deadline_utc,
           a.completed_at,
           tp.display_name AS target_display_name,
           tp.city AS target_city,
           tp.bio AS target_bio,
           tn.name AS target_niche,
           tcp.current_rank AS target_rank,
           tyc.channel_name AS target_channel_name,
           tyc.channel_handle AS target_channel_handle,
           tyc.channel_url AS target_channel_url,
           tyc.subscribers_count AS target_subscribers,
           tu.is_demo AS target_is_demo,
           vr.method AS verification_method,
           vr.status AS verification_status,
           vr.proof_reference,
           vr.watched_video_title,
           vr.comment_excerpt,
           vr.rejection_reason
         FROM assignments a
         JOIN users tu ON tu.id = a.target_user_id
         JOIN profiles tp ON tp.user_id = a.target_user_id
         LEFT JOIN creator_profiles tcp ON tcp.user_id = a.target_user_id
         LEFT JOIN niches tn ON tn.id = tcp.primary_niche_id
         LEFT JOIN youtube_channels tyc ON tyc.user_id = a.target_user_id
         LEFT JOIN verification_records vr ON vr.assignment_id = a.id
         WHERE a.subscriber_user_id = $1
           AND (a.cycle_date = $2::date OR a.status IN ('PENDING', 'EXPIRED', 'FAILED'))
           AND a.status <> 'CANCELLED'
         ORDER BY a.cycle_date DESC, a.slot_number ASC`,
        [userId, todayStr]
      ),
      q<any>(
        `SELECT * FROM commitments
         WHERE user_id = $1
         ORDER BY week_start DESC LIMIT 1`,
        [userId]
      ),
      q<any>(`SELECT * FROM analytics WHERE user_id = $1`, [userId]),
      q<any>(
        `SELECT
           pods.id,
           pods.pod_number,
           pods.name,
           pods.description,
           pods.capacity,
           pods.whatsapp_link,
           pods.focus_niches,
           lp.display_name AS leader_name,
           (SELECT COUNT(*)::int FROM pod_members pm2 WHERE pm2.pod_id = pods.id) AS member_count
         FROM pod_members pm
         JOIN pods ON pods.id = pm.pod_id
         LEFT JOIN profiles lp ON lp.user_id = pods.leader_user_id
         WHERE pm.user_id = $1`,
        [userId]
      ),
      q<any>(
        `SELECT rule_version, accepted_username, accepted_at
         FROM rule_acceptances WHERE user_id = $1
         ORDER BY accepted_at DESC LIMIT 1`,
        [userId]
      ),
      q<any>(
        `SELECT id, notif_type, title, body, action_tab, is_read, created_at
         FROM notifications WHERE user_id = $1
         ORDER BY created_at DESC LIMIT 8`,
        [userId]
      ),
      q<any>(
        `SELECT id, delta, balance_after, entry_type, description, created_at
         FROM reciprocity_ledger WHERE user_id = $1
         ORDER BY created_at DESC LIMIT 8`,
        [userId]
      ),
      q<any>(
        `SELECT id, previous_status, new_status, reason, triggered_by, created_at
         FROM member_status_history WHERE user_id = $1
         ORDER BY created_at DESC LIMIT 5`,
        [userId]
      ),
    ]);

    return {
      creator: creatorRes.rows[0] || null,
      assignments: assignmentsRes.rows,
      weeklyCommitment: commitmentRes.rows[0] || {
        daily_actions_target: 21,
        daily_actions_completed: 0,
        videos_target: 1,
        videos_published: 0,
        completion_pct: 0,
        status: 'ON_TRACK',
      },
      analytics: analyticsRes.rows[0] || null,
      pod: podRes.rows[0] || null,
      rulesRecord: rulesRecordRes.rows[0] || null,
      notifications: notificationsRes.rows,
      recentLedger: ledgerRes.rows,
      statusHistory: statusHistoryRes.rows,
    };
  });

  res.json(payload);
});

// 2. Assignment Channel Open & First-Assignment Engagement Tracking
creatorRouter.post('/assignments/:id/engage', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const assignmentId = String(req.params.id);
  const { step, actionType, metadata } = req.body || {};
  const action = String(step || actionType || 'ENGAGED');

  const check = await query<{ id: string; slot_number: number }>(
    `SELECT id, slot_number FROM assignments WHERE id = $1 AND subscriber_user_id = $2`,
    [assignmentId, userId]
  );
  if (check.rows.length === 0) {
    res.status(404).json({ error: 'Assignment not found.' });
    return;
  }

  const slotNumber = Number(check.rows[0].slot_number || 1);

  if (action === 'OPENED_CHANNEL') {
    await query(`UPDATE assignments SET opened_channel = TRUE WHERE id = $1`, [assignmentId]);
    await logActivity(userId, 'ASSIGNMENT_CHANNEL_OPENED', { assignmentId, slotNumber });
  } else if (action === 'WATCHED_SAMPLE' || action === 'LEFT_COMMENT' || action === 'ENGAGED') {
    if (slotNumber !== 1) {
      res.status(400).json({ error: 'Engagement actions apply only to the first daily assignment.' });
      return;
    }
    if (action === 'WATCHED_SAMPLE') {
      await query(`UPDATE assignments SET watched_sample = TRUE WHERE id = $1`, [assignmentId]);
    } else if (action === 'LEFT_COMMENT') {
      await query(`UPDATE assignments SET left_comment = TRUE WHERE id = $1`, [assignmentId]);
    } else {
      await query(
        `UPDATE assignments SET watched_sample = TRUE, left_comment = TRUE WHERE id = $1`,
        [assignmentId]
      );
    }
    await logActivity(userId, 'ASSIGNMENT_ENGAGEMENT_LOGGED', { assignmentId, slotNumber, action });
  }

  await query(
    `INSERT INTO assignment_actions (assignment_id, actor_user_id, action_type, metadata)
     VALUES ($1, $2, $3, $4::jsonb)`,
    [assignmentId, userId, action, JSON.stringify(metadata || {})]
  );

  res.json({ ok: true, slotNumber });
});

// 3. Complete Daily Assignment via Central YouTube Verification System (no Pod Leader manual proof queue)
creatorRouter.post('/assignments/:id/complete', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const assignmentId = String(req.params.id);
  const {
    watchedVideoTitle = '',
    commentExcerpt = '',
  } = req.body || {};

  const aRes = await query<{
    id: string;
    slot_number: number;
    subscriber_user_id: string;
    target_user_id: string;
    status: string;
    opened_channel: boolean;
    sub_oauth_token: string | null;
    sub_yt_channel_id: string | null;
    target_yt_channel_id: string | null;
    target_channel_url: string | null;
  }>(
    `SELECT
       a.id,
       a.slot_number,
       a.subscriber_user_id,
       a.target_user_id,
       a.status,
       a.opened_channel,
       sub_yc.oauth_token_encrypted AS sub_oauth_token,
       sub_yc.channel_id AS sub_yt_channel_id,
       tgt_yc.channel_id AS target_yt_channel_id,
       tgt_yc.channel_url AS target_channel_url
     FROM assignments a
     LEFT JOIN youtube_channels sub_yc ON sub_yc.user_id = a.subscriber_user_id
     LEFT JOIN youtube_channels tgt_yc ON tgt_yc.id = a.target_channel_id
     WHERE a.id = $1 AND a.subscriber_user_id = $2`,
    [assignmentId, userId]
  );

  if (aRes.rows.length === 0) {
    res.status(404).json({ error: 'Assignment not found for your account.' });
    return;
  }

  const assignment = aRes.rows[0];
  if (assignment.status === 'VERIFIED') {
    res.json({ status: 'VERIFIED', message: 'This subscription is already verified.' });
    return;
  }

  const verResult = await verifyCentralYouTubeSubscription({
    subscriberOauthTokenEncrypted: assignment.sub_oauth_token,
    subscriberChannelId: assignment.sub_yt_channel_id,
    targetChannelId: assignment.target_yt_channel_id,
    targetChannelUrl: assignment.target_channel_url,
    openedChannel: Boolean(assignment.opened_channel),
  });

  if (!verResult.verified) {
    await logActivity(userId, 'VERIFICATION_FAILED', {
      assignmentId,
      slotNumber: assignment.slot_number,
      method: verResult.method,
      reason: verResult.auditNote,
    });
    res.status(400).json({
      error:
        verResult.errorMessage ||
        'Subscription could not be verified yet. Open the channel on YouTube, subscribe, and try again.',
      method: verResult.method,
    });
    return;
  }

  const cleanVideoTitle = assignment.slot_number === 1 ? String(watchedVideoTitle || '').trim() : '';
  const cleanComment = assignment.slot_number === 1 ? String(commentExcerpt || '').trim() : '';

  await query(
    `INSERT INTO verification_records (
       assignment_id, method, proof_reference, watched_video_title, comment_excerpt, status, reviewed_at
     ) VALUES ($1, $2, $3, $4, $5, 'APPROVED', NOW())
     ON CONFLICT (assignment_id) DO UPDATE SET
       method = EXCLUDED.method,
       proof_reference = EXCLUDED.proof_reference,
       watched_video_title = EXCLUDED.watched_video_title,
       comment_excerpt = EXCLUDED.comment_excerpt,
       status = 'APPROVED',
       reviewed_at = NOW()`,
    [
      assignmentId,
      verResult.method,
      verResult.auditNote,
      cleanVideoTitle,
      cleanComment,
    ]
  );

  await finalizeVerifiedAssignment(assignmentId, userId);
  await recalculateLeaderboards();
  await logActivity(userId, 'ASSIGNMENT_VERIFIED', {
    assignmentId,
    slotNumber: assignment.slot_number,
    method: verResult.method,
    auditNote: verResult.auditNote,
  });

  res.json({
    status: 'VERIFIED',
    method: verResult.method,
    apiRestrictionNote: verResult.apiRestrictionNote,
    message: 'Subscription verified. +1 reciprocity credit added to your account.',
  });
});

// 4. Log Published Video Upload (MVP.pdf §19 content upload analytics)
creatorRouter.post('/uploads/log', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const { videoTitle, videoUrl } = req.body || {};
  if (!videoTitle) {
    res.status(400).json({ error: 'Please enter the title of your newly published YouTube video.' });
    return;
  }

  await query(
    `UPDATE youtube_channels SET videos_count = videos_count + 1, last_synced_at = NOW() WHERE user_id = $1`,
    [userId]
  );
  await query(
    `UPDATE analytics
     SET videos_published_total = videos_published_total + 1,
         videos_published_30d = videos_published_30d + 1,
         updated_at = NOW()
     WHERE user_id = $1`,
    [userId]
  );
  await query(
    `UPDATE commitments
     SET videos_published = videos_published + 1
     WHERE user_id = $1 AND week_start = date_trunc('week', CURRENT_DATE)::date`,
    [userId]
  );
  await query(
    `INSERT INTO achievements (user_id, badge_slug, badge_name, badge_description)
     VALUES ($1, 'first_upload_on_time', 'Consistent Publisher', 'Logged an original YouTube upload toward the 4+/month creator standard.')
     ON CONFLICT DO NOTHING`,
    [userId]
  );

  await logActivity(userId, 'CONTENT_UPLOAD_LOGGED', { videoTitle, videoUrl });
  await recalculateLeaderboards();

  res.json({ message: 'Upload logged! Your monthly publishing consistency and leaderboard score have been updated.' });
});

// 5. My Growth (0 -> 1,000 Roadmap, Snapshots, Milestones, Achievements, Ledger & Leaderboards — MVP.pdf §12)
creatorRouter.get('/growth', requireAuth, async (req, res) => {
  const userId = req.user!.id;

  const [
    snapshotsRes,
    milestonesRes,
    achievementsRes,
    ledgerRes,
    communityLeaderboardRes,
    podLeaderboardRes,
    creatorMetaRes,
  ] = await Promise.all([
    query<any>(
      `SELECT snapshot_date::text, subscribers, watch_hours, shorts_views, videos_count, daily_actions_completed
       FROM analytics_snapshots
       WHERE user_id = $1
       ORDER BY snapshot_date ASC`,
      [userId]
    ),
    query<any>(
      `SELECT threshold, rank_name, achieved_at FROM milestones WHERE user_id = $1 ORDER BY threshold ASC`,
      [userId]
    ),
    query<any>(
      `SELECT badge_slug, badge_name, badge_description, awarded_at FROM achievements WHERE user_id = $1 ORDER BY awarded_at DESC`,
      [userId]
    ),
    query<any>(
      `SELECT id, delta, balance_after, entry_type, description, created_at
       FROM reciprocity_ledger WHERE user_id = $1 ORDER BY created_at DESC LIMIT 25`,
      [userId]
    ),
    query<any>(
      `SELECT
         rk.community_rank_pos,
         rk.consistency_score,
         p.user_id,
         p.display_name,
         p.city,
         cp.current_rank,
         cp.current_streak,
         n.name AS niche_name,
         yc.subscribers_count,
         an.completion_rate_pct,
         u.is_demo
       FROM ranking rk
       JOIN users u ON u.id = rk.user_id
       JOIN profiles p ON p.user_id = rk.user_id
       JOIN creator_profiles cp ON cp.user_id = rk.user_id
       LEFT JOIN niches n ON n.id = cp.primary_niche_id
       LEFT JOIN youtube_channels yc ON yc.user_id = rk.user_id
       LEFT JOIN analytics an ON an.user_id = rk.user_id
       ORDER BY rk.community_rank_pos ASC
       LIMIT 20`
    ),
    query<any>(
      `SELECT
         rk.pod_rank_pos,
         rk.consistency_score,
         p.user_id,
         p.display_name,
         cp.current_rank,
         cp.current_streak,
         n.name AS niche_name,
         yc.subscribers_count,
         an.completion_rate_pct
       FROM ranking rk
       JOIN profiles p ON p.user_id = rk.user_id
       JOIN creator_profiles cp ON cp.user_id = rk.user_id
       LEFT JOIN niches n ON n.id = cp.primary_niche_id
       LEFT JOIN youtube_channels yc ON yc.user_id = rk.user_id
       LEFT JOIN analytics an ON an.user_id = rk.user_id
       WHERE rk.pod_id = (SELECT pod_id FROM pod_members WHERE user_id = $1)
       ORDER BY rk.pod_rank_pos ASC`,
      [userId]
    ),
    query<any>(
      `SELECT cp.current_rank, cp.current_streak, cp.longest_streak, cp.reciprocity_balance,
              yc.subscribers_count, yc.watch_hours, yc.shorts_views, yc.videos_count,
              cg.baseline_subscribers, cg.target_subscribers, cg.target_date
       FROM creator_profiles cp
       LEFT JOIN youtube_channels yc ON yc.user_id = cp.user_id
       LEFT JOIN creator_goals cg ON cg.user_id = cp.user_id
       WHERE cp.user_id = $1`,
      [userId]
    ),
  ]);

  res.json({
    meta: creatorMetaRes.rows[0] || null,
    milestoneTiers: MILESTONE_TIERS,
    achievedMilestones: milestonesRes.rows,
    achievements: achievementsRes.rows,
    snapshots: snapshotsRes.rows,
    ledger: ledgerRes.rows,
    communityLeaderboard: communityLeaderboardRes.rows,
    podLeaderboard: podLeaderboardRes.rows,
  });
});

// 6. My Pod View (distinct Pod Leader outlook; no phone numbers exposed under names; WhatsApp button for Paused accounts)
creatorRouter.get('/pod/my', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const podRes = await query<any>(
    `SELECT
       pods.*,
       lp.display_name AS leader_display_name,
       lp.city AS leader_city,
       lyc.channel_handle AS leader_handle
     FROM pod_members pm
     JOIN pods ON pods.id = pm.pod_id
     LEFT JOIN profiles lp ON lp.user_id = pods.leader_user_id
     LEFT JOIN youtube_channels lyc ON lyc.user_id = pods.leader_user_id
     WHERE pm.user_id = $1`,
    [userId]
  );

  if (podRes.rows.length === 0) {
    res.json({ pod: null, members: [], isViewerPodLeader: false });
    return;
  }

  const pod = podRes.rows[0];
  const isViewerPodLeader =
    pod.leader_user_id === userId ||
    req.user!.roles.includes('pod_leader') ||
    req.user!.roles.includes('community_admin') ||
    req.user!.roles.includes('founder');

  const membersRes = await query<any>(
    `SELECT
       u.id AS user_id,
       u.is_demo,
       p.display_name,
       p.city,
       p.phone_encrypted,
       pm.role_in_pod,
       cp.current_rank,
       cp.current_streak,
       cp.member_status,
       cp.open_to_collab,
       cp.open_to_mentor,
       n.name AS niche_name,
       t.name AS track_name,
       yc.channel_name,
       yc.channel_handle,
       yc.channel_url,
       yc.subscribers_count,
       COALESCE(an.videos_published_30d, 0)::int AS videos_published_30d,
       COALESCE(cm.completion_pct, 0)::float AS weekly_completion_pct,
       COALESCE(cm.daily_actions_completed, 0)::int AS weekly_actions_done,
       COALESCE(cm.daily_actions_target, 21)::int AS weekly_actions_target
     FROM pod_members pm
     JOIN users u ON u.id = pm.user_id
     JOIN profiles p ON p.user_id = pm.user_id
     JOIN creator_profiles cp ON cp.user_id = pm.user_id
     LEFT JOIN niches n ON n.id = cp.primary_niche_id
     LEFT JOIN tracks t ON t.id = cp.track_id
     LEFT JOIN youtube_channels yc ON yc.user_id = pm.user_id
     LEFT JOIN analytics an ON an.user_id = pm.user_id
     LEFT JOIN commitments cm ON cm.user_id = pm.user_id AND cm.week_start = date_trunc('week', CURRENT_DATE)::date
     WHERE pm.pod_id = $1
     ORDER BY pm.role_in_pod DESC, cp.current_streak DESC`,
    [pod.id]
  );

  const sanitizedMembers = membersRes.rows.map((m) => {
    const { phone_encrypted, ...rest } = m;
    const whatsappOutreachUrl =
      isViewerPodLeader && m.member_status === 'PAUSED'
        ? buildWhatsAppOutreachUrl(decryptAtRest(phone_encrypted), m.display_name, pod.name)
        : null;
    return {
      ...rest,
      whatsappOutreachUrl,
    };
  });

  const podSummary = isViewerPodLeader
    ? {
        activeCount: sanitizedMembers.filter((m) => m.member_status === 'ACTIVE').length,
        warningCount: sanitizedMembers.filter((m) => m.member_status === 'WARNING').length,
        pausedCount: sanitizedMembers.filter((m) => m.member_status === 'PAUSED').length,
        avgWeeklyPct:
          sanitizedMembers.length > 0
            ? Math.round(
                sanitizedMembers.reduce((acc, m) => acc + Number(m.weekly_completion_pct || 0), 0) /
                  sanitizedMembers.length
              )
            : 0,
        nextPolicyAuditDueAt: pod.next_policy_audit_due_at,
      }
    : null;

  res.json({ pod, members: sanitizedMembers, isViewerPodLeader, podSummary });
});

// 7. Creator Discovery Directory (distinct Pod Leader outlook; never exposes phone numbers beneath member names)
creatorRouter.get('/discovery', requireAuth, async (req, res) => {
  const { niche, rank, search, filter } = req.query;
  const isViewerPodLeader =
    req.user!.roles.includes('pod_leader') ||
    req.user!.roles.includes('community_admin') ||
    req.user!.roles.includes('founder');

  const params: any[] = [];
  const clauses: string[] = [`cp.member_status <> 'EVICTED'`, `p.onboarding_completed = TRUE`];

  if (niche && niche !== 'ALL') {
    params.push(String(niche));
    clauses.push(`n.slug = $${params.length}`);
  }
  if (rank && rank !== 'ALL') {
    params.push(String(rank));
    clauses.push(`cp.current_rank = $${params.length}`);
  }
  if (filter === 'mentor') {
    clauses.push(`cp.open_to_mentor = TRUE`);
  } else if (filter === 'collab') {
    clauses.push(`cp.open_to_collab = TRUE`);
  }
  if (search && String(search).trim()) {
    params.push(`%${String(search).trim()}%`);
    clauses.push(
      `(p.display_name ILIKE $${params.length} OR yc.channel_name ILIKE $${params.length} OR n.name ILIKE $${params.length} OR p.city ILIKE $${params.length})`
    );
  }

  const creatorsRes = await query<any>(
    `SELECT
       u.id AS user_id,
       u.is_demo,
       p.display_name,
       p.city,
       p.country,
       p.bio,
       cp.current_rank,
       cp.current_streak,
       cp.member_status,
       cp.open_to_collab,
       cp.open_to_mentor,
       n.name AS niche_name,
       n.slug AS niche_slug,
       t.name AS track_name,
       yc.channel_name,
       yc.channel_handle,
       yc.channel_url,
       yc.subscribers_count,
       pods.pod_number,
       pods.name AS pod_name,
       COALESCE(an.completion_rate_pct, 100)::float AS completion_rate_pct,
       COALESCE(an.videos_published_30d, 0)::int AS videos_published_30d
     FROM creator_profiles cp
     JOIN users u ON u.id = cp.user_id
     JOIN profiles p ON p.user_id = cp.user_id
     LEFT JOIN niches n ON n.id = cp.primary_niche_id
     LEFT JOIN tracks t ON t.id = cp.track_id
     LEFT JOIN youtube_channels yc ON yc.user_id = cp.user_id
     LEFT JOIN pod_members pm ON pm.user_id = cp.user_id
     LEFT JOIN pods ON pods.id = pm.pod_id
     LEFT JOIN analytics an ON an.user_id = cp.user_id
     WHERE ${clauses.join(' AND ')}
     ORDER BY cp.current_streak DESC, yc.subscribers_count DESC`,
    params
  );

  res.json({ creators: creatorsRes.rows, isViewerPodLeader });
});

// 8. Leave of Absence Request (MVP.pdf §10: Max 3 days, max once in 6 months, max twice in 12 months!)
creatorRouter.post('/status/leave-request', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const { reasonCategory = 'OTHER', reasonDetail = '', daysRequested = 2, startDate } = req.body || {};

  const days = Number(daysRequested);
  if (days < 1 || days > 3) {
    res.status(400).json({ error: 'Leave of absence can only be requested for 1 to 3 days maximum.' });
    return;
  }
  if (!reasonDetail || String(reasonDetail).trim().length < 5) {
    res.status(400).json({ error: 'Please state a clear reason for your leave request.' });
    return;
  }

  const historyCheck = await query<{ last_6m: number; last_12m: number }>(
    `SELECT
       COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '6 months')::int AS last_6m,
       COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '12 months')::int AS last_12m
     FROM leave_requests
     WHERE user_id = $1 AND status IN ('APPROVED', 'COMPLETED')`,
    [userId]
  );

  const { last_6m = 0, last_12m = 0 } = historyCheck.rows[0] || {};
  if (last_6m >= 1) {
    res.status(400).json({
      error: 'Policy limit: Leave of absence can only be requested once every 6 months.',
    });
    return;
  }
  if (last_12m >= 2) {
    res.status(400).json({
      error: 'Policy limit: Maximum of 2 leave-of-absence pauses allowed per 12-month cycle.',
    });
    return;
  }

  const startStr = startDate || new Date().toISOString().slice(0, 10);
  await query(
    `INSERT INTO leave_requests (user_id, reason_category, reason_detail, days_requested, start_date, end_date, status)
     VALUES ($1, $2, $3, $4, $5::date, ($5::date + (($4 - 1) || ' days')::interval)::date, 'APPROVED')`,
    [userId, reasonCategory, String(reasonDetail).trim(), days, startStr]
  );

  await logActivity(userId, 'STATUS_CHANGED', { type: 'LEAVE_OF_ABSENCE', days });
  res.json({
    message: `Approved ${days}-day Leave of Absence starting ${startStr}. Your streak and warning clock are protected during this window.`,
  });
});

// 9. Submit Status Appeal (MVP.pdf §10 & §21)
creatorRouter.post('/status/appeal', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const { appealReason, supportingEvidence = '' } = req.body || {};
  if (!appealReason || String(appealReason).trim().length < 10) {
    res.status(400).json({ error: 'Please explain your appeal in at least 10 characters.' });
    return;
  }

  await query(
    `INSERT INTO appeals (user_id, status_at_appeal, appeal_reason, supporting_evidence, status)
     VALUES ($1, $2, $3, $4, 'OPEN')`,
    [userId, req.user!.memberStatus, String(appealReason).trim(), String(supportingEvidence).trim()]
  );

  res.json({ message: 'Your appeal has been logged for Moderator review within 72 hours.' });
});

// 10. Report Another Creator (MVP.pdf §15 — Anonymous reporter protection, 72h SLA)
creatorRouter.post('/reports', requireAuth, async (req, res) => {
  const reporterId = req.user!.id;
  const { targetUserId, category, description, evidenceUrl = '' } = req.body || {};
  if (!targetUserId || !category || !description || String(description).trim().length < 8) {
    res.status(400).json({ error: 'Target creator, report category, and detailed description are required.' });
    return;
  }
  if (targetUserId === reporterId) {
    res.status(400).json({ error: 'You cannot file a report against yourself.' });
    return;
  }

  await query(
    `INSERT INTO reports (reporter_user_id, target_user_id, category, description, evidence_url, status, sla_due_at)
     VALUES ($1, $2, $3, $4, $5, 'OPEN', NOW() + INTERVAL '72 hours')`,
    [reporterId, targetUserId, category, String(description).trim(), String(evidenceUrl).trim()]
  );

  await logActivity(reporterId, 'REPORT_CREATED', { targetUserId, category });
  res.json({
    message:
      'Report submitted confidentially to GEN V Moderators. Your identity is never disclosed to the reported member (72-hour response target).',
  });
});

// 11. Notifications & Rulebook
creatorRouter.get('/notifications', requireAuth, async (req, res) => {
  const notifs = await query<any>(
    `SELECT id, notif_type, title, body, action_tab, is_read, created_at
     FROM notifications
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 40`,
    [req.user!.id]
  );
  res.json({ notifications: notifs.rows });
});

creatorRouter.post('/notifications/read-all', requireAuth, async (req, res) => {
  await query(`UPDATE notifications SET is_read = TRUE WHERE user_id = $1`, [req.user!.id]);
  res.json({ ok: true });
});

creatorRouter.post('/notifications/:id/read', requireAuth, async (req, res) => {
  await query(`UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2`, [
    req.params.id,
    req.user!.id,
  ]);
  res.json({ ok: true });
});

creatorRouter.get('/rules', requireAuth, async (req, res) => {
  const [rulesRes, acceptRes] = await Promise.all([
    query<any>(`SELECT id, version, section_code, title, body, published_at FROM community_rules WHERE is_active = TRUE ORDER BY section_code ASC`),
    query<any>(`SELECT rule_version, accepted_username, accepted_at FROM rule_acceptances WHERE user_id = $1 ORDER BY accepted_at DESC LIMIT 1`, [req.user!.id]),
  ]);
  res.json({ rules: rulesRes.rows, acceptance: acceptRes.rows[0] || null });
});
