import type { Response } from 'express';
import { isExternalDatabaseConfigured, query } from '../db/client.js';
import { signAuthToken, type AuthTokenPayload, type UserSessionSnapshot } from '../lib/crypto.js';
import {
  assignCreatorToOptimalPod,
  ensureWeeklyVideoReviewsForMember,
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
       u.google_id,
       u.primary_account_id,
       u.account_sequence,
       u.is_demo,
       u.password_hash,
       p.full_name,
       p.display_name,
       p.country,
       p.city,
       p.timezone,
       p.bio,
       p.phone_encrypted,
       p.phone_hash,
       p.alt_phone_encrypted,
       p.referred_by_phone,
       p.adult_confirmed,
       p.ndpa_consent,
       p.terms_accepted,
       p.onboarding_step,
       p.onboarding_completed,
       cp.primary_niche_id,
       cp.track_id,
       cp.posting_frequency_monthly,
       cp.membership_status,
       cp.subscription_plan,
       cp.subscription_expires_at,
       cp.referral_value_earned,
       yc.channel_url,
       yc.channel_name,
       yc.channel_handle,
       yc.description AS channel_desc,
       yc.category AS channel_cat,
       yc.verification_mode,
       yc.verification_status,
       yc.google_oauth_verified,
       yc.subscribers_count,
       yc.videos_count,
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
      gid: row.google_id || null,
      primId: row.primary_account_id || null,
      seq: Number(row.account_sequence || 1),
      country: row.country || 'Nigeria',
      city: row.city || 'Lagos',
      tz: row.timezone || 'Africa/Lagos',
      bio: row.bio ? String(row.bio).slice(0, 280) : undefined,
      ph: row.phone_encrypted || null,
      phHash: row.phone_hash || null,
      altPh: row.alt_phone_encrypted || null,
      refPh: row.referred_by_phone || null,
      adult: Boolean(row.adult_confirmed),
      ndpa: Boolean(row.ndpa_consent),
      terms: Boolean(row.terms_accepted),
      step: Number(row.onboarding_step || 1),
      done: Boolean(row.onboarding_completed),
      nicheId: row.primary_niche_id || null,
      niches: Array.isArray(row.niche_ids) ? row.niche_ids.slice(0, 5) : [],
      trackId: row.track_id || null,
      freq: Number(row.posting_frequency_monthly || 4),
      mem: row.membership_status || 'PENDING',
      plan: row.subscription_plan || 'MONTHLY',
      exp: row.subscription_expires_at ? new Date(row.subscription_expires_at).toISOString() : null,
      refVal: Number(row.referral_value_earned || 0),
      chUrl: row.channel_url || undefined,
      chName: row.channel_name || undefined,
      chHandle: row.channel_handle || undefined,
      chDesc: row.channel_desc ? String(row.channel_desc).slice(0, 240) : undefined,
      chCat: row.channel_cat || undefined,
      chMode: row.verification_mode || 'OAUTH_API',
      chStat: row.verification_status || 'VERIFIED',
      oauthVer: Boolean(row.google_oauth_verified),
      subs: Number(row.subscribers_count || 0),
      vc: Number(row.videos_count || 0),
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
    `INSERT INTO users (id, email, password_hash, google_id, primary_account_id, account_sequence, email_verified, is_demo, last_login_at)
     VALUES ($1, $2, $3, $4, $5, $6, TRUE, FALSE, NOW())
     ON CONFLICT DO NOTHING`,
    [
      userId,
      decoded.email,
      passHash,
      snap.gid || null,
      snap.primId || null,
      Number(snap.seq || 1),
    ]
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
       user_id, full_name, display_name, country, city, timezone, bio,
       phone_encrypted, phone_hash, alt_phone_encrypted, referred_by_phone,
       adult_confirmed, ndpa_consent, ndpa_consent_at, terms_accepted, terms_accepted_at,
       onboarding_step, onboarding_completed
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7,
       $8, $9, $10, $11,
       $12, $13, CASE WHEN $13 THEN NOW() ELSE NULL END, $14, CASE WHEN $14 THEN NOW() ELSE NULL END,
       $15, $16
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
      snap.phHash || null,
      snap.altPh || null,
      snap.refPh || null,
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
       member_status, membership_status, subscription_plan, subscription_expires_at,
       referral_value_earned, membership_approved_at, target_completion_date, reciprocity_balance
     ) VALUES (
       $1, $2, $3, $4,
       'ACTIVE', $5, $6, $7::timestamptz,
       $8, CASE WHEN $5 = 'ACTIVE' THEN NOW() ELSE NULL END,
       CURRENT_DATE + INTERVAL '360 days', 0
     ) ON CONFLICT (user_id) DO NOTHING`,
    [
      userId,
      snap.nicheId || null,
      snap.trackId || 1,
      Number(snap.freq || 4),
      snap.mem || (snap.done ? 'ACTIVE' : 'PENDING'),
      snap.plan || 'MONTHLY',
      snap.exp || null,
      Number(snap.refVal || 0),
    ]
  );

  const subs = Number(snap.subs || 0);
  const vc = Number(snap.vc || 0);

  await query(
    `INSERT INTO creator_goals (
       user_id, baseline_subscribers, target_subscribers, baseline_videos_count, target_date
     ) VALUES ($1, $2, $3, $4, CURRENT_DATE + INTERVAL '360 days')
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, subs, Math.max(1000, subs + 1000), vc]
  );

  await query(
    `INSERT INTO analytics (user_id, current_subscribers, videos_published_total)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, subs, vc]
  );

  if (snap.chUrl || snap.chName) {
    await query(
      `INSERT INTO youtube_channels (
         user_id, channel_url, channel_name, channel_handle, description, category,
         verification_mode, verification_status, google_oauth_verified, subscribers_count, videos_count
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (user_id) DO NOTHING`,
      [
        userId,
        snap.chUrl || `https://www.youtube.com/@${displayName.replace(/\s+/g, '')}`,
        snap.chName || displayName,
        snap.chHandle || '',
        snap.chDesc || '',
        snap.chCat || 'General',
        'OAUTH_API',
        snap.chStat || 'VERIFIED',
        Boolean(snap.oauthVer),
        subs,
        vc,
      ]
    );
  }

  if (Array.isArray(snap.niches) && snap.niches.length > 0) {
    for (let i = 0; i < Math.min(5, snap.niches.length); i++) {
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
        const podRes = await query<{ id: string }>(
          `SELECT p.id FROM pods p
           LEFT JOIN pod_members pm ON pm.pod_id = p.id
           WHERE p.pod_number = $1
           GROUP BY p.id
           HAVING COUNT(pm.id) < 20`,
          [snap.podNum]
        );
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
      await ensureWeeklyVideoReviewsForMember(userId);
      if (snap.mem === 'ACTIVE') {
        await query(
          `INSERT INTO subscription_payments (
             user_id, plan_code, duration_days, base_amount_ngn, amount_ngn,
             provider, reference, status, verified_at
           ) VALUES ($1, $2, 30, 1000, 1000, 'VERIFIED_GATEWAY', $3, 'SUCCESSFUL', NOW())
           ON CONFLICT (reference) DO NOTHING`,
          [userId, snap.plan || 'MONTHLY', `GENV-SYNC-${userId.slice(0, 8)}`]
        );
      }
    } catch (err) {
      console.error('[GEN V Rehydrate Pod/Assignments Warning]:', err);
    }
  }

  return true;
}
