import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query } from '../db/client.js';
import {
  decryptAtRest,
  encryptAtRest,
  generatePkcePair,
  hashPhoneForLookup,
  signOAuthState,
  verifyOAuthState,
  type OAuthStatePayload,
} from '../lib/crypto.js';
import {
  getSupabaseAdminClient,
  getSupabaseAnonClient,
  isSupabaseAuthConfigured,
} from '../lib/supabase.js';
import { requireAuth } from '../middleware/auth.js';
import {
  getBankTransferConfig,
  getMultiAccountDiscountConfig,
  getSubscriptionPlansConfig,
  getSystemConfig,
  logActivity,
} from '../services/engine.js';
import { issueFreshSessionToken } from '../services/sessionSnapshot.js';
import { sendPasswordResetEmail } from '../services/emailTemplates.js';
import { validateEmail } from '../lib/validation.js';
import {
  buildGoogleOAuthUrl,
  exchangeGoogleOAuthCode,
  fetchAuthenticatedYouTubeChannel,
  getYouTubeIntegrationStatus,
  isGoogleOAuthConfigured,
  resolveProductionOrigin,
  type YouTubeChannelInfo,
} from '../services/youtube.js';
import {
  SUPPORTED_TIMEZONES,
  validatePhoneNumber,
} from '../lib/validation.js';

export const authRouter = Router();

const OAUTH_TX_COOKIE = 'genv_oauth_tx';

async function getLinkedAccountGroup(userId: string) {
  const selfRes = await query<{ id: string; primary_account_id: string | null }>(
    `SELECT id, primary_account_id FROM users WHERE id = $1`,
    [userId]
  );
  if (selfRes.rows.length === 0) return { rootPrimaryId: userId, accounts: [] };
  const rootPrimaryId = selfRes.rows[0].primary_account_id || selfRes.rows[0].id;

  const listRes = await query<any>(
    `SELECT
       u.id,
       u.email,
       u.primary_account_id,
       u.account_sequence,
       (u.primary_account_id IS NULL) AS is_primary_account,
       p.display_name,
       p.onboarding_completed,
       p.onboarding_step,
       cp.current_rank,
       cp.membership_status,
       cp.subscription_plan,
       yc.channel_name,
       yc.channel_handle,
       pods.pod_number,
       pods.name AS pod_name
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN creator_profiles cp ON cp.user_id = u.id
     LEFT JOIN youtube_channels yc ON yc.user_id = u.id
     LEFT JOIN pod_members pm ON pm.user_id = u.id
     LEFT JOIN pods ON pods.id = pm.pod_id
     WHERE u.id = $1 OR u.primary_account_id = $1
     ORDER BY u.account_sequence ASC, u.created_at ASC`,
    [rootPrimaryId]
  );

  return {
    rootPrimaryId,
    accounts: listRes.rows,
  };
}

async function buildSessionPayload(userId: string) {
  const userRes = await query<any>(
    `SELECT
       u.id,
       u.email,
       u.google_id,
       u.supabase_auth_id,
       u.primary_account_id,
       u.account_sequence,
       u.email_verified,
       u.is_demo,
       u.created_at,
       p.full_name,
       p.display_name,
       p.avatar_url,
       p.country,
       p.city,
       p.timezone,
       p.bio,
       p.phone_encrypted,
       p.alt_phone_encrypted,
       p.referred_by_phone,
       p.ndpa_consent,
       p.terms_accepted,
       p.onboarding_step,
       p.onboarding_completed,
       cp.primary_niche_id,
       n.name AS primary_niche_name,
       cp.posting_frequency_monthly,
       cp.member_status,
       cp.pause_reason,
       cp.warnings_90d_count,
       cp.current_streak,
       cp.longest_streak,
       cp.reciprocity_balance,
       cp.referral_value_earned,
       cp.current_rank,
       cp.membership_status,
       cp.subscription_plan,
       cp.subscription_expires_at,
       cp.membership_approved_at,
       cp.target_completion_date,
       yc.channel_id AS youtube_channel_id,
       yc.channel_url,
       yc.channel_name,
       yc.channel_handle,
       yc.verification_mode,
       yc.verification_status,
       yc.google_oauth_verified,
       yc.verified_at AS youtube_verified_at,
       yc.subscribers_count,
       yc.baseline_subscribers AS yt_baseline_subscribers,
       yc.baseline_at AS yt_baseline_at,
       yc.videos_count,
       cg.baseline_subscribers,
       cg.baseline_videos_count,
       cg.target_subscribers,
       cg.genv_subscribers_acquired,
       cg.monthly_upload_goal,
       pm.pod_id,
       pods.name AS pod_name,
       pods.pod_number,
       (SELECT COUNT(*)::int FROM notifications nf WHERE nf.user_id = u.id AND nf.is_read = FALSE) AS unread_notifications,
       COALESCE(
         ARRAY(
           SELECT cn.niche_id FROM creator_niches cn WHERE cn.user_id = u.id ORDER BY cn.is_primary DESC, cn.niche_id ASC
         ),
         ARRAY[]::int[]
       ) AS selected_niche_ids,
       COALESCE(
         ARRAY(
           SELECT cn.niche_id FROM creator_niches cn WHERE cn.user_id = u.id AND cn.is_primary = FALSE ORDER BY cn.niche_id ASC
         ),
         ARRAY[]::int[]
       ) AS additional_niche_ids,
       COALESCE(
         ARRAY(
           SELECT sp.pod_number FROM pods sp WHERE sp.supervising_admin_id = u.id ORDER BY sp.pod_number ASC
         ),
         ARRAY[]::int[]
       ) AS supervised_pod_numbers,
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
     LEFT JOIN niches n ON n.id = cp.primary_niche_id
     LEFT JOIN youtube_channels yc ON yc.user_id = u.id
     LEFT JOIN creator_goals cg ON cg.user_id = u.id
     LEFT JOIN pod_members pm ON pm.user_id = u.id
     LEFT JOIN pods ON pods.id = pm.pod_id
     WHERE u.id = $1`,
    [userId]
  );

  const row = userRes.rows[0];
  if (!row) return null;

  const latestSubmissionRes = await query<any>(
    `SELECT
       id,
       plan_code,
       plan_label,
       duration_days,
       amount_ngn,
       currency,
       receipt_file_name,
       verification_status,
       rejection_reason,
       submitted_at,
       reviewed_at
     FROM payment_submissions
     WHERE user_id = $1
     ORDER BY submitted_at DESC
     LIMIT 1`,
    [userId]
  );

  const whatsapp_phone = decryptAtRest(row.phone_encrypted) || '';
  const alt_phone = decryptAtRest(row.alt_phone_encrypted) || '';
  delete row.phone_encrypted;
  delete row.alt_phone_encrypted;

  const group = await getLinkedAccountGroup(userId);

  return {
    ...row,
    is_primary_account: !row.primary_account_id,
    root_primary_account_id: group.rootPrimaryId,
    linked_accounts: group.accounts,
    latest_payment_submission: latestSubmissionRes.rows[0] || null,
    whatsapp_phone,
    alt_phone,
  };
}

export async function resolveAndValidateReferrerPhone(
  rawReferrerPhone: unknown,
  excludeUserId?: string | null,
  ownPhonesFormatted: string[] = []
): Promise<{
  provided: boolean;
  valid: boolean;
  formattedPhone?: string;
  referrerUserId?: string;
  error?: string;
}> {
  const trimmed = typeof rawReferrerPhone === 'string' ? rawReferrerPhone.trim() : '';
  if (!trimmed) {
    return { provided: false, valid: true };
  }

  const check = validatePhoneNumber(trimmed, {
    required: false,
    fieldLabel: "Referrer's Phone Number",
  });
  if (!check.valid) {
    return {
      provided: true,
      valid: false,
      error: check.error || "Enter a valid Referrer's Phone Number.",
    };
  }

  const targetHash = hashPhoneForLookup(check.formatted);
  if (!targetHash) {
    return {
      provided: true,
      valid: false,
      error: "Enter a valid Referrer's Phone Number.",
    };
  }

  for (const ownPh of ownPhonesFormatted) {
    if (ownPh && hashPhoneForLookup(ownPh) === targetHash) {
      return {
        provided: true,
        valid: false,
        error: 'You cannot refer yourself using your own phone number.',
      };
    }
  }

  const matchRes = await query<{ user_id: string }>(
    `SELECT p.user_id
     FROM profiles p
     JOIN users u ON u.id = p.user_id
     WHERE p.phone_hash = $1
       AND u.is_demo = FALSE
     LIMIT 1`,
    [targetHash]
  );

  if (matchRes.rows.length === 0) {
    return {
      provided: true,
      valid: false,
      error:
        "That Referrer's Phone Number is not registered to an active GEN V member. Check the number or leave it blank.",
    };
  }

  const refUid = matchRes.rows[0].user_id;
  if (excludeUserId && refUid === excludeUserId) {
    return {
      provided: true,
      valid: false,
      error: 'You cannot refer your own account.',
    };
  }

  return {
    provided: true,
    valid: true,
    formattedPhone: check.formatted,
    referrerUserId: refUid,
  };
}

// Public Platform Overview (Zero Demo Accounts Exposed)
authRouter.get('/public/overview', async (_req, res) => {
  const [statsRes, nichesRes, plans, discountCfg, bankConfig, cfg] = await Promise.all([
    query<any>(
      `SELECT
         (SELECT COUNT(*)::int FROM creator_profiles WHERE membership_status IN ('ACTIVE', 'WAIVED') AND member_status <> 'EVICTED') AS active_creators,
         (SELECT COUNT(*)::int FROM pods WHERE is_active = TRUE) AS active_pods,
         (SELECT COUNT(*)::int FROM pods) AS total_pods,
         (SELECT COALESCE(SUM(subscribers_count), 0)::int FROM youtube_channels) AS collective_subscribers`
    ),
    query<any>(
      `SELECT
         n.id,
         n.name,
         n.slug,
         n.category_group,
         COALESCE(
           json_agg(
             json_build_object('id', sn.id, 'name', sn.name, 'slug', sn.slug)
             ORDER BY sn.name
           ) FILTER (WHERE sn.id IS NOT NULL),
           '[]'::json
         ) AS sub_niches
       FROM niches n
       LEFT JOIN sub_niches sn ON sn.niche_id = n.id
       WHERE n.is_active = TRUE
       GROUP BY n.id
       ORDER BY n.name ASC`
    ),
    getSubscriptionPlansConfig(),
    getMultiAccountDiscountConfig(),
    getBankTransferConfig(),
    getSystemConfig(),
  ]);

  res.json({
    stats: statsRes.rows[0] || {
      active_creators: 0,
      active_pods: 6,
      total_pods: 30,
      collective_subscribers: 0,
    },
    niches: nichesRes.rows,
    subscriptionPlans: plans,
    multiAccountDiscounts: discountCfg,
    bankTransferDetails: {
      accountName: bankConfig.accountName,
      bankName: bankConfig.bankName,
      accountNumber: bankConfig.accountNumber,
    },
    supportedTimezones: SUPPORTED_TIMEZONES,
    config: cfg,
    oauthStatus: getYouTubeIntegrationStatus(),
  });
});

// Block password-based member registration — Google OAuth 2.0 is mandatory
authRouter.post('/auth/register', (_req, res) => {
  res.status(403).json({
    error: 'GEN V requires genuine Google OAuth 2.0 authentication. Click "Continue with Google".',
  });
});

authRouter.post('/auth/validate-referrer', async (req, res) => {
  const { referrerPhone } = req.body || {};
  const result = await resolveAndValidateReferrerPhone(referrerPhone, req.user?.id || null);
  if (!result.valid) {
    res.status(400).json({ valid: false, error: result.error });
    return;
  }
  res.json({ valid: true, provided: result.provided, formattedPhone: result.formattedPhone });
});

async function provisionOrAuthenticateGoogleUser(params: {
  googleId: string;
  supabaseAuthId?: string | null;
  email: string;
  emailVerified: boolean;
  fullName: string;
  avatarUrl?: string;
  scopesGranted: string;
  oauthTokenEncrypted: string | null;
  youtubeChannel?: YouTubeChannelInfo;
  statePayload: OAuthStatePayload;
}): Promise<{ userId: string; isNewUser: boolean }> {
  const {
    googleId,
    supabaseAuthId,
    email,
    emailVerified,
    fullName,
    avatarUrl,
    scopesGranted,
    oauthTokenEncrypted,
    youtubeChannel,
    statePayload,
  } = params;

  const normalizedEmail = email.trim().toLowerCase();

  // Case 1: Dedicated YouTube Channel Verification Step for an already-authenticated user
  if (statePayload.intent === 'verify_youtube' && statePayload.currentUserId) {
    const uid = statePayload.currentUserId;
    if (!youtubeChannel?.channelId) {
      throw new Error(
        'YouTube channel verification could not be completed because no accessible YouTube channel was confirmed by YouTube Data API v3.'
      );
    }

    // Prevent linking a YouTube channel already owned by another GEN V account
    const dupCh = await query<{ user_id: string }>(
      `SELECT user_id FROM youtube_channels WHERE channel_id = $1 AND user_id <> $2`,
      [youtubeChannel.channelId, uid]
    );
    if (dupCh.rows.length > 0) {
      throw new Error(
        'This YouTube channel is already verified and linked to another GEN V account.'
      );
    }

    // Google Account Consistency Check (Step 1 vs Step 3).
    // The Google account used to authenticate at Step 3 MUST be the same account
    // used to create the Gen V account at Step 1. We compare the stable,
    // non-user-editable Google subject ID (google_sub) recorded at registration
    // against the subject returned by the current OAuth exchange. Email alone is
    // not trusted for identity matching because it is user-editable.
    const regIdentity = await query<{ google_id: string | null; google_sub: string | null }>(
      `SELECT u.google_id, gi.google_sub
       FROM users u
       LEFT JOIN google_identities gi ON gi.user_id = u.id
       WHERE u.id = $1`,
      [uid]
    );
    const regRow = regIdentity.rows[0];
    const registeredGoogleSub = regRow?.google_sub || regRow?.google_id || null;
    if (registeredGoogleSub && googleId !== registeredGoogleSub) {
      throw new Error(
        'Google Account Mismatch: You selected a different Google account from the one used to create your Gen V account. Please switch to the same Google account you used during registration to connect and verify your YouTube channel.'
      );
    }

    await query(
      `UPDATE users
       SET google_id = COALESCE(google_id, $2),
           supabase_auth_id = COALESCE(supabase_auth_id, $3),
           email_verified = TRUE,
           updated_at = NOW()
       WHERE id = $1`,
      [uid, googleId, supabaseAuthId || null]
    );

    await query(
      `INSERT INTO google_identities (user_id, google_sub, email, email_verified, full_name, avatar_url, scopes_granted, last_authenticated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         google_sub = EXCLUDED.google_sub,
         email = EXCLUDED.email,
         email_verified = EXCLUDED.email_verified,
         scopes_granted = EXCLUDED.scopes_granted,
         last_authenticated_at = NOW()`,
      [uid, googleId, normalizedEmail, emailVerified, fullName, avatarUrl || null, scopesGranted]
    );

    await query(
      `INSERT INTO youtube_channels (
         user_id, channel_id, channel_url, channel_name, channel_handle,
         description, thumbnail_url, verification_mode, verification_status,
         google_oauth_verified, oauth_token_encrypted, verified_at,
         subscribers_count, videos_count, last_synced_at
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, 'OAUTH_API', 'VERIFIED',
         TRUE, $8, NOW(),
         $9, $10, NOW()
       )
       ON CONFLICT (user_id) DO UPDATE SET
         channel_id = EXCLUDED.channel_id,
         channel_url = EXCLUDED.channel_url,
         channel_name = EXCLUDED.channel_name,
         channel_handle = EXCLUDED.channel_handle,
         description = CASE WHEN length(EXCLUDED.description) > 0 THEN EXCLUDED.description ELSE youtube_channels.description END,
         thumbnail_url = COALESCE(EXCLUDED.thumbnail_url, youtube_channels.thumbnail_url),
         verification_mode = 'OAUTH_API',
         verification_status = 'VERIFIED',
         google_oauth_verified = TRUE,
         oauth_token_encrypted = COALESCE(EXCLUDED.oauth_token_encrypted, youtube_channels.oauth_token_encrypted),
         verified_at = NOW(),
         subscribers_count = EXCLUDED.subscribers_count,
         videos_count = EXCLUDED.videos_count,
         last_synced_at = NOW()`,
      [
        uid,
        youtubeChannel.channelId,
        youtubeChannel.channelUrl,
        youtubeChannel.channelName,
        youtubeChannel.channelHandle,
        youtubeChannel.description,
        youtubeChannel.thumbnailUrl || null,
        oauthTokenEncrypted,
        youtubeChannel.subscribersCount,
        youtubeChannel.videosCount,
      ]
    );

    // Pre-populate baseline subscribers & video counts in creator_goals from verified YouTube API stats.
    // The 1,000-subscriber goal is a fixed GEN V programme milestone, NOT derived from the
    // existing YouTube count. Existing YouTube subscribers are recorded as the channel baseline
    // but do NOT contribute to GEN V progress (genv_subscribers_acquired starts at 0).
    await query(
      `INSERT INTO creator_goals (user_id, baseline_subscribers, baseline_videos_count, target_subscribers, genv_subscribers_acquired)
       VALUES ($1, $2, $3, 1000, 0)
       ON CONFLICT (user_id) DO UPDATE SET
         baseline_subscribers = EXCLUDED.baseline_subscribers,
         baseline_videos_count = EXCLUDED.baseline_videos_count,
         target_subscribers = 1000,
         genv_subscribers_acquired = 0`,
      [uid, youtubeChannel.subscribersCount, youtubeChannel.videosCount]
    );

    // Capture the initial YouTube subscriber baseline on first OAuth connection.
    // This baseline is never overwritten on later refreshes — it anchors "net growth since joining".
    // We re-read the freshly-stored subscribers_count to capture it as the baseline only when none exists.
    await query(
      `UPDATE youtube_channels
       SET baseline_subscribers = CASE
             WHEN baseline_subscribers = 0 THEN subscribers_count
             ELSE youtube_channels.baseline_subscribers
           END,
           baseline_at = COALESCE(baseline_at, NOW())
       WHERE user_id = $1`,
      [uid]
    );

    // Advance onboarding step past YouTube verification (Step 3 -> Step 4) once Step 2 payment was already completed
    await query(
      `UPDATE profiles
       SET onboarding_step = CASE WHEN onboarding_step >= 3 THEN GREATEST(onboarding_step, 4) ELSE onboarding_step END,
           updated_at = NOW()
       WHERE user_id = $1`,
      [uid]
    );

    await logActivity(uid, 'YOUTUBE_CHANNEL_VERIFIED_OAUTH', {
      channelId: youtubeChannel.channelId,
      channelHandle: youtubeChannel.channelHandle,
      subscribersCount: youtubeChannel.subscribersCount,
    });

    return { userId: uid, isNewUser: false };
  }

  // Case 2: Existing account matched by google_id, supabase_auth_id, or email
  const existingRes = await query<{ id: string; is_founder: boolean }>(
    `SELECT
       u.id,
       EXISTS (
         SELECT 1 FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id
         WHERE ur.user_id = u.id AND r.slug = 'founder'
       ) AS is_founder
     FROM users u
     WHERE u.google_id = $1
        OR ($2::uuid IS NOT NULL AND u.supabase_auth_id = $2)
        OR u.email = $3
     LIMIT 1`,
    [googleId, supabaseAuthId || null, normalizedEmail]
  );

  if (existingRes.rows.length > 0) {
    const existing = existingRes.rows[0];
    if (existing.is_founder) {
      throw new Error(
        'Founder accounts are isolated from member Google login. Please sign in through the dedicated Founder Portal.'
      );
    }

    await query(
      `UPDATE users
       SET google_id = COALESCE(google_id, $2),
           supabase_auth_id = COALESCE(supabase_auth_id, $3),
           email_verified = TRUE,
           last_login_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [existing.id, googleId, supabaseAuthId || null]
    );

    await query(
      `INSERT INTO google_identities (user_id, google_sub, email, email_verified, full_name, avatar_url, scopes_granted, last_authenticated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         google_sub = EXCLUDED.google_sub,
         email = EXCLUDED.email,
         email_verified = EXCLUDED.email_verified,
         avatar_url = COALESCE(EXCLUDED.avatar_url, google_identities.avatar_url),
         last_authenticated_at = NOW()`,
      [existing.id, googleId, normalizedEmail, emailVerified, fullName, avatarUrl || null, scopesGranted]
    );

    if (avatarUrl) {
      await query(
        `UPDATE profiles SET avatar_url = COALESCE(avatar_url, $2) WHERE user_id = $1`,
        [existing.id, avatarUrl]
      );
    }

    await logActivity(existing.id, 'USER_LOGIN', { method: 'google_oidc' });
    return { userId: existing.id, isNewUser: false };
  }

  // Case 3: Brand-new member registration via Google OAuth 2.0
  const oauthPlaceholderHash = await bcrypt.hash(
    `oauth-only:${crypto.randomBytes(32).toString('hex')}`,
    10
  );

  let primaryAccountId: string | null = null;
  let accountSequence = 1;
  if (statePayload.intent === 'add_account' && statePayload.primaryAccountUserId) {
    const rootRes = await query<{ id: string; primary_account_id: string | null }>(
      `SELECT id, primary_account_id FROM users WHERE id = $1`,
      [statePayload.primaryAccountUserId]
    );
    if (rootRes.rows.length > 0) {
      primaryAccountId = rootRes.rows[0].primary_account_id || rootRes.rows[0].id;
      const cntRes = await query<{ max_seq: number }>(
        `SELECT COALESCE(MAX(account_sequence), 1)::int AS max_seq
         FROM users
         WHERE id = $1 OR primary_account_id = $1`,
        [primaryAccountId]
      );
      accountSequence = Number(cntRes.rows[0]?.max_seq || 1) + 1;
    }
  }

  // §5 Race-safe insert: concurrent sign-in requests for the same account can both
  // pass the "existing user" SELECT above and then race on INSERT. A plain INSERT
  // throws an uncaught unique-constraint violation (email/google_id/supabase_auth_id),
  // producing an intermittent HTTP 500. ON CONFLICT DO NOTHING makes the insert
  // idempotent; if no row is returned, a concurrent request already created the
  // account, so we authenticate the existing record instead of failing.
  const insUser = await query<{ id: string }>(
    `INSERT INTO users (
       email, password_hash, google_id, supabase_auth_id,
       primary_account_id, account_sequence, email_verified, is_demo, last_login_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, TRUE, FALSE, NOW())
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [
      normalizedEmail,
      oauthPlaceholderHash,
      googleId,
      supabaseAuthId || null,
      primaryAccountId,
      accountSequence,
    ]
  );

  if (insUser.rows.length === 0) {
    // Concurrent registration already created this account — authenticate it.
    const raced = await query<{ id: string }>(
      `SELECT id FROM users
       WHERE google_id = $1
          OR ($2::uuid IS NOT NULL AND supabase_auth_id = $2)
          OR email = $3
       LIMIT 1`,
      [googleId, supabaseAuthId || null, normalizedEmail]
    );
    const existingId = raced.rows[0]?.id;
    if (existingId) {
      await query(
        `UPDATE users
         SET google_id = COALESCE(google_id, $2),
             supabase_auth_id = COALESCE(supabase_auth_id, $3),
             email_verified = TRUE,
             last_login_at = NOW(),
             updated_at = NOW()
         WHERE id = $1`,
        [existingId, googleId, supabaseAuthId || null]
      );
      await query(
        `INSERT INTO google_identities (user_id, google_sub, email, email_verified, full_name, avatar_url, scopes_granted, last_authenticated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           google_sub = EXCLUDED.google_sub,
           email = EXCLUDED.email,
           email_verified = EXCLUDED.email_verified,
           avatar_url = COALESCE(EXCLUDED.avatar_url, google_identities.avatar_url),
           last_authenticated_at = NOW()`,
        [existingId, googleId, normalizedEmail, emailVerified, fullName, avatarUrl || null, scopesGranted]
      );
      if (avatarUrl) {
        await query(
          `UPDATE profiles SET avatar_url = COALESCE(avatar_url, $2) WHERE user_id = $1`,
          [existingId, avatarUrl]
        );
      }
      await logActivity(existingId, 'USER_LOGIN', { method: 'google_oidc' });
      return { userId: existingId, isNewUser: false };
    }
    throw new Error('Unable to provision your account. Please try signing in again.');
  }

  const newUserId = insUser.rows[0].id;

  const memberRoleRes = await query<{ id: number }>(`SELECT id FROM roles WHERE slug = 'creator'`);
  if (memberRoleRes.rows[0]?.id) {
    await query(
      `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [newUserId, memberRoleRes.rows[0].id]
    );
  }

  // --- Waitlist pay-now link removed: waitlist is no longer part of the
  // registration flow. New accounts are created directly with their own data.

  let validatedRefPhone: string | null = null;
  let referrerUserId: string | null = null;
  if (statePayload.referrerPhone) {
    const refCheck = await resolveAndValidateReferrerPhone(statePayload.referrerPhone, newUserId);
    if (refCheck.valid && refCheck.referrerUserId) {
      validatedRefPhone = refCheck.formattedPhone || null;
      referrerUserId = refCheck.referrerUserId;
    }
  }

  await query(
    `INSERT INTO google_identities (user_id, google_sub, email, email_verified, full_name, avatar_url, scopes_granted)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (user_id) DO NOTHING`,
    [newUserId, googleId, normalizedEmail, emailVerified, fullName, avatarUrl || null, scopesGranted]
  );

  // Create the profile directly from the OAuth profile data.
  await query(
    `INSERT INTO profiles (
       user_id, full_name, display_name, avatar_url, phone_encrypted, phone_hash,
       referred_by_phone, onboarding_step, onboarding_completed
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, 1, FALSE)`,
    [
      newUserId,
      fullName,
      fullName,
      avatarUrl || null,
      null,
      null,
      validatedRefPhone,
    ]
  );

  await query(
    `INSERT INTO creator_profiles (
       user_id, member_status, membership_status, subscription_plan, current_rank
     ) VALUES ($1, 'ACTIVE', 'PENDING_VERIFICATION', 'MONTHLY', 'New')`,
    [newUserId]
  );

  await query(
    `INSERT INTO creator_goals (user_id, baseline_subscribers, target_subscribers, baseline_videos_count)
     VALUES ($1, 0, 1000, 0)
     ON CONFLICT (user_id) DO NOTHING`,
    [newUserId]
  );

  if (referrerUserId && validatedRefPhone) {
    await query(
      `INSERT INTO referrals (referrer_user_id, referred_user_id, referrer_phone_entered, status, value_awarded)
       VALUES ($1, $2, $3, 'PENDING', 0)
       ON CONFLICT (referred_user_id) DO NOTHING`,
      [referrerUserId, newUserId, validatedRefPhone]
    );
  }

  await logActivity(newUserId, 'USER_REGISTERED_GOOGLE_OIDC', {
    accountSequence,
    hasReferrer: Boolean(referrerUserId),
  });

  return { userId: newUserId, isNewUser: true };
}

function getRequestOrigin(req: any): string {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
    .split(',')[0]
    .trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000')
    .split(',')[0]
    .trim();
  return resolveProductionOrigin(`${proto}://${host}`);
}

// Initiate Genuine Google OAuth 2.0 (OpenID Connect + PKCE) Flow
authRouter.post('/auth/google/init', async (req, res) => {
  const {
    intent = 'register',
    referrerPhone = '',
    primaryAccountUserId,
  } = req.body || {};

  const validIntents = ['register', 'login', 'verify_youtube', 'add_account'];
  const cleanIntent = validIntents.includes(String(intent))
    ? (String(intent) as OAuthStatePayload['intent'])
    : 'register';

  if (cleanIntent === 'verify_youtube' && !req.user) {
    res.status(401).json({ error: 'Sign in with Google before verifying your YouTube channel.' });
    return;
  }

  // §4.7: Add Account requires a valid authenticated primary account.
  // Reject any add_account request without a valid owned primary.
  if (cleanIntent === 'add_account') {
    if (!req.user) {
      res.status(401).json({ error: 'You must be signed in to add a linked account.' });
      return;
    }
    if (!primaryAccountUserId) {
      // If no explicit primaryAccountUserId, bind to the authenticated user's own root.
      // Verify the authenticated user is a valid primary (or resolve to their root).
      const selfRes = await query<{ id: string; primary_account_id: string | null }>(
        `SELECT id, primary_account_id FROM users WHERE id = $1`,
        [req.user.id]
      );
      if (selfRes.rows.length === 0) {
        res.status(401).json({ error: 'Signed-in account not found.' });
        return;
      }
    } else {
      // An explicit primaryAccountUserId was provided — verify the caller owns it.
      const ownedRes = await query<{ id: string; primary_account_id: string | null }>(
        `SELECT id, primary_account_id FROM users WHERE id = $1`,
        [String(primaryAccountUserId)]
      );
      if (ownedRes.rows.length === 0) {
        res.status(400).json({ error: 'Invalid primary account reference.' });
        return;
      }
      const requestedRoot = ownedRes.rows[0].primary_account_id || ownedRes.rows[0].id;
      const callerRes = await query<{ id: string; primary_account_id: string | null }>(
        `SELECT id, primary_account_id FROM users WHERE id = $1`,
        [req.user.id]
      );
      if (callerRes.rows.length === 0) {
        res.status(401).json({ error: 'Signed-in account not found.' });
        return;
      }
      const callerRoot = callerRes.rows[0].primary_account_id || callerRes.rows[0].id;
      if (requestedRoot !== callerRoot) {
        res.status(403).json({ error: 'You can only add accounts under your own primary account.' });
        return;
      }
    }
  }

  let cleanRefPhone: string | undefined;
  if (cleanIntent === 'register' && String(referrerPhone || '').trim()) {
    const refCheck = await resolveAndValidateReferrerPhone(referrerPhone);
    if (!refCheck.valid) {
      res.status(400).json({ error: refCheck.error });
      return;
    }
    cleanRefPhone = refCheck.formattedPhone;
  }

  const origin = getRequestOrigin(req);
  const nonce = crypto.randomBytes(18).toString('base64url');
  const csrf = crypto.randomBytes(18).toString('base64url');
  const { codeVerifier, codeChallenge } = generatePkcePair();

  const stateToken = signOAuthState({
    nonce,
    csrf,
    codeVerifier,
    intent: cleanIntent,
    referrerPhone: cleanRefPhone,
    primaryAccountUserId: primaryAccountUserId ? String(primaryAccountUserId) : undefined,
    currentUserId: req.user?.id,
    redirectOrigin: origin,
  });

  // Bind state CSRF token to an HttpOnly cookie
  const isSecure = origin.startsWith('https://');
  res.cookie(OAUTH_TX_COOKIE, csrf, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure,
    maxAge: 20 * 60 * 1000,
    path: '/',
  });

  // Primary: Direct Google OAuth 2.0 Authorization Code + PKCE + OpenID Connect
  if (isGoogleOAuthConfigured()) {
    const authUrl = buildGoogleOAuthUrl({
      state: stateToken,
      nonce,
      codeChallenge,
      intent: cleanIntent,
      loginHintEmail: req.user?.email,
      requestOrigin: origin,
    });
    if (authUrl) {
      res.json({
        configured: true,
        mode: 'GOOGLE_OIDC',
        authUrl,
        state: stateToken,
      });
      return;
    }
  }

  // Secondary: Supabase Auth Google Provider (PKCE)
  if (isSupabaseAuthConfigured()) {
    res.json({
      configured: true,
      mode: 'SUPABASE_OAUTH',
      state: stateToken,
      scopes:
        cleanIntent === 'verify_youtube'
          ? 'openid email profile https://www.googleapis.com/auth/youtube.readonly'
          : 'openid email profile',
      redirectTo: `${origin}/?oauth_state=${encodeURIComponent(stateToken)}`,
    });
    return;
  }

  res.status(503).json({
    configured: false,
    code: 'GOOGLE_OAUTH_NOT_CONFIGURED',
    error:
      'Google OAuth 2.0 credentials are not configured yet on this deployment. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (or SUPABASE_URL and VITE_SUPABASE_ANON_KEY with Google Auth enabled) in your production environment variables.',
  });
});

export function formatPaymentAwaitingApprovalMessage(email: string): string {
  return `Your payment is awaiting approval. You can proceed to Step 3 and complete the rest of your setup while your payment awaits verification.`;
}

export async function checkPendingApprovalLoginGate(userId: string): Promise<{
  blocked: boolean;
  email: string;
  message: string;
}> {
  const gateRes = await query<{
    email: string;
    onboarding_completed: boolean;
    membership_status: string;
    subscription_expires_at: string | null;
    is_staff: boolean;
    latest_payment_status: string | null;
  }>(
    `SELECT
       u.email,
       COALESCE(p.onboarding_completed, FALSE) AS onboarding_completed,
       COALESCE(cp.membership_status, 'PENDING_VERIFICATION') AS membership_status,
       cp.subscription_expires_at,
       EXISTS (
         SELECT 1 FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id
         WHERE ur.user_id = u.id
           AND r.slug IN ('founder', 'community_admin', 'admin_moderator')
       ) AS is_staff,
       (
         SELECT ps.verification_status
         FROM payment_submissions ps
         WHERE ps.user_id = u.id
         ORDER BY ps.submitted_at DESC
         LIMIT 1
       ) AS latest_payment_status
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN creator_profiles cp ON cp.user_id = u.id
     WHERE u.id = $1`,
    [userId]
  );

  const row = gateRes.rows[0];
  if (!row) {
    return { blocked: false, email: '', message: '' };
  }

  const isSubscriptionActive =
    row.is_staff ||
    row.membership_status === 'WAIVED' ||
    (row.membership_status === 'ACTIVE' &&
      (!row.subscription_expires_at || Date.parse(row.subscription_expires_at) > Date.now()));

  // Allow users who haven't finished onboarding steps 1-5 to resume setup,
  // and allow REJECTED users to sign in so they can re-upload a corrected receipt.
  // Block sign-in with the awaiting-approval response once onboarding setup is complete and payment is still awaiting approval!
  if (
    row.onboarding_completed &&
    !isSubscriptionActive &&
    row.latest_payment_status !== 'REJECTED' &&
    row.membership_status !== 'REJECTED'
  ) {
    return {
      blocked: true,
      email: row.email,
      message: formatPaymentAwaitingApprovalMessage(row.email),
    };
  }

  return { blocked: false, email: row.email, message: '' };
}

// Genuine Google OAuth 2.0 Redirect Callback
authRouter.get('/auth/google/callback', async (req, res) => {
  const oauthError = String(req.query.error || '').trim();
  const code = String(req.query.code || '').trim();
  const state = String(req.query.state || '').trim();
  const cookieCsrf = String(req.cookies?.[OAUTH_TX_COOKIE] || '').trim();

  res.clearCookie(OAUTH_TX_COOKIE, { path: '/' });

  if (oauthError) {
    const friendly =
      oauthError === 'access_denied'
        ? 'Google sign-in was cancelled. Click Sign in with Google or Continue with Google to try again.'
        : `Google authentication error: ${oauthError}`;
    res.redirect(`/?oauth_error=${encodeURIComponent(friendly)}`);
    return;
  }

  const statePayload = verifyOAuthState(state);
  if (!code || !statePayload) {
    res.redirect(
      '/?oauth_error=' +
        encodeURIComponent('Invalid or expired Google OAuth session. Please try again.')
    );
    return;
  }

  if (cookieCsrf && statePayload.csrf && cookieCsrf !== statePayload.csrf) {
    res.redirect(
      '/?oauth_error=' +
        encodeURIComponent('Google OAuth state verification failed (CSRF mismatch). Please retry.')
    );
    return;
  }

  try {
    const origin = statePayload.redirectOrigin || getRequestOrigin(req);
    const exchanged = await exchangeGoogleOAuthCode({
      code,
      codeVerifier: statePayload.codeVerifier,
      expectedNonce: statePayload.nonce,
      requireYouTubeChannel: statePayload.intent === 'verify_youtube',
      requestOrigin: origin,
    });

    const { userId } = await provisionOrAuthenticateGoogleUser({
      googleId: exchanged.googleId,
      email: exchanged.email,
      emailVerified: exchanged.emailVerified,
      fullName: exchanged.fullName,
      avatarUrl: exchanged.avatarUrl,
      scopesGranted: exchanged.scopesGranted,
      oauthTokenEncrypted: exchanged.oauthTokenEncrypted,
      youtubeChannel: exchanged.youtubeChannel,
      statePayload,
    });

    if (statePayload.intent !== 'verify_youtube') {
      const gate = await checkPendingApprovalLoginGate(userId);
      if (gate.blocked) {
        res.clearCookie('genv_session', { path: '/' });
        res.redirect(
          `/?payment_awaiting_approval=1&pending_email=${encodeURIComponent(gate.email)}`
        );
        return;
      }
    }

    const token = await issueFreshSessionToken(res, userId);
    const extra = statePayload.intent === 'verify_youtube' ? '&youtube_verified=1' : '';
    res.redirect(`/?oauth_token=${encodeURIComponent(token)}${extra}`);
  } catch (err: any) {
    res.redirect(
      `/?oauth_error=${encodeURIComponent(err.message || 'Google authentication failed.')}`
    );
  }
});

// Supabase Auth Google OAuth Server-Verified Session Exchange
authRouter.post('/auth/supabase/exchange', async (req, res) => {
  const { accessToken, providerToken, state } = req.body || {};
  if (!accessToken || typeof accessToken !== 'string') {
    res.status(400).json({ error: 'Missing Supabase authentication access token.' });
    return;
  }

  const statePayload = state
    ? verifyOAuthState(String(state))
    : ({
        nonce: '',
        csrf: '',
        codeVerifier: '',
        intent: 'login',
      } as OAuthStatePayload);

  if (!statePayload) {
    res.status(400).json({ error: 'Invalid or expired OAuth state token.' });
    return;
  }

  const verifierClient = getSupabaseAdminClient() || getSupabaseAnonClient();
  if (!verifierClient) {
    res.status(503).json({ error: 'Supabase Auth is not configured on the server.' });
    return;
  }

  // §5: getUser() can throw (network/Supabase transient failures) — previously
  // uncaught, causing intermittent HTTP 500 on sign-in. Wrap it for a clean error.
  let userData: any = null;
  try {
    const result = await verifierClient.auth.getUser(accessToken);
    userData = result.data;
    if (result.error || !userData?.user) {
      res.status(401).json({ error: 'Failed to verify Supabase Google authentication token.' });
      return;
    }
  } catch {
    res.status(503).json({
      error: 'Sign-in service is temporarily unavailable. Please try again in a moment.',
    });
    return;
  }
  const sbUser = userData.user;
  const email = String(sbUser.email || '').trim().toLowerCase();
  const googleIdentity = (sbUser.identities || []).find((i: any) => i.provider === 'google');
  const googleSub = String(
    googleIdentity?.id || sbUser.user_metadata?.provider_id || sbUser.user_metadata?.sub || sbUser.id
  );
  const fullName = String(
    sbUser.user_metadata?.full_name || sbUser.user_metadata?.name || email.split('@')[0] || 'Creator'
  );
  const avatarUrl = sbUser.user_metadata?.avatar_url || sbUser.user_metadata?.picture || undefined;

  if (!email) {
    res.status(400).json({ error: 'Google account did not return a verified email address.' });
    return;
  }

  try {
    let youtubeChannel: YouTubeChannelInfo | undefined;
    if (statePayload.intent === 'verify_youtube') {
      if (!providerToken || typeof providerToken !== 'string') {
        res.status(400).json({
          error:
            'Google YouTube access token was not returned. Please approve YouTube read-only access on the Google consent screen.',
        });
        return;
      }
      youtubeChannel = await fetchAuthenticatedYouTubeChannel(providerToken);
    }

    const { userId } = await provisionOrAuthenticateGoogleUser({
      googleId: googleSub,
      supabaseAuthId: sbUser.id,
      email,
      emailVerified: Boolean(sbUser.email_confirmed_at || sbUser.user_metadata?.email_verified),
      fullName,
      avatarUrl,
      scopesGranted:
        statePayload.intent === 'verify_youtube'
          ? 'openid email profile https://www.googleapis.com/auth/youtube.readonly'
          : 'openid email profile',
      oauthTokenEncrypted: providerToken ? encryptAtRest(String(providerToken)) : null,
      youtubeChannel,
      statePayload: {
        ...statePayload,
        currentUserId: statePayload.currentUserId || req.user?.id,
      },
    });

    if (statePayload.intent !== 'verify_youtube') {
      const gate = await checkPendingApprovalLoginGate(userId);
      if (gate.blocked) {
        res.clearCookie('genv_session', { path: '/' });
        res.status(403).json({
          code: 'PAYMENT_AWAITING_APPROVAL',
          awaitingPaymentApproval: true,
          email: gate.email,
          error: gate.message,
        });
        return;
      }
    }

    const token = await issueFreshSessionToken(res, userId);
    const sessionUser = await buildSessionPayload(userId);
    res.json({ token, user: sessionUser });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'YouTube verification failed.' });
  }
});

// ---------------------------------------------------------------------------
// Password Reset (Resend-delivered, single-use, time-limited tokens)
// ---------------------------------------------------------------------------
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function resolveAppOrigin(req: any): string {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'joingenv.com')
    .split(',')[0]
    .trim();
  return `${proto}://${host}`;
}

authRouter.post('/auth/password/forgot', async (req, res) => {
  const emailCheck = validateEmail(req.body?.email);
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }
  const cleanEmail = emailCheck.normalized;

  try {
    const userRes = await query<{ id: string; email: string; display_name: string | null }>(
      `SELECT u.id, u.email, p.display_name
       FROM users u LEFT JOIN profiles p ON p.user_id = u.id
       WHERE lower(u.email) = lower($1)`,
      [cleanEmail]
    );

    // Always respond success to avoid leaking which emails are registered.
    const genericOk = {
      success: true,
      message:
        'If an account exists for that email address, a password reset link has been sent.',
    };

    if (userRes.rows.length === 0) {
      res.json(genericOk);
      return;
    }

    const user = userRes.rows[0];
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashResetToken(rawToken);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

    await query(
      `UPDATE users SET reset_token = $2, reset_token_expires = $3, updated_at = NOW() WHERE id = $1`,
      [user.id, tokenHash, expiresAt]
    );

    const origin = resolveAppOrigin(req);
    const resetUrl = `${origin}/#reset-password=${rawToken}`;

    try {
      await sendPasswordResetEmail({
        userId: user.id,
        toEmail: user.email,
        resetUrl,
        appOrigin: origin,
      });
    } catch (emailErr: any) {
      console.error('[auth] password reset email failed:', emailErr?.message || emailErr);
    }

    res.json(genericOk);
  } catch (err: any) {
    console.error('[auth] forgot password failed:', err?.message || err);
    res.status(500).json({ error: 'Could not process the password reset request.' });
  }
});

authRouter.post('/auth/password/reset', async (req, res) => {
  const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  const newPassword = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!rawToken) {
    res.status(400).json({ error: 'Reset token is required.' });
    return;
  }
  if (newPassword.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters.' });
    return;
  }

  try {
    const tokenHash = hashResetToken(rawToken);
    const userRes = await query<{ id: string; email: string; reset_token: string | null; reset_token_expires: string | null }>(
      `SELECT id, email, reset_token, reset_token_expires FROM users
       WHERE reset_token = $1`,
      [tokenHash]
    );

    if (userRes.rows.length === 0) {
      res.status(400).json({ error: 'Invalid or expired reset token.' });
      return;
    }

    const user = userRes.rows[0];
    const expiresMs = user.reset_token_expires ? Date.parse(user.reset_token_expires) : 0;
    if (expiresMs <= Date.now()) {
      // Clear expired token
      await query(`UPDATE users SET reset_token = NULL, reset_token_expires = NULL WHERE id = $1`, [user.id]);
      res.status(400).json({ error: 'This reset link has expired. Please request a new one.' });
      return;
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await query(
      `UPDATE users SET password_hash = $2, reset_token = NULL, reset_token_expires = NULL, updated_at = NOW() WHERE id = $1`,
      [user.id, passwordHash]
    );

    res.json({ success: true, message: 'Your password has been reset. You can now sign in.' });
  } catch (err: any) {
    console.error('[auth] password reset failed:', err?.message || err);
    res.status(500).json({ error: 'Could not reset the password. Please try again.' });
  }
});

// Multi-Account Management
authRouter.get('/accounts', requireAuth, async (req, res) => {
  const group = await getLinkedAccountGroup(req.user!.id);
  const discountCfg = await getMultiAccountDiscountConfig();
  res.json({
    currentAccountId: req.user!.id,
    primaryAccountId: group.rootPrimaryId,
    accounts: group.accounts,
    multiAccountDiscount: discountCfg,
  });
});

authRouter.post('/accounts/switch', requireAuth, async (req, res) => {
  const targetId = req.body?.targetAccountId || req.body?.targetUserId;
  if (!targetId) {
    res.status(400).json({ error: 'Select a linked account to switch to.' });
    return;
  }

  const group = await getLinkedAccountGroup(req.user!.id);
  const allowed = group.accounts.some((a: any) => a.id === String(targetId));
  if (!allowed) {
    res.status(403).json({
      error: 'You can only switch between accounts linked under your Primary Account.',
    });
    return;
  }

  await query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [String(targetId)]);
  await logActivity(String(targetId), 'LINKED_ACCOUNT_SWITCHED', {
    fromUserId: req.user!.id,
    primaryAccountId: group.rootPrimaryId,
  });

  const token = await issueFreshSessionToken(res, String(targetId));
  const sessionUser = await buildSessionPayload(String(targetId));
  res.json({ token, user: sessionUser });
});

authRouter.post('/auth/logout', (_req, res) => {
  res.clearCookie('genv_session', { path: '/' });
  res.json({ message: 'Signed out cleanly.' });
});

authRouter.get('/auth/me', requireAuth, async (req, res) => {
  const sessionUser = await buildSessionPayload(req.user!.id);
  res.json({ user: sessionUser });
});

export { buildSessionPayload };
