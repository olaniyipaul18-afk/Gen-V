import { Router } from 'express';
import { query } from '../db/client.js';
import { requireActiveSubscription } from '../middleware/auth.js';

export const communityRouter = Router();

// Approved Broadcasts & Direct Messages Inbox (Part 11 — ONLY Founder-approved messages are visible)
communityRouter.get('/messages', requireActiveSubscription, async (req, res) => {
  const userId = req.user!.id;
  const isPodLeader = req.user!.roles.includes('pod_leader');

  const msgsRes = await query<any>(
    `SELECT
       m.id,
       m.recipient_scope,
       m.subject,
       m.body,
       m.message_type,
       m.dispatched_at AS delivered_at,
       m.created_at,
       sp.display_name AS sender_name
     FROM messages m
     LEFT JOIN profiles sp ON sp.user_id = m.sender_user_id
     WHERE m.approval_status = 'APPROVED'
       AND (
         m.recipient_scope = 'ALL_CREATORS'
         OR (m.recipient_scope IN ('INDIVIDUAL', 'INDIVIDUAL_CREATOR', 'INDIVIDUAL_POD_LEADER') AND m.recipient_user_id = $1)
         OR (m.recipient_scope IN ('ALL_POD_LEADERS', 'POD_LEADERS') AND $2::boolean = TRUE)
         OR (m.recipient_scope = 'POD' AND m.recipient_pod_id IN (SELECT pod_id FROM pod_members WHERE user_id = $1))
       )
     ORDER BY COALESCE(m.dispatched_at, m.created_at) DESC
     LIMIT 40`,
    [userId, isPodLeader]
  );

  res.json({ messages: msgsRes.rows });
});

// Community Hub (Challenges & Discussions preserved; Academy & Events removed from primary side nav)
communityRouter.get('/community/hub', requireActiveSubscription, async (req, res) => {
  const userId = req.user!.id;

  const [programsRes, eventsRes, challengesRes, threadsRes, townHallsRes] = await Promise.all([
    query<any>(
      `SELECT
         tp.*,
         COALESCE(pe.completed_modules, '[]'::jsonb) AS user_completed_modules,
         COALESCE(pe.progress_pct, 0) AS user_progress_pct
       FROM training_programs tp
       LEFT JOIN program_enrollments pe ON pe.program_id = tp.id AND pe.user_id = $1
       ORDER BY tp.created_at ASC`,
      [userId]
    ),
    query<any>(
      `SELECT
         ev.*,
         er.status AS user_rsvp_status
       FROM events ev
       LEFT JOIN event_rsvps er ON er.event_id = ev.id AND er.user_id = $1
       ORDER BY ev.starts_at ASC`,
      [userId]
    ),
    query<any>(
      `SELECT
         ch.*,
         COALESCE(
           (SELECT json_agg(json_build_object(
              'id', ce.id,
              'display_name', ep.display_name,
              'rank', ecp.current_rank,
              'video_or_asset_url', ce.video_or_asset_url,
              'submission_note', ce.submission_note,
              'votes_count', ce.votes_count,
              'created_at', ce.created_at
            ) ORDER BY ce.votes_count DESC)
            FROM challenge_entries ce
            JOIN profiles ep ON ep.user_id = ce.user_id
            JOIN creator_profiles ecp ON ecp.user_id = ce.user_id
            WHERE ce.challenge_id = ch.id),
           '[]'::json
         ) AS entries
       FROM challenges ch
       ORDER BY ch.created_at DESC`
    ),
    query<any>(
      `SELECT
         th.*,
         p.display_name AS author_name,
         cp.current_rank AS author_rank,
         n.name AS author_niche,
         COALESCE(
           (SELECT json_agg(json_build_object(
              'id', rp.id,
              'author_name', rpp.display_name,
              'author_rank', rpcp.current_rank,
              'body', rp.body,
              'created_at', rp.created_at
            ) ORDER BY rp.created_at ASC)
            FROM community_replies rp
            JOIN profiles rpp ON rpp.user_id = rp.author_user_id
            JOIN creator_profiles rpcp ON rpcp.user_id = rp.author_user_id
            WHERE rp.thread_id = th.id),
           '[]'::json
         ) AS replies
       FROM community_threads th
       JOIN profiles p ON p.user_id = th.author_user_id
       JOIN creator_profiles cp ON cp.user_id = th.author_user_id
       LEFT JOIN niches n ON n.id = cp.primary_niche_id
       ORDER BY th.is_pinned DESC, th.created_at DESC`
    ),
    query<any>(
      `SELECT th.*, p.display_name AS publisher_name
       FROM town_halls th
       LEFT JOIN profiles p ON p.user_id = th.published_by
       ORDER BY th.scheduled_at DESC LIMIT 5`
    ),
  ]);

  res.json({
    programs: programsRes.rows,
    events: eventsRes.rows,
    collaborations: [],
    challenges: challengesRes.rows,
    threads: threadsRes.rows,
    townHalls: townHallsRes.rows,
  });
});

// Submit Creative Challenge Entry & Vote
communityRouter.post('/community/challenges/:id/enter', requireActiveSubscription, async (req, res) => {
  const userId = req.user!.id;
  const challengeId = req.params.id;
  const { videoOrAssetUrl, submissionNote } = req.body || {};

  if (!videoOrAssetUrl || !submissionNote) {
    res.status(400).json({ error: 'Please share your YouTube video/asset link and takeaway note.' });
    return;
  }

  const prev = await query(`SELECT id FROM challenge_entries WHERE challenge_id = $1 AND user_id = $2`, [
    challengeId,
    userId,
  ]);

  await query(
    `INSERT INTO challenge_entries (challenge_id, user_id, video_or_asset_url, submission_note)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (challenge_id, user_id) DO UPDATE SET
       video_or_asset_url = EXCLUDED.video_or_asset_url,
       submission_note = EXCLUDED.submission_note`,
    [challengeId, userId, String(videoOrAssetUrl).trim(), String(submissionNote).trim()]
  );

  if (prev.rows.length === 0) {
    await query(`UPDATE challenges SET entries_count = entries_count + 1 WHERE id = $1`, [challengeId]);
  }

  res.status(201).json({ message: 'Challenge entry submitted!' });
});

communityRouter.post('/community/challenges/entries/:entryId/vote', requireActiveSubscription, async (req, res) => {
  await query(`UPDATE challenge_entries SET votes_count = votes_count + 1 WHERE id = $1`, [
    req.params.entryId,
  ]);
  res.json({ ok: true });
});

// Community Discussions: New Thread, Reply & Like
communityRouter.post('/community/threads', requireActiveSubscription, async (req, res) => {
  const userId = req.user!.id;
  const { category = 'General', title, body } = req.body || {};

  if (!title || !body) {
    res.status(400).json({ error: 'Thread title and message body are required.' });
    return;
  }

  await query(
    `INSERT INTO community_threads (author_user_id, category, title, body)
     VALUES ($1, $2, $3, $4)`,
    [userId, String(category), String(title).trim(), String(body).trim()]
  );

  res.status(201).json({ message: 'Discussion thread posted!' });
});

communityRouter.post('/community/threads/:id/reply', requireActiveSubscription, async (req, res) => {
  const userId = req.user!.id;
  const threadId = req.params.id;
  const { body } = req.body || {};

  if (!body || !String(body).trim()) {
    res.status(400).json({ error: 'Reply cannot be empty.' });
    return;
  }

  await query(
    `INSERT INTO community_replies (thread_id, author_user_id, body) VALUES ($1, $2, $3)`,
    [threadId, userId, String(body).trim()]
  );
  await query(`UPDATE community_threads SET replies_count = replies_count + 1 WHERE id = $1`, [threadId]);

  res.status(201).json({ message: 'Reply added!' });
});

communityRouter.post('/community/threads/:id/like', requireActiveSubscription, async (req, res) => {
  await query(`UPDATE community_threads SET likes_count = likes_count + 1 WHERE id = $1`, [
    req.params.id,
  ]);
  res.json({ ok: true });
});

// Public Terms of Service — serves the same community_rules as the dashboard
// Rules drawer, so the public TOS and dashboard rules stay synchronized.
communityRouter.get('/public/terms', async (_req, res) => {
  try {
    const rulesRes = await query<any>(
      `SELECT id, version, section_code, title, body, published_at
       FROM community_rules
       WHERE is_active = TRUE
       ORDER BY section_code ASC`
    );
    const rules = rulesRes.rows;
    // Group by version for the public page
    const versions = Array.from(new Set(rules.map((r) => r.version)));
    res.json({
      rules,
      version: versions[0] || 'v1.0',
      lastUpdated: rules[0]?.published_at || null,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Could not load Terms of Service content.' });
  }
});
