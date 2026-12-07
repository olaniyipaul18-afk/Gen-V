import type { Response } from 'express';
import { isExternalDatabaseConfigured, query } from '../db/client.js';
import { signAuthToken, type AuthTokenPayload, type UserSessionSnapshot } from '../lib/crypto.js';
import {
  assignCreatorToOptimalPod,
  generateDailyAssignmentsForMember,
  syncMilestonesAndRank,
} from './engine.js';

export function setSessionCookie(res: Response, token: string) {
  res.cookie('genv_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 14 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function setFoundersSessionCookie(res: Response, token: string) {
  res.cookie('genv_founders_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export async function issueFoundersSessionToken(res: Response, userId: string): Promise<string> {
  const resRow = await query<any>(
    `SELECT
       u.id,
       u.email,
       COALESCE(
         ARRAY(
           SELECT r.slug FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
           WHERE ur.user_id = u.id
         ),
         ARRAY[]::text[]
       ) AS roles
     FROM users u
     WHERE u.id = $1`,
    [userId]
  );
  const row = resRow.rows[0];
  if (!row || !Array.isArray(row.roles) || !row.roles.includes('founder')) {
    throw new Error('Unauthorized Founder session request');
  }
  const token = signAuthToken({
    userId: row.id,
    email: row.email,
    roles: row.roles,
    portalScope: 'FOUNDERS_ISOLATED',
  });
  setFoundersSessionCookie(res, token);
  return token;
}

export async function issueFreshSessionToken(res: Response, userId: string): Promise<string> {
  const resRow = await query<any>(
    `SELECT
       u.id,
       u.email,
       u.is_demo,
       u.password_hash,
       p.full_name,
       p.display_name,
       p.country,
       p.city,
       p.timezone,
       p.bio,
       p.phone_encrypted,
       p.alt_phone_encrypted,
       p.adult_confirmed,
       p.ndpa_consent,
       p.terms_accepted,
       p.onboarding_step,
       p.onboarding_completed,
       cp.primary_niche_id,
       cp.track_id,
       cp.posting_frequency_monthly,
       cp.open_to_collab,
       cp.open_to_mentor,
       cp.membership_status,
       yc.channel_url,
       yc.channel_name,
       yc.channel_handle,
       yc.description AS channel_desc,
       yc.category AS channel_cat,
       yc.verification_mode,
       yc.verification_status,
       yc.subscribers_count,
       yc.watch_hours,
       yc.shorts_views,
       yc.videos_count,
       cg.personal_why,
       pods.pod_number,
       COALESCE(
         ARRAY(SELECT cn.niche_id FROM creator_niches cn WHERE cn.user_id = u.id),
         ARRAY[]::int[]
       ) AS niche_ids,
       COALESCE(
         ARRAY(
           SELECT r.slug FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
           WHERE ur.user_id = u.id
         ),
         ARRAY['creator']::text[]
       ) AS roles
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN creator_profiles cp ON cp.user_id = u.id
     LEFT JOIN youtube_channels yc ON yc.user_id = u.id
     LEFT JOIN creator_goals cg ON cg.user_id = u.id
     LEFT JOIN pod_members pm ON pm.user_id = u.id
     LEFT JOIN pods ON pods.id = pm.pod_id
     WHERE u.id = $1`,
    [userId]
  );

  const row = resRow.rows[0];
  if (!row) {
    throw new Error('User not found while issuing session token');
  }

  let snap: UserSessionSnapshot | undefined;
  if (!row.is_demo) {
    snap = {
      fn: row.full_name || undefined,
      dn: row.display_name || undefined,
      country: row.country || 'Nigeria',
      city: row.city || 'Lagos',
      tz: row.timezone || 'Africa/Lagos',
      bio: row.bio ? String(row.bio).slice(0, 280) : undefined,
      ph: row.phone_encrypted || null,
      altPh: row.alt_phone_encrypted || null,
      adult: Boolean(row.adult_confirmed),
      ndpa: Boolean(row.ndpa_consent),
      terms: Boolean(row.terms_accepted),
      step: Number(row.onboarding_step || 1),
      done: Boolean(row.onboarding_completed),
      nicheId: row.primary_niche_id || null,
      niches: Array.isArray(row.niche_ids) ? row.niche_ids.slice(0, 6) : [],
      trackId: row.track_id || null,
      freq: Number(row.posting_frequency_monthly || 4),
      collab: row.open_to_collab ?? true,
      mentor: row.open_to_mentor ?? false,
      mem: row.membership_status || 'PENDING',
      chUrl: row.channel_url || undefined,
      chName: row.channel_name || undefined,
      chHandle: row.channel_handle || undefined,
      chDesc: row.channel_desc ? String(row.channel_desc).slice(0, 240) : undefined,
      chCat: row.channel_cat || undefined,
      chMode: row.verification_mode || undefined,
      chStat: row.verification_status || undefined,
      subs: Number(row.subscribers_count || 0),
      wh: Number(row.watch_hours || 0),
      sv: Number(row.shorts_views || 0),
      vc: Number(row.videos_count || 0),
      why: row.personal_why ? String(row.personal_why).slice(0, 200) : undefined,
      podNum: row.pod_number ? Number(row.pod_number) : null,
    };
  }

  const token = signAuthToken({
    userId: row.id,
    email: row.email,
    roles: row.roles,
    portalScope: 'REGULAR',
    isDemo: Boolean(row.is_demo),
    phash: !row.is_demo ? row.password_hash : undefined,
    snap,
  });

  setSessionCookie(res, token);
  return token;
}

/**
 * In zero-config Vercel Serverless Demo Mode (ephemeral /tmp PGlite per Lambda container),
 * requests from a newly registered user may land on a fresh Lambda instance that only has the
 * 24 seeded demo accounts. Re-hydrating the authenticated user from their signed JWT snapshot
 * ensures multi-step onboarding and workspace navigation work seamlessly across cold starts.
 */
export async function rehydrateServerlessUserIfMissing(decoded: AuthTokenPayload): Promise<boolean> {
  if (isExternalDatabaseConfigured()) return false;
  if (decoded.isDemo || !decoded.userId || !decoded.email) return false;

  const existing = await query<{ id: string }>(`SELECT id FROM users WHERE id = $1 OR email = $2`, [
    decoded.userId,
    decoded.email,
  ]);
  if (existing.rows.length > 0) return true;

  const snap = decoded.snap || {};
  const userId = decoded.userId;
  const fallbackName = snap.fn || snap.dn || decoded.email.split('@')[0];
  const displayName = snap.dn || fallbackName;
  const passHash = decoded.phash || '$2b$10$serverlessRehydratedAccountPlaceholderHash00000000000';

  await query(
    `INSERT INTO users (id, email, password_hash, email_verified, is_demo, last_login_at)
     VALUES ($1, $2, $3, FALSE, FALSE, NOW())
     ON CONFLICT DO NOTHING`,
    [userId, decoded.email, passHash]
  );

  const roles = Array.isArray(decoded.roles) && decoded.roles.length > 0 ? decoded.roles : ['creator'];
  for (const rSlug of roles) {
    const rRes = await query<{ id: number }>(`SELECT id FROM roles WHERE slug = $1`, [rSlug]);
    if (rRes.rows[0]) {
      await query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [
        userId,
        rRes.rows[0].id,
      ]);
    }
  }

  await query(
    `INSERT INTO profiles (
       user_id, full_name, display_name, country, city, timezone, bio, phone_encrypted, alt_phone_encrypted,
       adult_confirmed, ndpa_consent, ndpa_consent_at, terms_accepted, terms_accepted_at,
       onboarding_step, onboarding_completed
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9,
       $10, $11, CASE WHEN $11 THEN NOW() ELSE NULL END, $12, CASE WHEN $12 THEN NOW() ELSE NULL END,
       $13, $14
     ) ON CONFLICT (user_id) DO NOTHING`,
    [
      userId,
      fallbackName,
      displayName,
      snap.country || 'Nigeria',
      snap.city || 'Lagos',
      snap.tz || 'Africa/Lagos',
      snap.bio || '',
      snap.ph || null,
      snap.altPh || null,
      Boolean(snap.adult),
      Boolean(snap.ndpa),
      Boolean(snap.terms),
      Number(snap.step || 1),
      Boolean(snap.done),
    ]
  );

  await query(
    `INSERT INTO creator_profiles (
       user_id, primary_niche_id, track_id, posting_frequency_monthly,
       open_to_collab, open_to_mentor, member_status, membership_status,
       membership_approved_at, target_completion_date, reciprocity_balance
     ) VALUES (
       $1, $2, $3, $4, $5, $6, 'ACTIVE', $7,
       CASE WHEN $7 = 'ACTIVE' THEN NOW() ELSE NULL END,
       CURRENT_DATE + INTERVAL '360 days', 2
     ) ON CONFLICT (user_id) DO NOTHING`,
    [
      userId,
      snap.nicheId || null,
      snap.trackId || 1,
      Number(snap.freq || 4),
      snap.collab ?? true,
      snap.mentor ?? false,
      snap.mem || (snap.done ? 'ACTIVE' : 'PENDING'),
    ]
  );

  const subs = Number(snap.subs || 0);
  const wh = Number(snap.wh || 0);
  const sv = Number(snap.sv || 0);
  const vc = Number(snap.vc || 0);

  await query(
    `INSERT INTO creator_goals (
       user_id, baseline_subscribers, target_subscribers, baseline_watch_hours,
       baseline_shorts_views, baseline_videos_count, target_date, personal_why
     ) VALUES ($1, $2, $3, $4, $5, $6, CURRENT_DATE + INTERVAL '360 days', $7)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, subs, Math.max(1000, subs + 1000), wh, sv, vc, snap.why || '']
  );

  await query(
    `INSERT INTO analytics (user_id, current_subscribers, watch_hours_total, shorts_views_total, videos_published_total)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, subs, wh, sv, vc]
  );

  await query(
    `INSERT INTO reciprocity_ledger (user_id, delta, balance_after, entry_type, description)
     VALUES ($1, 2, 2, 'INITIAL_SEED', 'Welcome reciprocity starter credit upon joining GEN V')`,
    [userId]
  );

  if (snap.chUrl || snap.chName) {
    await query(
      `INSERT INTO youtube_channels (
         user_id, channel_url, channel_name, channel_handle, description, category,
         verification_mode, verification_status, subscribers_count, watch_hours, shorts_views, videos_count
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (user_id) DO NOTHING`,
      [
        userId,
        snap.chUrl || `https://www.youtube.com/@${displayName.replace(/\s+/g, '')}`,
        snap.chName || displayName,
        snap.chHandle || '',
        snap.chDesc || '',
        snap.chCat || 'General',
        snap.chMode || 'MANUAL_ADMIN',
        snap.chStat || 'VERIFIED',
        subs,
        wh,
        sv,
        vc,
      ]
    );
  }

  if (Array.isArray(snap.niches) && snap.niches.length > 0) {
    for (let i = 0; i < snap.niches.length; i++) {
      await query(
        `INSERT INTO creator_niches (user_id, niche_id, is_primary) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [userId, snap.niches[i], i === 0]
      );
    }
  }

  await syncMilestonesAndRank(userId, subs);

  if (snap.done) {
    try {
      let placed = false;
      if (snap.podNum) {
        const podRes = await query<{ id: string }>(`SELECT id FROM pods WHERE pod_number = $1`, [snap.podNum]);
        if (podRes.rows[0]) {
          await query(
            `INSERT INTO pod_members (pod_id, user_id, role_in_pod) VALUES ($1, $2, 'MEMBER') ON CONFLICT (user_id) DO NOTHING`,
            [podRes.rows[0].id, userId]
          );
          placed = true;
        }
      }
      if (!placed) {
        await assignCreatorToOptimalPod(userId);
      }
      await generateDailyAssignmentsForMember(userId);
      await query(
        `INSERT INTO subscription_payments (user_id, amount_ngn, provider, reference, status)
         VALUES ($1, 1000, 'DEMO_GRANT', $2, 'PAID')
         ON CONFLICT (reference) DO NOTHING`,
        [userId, `GENV-SYNC-${userId.slice(0, 8)}`]
      );
    } catch (err) {
      console.error('[GEN V Rehydrate Pod/Assignments Warning]:', err);
    }
  }

  return true;
}
