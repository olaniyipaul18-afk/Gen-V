import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query } from '../db/client.js';
import {
  decryptAtRest,
  encryptAtRest,
  hashPhoneForLookup,
  signOAuthState,
  verifyOAuthState,
  type OAuthStatePayload,
} from '../lib/crypto.js';
import { requireAuth } from '../middleware/auth.js';
import {
  getMultiAccountDiscountConfig,
  getSubscriptionPlansConfig,
  getSystemConfig,
  logActivity,
} from '../services/engine.js';
import { issueFreshSessionToken } from '../services/sessionSnapshot.js';
import {
  buildGoogleOAuthUrl,
  exchangeGoogleOAuthCode,
  getYouTubeIntegrationStatus,
  isGoogleOAuthConfigured,
} from '../services/youtube.js';
import {
  SUPPORTED_TIMEZONES,
  validateEmail,
  validatePhoneNumber,
} from '../lib/validation.js';

export const authRouter = Router();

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
       p.adult_confirmed,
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
       yc.channel_url,
       yc.channel_name,
       yc.channel_handle,
       yc.verification_mode,
       yc.verification_status,
       yc.google_oauth_verified,
       yc.subscribers_count,
       yc.videos_count,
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
     LEFT JOIN pod_members pm ON pm.user_id = u.id
     LEFT JOIN pods ON pods.id = pm.pod_id
     WHERE u.id = $1`,
    [userId]
  );

  const row = userRes.rows[0];
  if (!row) return null;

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
  if (!check.valid || !check.formatted) {
    return {
      provided: true,
      valid: false,
      error: check.error || "Enter a valid Referrer's Phone Number or leave it blank.",
    };
  }

  const refHash = hashPhoneForLookup(check.formatted);
  if (!refHash) {
    return {
      provided: true,
      valid: false,
      error: "Enter a valid Referrer's Phone Number or leave it blank.",
    };
  }

  for (const own of ownPhonesFormatted) {
    if (own && hashPhoneForLookup(own) === refHash) {
      return {
        provided: true,
        valid: false,
        error: 'Self-referral is not permitted. You cannot enter your own phone number as referrer.',
      };
    }
  }

  const matchRes = await query<{ user_id: string; member_status: string }>(
    `SELECT p.user_id, COALESCE(cp.member_status, 'ACTIVE') AS member_status
     FROM profiles p
     LEFT JOIN creator_profiles cp ON cp.user_id = p.user_id
     WHERE p.phone_hash = $1 AND p.onboarding_completed = TRUE
     LIMIT 1`,
    [refHash]
  );

  if (matchRes.rows.length === 0 || matchRes.rows[0].member_status === 'EVICTED') {
    return {
      provided: true,
      valid: false,
      error: "No active registered GEN V creator matches that Referrer's Phone Number. Check the number or leave it blank.",
    };
  }

  const referrerUserId = matchRes.rows[0].user_id;
  if (excludeUserId && referrerUserId === excludeUserId) {
    return {
      provided: true,
      valid: false,
      error: 'Self-referral is not permitted.',
    };
  }

  return {
    provided: true,
    valid: true,
    formattedPhone: check.formatted,
    referrerUserId,
  };
}

// Public landing & metadata endpoint
authRouter.get('/public/overview', async (_req, res) => {
  const [statsRes, nichesRes, plans, discountCfg] = await Promise.all([
    query<any>(`
      SELECT
        (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status <> 'EVICTED') AS active_creators,
        (SELECT COUNT(*)::int FROM pods WHERE is_active = TRUE) AS active_pods,
        (SELECT COUNT(*)::int FROM pods) AS total_pods,
        (SELECT COALESCE(SUM(subscribers_count), 0)::int FROM youtube_channels) AS collective_subscribers,
        (SELECT COUNT(*)::int FROM assignments WHERE status = 'VERIFIED') AS verified_actions
    `),
    query<any>(`
      SELECT n.id, n.name, n.slug, n.category_group,
             COALESCE(
               json_agg(json_build_object('id', sn.id, 'name', sn.name, 'slug', sn.slug))
               FILTER (WHERE sn.id IS NOT NULL),
               '[]'::json
             ) AS sub_niches
      FROM niches n
      LEFT JOIN sub_niches sn ON sn.niche_id = n.id
      WHERE n.is_active = TRUE
      GROUP BY n.id
      ORDER BY n.name ASC
    `),
    getSubscriptionPlansConfig(),
    getMultiAccountDiscountConfig(),
  ]);

  const cfg = await getSystemConfig();

  res.json({
    brandDescription:
      'Gen V gives creators the systems and tools to stay consistent, grow against all odds, and land 3 new YouTube subscribers every day for 360 days.',
    monthlyFeeNgn: cfg.monthlyFeeNgn,
    subscriptionPlans: plans,
    multiAccountDiscount: discountCfg,
    timezones: SUPPORTED_TIMEZONES,
    stats: statsRes.rows[0],
    niches: nichesRes.rows,
    integration: getYouTubeIntegrationStatus(),
  });
});

// Direct non-OAuth account creation is disabled (Part 2.1)
authRouter.post('/auth/register', (_req, res) => {
  res.status(403).json({
    error:
      'Direct account creation is disabled. Please continue with Google OAuth to create your GEN V account.',
  });
});

// Pre-validate optional Referrer's Phone Number before starting Google OAuth
authRouter.post('/auth/validate-referrer', async (req, res) => {
  const { referrerPhone } = req.body || {};
  const check = await resolveAndValidateReferrerPhone(referrerPhone);
  if (!check.valid) {
    res.status(400).json({ error: check.error });
    return;
  }
  res.json({ valid: true, provided: check.provided, formattedPhone: check.formattedPhone });
});

// Shared helper to provision or authenticate a Google OAuth user (never stores any Google password)
async function provisionOrAuthenticateGoogleUser(params: {
  googleId: string;
  email: string;
  fullName: string;
  avatarUrl?: string;
  oauthTokenEncrypted: string | null;
  youtubeChannel?: {
    channelId?: string;
    channelUrl: string;
    channelName: string;
    channelHandle: string;
    description?: string;
    thumbnailUrl?: string;
    subscribersCount?: number;
    videosCount?: number;
  };
  statePayload: OAuthStatePayload;
}): Promise<{ userId: string; isNewUser: boolean }> {
  const { googleId, email, fullName, avatarUrl, oauthTokenEncrypted, youtubeChannel, statePayload } =
    params;

  // Step 3 Channel Verification on an already-authenticated user
  if (statePayload.intent === 'verify_step3' && statePayload.currentUserId) {
    const uid = statePayload.currentUserId;
    await query(
      `UPDATE users SET google_id = COALESCE(google_id, $2), email_verified = TRUE, updated_at = NOW() WHERE id = $1`,
      [uid, googleId]
    );

    const existingCh = await query<{ id: string }>(`SELECT id FROM youtube_channels WHERE user_id = $1`, [
      uid,
    ]);
    if (existingCh.rows.length > 0) {
      await query(
        `UPDATE youtube_channels
         SET verification_mode = 'OAUTH_API',
             verification_status = 'VERIFIED',
             google_oauth_verified = TRUE,
             channel_id = COALESCE($2, channel_id),
             oauth_token_encrypted = COALESCE($3, oauth_token_encrypted),
             last_synced_at = NOW()
         WHERE user_id = $1`,
        [uid, youtubeChannel?.channelId || null, oauthTokenEncrypted]
      );
    } else {
      await query(
        `INSERT INTO youtube_channels (
           user_id, channel_id, channel_url, channel_name, channel_handle,
           description, verification_mode, verification_status, google_oauth_verified,
           oauth_token_encrypted, subscribers_count, videos_count
         ) VALUES ($1, $2, $3, $4, $5, $6, 'OAUTH_API', 'VERIFIED', TRUE, $7, $8, $9)`,
        [
          uid,
          youtubeChannel?.channelId || null,
          youtubeChannel?.channelUrl || `https://www.youtube.com/@${fullName.replace(/\s+/g, '')}`,
          youtubeChannel?.channelName || fullName,
          youtubeChannel?.channelHandle || `@${fullName.replace(/\s+/g, '')}`,
          youtubeChannel?.description || '',
          oauthTokenEncrypted,
          Number(youtubeChannel?.subscribersCount || 0),
          Number(youtubeChannel?.videosCount || 0),
        ]
      );
    }

    await query(
      `UPDATE profiles
       SET onboarding_step = GREATEST(onboarding_step, 4), updated_at = NOW()
       WHERE user_id = $1`,
      [uid]
    );
    await logActivity(uid, 'GOOGLE_OAUTH_STEP3_VERIFIED', { googleId });
    return { userId: uid, isNewUser: false };
  }

  // Check if user already exists by google_id or email
  const existingUserRes = await query<{
    id: string;
    primary_account_id: string | null;
    roles: string[];
  }>(
    `SELECT
       u.id,
       u.primary_account_id,
       COALESCE(
         ARRAY(SELECT r.slug FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id),
         ARRAY[]::text[]
       ) AS roles
     FROM users u
     WHERE u.google_id = $1 OR u.email = $2
     LIMIT 1`,
    [googleId, email]
  );

  if (existingUserRes.rows.length > 0) {
    const existing = existingUserRes.rows[0];
    if (existing.roles.includes('founder')) {
      throw new Error('Founder accounts sign in exclusively through the isolated Founders Portal.');
    }

    await query(
      `UPDATE users
       SET google_id = COALESCE(google_id, $2),
           email_verified = TRUE,
           last_login_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [existing.id, googleId]
    );

    // If initiated from "Add Account" and this secondary account isn't linked yet, link it cleanly
    if (
      statePayload.intent === 'add_account' &&
      statePayload.primaryAccountUserId &&
      existing.id !== statePayload.primaryAccountUserId &&
      !existing.primary_account_id
    ) {
      const rootRes = await query<{ id: string; primary_account_id: string | null }>(
        `SELECT id, primary_account_id FROM users WHERE id = $1`,
        [statePayload.primaryAccountUserId]
      );
      const rootId = rootRes.rows[0]?.primary_account_id || statePayload.primaryAccountUserId;
      if (existing.id !== rootId) {
        const cntRes = await query<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt FROM users WHERE id = $1 OR primary_account_id = $1`,
          [rootId]
        );
        const nextSeq = (cntRes.rows[0]?.cnt ?? 1) + 1;
        await query(
          `UPDATE users SET primary_account_id = $2, account_sequence = $3 WHERE id = $1`,
          [existing.id, rootId, nextSeq]
        );
      }
    }

    await logActivity(existing.id, 'USER_LOGIN', { method: 'google_oauth' });
    return { userId: existing.id, isNewUser: false };
  }

  // Create new Google OAuth-authenticated user (random unguessable non-Google placeholder hash; never asks/stores Google password)
  const oauthPlaceholderHash = await bcrypt.hash(
    `OAUTH_ONLY_${crypto.randomBytes(32).toString('hex')}`,
    10
  );

  let primaryAccountId: string | null = null;
  let accountSequence = 1;

  if (statePayload.intent === 'add_account' && statePayload.primaryAccountUserId) {
    const rootRes = await query<{ id: string; primary_account_id: string | null }>(
      `SELECT id, primary_account_id FROM users WHERE id = $1`,
      [statePayload.primaryAccountUserId]
    );
    if (rootRes.rows[0]) {
      primaryAccountId = rootRes.rows[0].primary_account_id || rootRes.rows[0].id;
      const cntRes = await query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM users WHERE id = $1 OR primary_account_id = $1`,
        [primaryAccountId]
      );
      accountSequence = (cntRes.rows[0]?.cnt ?? 1) + 1;
    }
  }

  let validReferrerUserId: string | undefined;
  let validReferrerPhone: string | null = null;
  if (statePayload.referrerPhone) {
    const refCheck = await resolveAndValidateReferrerPhone(statePayload.referrerPhone);
    if (!refCheck.valid) {
      throw new Error(refCheck.error || "Invalid Referrer's Phone Number.");
    }
    if (refCheck.provided && refCheck.referrerUserId) {
      validReferrerUserId = refCheck.referrerUserId;
      validReferrerPhone = refCheck.formattedPhone || null;
    }
  }

  const insUser = await query<{ id: string }>(
    `INSERT INTO users (
       email, password_hash, google_id, primary_account_id, account_sequence,
       email_verified, is_demo, last_login_at
     ) VALUES ($1, $2, $3, $4, $5, TRUE, FALSE, NOW())
     RETURNING id`,
    [email, oauthPlaceholderHash, googleId, primaryAccountId, accountSequence]
  );
  const newUserId = insUser.rows[0].id;

  const creatorRole = await query<{ id: number }>(`SELECT id FROM roles WHERE slug = 'creator'`);
  if (creatorRole.rows[0]) {
    await query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [
      newUserId,
      creatorRole.rows[0].id,
    ]);
  }

  const displayName = fullName.trim();
  await query(
    `INSERT INTO profiles (
       user_id, full_name, display_name, avatar_url, referred_by_phone,
       onboarding_step, onboarding_completed
     ) VALUES ($1, $2, $3, $4, $5, 1, FALSE)`,
    [newUserId, fullName.trim(), displayName, avatarUrl || null, validReferrerPhone]
  );

  await query(
    `INSERT INTO creator_profiles (user_id, member_status, membership_status, reciprocity_balance)
     VALUES ($1, 'ACTIVE', 'PENDING', 0)`,
    [newUserId]
  );

  await query(`INSERT INTO creator_goals (user_id) VALUES ($1)`, [newUserId]);
  await query(`INSERT INTO analytics (user_id) VALUES ($1)`, [newUserId]);

  if (youtubeChannel) {
    await query(
      `INSERT INTO youtube_channels (
         user_id, channel_id, channel_url, channel_name, channel_handle,
         description, thumbnail_url, verification_mode, verification_status,
         google_oauth_verified, oauth_token_encrypted, subscribers_count, videos_count
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'OAUTH_API', 'VERIFIED', TRUE, $8, $9, $10)
       ON CONFLICT (user_id) DO NOTHING`,
      [
        newUserId,
        youtubeChannel.channelId || null,
        youtubeChannel.channelUrl,
        youtubeChannel.channelName,
        youtubeChannel.channelHandle,
        youtubeChannel.description || '',
        youtubeChannel.thumbnailUrl || null,
        oauthTokenEncrypted,
        Number(youtubeChannel.subscribersCount || 0),
        Number(youtubeChannel.videosCount || 0),
      ]
    );
  }

  // Record PENDING referral (only awards +1 value once onboarding + payment + verification complete!)
  if (validReferrerUserId && validReferrerUserId !== newUserId && validReferrerPhone) {
    await query(
      `INSERT INTO referrals (referrer_user_id, referred_user_id, referrer_phone_entered, status, value_awarded)
       VALUES ($1, $2, $3, 'PENDING', 0)
       ON CONFLICT (referred_user_id) DO NOTHING`,
      [validReferrerUserId, newUserId, validReferrerPhone]
    );
  }

  await logActivity(newUserId, primaryAccountId ? 'SECONDARY_ACCOUNT_ADDED' : 'USER_REGISTERED', {
    method: 'google_oauth',
    primaryAccountId,
    accountSequence,
    hasReferrer: Boolean(validReferrerUserId),
  });

  return { userId: newUserId, isNewUser: true };
}

// Initiate Google OAuth 2.0 (for Registration, Sign-In, Step 3 Verification, or Add Account)
authRouter.post('/auth/google/init', async (req, res) => {
  const {
    intent = 'register',
    referrerPhone = '',
    primaryAccountUserId,
    currentUserId,
  } = req.body || {};

  const validIntents = ['register', 'login', 'verify_step3', 'add_account'];
  const cleanIntent = validIntents.includes(String(intent))
    ? (String(intent) as OAuthStatePayload['intent'])
    : 'register';

  let cleanRefPhone: string | undefined;
  if (cleanIntent === 'register' && String(referrerPhone || '').trim()) {
    const refCheck = await resolveAndValidateReferrerPhone(referrerPhone);
    if (!refCheck.valid) {
      res.status(400).json({ error: refCheck.error });
      return;
    }
    cleanRefPhone = refCheck.formattedPhone;
  }

  const stateToken = signOAuthState({
    nonce: crypto.randomBytes(12).toString('hex'),
    intent: cleanIntent,
    referrerPhone: cleanRefPhone,
    primaryAccountUserId: primaryAccountUserId ? String(primaryAccountUserId) : undefined,
    currentUserId: currentUserId ? String(currentUserId) : undefined,
  });

  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000');
  const origin = `${proto}://${host}`;

  const oauthUrl = buildGoogleOAuthUrl(stateToken, origin);
  if (oauthUrl) {
    res.json({ configured: true, authUrl: oauthUrl, state: stateToken });
    return;
  }

  res.json({
    configured: false,
    sandboxOAuthAvailable: true,
    state: stateToken,
    message:
      'Google OAuth 2.0 Sandbox Consent ready (configure GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in environment variables for live Google redirect).',
  });
});

// Live Google OAuth 2.0 Redirect Callback
authRouter.get('/auth/google/callback', async (req, res) => {
  const code = String(req.query.code || '');
  const state = String(req.query.state || '');
  const statePayload = verifyOAuthState(state);

  if (!code || !statePayload) {
    res.redirect('/?oauth_error=Invalid+or+expired+Google+OAuth+session');
    return;
  }

  try {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http');
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000');
    const origin = `${proto}://${host}`;

    const exchanged = await exchangeGoogleOAuthCode(code, origin);
    const { userId } = await provisionOrAuthenticateGoogleUser({
      googleId: exchanged.googleId,
      email: exchanged.email,
      fullName: exchanged.fullName,
      avatarUrl: exchanged.avatarUrl,
      oauthTokenEncrypted: exchanged.oauthTokenEncrypted,
      youtubeChannel: exchanged.youtubeChannel,
      statePayload,
    });

    const token = await issueFreshSessionToken(res, userId);
    res.redirect(`/?oauth_token=${encodeURIComponent(token)}`);
  } catch (err: any) {
    res.redirect(`/?oauth_error=${encodeURIComponent(err.message || 'Google OAuth failed')}`);
  }
});

// Passwordless Sandbox Google OAuth Consent Exchange (active strictly when GOOGLE_CLIENT_ID is not set in env)
authRouter.post('/auth/google/sandbox-consent', async (req, res) => {
  if (isGoogleOAuthConfigured()) {
    res.status(403).json({
      error: 'Live Google OAuth is configured. Please use the standard Google OAuth redirect.',
    });
    return;
  }

  const { state, googleEmail, googleFullName, youtubeChannelUrl, youtubeChannelName } =
    req.body || {};
  const statePayload = verifyOAuthState(String(state || ''));
  if (!statePayload) {
    res.status(400).json({ error: 'OAuth session expired. Please click Continue with Google again.' });
    return;
  }

  // For Step 3 verification of an authenticated user, default to their account email/name if omitted
  let resolvedEmail = String(googleEmail || '').trim().toLowerCase();
  let resolvedName = String(googleFullName || '').trim();

  if (statePayload.intent === 'verify_step3' && statePayload.currentUserId && !resolvedEmail) {
    const uRow = await query<{ email: string; full_name: string }>(
      `SELECT u.email, COALESCE(p.full_name, 'Creator') AS full_name
       FROM users u LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id = $1`,
      [statePayload.currentUserId]
    );
    if (uRow.rows[0]) {
      resolvedEmail = uRow.rows[0].email;
      resolvedName = uRow.rows[0].full_name;
    }
  }

  const emailCheck = validateEmail(resolvedEmail);
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error || 'Enter a valid Google account email.' });
    return;
  }
  if (!resolvedName || resolvedName.length < 2) {
    resolvedName = emailCheck.normalized.split('@')[0];
  }

  const deterministicGoogleId = `google-oauth-${crypto
    .createHash('sha256')
    .update(emailCheck.normalized)
    .digest('hex')
    .slice(0, 24)}`;

  const handleSlug = `@${resolvedName.replace(/[^a-zA-Z0-9]/g, '') || 'Creator'}`;
  const channelObj =
    youtubeChannelUrl || youtubeChannelName || statePayload.intent === 'verify_step3'
      ? {
          channelId: `UC${crypto
            .createHash('sha256')
            .update(`yt:${emailCheck.normalized}`)
            .digest('hex')
            .slice(0, 22)}`,
          channelUrl: String(youtubeChannelUrl || `https://www.youtube.com/${handleSlug}`).trim(),
          channelName: String(youtubeChannelName || `${resolvedName} Channel`).trim(),
          channelHandle: handleSlug,
        }
      : undefined;

  try {
    const { userId } = await provisionOrAuthenticateGoogleUser({
      googleId: deterministicGoogleId,
      email: emailCheck.normalized,
      fullName: resolvedName,
      oauthTokenEncrypted: encryptAtRest(`sandbox-oauth-token:${deterministicGoogleId}`),
      youtubeChannel: channelObj,
      statePayload,
    });

    const token = await issueFreshSessionToken(res, userId);
    const sessionUser = await buildSessionPayload(userId);
    res.json({ token, user: sessionUser });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Google OAuth consent failed.' });
  }
});

// Sign in (for existing accounts)
authRouter.post('/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  const emailCheck = validateEmail(email);
  if (!emailCheck.valid || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const uRes = await query<{ id: string; password_hash: string }>(
    `SELECT id, password_hash FROM users WHERE email = $1`,
    [emailCheck.normalized]
  );
  if (uRes.rows.length === 0) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const u = uRes.rows[0];
  const valid = await bcrypt.compare(String(password), u.password_hash);
  if (!valid) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const sessionUser = await buildSessionPayload(u.id);
  if (Array.isArray(sessionUser?.roles) && sessionUser.roles.includes('founder')) {
    res.status(403).json({
      error: 'Founder accounts use the isolated Founders login portal.',
    });
    return;
  }
  if (sessionUser?.member_status === 'EVICTED') {
    res.status(403).json({ error: 'This account has been removed from GEN V.' });
    return;
  }

  await query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [u.id]);
  await logActivity(u.id, 'USER_LOGIN', { method: 'password' });
  const token = await issueFreshSessionToken(res, u.id);

  res.json({ token, user: sessionUser });
});

// Multi-Account Management ("Add Account" & Linked Account Switching — Part 4.1)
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
  const { targetAccountId } = req.body || {};
  if (!targetAccountId) {
    res.status(400).json({ error: 'Select a linked account to switch to.' });
    return;
  }

  const group = await getLinkedAccountGroup(req.user!.id);
  const allowed = group.accounts.some((a: any) => a.id === String(targetAccountId));
  if (!allowed) {
    res.status(403).json({
      error: 'You can only switch between accounts linked under your Primary Account.',
    });
    return;
  }

  await query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [String(targetAccountId)]);
  await logActivity(String(targetAccountId), 'LINKED_ACCOUNT_SWITCHED', {
    fromUserId: req.user!.id,
    primaryAccountId: group.rootPrimaryId,
  });

  const token = await issueFreshSessionToken(res, String(targetAccountId));
  const sessionUser = await buildSessionPayload(String(targetAccountId));
  res.json({ token, user: sessionUser });
});

// Password Reset Request & Confirmation ("Reset Password")
authRouter.post('/auth/forgot-password', async (req, res) => {
  const { email } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) {
    res.status(400).json({ error: 'Please enter your account email address.' });
    return;
  }
  const resetToken = crypto.randomBytes(18).toString('hex');
  const upd = await query<{ id: string; is_demo: boolean }>(
    `UPDATE users
     SET reset_token = $2, reset_token_expires = NOW() + INTERVAL '1 hour'
     WHERE email = $1
     RETURNING id, is_demo`,
    [cleanEmail, resetToken]
  );

  res.json({
    message: 'If an account exists for that email, a password reset code has been generated.',
    sandboxResetCode: upd.rows.length > 0 && !upd.rows[0].is_demo ? resetToken : undefined,
  });
});

authRouter.post('/auth/reset-password', async (req, res) => {
  const { token, newPassword } = req.body || {};
  if (!token || !newPassword || String(newPassword).length < 8) {
    res.status(400).json({
      error: 'Valid reset code and a new password of at least 8 characters are required.',
    });
    return;
  }
  const hash = await bcrypt.hash(String(newPassword), 10);
  const upd = await query<{ id: string }>(
    `UPDATE users
     SET password_hash = $2, reset_token = NULL, reset_token_expires = NULL, updated_at = NOW()
     WHERE reset_token = $1 AND reset_token_expires > NOW() AND is_demo = FALSE
     RETURNING id`,
    [String(token).trim(), hash]
  );
  if (upd.rows.length === 0) {
    res.status(400).json({
      error: 'Reset code is invalid, expired, or belongs to a protected account.',
    });
    return;
  }
  res.json({ message: 'Password updated successfully! You can now sign in.' });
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
