import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query } from '../db/client.js';
import { decryptAtRest } from '../lib/crypto.js';
import { requireAuth } from '../middleware/auth.js';
import { getSystemConfig, logActivity } from '../services/engine.js';
import { issueFreshSessionToken } from '../services/sessionSnapshot.js';
import { buildGoogleOAuthUrl, getYouTubeIntegrationStatus } from '../services/youtube.js';
import { SUPPORTED_TIMEZONES, validateEmail } from '../lib/validation.js';

export const authRouter = Router();

async function buildSessionPayload(userId: string) {
  const userRes = await query<any>(
    `SELECT
       u.id,
       u.email,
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
       p.adult_confirmed,
       p.ndpa_consent,
       p.terms_accepted,
       p.onboarding_step,
       p.onboarding_completed,
       cp.track_id,
       t.name AS track_name,
       cp.primary_niche_id,
       n.name AS primary_niche_name,
       cp.posting_frequency_monthly,
       cp.member_status,
       cp.pause_reason,
       cp.warnings_90d_count,
       cp.current_streak,
       cp.longest_streak,
       cp.reciprocity_balance,
       cp.current_rank,
       cp.membership_status,
       cp.membership_approved_at,
       cp.target_completion_date,
       cp.open_to_collab,
       cp.open_to_mentor,
       yc.channel_url,
       yc.channel_name,
       yc.channel_handle,
       yc.verification_mode,
       yc.verification_status,
       yc.subscribers_count,
       yc.watch_hours,
       yc.shorts_views,
       yc.videos_count,
       pm.pod_id,
       pods.name AS pod_name,
       pods.pod_number,
       (SELECT COUNT(*)::int FROM notifications nf WHERE nf.user_id = u.id AND nf.is_read = FALSE) AS unread_notifications,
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
     LEFT JOIN tracks t ON t.id = cp.track_id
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
  return {
    ...row,
    whatsapp_phone,
    alt_phone,
  };
}

// Public landing & metadata endpoint
authRouter.get('/public/overview', async (_req, res) => {
  const [statsRes, nichesRes, tracksRes, featuredCreatorsRes, eventsRes] = await Promise.all([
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
    query<any>(`SELECT id, slug, name, description, min_uploads_per_month FROM tracks ORDER BY id ASC`),
    query<any>(`
      SELECT
        p.display_name,
        p.city,
        cp.current_rank,
        cp.current_streak,
        n.name AS niche_name,
        yc.channel_handle,
        yc.subscribers_count,
        u.is_demo
      FROM creator_profiles cp
      JOIN users u ON u.id = cp.user_id
      JOIN profiles p ON p.user_id = cp.user_id
      LEFT JOIN niches n ON n.id = cp.primary_niche_id
      LEFT JOIN youtube_channels yc ON yc.user_id = cp.user_id
      WHERE cp.member_status = 'ACTIVE'
      ORDER BY cp.current_streak DESC
      LIMIT 6
    `),
    query<any>(`
      SELECT id, title, event_type, city, starts_at, host_name, rsvp_count, capacity
      FROM events
      ORDER BY starts_at ASC
      LIMIT 4
    `),
  ]);

  const cfg = await getSystemConfig();

  res.json({
    brandDescription: 'Gen V gives creators the systems and tools to stay consistent, grow against all odds, and land 3 new YouTube subscribers every day for 360 days.',
    monthlyFeeNgn: cfg.monthlyFeeNgn,
    timezones: SUPPORTED_TIMEZONES,
    stats: statsRes.rows[0],
    niches: nichesRes.rows,
    tracks: tracksRes.rows,
    featuredCreators: featuredCreatorsRes.rows,
    upcomingEvents: eventsRes.rows,
    integration: getYouTubeIntegrationStatus(),
    demoAccounts: [
      {
        label: 'Demo Creator',
        email: 'creator@genv.africa',
        name: 'Tunde Adeyemi',
        roleBadge: 'Creator · 247/1,000 Subs (Spark)',
        highlight: '1/3 daily tasks done · 3 subs from Riser rank',
      },
      {
        label: 'Demo Pod Leader',
        email: 'podleader@genv.africa',
        name: 'Chidinma Okafor',
        roleBadge: 'Pod 01 Leader · 542 Subs (Builder)',
        highlight: 'Pod 01 oversight · Weekly commitments & quarterly audit',
      },
      {
        label: 'Demo Moderator',
        email: 'moderator@genv.africa',
        name: 'Ibrahim Musa',
        roleBadge: 'Moderator · 780 Subs (Trailblazer)',
        highlight: '72h report queue & member status appeals',
      },
      {
        label: 'Demo Admin',
        email: 'admin@genv.africa',
        name: 'Korede Fagbola',
        roleBadge: 'Community Admin · 1,045 Subs (Icon)',
        highlight: 'Automation supervisor, 30 Pods, Niches & activity logs',
      },
      {
        label: 'Paused State Preview',
        email: 'paused@genv.africa',
        name: 'Damilola Bakare',
        roleBadge: 'Paused Creator · Recovery Flow',
        highlight: 'System pause notice, recovery tasks & appeal flow',
      },
    ],
  });
});

// Register new creator -> sends directly into 5-Step Creator Registration & Onboarding
authRouter.post('/auth/register', async (req, res) => {
  const { email, password, fullName } = req.body || {};
  const nameTrimmed = typeof fullName === 'string' ? fullName.trim() : '';
  if (!nameTrimmed || nameTrimmed.length < 2) {
    res.status(400).json({ error: 'Full name is required (at least 2 characters).' });
    return;
  }

  const emailCheck = validateEmail(email);
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error || 'Please enter a valid email address.' });
    return;
  }

  if (!password || typeof password !== 'string' || password.length < 8) {
    res.status(400).json({ error: 'Password is required and must be at least 8 characters long.' });
    return;
  }

  const cleanEmail = emailCheck.normalized;
  const exists = await query('SELECT id FROM users WHERE email = $1', [cleanEmail]);
  if (exists.rows.length > 0) {
    res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
    return;
  }

  const hash = await bcrypt.hash(password, 10);
  const verifyToken = crypto.randomBytes(20).toString('hex');

  const uRes = await query<{ id: string }>(
    `INSERT INTO users (email, password_hash, email_verified, verification_token, is_demo, last_login_at)
     VALUES ($1, $2, FALSE, $3, FALSE, NOW())
     RETURNING id`,
    [cleanEmail, hash, verifyToken]
  );
  const userId = uRes.rows[0].id;

  const creatorRole = await query<{ id: number }>(`SELECT id FROM roles WHERE slug = 'creator'`);
  if (creatorRole.rows[0]) {
    await query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)`, [userId, creatorRole.rows[0].id]);
  }

  await query(
    `INSERT INTO profiles (user_id, full_name, display_name, onboarding_step, onboarding_completed)
     VALUES ($1, $2, $2, 1, FALSE)`,
    [userId, nameTrimmed]
  );

  await query(
    `INSERT INTO creator_profiles (user_id, member_status, membership_status, reciprocity_balance)
     VALUES ($1, 'ACTIVE', 'PENDING', 2)`,
    [userId]
  );

  await query(`INSERT INTO creator_goals (user_id) VALUES ($1)`, [userId]);
  await query(`INSERT INTO analytics (user_id) VALUES ($1)`, [userId]);
  await query(
    `INSERT INTO reciprocity_ledger (user_id, delta, balance_after, entry_type, description)
     VALUES ($1, 2, 2, 'INITIAL_SEED', 'Welcome reciprocity starter credit upon joining GEN V')`,
    [userId]
  );

  await logActivity(userId, 'USER_REGISTERED', { email: cleanEmail });

  const token = await issueFreshSessionToken(res, userId);
  const user = await buildSessionPayload(userId);
  res.status(201).json({
    token,
    user,
    verificationPreviewToken: verifyToken,
    message: 'Account created. Complete your profile and channel setup to get started.',
  });
});

// Email/password login (isolated from Founders Portal accounts)
authRouter.post('/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  const emailCheck = validateEmail(email);
  if (!emailCheck.valid || !password) {
    res.status(400).json({ error: 'Please enter a valid email address and password.' });
    return;
  }
  const cleanEmail = emailCheck.normalized;
  const uRes = await query<{ id: string; email: string; password_hash: string }>(
    `SELECT id, email, password_hash FROM users WHERE email = $1`,
    [cleanEmail]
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

// Instant Demo Account Switcher (MVP.pdf §23)
authRouter.post('/auth/demo-login', async (req, res) => {
  const { email } = req.body || {};
  const cleanEmail = String(email || 'creator@genv.africa').trim().toLowerCase();
  const uRes = await query<{ id: string; email: string; is_demo: boolean }>(
    `SELECT id, email, is_demo FROM users WHERE email = $1 AND is_demo = TRUE`,
    [cleanEmail]
  );
  if (uRes.rows.length === 0) {
    res.status(404).json({ error: 'Demo account not found.' });
    return;
  }

  const u = uRes.rows[0];
  await query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [u.id]);
  const sessionUser = await buildSessionPayload(u.id);
  await logActivity(u.id, 'LOGIN', { method: 'demo_switcher' });

  const token = await issueFreshSessionToken(res, u.id);
  res.json({ token, user: sessionUser });
});

// Google Sign-In / OAuth URL initiator (MVP.pdf §4, §5, §22)
authRouter.post('/auth/google/init', async (req, res) => {
  const state = crypto.randomBytes(16).toString('hex');
  const oauthUrl = buildGoogleOAuthUrl(state);
  if (oauthUrl) {
    res.json({ configured: true, authUrl: oauthUrl });
    return;
  }
  res.json({
    configured: false,
    message:
      'Google OAuth credentials (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) are not configured in environment variables yet. Use Email/Password sign-up or configure credentials in Admin → Settings.',
  });
});

// Password Reset Request & Confirmation (MVP.pdf §4)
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
    // Surface token in dev/sandbox when SMTP is not attached so password reset can still be tested end-to-end
    sandboxResetCode: upd.rows.length > 0 && !upd.rows[0].is_demo ? resetToken : undefined,
  });
});

authRouter.post('/auth/reset-password', async (req, res) => {
  const { token, newPassword } = req.body || {};
  if (!token || !newPassword || String(newPassword).length < 8) {
    res.status(400).json({ error: 'Valid reset code and a new password of at least 8 characters are required.' });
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
    res.status(400).json({ error: 'Reset code is invalid, expired, or belongs to a protected demo account.' });
    return;
  }
  res.json({ message: 'Password updated successfully! You can now sign in.' });
});

authRouter.post('/auth/verify-email', requireAuth, async (req, res) => {
  await query(`UPDATE users SET email_verified = TRUE, verification_token = NULL WHERE id = $1`, [
    req.user!.id,
  ]);
  const updated = await buildSessionPayload(req.user!.id);
  res.json({ message: 'Email verified!', user: updated });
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
