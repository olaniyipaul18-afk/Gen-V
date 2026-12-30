import { Router } from 'express';
import { query, withRlsContext } from '../db/client.js';
import { decryptAtRest } from '../lib/crypto.js';
import { buildWhatsAppOutreachUrl } from '../lib/validation.js';
import { getHighestRoleForRls, requireActiveSubscription, requireAuth } from '../middleware/auth.js';
import {
  assignCreatorToOptimalPod,
  ensureAutonomousEngineTick,
  ensureMonthlyScheduleForMember,
  ensureWeeklyVideoReviewsForMember,
  finalizeVerifiedAssignment,
  generateDailyAssignmentsForMember,
  getRootPrimaryAccountId,
  getReferralConfig,
  isActivitiesFrozen,
  logActivity,
  MILESTONE_TIERS,
  recalculateLeaderboards,
  resyncYouTubeChannelStats,
  syncCreatorVideoCount,
  syncGenVProgress,
} from '../services/engine.js';
import { getMonthlyProgress, getMonthlySchedule } from '../services/scheduleService.js';
import { verifyCentralYouTubeSubscription } from '../services/youtube.js';

export const creatorRouter = Router();

// 1. Complete Creator Dashboard
creatorRouter.get('/dashboard', requireActiveSubscription, async (req, res) => {
  const userId = req.user!.id;
  const rlsRole = getHighestRoleForRls(req.user!.roles);

  await ensureAutonomousEngineTick(false);

  // Fire-and-forget: refresh verified YouTube channels' live subscriber/video
  // counts in the background. Throttled to ~daily via a persisted timestamp, so
  // this is a cheap no-op on most loads and never blocks the dashboard response.
  // Independent of the GEN V activity hold so outside-GEN V growth reflects.
  resyncYouTubeChannelStats().catch((e) =>
    console.error('[GEN V YouTube Resync Error]:', e?.message || e)
  );

  if (req.user!.onboardingCompleted) {
    await assignCreatorToOptimalPod(userId);
    // Ensure the monthly randomized schedule exists (idempotent — never regenerates
    // within a cycle) before generating daily assignments from its daily targets.
    await ensureMonthlyScheduleForMember(userId);
    await generateDailyAssignmentsForMember(userId);
    await syncCreatorVideoCount(userId);
  }

  const weeklyVideoReviews = await ensureWeeklyVideoReviewsForMember(userId);
  const todayStr = new Date().toISOString().slice(0, 10);

  // Fetch the creator's monthly randomized schedule for the calendar UI.
  const monthlySchedule = await getMonthlySchedule(userId);
  const monthlyProgress = await getMonthlyProgress(userId);

  // Sync GEN V programme progress (verified GEN V-attributed acquisitions only)
  // and YouTube channel subscriber metrics (baseline + current + net growth).
  await syncGenVProgress(userId);

  // Lets Daily Actions show the Subscribe/Watch actions as locked during a launch hold.
  const activitiesFrozen = await isActivitiesFrozen();

  const payload = await withRlsContext(userId, rlsRole, async (q) => {
    const [
      creatorRes,
      assignmentsRes,
      videoLogsRes,
      commitmentRes,
      analyticsRes,
      podRes,
      rulesRecordRes,
      notificationsRes,
      statusHistoryRes,
    ] = await Promise.all([
      q<any>(
        `SELECT
           cp.user_id,
           cp.primary_niche_id,
           cp.posting_frequency_monthly,
           cp.member_status,
           cp.pause_reason,
           cp.warnings_90d_count,
           cp.referral_value_earned,
           cp.current_rank,
           cp.membership_status,
           cp.subscription_plan,
           cp.subscription_expires_at,
           cp.target_completion_date,
           p.full_name,
           p.display_name,
           p.city,
           p.country,
           p.timezone,
           p.bio,
           n.name AS niche_name,
           yc.channel_name,
           yc.channel_handle,
           yc.channel_url,
           yc.verification_mode,
           yc.google_oauth_verified,
           yc.subscribers_count,
           yc.baseline_subscribers AS yt_baseline_subscribers,
           yc.baseline_at AS yt_baseline_at,
           yc.videos_count,
           cg.baseline_subscribers,
           cg.baseline_videos_count,
           cg.target_subscribers,
           cg.genv_subscribers_acquired,
           cg.monthly_upload_goal,
           cg.target_date,
           rk.consistency_score,
           rk.community_rank_pos,
           rk.pod_rank_pos
         FROM creator_profiles cp
         JOIN profiles p ON p.user_id = cp.user_id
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
           vr.method AS verification_method,
           vr.status AS verification_status,
           vr.proof_reference,
           vr.watched_video_title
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
        `SELECT id, video_title, video_url, published_at::text, notes, created_at, updated_at
         FROM video_logs
         WHERE user_id = $1
         ORDER BY published_at DESC, created_at DESC`,
        [userId]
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
           LEAST(40, pods.capacity)::int AS capacity,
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
        `SELECT id, previous_status, new_status, reason, triggered_by, created_at
         FROM member_status_history WHERE user_id = $1
         ORDER BY created_at DESC LIMIT 5`,
        [userId]
      ),
    ]);

    return {
      creator: creatorRes.rows[0] || null,
      activitiesFrozen,
      assignments: assignmentsRes.rows,
      weeklyVideoReviews,
      monthlySchedule,
      monthlyProgress,
      videoLogs: videoLogsRes.rows,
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
      statusHistory: statusHistoryRes.rows,
    };
  });

  res.json(payload);
});

// 2. Voluntary Channel Exploration & Watch Telemetry (NO Comment feature, NO coerced subscriptions)
creatorRouter.post('/assignments/:id/engage', requireActiveSubscription, async (req, res) => {
  const userId = req.user!.id;
  const assignmentId = String(req.params.id);
  const { step, actionType, metadata } = req.body || {};
  const action = String(step || actionType || 'WATCHED_SAMPLE');

  // Launch-hold: no assignment engagement/activity submissions while frozen.
  if (await isActivitiesFrozen()) {
    res.status(403).json({
      code: 'ACTIVITIES_FROZEN',
      error:
        'GEN V activities are currently on hold and will be fully operational by January. Assignment engagement is paused until launch.',
    });
    return;
  }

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
  } else {
    await query(`UPDATE assignments SET watched_sample = TRUE WHERE id = $1`, [assignmentId]);
    await logActivity(userId, 'WATCH_STUDY_LOGGED', { assignmentId, slotNumber });
  }

  const safeMeta = { ...(metadata || {}) };
  delete safeMeta.commentExcerpt; // Comment feature removed from Watch workflow (Part 6.1)

  await query(
    `INSERT INTO assignment_actions (assignment_id, actor_user_id, action_type, metadata)
     VALUES ($1, $2, $3, $4::jsonb)`,
    [assignmentId, userId, action, JSON.stringify(safeMeta)]
  );

  res.json({ ok: true, slotNumber });
});

// 3. Complete Voluntary Creator Discovery Check-In (Policy-Compliant — Part 6.3)
creatorRouter.post('/assignments/:id/complete', requireActiveSubscription, async (req, res) => {
  const userId = req.user!.id;
  const assignmentId = String(req.params.id);
  const { discoveryNote = '', watchedVideoTitle = '' } = req.body || {};

  // Launch-hold: no assignment completion/activity submissions while frozen.
  if (await isActivitiesFrozen()) {
    res.status(403).json({
      code: 'ACTIVITIES_FROZEN',
      error:
        'GEN V activities are currently on hold and will be fully operational by January. Assignment completion is paused until launch.',
    });
    return;
  }

  const aRes = await query<{
    id: string;
    slot_number: number;
    subscriber_user_id: string;
    target_user_id: string;
    status: string;
    opened_channel: boolean;
    target_channel_url: string | null;
  }>(
    `SELECT
       a.id,
       a.slot_number,
       a.subscriber_user_id,
       a.target_user_id,
       a.status,
       a.opened_channel,
       tgt_yc.channel_url AS target_channel_url
     FROM assignments a
     LEFT JOIN youtube_channels tgt_yc ON tgt_yc.id = a.target_channel_id
     WHERE a.id = $1 AND a.subscriber_user_id = $2`,
    [assignmentId, userId]
  );

  if (aRes.rows.length === 0) {
    res.status(404).json({ error: 'Discovery check-in not found for your account.' });
    return;
  }

  const assignment = aRes.rows[0];
  if (assignment.status === 'VERIFIED') {
    res.json({ status: 'VERIFIED', message: 'This subscribe assignment is already completed.' });
    return;
  }

  const verResult = await verifyCentralYouTubeSubscription({
    targetChannelUrl: assignment.target_channel_url,
    openedChannel: Boolean(assignment.opened_channel),
    discoveryNote: String(discoveryNote || ''),
  });

  if (!verResult.verified) {
    res.status(400).json({
      error:
        verResult.errorMessage ||
        'Open the peer creator channel first to explore their content and packaging.',
    });
    return;
  }

  const cleanNote = String(discoveryNote || watchedVideoTitle || 'Channel explored').trim();

  await query(
    `INSERT INTO verification_records (
       assignment_id, method, proof_reference, watched_video_title, comment_excerpt, status, reviewed_at
     ) VALUES ($1, $2, $3, $4, '', 'APPROVED', NOW())
     ON CONFLICT (assignment_id) DO UPDATE SET
       method = EXCLUDED.method,
       proof_reference = EXCLUDED.proof_reference,
       watched_video_title = EXCLUDED.watched_video_title,
       comment_excerpt = '',
       status = 'APPROVED',
       reviewed_at = NOW()`,
    [assignmentId, verResult.method, verResult.auditNote, cleanNote]
  );

  await finalizeVerifiedAssignment(assignmentId, userId);
  await recalculateLeaderboards();

  res.json({
    status: 'VERIFIED',
    method: verResult.method,
    message: 'Subscribe assignment recorded.',
  });
});

// 4. Complete Assigned Weekly Video Review in Watch Tab (Day 1 = #1, Day 4 = #2 — NO YouTube Comment!)
creatorRouter.post('/watch-reviews/:id/complete', requireActiveSubscription, async (req, res) => {
  const userId = req.user!.id;
  const reviewId = String(req.params.id);
  const { watchedVideoTitle = '', constructiveFeedback = '', keyTakeaway = '' } = req.body || {};

  const cleanTitle = String(watchedVideoTitle).trim();
  const cleanFeedback = String(constructiveFeedback).trim();
  const cleanTakeaway = String(keyTakeaway).trim();

  if (!cleanTitle || cleanTitle.length < 3) {
    res.status(400).json({ error: 'Enter the title of the video you reviewed.' });
    return;
  }
  if (!cleanFeedback || cleanFeedback.length < 10) {
    res.status(400).json({
      error: 'Provide constructive internal feedback (at least 10 characters) on packaging, pacing, or storytelling.',
    });
    return;
  }

  const revRes = await query<{ id: string; review_slot: number; scheduled_day_of_week: number }>(
    `UPDATE weekly_video_reviews
     SET watched_video_title = $3,
         constructive_feedback = $4,
         key_takeaway = $5,
         status = 'COMPLETED',
         completed_at = NOW()
     WHERE id = $1 AND reviewer_user_id = $2
     RETURNING id, review_slot, scheduled_day_of_week`,
    [reviewId, userId, cleanTitle, cleanFeedback, cleanTakeaway]
  );

  if (revRes.rows.length === 0) {
    res.status(404).json({ error: 'Assigned weekly video review not found.' });
    return;
  }

  await logActivity(userId, 'WEEKLY_VIDEO_REVIEW_COMPLETED', {
    reviewId,
    reviewSlot: revRes.rows[0].review_slot,
    scheduledDay: revRes.rows[0].scheduled_day_of_week,
  });
  await recalculateLeaderboards();

  res.json({
    status: 'COMPLETED',
    message: `Weekly Video Review #${revRes.rows[0].review_slot} saved.`,
  });
});

// 5. Daily Action Submission Validation (Part 6.4 — Rejects if ANY mandatory section is incomplete; NEVER rejects optional items!)
creatorRouter.post('/daily-actions/submit', requireActiveSubscription, async (req, res) => {
  const userId = req.user!.id;
  await generateDailyAssignmentsForMember(userId);
  const weeklyReviews = await ensureWeeklyVideoReviewsForMember(userId);
  const todayStr = new Date().toISOString().slice(0, 10);

  const todayAssigns = await query<{ id: string; status: string }>(
    `SELECT id, status FROM assignments
     WHERE subscriber_user_id = $1 AND cycle_date = $2::date AND status <> 'CANCELLED'`,
    [userId, todayStr]
  );

  const missingSections: string[] = [];

  const pendingDiscoveryCount = todayAssigns.rows.filter((a) => a.status !== 'VERIFIED').length;
  if (pendingDiscoveryCount > 0) {
    missingSections.push(
      `Subscribe Assignments (${pendingDiscoveryCount} of ${todayAssigns.rows.length} incomplete)`
    );
  }

  // Weekly Video Review schedule: Day 1 requires Review #1; Day 4 requires Review #2; Days 2-3 & 5-7 require no new review beyond due slots
  const dow = weeklyReviews.currentDayOfWeek; // 1..7
  for (const rev of weeklyReviews.reviews) {
    const slot = Number(rev.review_slot);
    const dueDay = Number(rev.scheduled_day_of_week);
    if (dow >= dueDay && rev.status !== 'COMPLETED') {
      missingSections.push(`Watch — Weekly Video Review #${slot} (Assigned on Day ${dueDay})`);
    }
  }

  if (missingSections.length > 0) {
    res.status(400).json({
      ok: false,
      missingSections,
      error: `Cannot submit Daily Actions yet. Incomplete mandatory section(s): ${missingSections.join(' · ')}`,
    });
    return;
  }

  await logActivity(userId, 'DAILY_ACTIONS_SUBMITTED', {
    date: todayStr,
    dayOfWeek: dow,
  });
  await recalculateLeaderboards();

  res.json({
    ok: true,
    missingSections: [],
    message: 'All mandatory Daily Actions for today are complete and verified!',
  });
});

// 6. Video Log CRUD & Single-Source-of-Truth Video Count Sync (Part 14)
creatorRouter.get('/videos', requireActiveSubscription, async (req, res) => {
  const userId = req.user!.id;
  const sync = await syncCreatorVideoCount(userId);
  const [logsRes, goalRes] = await Promise.all([
    query<any>(
      `SELECT id, video_title, video_url, published_at::text, notes, created_at, updated_at
       FROM video_logs
       WHERE user_id = $1
       ORDER BY published_at DESC, created_at DESC`,
      [userId]
    ),
    query<{ baseline_videos_count: number }>(
      `SELECT baseline_videos_count FROM creator_goals WHERE user_id = $1`,
      [userId]
    ),
  ]);

  res.json({
    baselineVideosCount: Number(goalRes.rows[0]?.baseline_videos_count ?? 0),
    totalVideosCount: sync.totalVideos,
    videosLast30d: sync.videosLast30d,
    videos: logsRes.rows,
  });
});

async function handleCreateVideoLog(userId: string, body: any) {
  const cleanTitle = String(body?.videoTitle || '').trim();
  const cleanUrl = String(body?.videoUrl || '').trim();
  const cleanNotes = String(body?.notes || '').trim();
  const cleanDate =
    typeof body?.publishedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.publishedAt.trim())
      ? body.publishedAt.trim()
      : null;

  if (!cleanTitle || cleanTitle.length < 2) {
    return { error: 'Please enter the title of your published YouTube video.' };
  }

  const ins = await query<any>(
    `INSERT INTO video_logs (user_id, video_title, video_url, published_at, notes)
     VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5)
     RETURNING id, video_title, video_url, published_at::text, notes, created_at`,
    [userId, cleanTitle, cleanUrl, cleanDate, cleanNotes]
  );

  const sync = await syncCreatorVideoCount(userId);
  await logActivity(userId, 'VIDEO_LOG_ADDED', {
    videoId: ins.rows[0].id,
    videoTitle: cleanTitle,
    totalVideos: sync.totalVideos,
  });
  await recalculateLeaderboards();

  return {
    video: ins.rows[0],
    totalVideos: sync.totalVideos,
    videosLast30d: sync.videosLast30d,
    message: `Video logged! Total channel Video Count is now ${sync.totalVideos}.`,
  };
}

creatorRouter.post('/videos', requireActiveSubscription, async (req, res) => {
  // Launch-hold: no video/activity submissions while activities are frozen.
  if (await isActivitiesFrozen()) {
    res.status(403).json({
      code: 'ACTIVITIES_FROZEN',
      error:
        'GEN V activities are currently on hold and will be fully operational by January. Video logging is paused until launch.',
    });
    return;
  }

  const result = await handleCreateVideoLog(req.user!.id, req.body);
  if ('error' in result) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.status(201).json(result);
});

creatorRouter.post('/uploads/log', requireActiveSubscription, async (req, res) => {
  // Launch-hold: no video/activity submissions while activities are frozen.
  if (await isActivitiesFrozen()) {
    res.status(403).json({
      code: 'ACTIVITIES_FROZEN',
      error:
        'GEN V activities are currently on hold and will be fully operational by January. Video logging is paused until launch.',
    });
    return;
  }

  const result = await handleCreateVideoLog(req.user!.id, req.body);
  if ('error' in result) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json(result);
});

creatorRouter.put('/videos/:id', requireActiveSubscription, async (req, res) => {
  const userId = req.user!.id;
  const videoId = String(req.params.id);
  const { videoTitle, videoUrl, publishedAt, notes } = req.body || {};

  const cleanTitle = typeof videoTitle === 'string' ? videoTitle.trim() : '';
  if (!cleanTitle || cleanTitle.length < 2) {
    res.status(400).json({ error: 'Video title is required.' });
    return;
  }
  const cleanDate =
    typeof publishedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(publishedAt.trim())
      ? publishedAt.trim()
      : null;

  const upd = await query<any>(
    `UPDATE video_logs
     SET video_title = $3,
         video_url = COALESCE($4, video_url),
         published_at = COALESCE($5::date, published_at),
         notes = COALESCE($6, notes),
         updated_at = NOW()
     WHERE id = $1 AND user_id = $2
     RETURNING id, video_title, video_url, published_at::text, notes, updated_at`,
    [
      videoId,
      userId,
      cleanTitle,
      videoUrl !== undefined ? String(videoUrl).trim() : null,
      cleanDate,
      notes !== undefined ? String(notes).trim() : null,
    ]
  );

  if (upd.rows.length === 0) {
    res.status(404).json({ error: 'Video log entry not found.' });
    return;
  }

  const sync = await syncCreatorVideoCount(userId);
  await logActivity(userId, 'VIDEO_LOG_UPDATED', { videoId, totalVideos: sync.totalVideos });
  await recalculateLeaderboards();

  res.json({
    video: upd.rows[0],
    totalVideos: sync.totalVideos,
    videosLast30d: sync.videosLast30d,
    message: 'Video log updated.',
  });
});

creatorRouter.delete('/videos/:id', requireActiveSubscription, async (req, res) => {
  const userId = req.user!.id;
  const videoId = String(req.params.id);

  const del = await query<{ id: string }>(
    `DELETE FROM video_logs WHERE id = $1 AND user_id = $2 RETURNING id`,
    [videoId, userId]
  );
  if (del.rows.length === 0) {
    res.status(404).json({ error: 'Video log entry not found.' });
    return;
  }

  const sync = await syncCreatorVideoCount(userId);
  await logActivity(userId, 'VIDEO_LOG_DELETED', { videoId, totalVideos: sync.totalVideos });
  await recalculateLeaderboards();

  res.json({
    totalVideos: sync.totalVideos,
    videosLast30d: sync.videosLast30d,
    message: `Video removed from log. Total channel Video Count synced to ${sync.totalVideos}.`,
  });
});

// 7. My Growth, Leaderboard & Referral Setup (Part 7 & Part 8)
creatorRouter.get('/growth', requireActiveSubscription, async (req, res) => {
  const userId = req.user!.id;
  await syncCreatorVideoCount(userId);
  await syncGenVProgress(userId);

  const [
    snapshotsRes,
    milestonesRes,
    achievementsRes,
    communityLeaderboardRes,
    podLeaderboardRes,
    creatorMetaRes,
    profPhoneRes,
    referralHistoryRes,
    refCfg,
  ] = await Promise.all([
    query<any>(
      `SELECT snapshot_date::text, subscribers, videos_count, daily_actions_completed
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
      `SELECT badge_slug, badge_name, badge_description, awarded_at
       FROM achievements
       WHERE user_id = $1
         AND badge_slug NOT IN ('first_scheduled_upload', 'first_upload_on_time')
         AND badge_name NOT ILIKE '%Scheduled Upload%'
       ORDER BY awarded_at DESC`,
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
         n.name AS niche_name,
         yc.subscribers_count,
         pods.pod_number
       FROM ranking rk
       JOIN profiles p ON p.user_id = rk.user_id
       JOIN creator_profiles cp ON cp.user_id = rk.user_id
       LEFT JOIN niches n ON n.id = cp.primary_niche_id
       LEFT JOIN youtube_channels yc ON yc.user_id = rk.user_id
       LEFT JOIN pod_members pm ON pm.user_id = rk.user_id
       LEFT JOIN pods ON pods.id = pm.pod_id
       WHERE NOT EXISTS (
         SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
         WHERE ur.user_id = rk.user_id AND r.slug = 'founder'
       )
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
         n.name AS niche_name,
         yc.subscribers_count
       FROM ranking rk
       JOIN profiles p ON p.user_id = rk.user_id
       JOIN creator_profiles cp ON cp.user_id = rk.user_id
       LEFT JOIN niches n ON n.id = cp.primary_niche_id
       LEFT JOIN youtube_channels yc ON yc.user_id = rk.user_id
       WHERE rk.pod_id = (SELECT pod_id FROM pod_members WHERE user_id = $1)
       ORDER BY rk.pod_rank_pos ASC`,
      [userId]
    ),
    query<any>(
      `SELECT cp.current_rank, cp.referral_value_earned,
              yc.subscribers_count, yc.videos_count,
              yc.baseline_subscribers AS yt_baseline_subscribers,
              yc.baseline_at AS yt_baseline_at,
              cg.baseline_subscribers, cg.baseline_videos_count, cg.target_subscribers,
              cg.genv_subscribers_acquired, cg.target_date
       FROM creator_profiles cp
       LEFT JOIN youtube_channels yc ON yc.user_id = cp.user_id
       LEFT JOIN creator_goals cg ON cg.user_id = cp.user_id
       WHERE cp.user_id = $1`,
      [userId]
    ),
    query<{ phone_encrypted: string | null }>(
      `SELECT phone_encrypted FROM profiles WHERE user_id = $1`,
      [userId]
    ),
    query<any>(
      `SELECT
         r.id,
         r.status,
         r.placed_in_referrer_pod,
         r.value_awarded,
         r.qualified_at,
         r.created_at,
         rp.display_name AS referred_display_name,
         rp.onboarding_completed
       FROM referrals r
       JOIN profiles rp ON rp.user_id = r.referred_user_id
       WHERE r.referrer_user_id = $1
       ORDER BY r.created_at DESC`,
      [userId]
    ),
    getReferralConfig(),
  ]);

  const ownReferralPhone = decryptAtRest(profPhoneRes.rows[0]?.phone_encrypted) || '';
  const refRows = referralHistoryRes.rows;
  const totalSuccessfulReferrals = refRows.filter((r) => r.status === 'SUCCESSFUL').length;
  const computedValueEarned = refRows.reduce((sum, r) => sum + Number(r.value_awarded || 0), 0);
  const storedValueEarned = Number(creatorMetaRes.rows[0]?.referral_value_earned || 0);

  res.json({
    meta: creatorMetaRes.rows[0] || null,
    milestoneTiers: MILESTONE_TIERS,
    achievedMilestones: milestonesRes.rows,
    achievements: achievementsRes.rows,
    snapshots: snapshotsRes.rows,
    communityLeaderboard: communityLeaderboardRes.rows,
    podLeaderboard: podLeaderboardRes.rows,
    referralSetup: {
      ownReferralPhone,
      valuePerReferral: refCfg.valuePerReferral,
      referralEnabled: refCfg.enabled,
      isPodLeader: req.user!.roles.includes('pod_leader'),
      podLeaderDirectSlotLimit: 20,
      podLeaderDirectSlotsUsed: refRows.filter((r) => r.placed_in_referrer_pod).length,
      totalSuccessfulReferrals,
      pendingReferralsCount: refRows.filter((r) => r.status === 'PENDING').length,
      totalValueEarned: Math.max(computedValueEarned, storedValueEarned),
      history: refRows,
    },
  });
});

// 8. My Pod View (40 capacity across 30 Pods; no phone numbers exposed under names; WhatsApp button for Paused accounts)
creatorRouter.get('/pod/my', requireActiveSubscription, async (req, res) => {
  const userId = req.user!.id;
  await assignCreatorToOptimalPod(userId);

  const podRes = await query<any>(
    `SELECT
       pods.*,
       LEAST(40, pods.capacity)::int AS capacity,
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
    req.user!.roles.includes('admin_moderator') ||
    req.user!.roles.includes('community_admin') ||
    req.user!.roles.includes('founder');

  const membersRes = await query<any>(
    `SELECT
       u.id AS user_id,
       p.display_name,
       p.city,
       p.phone_encrypted,
       pm.role_in_pod,
       cp.current_rank,
       cp.member_status,
       n.name AS niche_name,
       yc.channel_name,
       yc.channel_handle,
       yc.channel_url,
       yc.subscribers_count,
       yc.videos_count,
       COALESCE(an.videos_published_30d, 0)::int AS videos_published_30d,
       COALESCE(cm.completion_pct, 0)::float AS weekly_completion_pct,
       COALESCE(cm.daily_actions_completed, 0)::int AS weekly_actions_done,
       COALESCE(cm.daily_actions_target, 21)::int AS weekly_actions_target
     FROM pod_members pm
     JOIN users u ON u.id = pm.user_id
     JOIN profiles p ON p.user_id = pm.user_id
     JOIN creator_profiles cp ON cp.user_id = pm.user_id
     LEFT JOIN niches n ON n.id = cp.primary_niche_id
     LEFT JOIN youtube_channels yc ON yc.user_id = pm.user_id
     LEFT JOIN analytics an ON an.user_id = pm.user_id
     LEFT JOIN commitments cm ON cm.user_id = pm.user_id AND cm.week_start = date_trunc('week', CURRENT_DATE)::date
     WHERE pm.pod_id = $1
     ORDER BY pm.role_in_pod DESC, yc.subscribers_count DESC`,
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

// 9. Creator Discovery Directory (Part 9 — All Creators | Pod Leaders | Admins + Pod: Pod XX on every card!)
creatorRouter.get('/discovery', requireActiveSubscription, async (req, res) => {
  const { niche, rank, search, filter = 'all' } = req.query;
  const viewerRootId = await getRootPrimaryAccountId(req.user!.id);
  const isViewerPodLeader =
    req.user!.roles.includes('pod_leader') ||
    req.user!.roles.includes('admin_moderator') ||
    req.user!.roles.includes('community_admin') ||
    req.user!.roles.includes('founder');

  const params: any[] = [];
  const clauses: string[] = [
    `cp.member_status <> 'EVICTED'`,
    `p.onboarding_completed = TRUE`,
    // Pairing restriction: never recommend accounts under the same primary account.
    `COALESCE(u.primary_account_id, u.id) <> $1`,
    `NOT EXISTS (
       SELECT 1 FROM user_roles urf JOIN roles rf ON rf.id = urf.role_id
       WHERE urf.user_id = cp.user_id AND rf.slug = 'founder'
     )`,
  ];
  params.push(viewerRootId);

  if (niche && niche !== 'ALL') {
    params.push(String(niche));
    clauses.push(`n.slug = $${params.length}`);
  }
  if (rank && rank !== 'ALL') {
    params.push(String(rank));
    clauses.push(`cp.current_rank = $${params.length}`);
  }

  if (filter === 'pod_leaders') {
    clauses.push(
      `(EXISTS (
         SELECT 1 FROM user_roles urpl JOIN roles rpl ON rpl.id = urpl.role_id
         WHERE urpl.user_id = cp.user_id AND rpl.slug = 'pod_leader'
       ) OR pm.role_in_pod = 'POD_LEADER')`
    );
  } else if (filter === 'admins') {
    clauses.push(
      `EXISTS (
         SELECT 1 FROM user_roles ura JOIN roles ra ON ra.id = ura.role_id
         WHERE ura.user_id = cp.user_id AND ra.slug IN ('admin_moderator', 'community_admin')
       )`
    );
  }

  if (search && String(search).trim()) {
    params.push(`%${String(search).trim()}%`);
    clauses.push(
      `(p.display_name ILIKE $${params.length} OR yc.channel_name ILIKE $${params.length} OR n.name ILIKE $${params.length} OR p.city ILIKE $${params.length} OR pods.name ILIKE $${params.length})`
    );
  }

  const creatorsRes = await query<any>(
    `SELECT
       u.id AS user_id,
       p.display_name,
       p.city,
       p.country,
       p.bio,
       cp.current_rank,
       cp.member_status,
       yc.channel_name,
       yc.channel_handle,
       yc.channel_url,
       yc.subscribers_count,
       yc.videos_count,
       pods.pod_number,
       pods.name AS pod_name,
       COALESCE(an.completion_rate_pct, 100)::float AS completion_rate_pct,
       COALESCE(an.videos_published_30d, 0)::int AS videos_published_30d,
       COALESCE(
         ARRAY(
           SELECT r.slug FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
           WHERE ur.user_id = u.id
         ),
         ARRAY['creator']::text[]
       ) AS roles
     FROM creator_profiles cp
     JOIN users u ON u.id = cp.user_id
     JOIN profiles p ON p.user_id = cp.user_id
     LEFT JOIN youtube_channels yc ON yc.user_id = cp.user_id
     LEFT JOIN niches n ON n.id = cp.primary_niche_id
     LEFT JOIN pod_members pm ON pm.user_id = cp.user_id
     LEFT JOIN pods ON pods.id = pm.pod_id
     LEFT JOIN analytics an ON an.user_id = cp.user_id
     WHERE ${clauses.join(' AND ')}
     ORDER BY yc.subscribers_count DESC, p.display_name ASC`,
    params
  );

  const enriched = creatorsRes.rows.map((c) => {
    const roles: string[] = c.roles || [];
    return {
      ...c,
      is_pod_leader: roles.includes('pod_leader'),
      is_admin: roles.includes('admin_moderator') || roles.includes('community_admin'),
      pod_label: c.pod_number ? `Pod ${String(c.pod_number).padStart(2, '0')}` : 'Pod 01',
    };
  });

  res.json({ creators: enriched, isViewerPodLeader });
});

// 10. Leave of Absence Request
creatorRouter.post('/status/leave-request', requireActiveSubscription, async (req, res) => {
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
    message: `Approved ${days}-day Leave of Absence starting ${startStr}. Your standing is protected during this window.`,
  });
});

// 11. Submit Status Appeal
creatorRouter.post('/status/appeal', requireActiveSubscription, async (req, res) => {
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

  res.json({ message: 'Your appeal has been logged for Admin review within 72 hours.' });
});

// 12. Report Another Creator (Confidential — Admin Review)
creatorRouter.post('/reports', requireActiveSubscription, async (req, res) => {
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

  const repIns = await query<{ id: string }>(
    `INSERT INTO reports (reporter_user_id, target_user_id, category, description, evidence_url, status, sla_due_at)
     VALUES ($1, $2, $3, $4, $5, 'OPEN', NOW() + INTERVAL '72 hours')
     RETURNING id`,
    [reporterId, targetUserId, category, String(description).trim(), String(evidenceUrl).trim()]
  );

  await query(
    `INSERT INTO report_audit_logs (
       report_id, reporter_user_id, reported_user_id, action_type, previous_status, new_status, note
     ) VALUES ($1, $2, $3, 'REPORT_SUBMITTED', NULL, 'OPEN', $4)`,
    [repIns.rows[0].id, reporterId, targetUserId, `Category: ${category}`]
  );

  await logActivity(reporterId, 'REPORT_CREATED', {
    reportId: repIns.rows[0].id,
    targetUserId,
    category,
  });

  res.json({
    message:
      'Report submitted confidentially to GEN V Admins. Your identity is never disclosed to the reported member (72-hour response target).',
  });
});

// 13. Notifications & Rulebook
creatorRouter.get('/notifications', requireActiveSubscription, async (req, res) => {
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

creatorRouter.post('/notifications/read-all', requireActiveSubscription, async (req, res) => {
  await query(`UPDATE notifications SET is_read = TRUE WHERE user_id = $1`, [req.user!.id]);
  res.json({ ok: true });
});

creatorRouter.post('/notifications/:id/read', requireActiveSubscription, async (req, res) => {
  await query(`UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2`, [
    req.params.id,
    req.user!.id,
  ]);
  res.json({ ok: true });
});

creatorRouter.get('/rules', requireAuth, async (req, res) => {
  const [rulesRes, acceptRes] = await Promise.all([
    query<any>(
      `SELECT id, version, section_code, title, body, published_at FROM community_rules WHERE is_active = TRUE ORDER BY section_code ASC`
    ),
    query<any>(
      `SELECT rule_version, accepted_username, accepted_at FROM rule_acceptances WHERE user_id = $1 ORDER BY accepted_at DESC LIMIT 1`,
      [req.user!.id]
    ),
  ]);
  res.json({ rules: rulesRes.rows, acceptance: acceptRes.rows[0] || null });
});
