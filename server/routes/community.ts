import { Router } from 'express';
import { query } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';

export const communityRouter = Router();

// Full Academy, Events (Conferences/Workshops/Masterclasses), Mentorship/Collabs, Challenges & Discussions Hub
communityRouter.get('/community/hub', requireAuth, async (req, res) => {
  const userId = req.user!.id;

  const [programsRes, eventsRes, collabsRes, challengesRes, threadsRes, townHallsRes] = await Promise.all([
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
         col.*,
         p.display_name AS creator_name,
         p.city AS creator_city,
         cp.current_rank AS creator_rank,
         n.name AS niche_name,
         yc.channel_handle,
         yc.subscribers_count,
         (SELECT COUNT(*)::int FROM collaboration_responses cr WHERE cr.collaboration_id = col.id) AS responses_count,
         EXISTS(
           SELECT 1 FROM collaboration_responses cr2
           WHERE cr2.collaboration_id = col.id AND cr2.responder_user_id = $1
         ) AS has_responded
       FROM collaborations col
       JOIN profiles p ON p.user_id = col.creator_user_id
       JOIN creator_profiles cp ON cp.user_id = col.creator_user_id
       LEFT JOIN niches n ON n.id = col.niche_id
       LEFT JOIN youtube_channels yc ON yc.user_id = col.creator_user_id
       ORDER BY col.created_at DESC`,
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
    collaborations: collabsRes.rows,
    challenges: challengesRes.rows,
    threads: threadsRes.rows,
    townHalls: townHallsRes.rows,
  });
});

// Toggle Training Module Completion inside Creator Academy
communityRouter.post('/community/programs/:id/toggle-module', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const programId = req.params.id;
  const { moduleIndex } = req.body || {};
  const idx = Number(moduleIndex);

  const progRes = await query<{ modules_json: string[] }>(
    `SELECT modules_json FROM training_programs WHERE id = $1`,
    [programId]
  );
  if (progRes.rows.length === 0) {
    res.status(404).json({ error: 'Training program not found.' });
    return;
  }
  const totalModules = Math.max(1, (progRes.rows[0].modules_json || []).length);

  const enrollRes = await query<{ completed_modules: number[] }>(
    `SELECT completed_modules FROM program_enrollments WHERE program_id = $1 AND user_id = $2`,
    [programId, userId]
  );

  let currentMods: number[] = enrollRes.rows[0]?.completed_modules || [];
  const wasNewEnrollment = enrollRes.rows.length === 0;

  if (currentMods.includes(idx)) {
    currentMods = currentMods.filter((m) => m !== idx);
  } else {
    currentMods = [...currentMods, idx];
  }

  const pct = Math.min(100, Math.round((currentMods.length / totalModules) * 100));

  await query(
    `INSERT INTO program_enrollments (program_id, user_id, completed_modules, progress_pct, completed_at)
     VALUES ($1, $2, $3::jsonb, $4, CASE WHEN $4 = 100 THEN NOW() ELSE NULL END)
     ON CONFLICT (program_id, user_id) DO UPDATE SET
       completed_modules = EXCLUDED.completed_modules,
       progress_pct = EXCLUDED.progress_pct,
       completed_at = CASE WHEN EXCLUDED.progress_pct = 100 THEN NOW() ELSE NULL END`,
    [programId, userId, JSON.stringify(currentMods), pct]
  );

  if (wasNewEnrollment) {
    await query(`UPDATE training_programs SET enrolled_count = enrolled_count + 1 WHERE id = $1`, [programId]);
  }

  if (pct === 100) {
    await query(
      `INSERT INTO achievements (user_id, badge_slug, badge_name, badge_description)
       VALUES ($1, 'academy_grad', 'Academy Masterclass Finisher', 'Completed 100% of a GEN V Creator Capacity Training Programme.')
       ON CONFLICT DO NOTHING`,
      [userId]
    );
  }

  res.json({ completedModules: currentMods, progressPct: pct });
});

// RSVP to Physical/Virtual Conferences, Workshops & Masterclasses
communityRouter.post('/community/events/:id/rsvp', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const eventId = req.params.id;
  const { status = 'GOING' } = req.body || {};

  const existing = await query(`SELECT id FROM event_rsvps WHERE event_id = $1 AND user_id = $2`, [
    eventId,
    userId,
  ]);

  await query(
    `INSERT INTO event_rsvps (event_id, user_id, status)
     VALUES ($1, $2, $3)
     ON CONFLICT (event_id, user_id) DO UPDATE SET status = EXCLUDED.status`,
    [eventId, userId, status === 'INTERESTED' ? 'INTERESTED' : 'GOING']
  );

  if (existing.rows.length === 0) {
    await query(`UPDATE events SET rsvp_count = rsvp_count + 1 WHERE id = $1`, [eventId]);
  }

  res.json({ message: `RSVP saved (${status})!` });
});

// Create Collaboration or Mentorship Listing
communityRouter.post('/community/collaborations', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const { collabType = 'COLLAB_REQUEST', title, nicheId, location, description, spotsAvailable = 2 } =
    req.body || {};

  if (!title || !description) {
    res.status(400).json({ error: 'Title and description are required.' });
    return;
  }

  await query(
    `INSERT INTO collaborations (creator_user_id, collab_type, title, niche_id, location, description, spots_available)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      userId,
      collabType,
      String(title).trim(),
      nicheId ? Number(nicheId) : null,
      String(location || 'Remote / Pan-African').trim(),
      String(description).trim(),
      Math.max(1, Number(spotsAvailable) || 2),
    ]
  );

  res.status(201).json({ message: 'Collaboration / Mentorship opportunity published to the community!' });
});

// Respond / Pitch to a Collaboration or Mentorship Listing
communityRouter.post('/community/collaborations/:id/respond', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const collabId = req.params.id;
  const { pitchMessage } = req.body || {};

  if (!pitchMessage || String(pitchMessage).trim().length < 5) {
    res.status(400).json({ error: 'Please write a short collaboration or mentorship note.' });
    return;
  }

  await query(
    `INSERT INTO collaboration_responses (collaboration_id, responder_user_id, pitch_message)
     VALUES ($1, $2, $3)
     ON CONFLICT (collaboration_id, responder_user_id) DO UPDATE SET pitch_message = EXCLUDED.pitch_message`,
    [collabId, userId, String(pitchMessage).trim()]
  );

  await query(
    `INSERT INTO achievements (user_id, badge_slug, badge_name, badge_description)
     VALUES ($1, 'collab_pioneer', 'Collaborative Builder', 'Initiated a creator collaboration or mentorship connection inside GEN V.')
     ON CONFLICT DO NOTHING`,
    [userId]
  );

  res.json({ message: 'Your pitch has been sent to the creator!' });
});

// Submit Creative Challenge Entry & Vote
communityRouter.post('/community/challenges/:id/enter', requireAuth, async (req, res) => {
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

communityRouter.post('/community/challenges/entries/:entryId/vote', requireAuth, async (req, res) => {
  await query(`UPDATE challenge_entries SET votes_count = votes_count + 1 WHERE id = $1`, [
    req.params.entryId,
  ]);
  res.json({ ok: true });
});

// Community Discussions: New Thread, Reply & Like
communityRouter.post('/community/threads', requireAuth, async (req, res) => {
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

communityRouter.post('/community/threads/:id/reply', requireAuth, async (req, res) => {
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

communityRouter.post('/community/threads/:id/like', requireAuth, async (req, res) => {
  await query(`UPDATE community_threads SET likes_count = likes_count + 1 WHERE id = $1`, [
    req.params.id,
  ]);
  res.json({ ok: true });
});
