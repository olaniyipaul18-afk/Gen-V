import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getDbEngineName, query, withTransaction } from '../db/client.js';
import { decryptAtRest } from '../lib/crypto.js';
import { getSupabaseAdminClient, getSupabaseInfrastructureStatus } from '../lib/supabase.js';
import { validateEmail } from '../lib/validation.js';
import { requireFounderPortal } from '../middleware/auth.js';
import { issueFoundersSessionToken } from '../services/sessionSnapshot.js';
import {
  assignCreatorToOptimalPod,
  checkQuarterlyPodAudits,
  ensureAutonomousEngineTick,
  ensureWeeklyVideoReviewsForMember,
  finalizeReferralIfEligible,
  generateDailyAssignmentsForMember,
  getAutomationControllerState,
  getBankTransferConfig,
  getMultiAccountDiscountConfig,
  getPodRotationConfig,
  getReferralConfig,
  getSubscriptionPlansConfig,
  logActivity,
  rebalanceAllPodsAndAssignUnassigned,
  recalculateLeaderboards,
  runAccountabilityStatusEngine,
  runDailyAssignmentCycleForAll,
  runQuarterlyPodRotation,
  updateAutomationControllerState,
  updateBankTransferConfig,
  updatePodRotationConfig,
} from '../services/engine.js';
import { readPrivatePaymentReceipt } from '../services/storage.js';
import { getYouTubeIntegrationStatus, resolveProductionOrigin } from '../services/youtube.js';
import {
  getEmailNotificationConfigStatus,
  sendFounderTestEmail,
  sendPaymentApprovedEmail,
  updateEmailNotificationConfig,
} from '../services/email.js';
import { sendPaymentRejectedEmail, sendBroadcastEmail } from '../services/emailTemplates.js';
import { notifyLeaders, getLeaderNotificationConfig, updateLeaderNotificationConfig } from '../services/leaderNotifications.js';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';

const MAX_POD_CAPACITY = 40;
const MAX_FOUNDERS_COUNT = 2;

export const foundersRouter = Router();

function slugifyRole(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

async function recordFounderAction(
  founderId: string,
  actionType: string,
  targetUserId: string | null,
  targetEntity: string,
  reason: string,
  metadata: Record<string, any> = {}
) {
  await query(
    `INSERT INTO admin_actions (admin_user_id, action_type, target_user_id, target_entity, reason, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [founderId, `FOUNDER_${actionType}`, targetUserId, targetEntity, reason, JSON.stringify(metadata)]
  );
  await logActivity(founderId, `FOUNDER_${actionType}`, {
    targetUserId,
    targetEntity,
    reason,
    ...metadata,
  });
}

async function resolveBroadcastRecipientIds(
  recipientScope: string,
  recipientUserId: string | null,
  recipientPodId: string | null
): Promise<string[]> {
  if (
    (recipientScope === 'INDIVIDUAL' ||
      recipientScope === 'INDIVIDUAL_CREATOR' ||
      recipientScope === 'INDIVIDUAL_POD_LEADER') &&
    recipientUserId
  ) {
    return [recipientUserId];
  }

  if (recipientScope === 'ALL_POD_LEADERS' || recipientScope === 'POD_LEADERS') {
    const res = await query<{ user_id: string }>(
      `SELECT DISTINCT ur.user_id
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE r.slug = 'pod_leader'`
    );
    return res.rows.map((r) => r.user_id);
  }

  if (recipientScope === 'ADMINS') {
    const res = await query<{ user_id: string }>(
      `SELECT DISTINCT ur.user_id
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE r.permission_tier IN ('admin_moderator', 'community_admin')`
    );
    return res.rows.map((r) => r.user_id);
  }

  if (recipientScope === 'POD' && recipientPodId) {
    const res = await query<{ user_id: string }>(
      `SELECT user_id FROM pod_members WHERE pod_id = $1`,
      [recipientPodId]
    );
    return res.rows.map((r) => r.user_id);
  }

  const res = await query<{ user_id: string }>(
    `SELECT cp.user_id
     FROM creator_profiles cp
     WHERE cp.member_status <> 'EVICTED'
       AND NOT EXISTS (
         SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
         WHERE ur.user_id = cp.user_id AND r.slug = 'founder'
       )`
  );
  return res.rows.map((r) => r.user_id);
}

// ============================================================================
// Shared user-profile builder — used by the Users & Subscribers Overrides
// profile view (Modification 2) and the data export (Modification 3). Gathers
// the user's complete registration record from all relevant tables so both
// features return identical, real data (no placeholders).
// ============================================================================
async function buildUserProfile(userId: string) {
  const base = await query<any>(
    `SELECT
       u.id AS user_id,
       u.email,
       u.google_id,
       u.primary_account_id,
       u.account_sequence,
       u.created_at AS account_created_at,
       p.full_name,
       p.display_name,
       p.country,
       p.city,
       p.timezone,
       p.bio,
       p.phone_encrypted,
       p.alt_phone_encrypted,
       p.referred_by_phone,
       p.date_of_birth,
       p.adult_confirmed,
       p.ndpa_consent,
       p.ndpa_consent_at,
       p.terms_accepted,
       p.terms_accepted_at,
       p.onboarding_step,
       p.onboarding_completed,
       cp.member_status,
       cp.current_rank,
       cp.membership_status,
       cp.subscription_plan,
       cp.subscription_expires_at,
       cp.membership_approved_at,
       cp.reciprocity_balance,
       cp.referral_value_earned,
       cp.posting_frequency_monthly,
       yc.channel_id,
       yc.channel_url,
       yc.channel_name,
       yc.channel_handle,
       yc.description AS channel_description,
       yc.category AS channel_category,
       yc.verification_status,
       yc.verification_mode,
       yc.google_oauth_verified,
       yc.verified_at,
       yc.subscribers_count,
       yc.videos_count,
       pm.pod_id,
       pods.pod_number,
       pods.name AS pod_name
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN creator_profiles cp ON cp.user_id = u.id
     LEFT JOIN youtube_channels yc ON yc.user_id = u.id
     LEFT JOIN pod_members pm ON pm.user_id = u.id
     LEFT JOIN pods ON pods.id = pm.pod_id
     WHERE u.id = $1`,
    [userId]
  );
  if (base.rows.length === 0) return null;
  const r = base.rows[0];

  const rolesRes = await query<{ slug: string; name: string }>(
    `SELECT r.slug, r.name
     FROM user_roles ur JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = $1 ORDER BY r.id ASC`,
    [userId]
  );

  const nichesRes = await query<any>(
    `SELECT n.name, s.name AS sub_niche, cn.is_primary
     FROM creator_niches cn
     JOIN niches n ON n.id = cn.niche_id
     LEFT JOIN sub_niches s ON s.id = cn.sub_niche_id
     WHERE cn.user_id = $1
     ORDER BY cn.is_primary DESC, n.name ASC`,
    [userId]
  );

  const skillsRes = await query<{ skill_name: string; proficiency: string }>(
    `SELECT skill_name, proficiency FROM creator_skills WHERE user_id = $1 ORDER BY skill_name ASC`,
    [userId]
  );

  const goalsRes = await query<any>(
    `SELECT target_subscribers, genv_subscribers_acquired, baseline_subscribers,
            monthly_upload_goal, target_date, personal_why
     FROM creator_goals WHERE user_id = $1`,
    [userId]
  );

  const paymentRes = await query<any>(
    `SELECT plan_code, plan_label, amount_ngn, duration_days, verification_status,
            submitted_at, reviewed_at, rejection_reason, reviewed_by_founder_id
     FROM payment_submissions
     WHERE user_id = $1
     ORDER BY submitted_at DESC LIMIT 1`,
    [userId]
  );

  const isFounder = rolesRes.rows.some((role) => role.slug === 'founder');
  const accountClassification: 'PRIMARY' | 'SECONARY' | 'IN_PROGRESS' = isFounder
    ? 'PRIMARY'
    : (cp_isComplete(r)
        ? (r.primary_account_id == null ? 'PRIMARY' : 'SECONARY')
        : 'IN_PROGRESS');

  return {
    // Personal information
    user_id: r.user_id,
    full_name: r.full_name || null,
    display_name: r.display_name || null,
    email: r.email,
    phone: decryptAtRest(r.phone_encrypted),
    alt_phone: decryptAtRest(r.alt_phone_encrypted),
    referred_by_phone: r.referred_by_phone || null,
    country: r.country || null,
    city: r.city || null,
    timezone: r.timezone || null,
    bio: r.bio || null,
    date_of_birth: r.date_of_birth || null,
    adult_confirmed: r.adult_confirmed ?? false,
    ndpa_consent: r.ndpa_consent ?? false,
    terms_accepted: r.terms_accepted ?? false,
    // Registration information
    onboarding_step: r.onboarding_step ?? null,
    onboarding_completed: r.onboarding_completed ?? false,
    account_created_at: r.account_created_at,
    niches: nichesRes.rows,
    skills: skillsRes.rows,
    goals: goalsRes.rows[0] || null,
    // YouTube information
    channel_name: r.channel_name || null,
    channel_url: r.channel_url || null,
    channel_handle: r.channel_handle || null,
    channel_id: r.channel_id || null,
    channel_description: r.channel_description || null,
    channel_category: r.channel_category || null,
    verification_status: r.verification_status || null,
    verification_mode: r.verification_mode || null,
    google_oauth_verified: r.google_oauth_verified ?? false,
    verified_at: r.verified_at || null,
    // Payment information
    payment: paymentRes.rows[0] || null,
    membership_status: r.membership_status || null,
    subscription_plan: r.subscription_plan || null,
    subscription_expires_at: r.subscription_expires_at || null,
    membership_approved_at: r.membership_approved_at || null,
    // Gen V account information
    account_classification: accountClassification,
    member_status: r.member_status || null,
    current_rank: r.current_rank || null,
    roles: rolesRes.rows.map((role) => role.slug),
    role_names: rolesRes.rows.map((role) => role.name),
    subscribers_count: r.subscribers_count ?? 0,
    videos_count: r.videos_count ?? 0,
    pod_assignment: r.pod_id
      ? { pod_id: r.pod_id, pod_number: r.pod_number, pod_name: r.pod_name }
      : null,
    reciprocity_balance: r.reciprocity_balance ?? 0,
    referral_value_earned: r.referral_value_earned ?? 0,
    primary_account_id: r.primary_account_id || null,
    account_sequence: r.account_sequence ?? 1,
  };
}

// Derive whether a user row has satisfied every mandatory requirement for a
// Primary/Secondary classification (kept in sync with the overview query's CASE).
function cp_isComplete(r: any): boolean {
  return (
    (r.membership_status === 'ACTIVE' || r.membership_status === 'WAIVED') &&
    r.google_oauth_verified === true &&
    r.channel_id != null &&
    r.onboarding_completed === true
  );
}

// 0. Secure Initial Two-Founder Account Setup (Zero Hardcoded Credentials — Part 3A)
foundersRouter.get('/founders/auth/setup-status', async (_req, res) => {
  const cntRes = await query<{ cnt: number }>(
    `SELECT COUNT(DISTINCT ur.user_id)::int AS cnt
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE r.slug = 'founder'`
  );
  const configuredFoundersCount = Number(cntRes.rows[0]?.cnt || 0);
  const setupKeyEnvConfigured = Boolean(process.env.FOUNDER_SETUP_KEY?.trim());

  res.json({
    configuredFoundersCount,
    maxFounders: MAX_FOUNDERS_COUNT,
    setupAvailable: configuredFoundersCount < MAX_FOUNDERS_COUNT,
    setupKeyEnvConfigured,
  });
});

foundersRouter.post('/founders/auth/setup', async (req, res) => {
  const { setupKey, fullName, email, password } = req.body || {};

  const expectedKey = process.env.FOUNDER_SETUP_KEY?.trim() || '';
  if (!expectedKey) {
    res.status(503).json({
      error:
        'FOUNDER_SETUP_KEY is not configured in server environment variables. Add FOUNDER_SETUP_KEY in your hosting environment to configure the two Founder accounts.',
    });
    return;
  }

  const providedKey = typeof setupKey === 'string' ? setupKey.trim() : '';
  const keyBufA = Buffer.from(expectedKey, 'utf8');
  const keyBufB = Buffer.from(providedKey, 'utf8');
  if (keyBufA.length !== keyBufB.length || !crypto.timingSafeEqual(keyBufA, keyBufB)) {
    res.status(403).json({ error: 'Invalid Founder Setup Key.' });
    return;
  }

  const cleanName = typeof fullName === 'string' ? fullName.trim() : '';
  if (!cleanName || cleanName.length < 2) {
    res.status(400).json({ error: 'Enter the Founder full name.' });
    return;
  }

  const emailCheck = validateEmail(email);
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error || 'Enter a valid Founder email address.' });
    return;
  }

  const rawPass = typeof password === 'string' ? password : '';
  if (rawPass.length < 10) {
    res.status(400).json({
      error: 'Founder password must be at least 10 characters long.',
    });
    return;
  }

  try {
    const createdFounder = await withTransaction(async (txQuery) => {
      const cntRes = await txQuery<{ cnt: number }>(
        `SELECT COUNT(DISTINCT ur.user_id)::int AS cnt
         FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id
         WHERE r.slug = 'founder'`
      );
      const currentCount = Number(cntRes.rows[0]?.cnt || 0);
      if (currentCount >= MAX_FOUNDERS_COUNT) {
        throw new Error('MAX_FOUNDERS_REACHED');
      }

      const dupEmail = await txQuery<{ id: string }>(
        `SELECT id FROM users WHERE email = $1`,
        [emailCheck.normalized]
      );
      if (dupEmail.rows.length > 0) {
        throw new Error('EMAIL_ALREADY_REGISTERED');
      }

      const founderRoleRes = await txQuery<{ id: number }>(
        `SELECT id FROM roles WHERE slug = 'founder'`
      );
      const memberRoleRes = await txQuery<{ id: number }>(
        `SELECT id FROM roles WHERE slug = 'creator'`
      );
      if (!founderRoleRes.rows[0]?.id) {
        throw new Error('Founder role missing in database.');
      }

      const passwordHash = await bcrypt.hash(rawPass, 12);
      const insUser = await txQuery<{ id: string }>(
        `INSERT INTO users (email, password_hash, email_verified, is_demo, last_login_at)
         VALUES ($1, $2, TRUE, FALSE, NOW())
         RETURNING id`,
        [emailCheck.normalized, passwordHash]
      );
      const fUid = insUser.rows[0].id;

      await txQuery(
        `INSERT INTO profiles (
           user_id, full_name, display_name, country, city, timezone, bio,
           ndpa_consent, ndpa_consent_at, terms_accepted, terms_accepted_at,
           onboarding_step, onboarding_completed
         ) VALUES (
           $1, $2, $3, 'Nigeria', 'Lagos', 'Africa/Lagos', 'Founder at GEN V.',
           TRUE, NOW(), TRUE, NOW(), 4, TRUE
         )`,
        [fUid, cleanName, `${cleanName} (Founder)`]
      );

      await txQuery(
        `INSERT INTO creator_profiles (user_id, member_status, membership_status, current_rank, reciprocity_balance)
         VALUES ($1, 'ACTIVE', 'WAIVED', 'Icon', 0)`,
        [fUid]
      );

      if (memberRoleRes.rows[0]?.id) {
        await txQuery(
          `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [fUid, memberRoleRes.rows[0].id]
        );
      }
      await txQuery(
        `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [fUid, founderRoleRes.rows[0].id]
      );

      return {
        id: fUid,
        email: emailCheck.normalized,
        fullName: cleanName,
        displayName: `${cleanName} (Founder)`,
        slotNumber: currentCount + 1,
      };
    });

    // Optionally provision matching Supabase Auth account when SUPABASE_SERVICE_ROLE_KEY is present
    const sbAdmin = getSupabaseAdminClient();
    if (sbAdmin) {
      try {
        const { data: sbCreated } = await sbAdmin.auth.admin.createUser({
          email: createdFounder.email,
          password: rawPass,
          email_confirm: true,
          user_metadata: { full_name: createdFounder.fullName, role: 'founder' },
        });
        if (sbCreated?.user?.id) {
          await query(`UPDATE users SET supabase_auth_id = $2 WHERE id = $1`, [
            createdFounder.id,
            sbCreated.user.id,
          ]);
        }
      } catch {
        // Non-fatal if Supabase user already exists
      }
    }

    await recordFounderAction(
      createdFounder.id,
      'INITIAL_SETUP',
      createdFounder.id,
      'users',
      `Configured Founder account #${createdFounder.slotNumber} (${createdFounder.email})`
    );

    const token = await issueFoundersSessionToken(res, createdFounder.id);
    res.status(201).json({
      token,
      founder: {
        id: createdFounder.id,
        email: createdFounder.email,
        fullName: createdFounder.fullName,
        displayName: createdFounder.displayName,
        roles: ['founder', 'creator'],
      },
      message: `Founder account #${createdFounder.slotNumber} of ${MAX_FOUNDERS_COUNT} configured successfully.`,
    });
  } catch (err: any) {
    if (err.message === 'MAX_FOUNDERS_REACHED') {
      res.status(403).json({
        error: 'Both Founder accounts (2 of 2) have already been configured.',
      });
      return;
    }
    if (err.message === 'EMAIL_ALREADY_REGISTERED') {
      res.status(409).json({
        error: 'That email address is already registered. Use a distinct Founder email address.',
      });
      return;
    }
    res.status(500).json({ error: err.message || 'Founder account setup failed.' });
  }
});

// 1. Isolated Founders Authentication (POST /api/founders/auth/login)
foundersRouter.post('/founders/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  const emailCheck = validateEmail(email);
  if (!emailCheck.valid || !password) {
    res.status(400).json({ error: 'Enter your Founder email and password.' });
    return;
  }

  try {
  const uRes = await query<{
    id: string;
    email: string;
    password_hash: string;
    display_name: string | null;
    full_name: string | null;
    roles: string[];
  }>(
    `SELECT
       u.id,
       u.email,
       u.password_hash,
       p.display_name,
       p.full_name,
       COALESCE(
         ARRAY(
           SELECT r.slug FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
           WHERE ur.user_id = u.id
         ),
         ARRAY[]::text[]
       ) AS roles
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE u.email = $1`,
    [emailCheck.normalized]
  );

  if (uRes.rows.length === 0) {
    res.status(401).json({ error: 'Invalid Founder credentials.' });
    return;
  }

  const row = uRes.rows[0];
  const validPass = await bcrypt.compare(String(password), row.password_hash);
  if (!validPass) {
    res.status(401).json({ error: 'Invalid Founder credentials.' });
    return;
  }

  if (!row.roles.includes('founder')) {
    await logActivity(row.id, 'FOUNDER_PORTAL_ACCESS_DENIED', { email: row.email });
    res.status(403).json({
      error: 'Access denied. Only authorized Founders may sign in to the Founders Portal.',
    });
    return;
  }

  await query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [row.id]);
  const token = await issueFoundersSessionToken(res, row.id);
  await logActivity(row.id, 'FOUNDER_PORTAL_LOGIN', { email: row.email });

  res.json({
    token,
    founder: {
      id: row.id,
      email: row.email,
      fullName: row.full_name || row.display_name || 'Founder',
      displayName: row.display_name || 'Founder',
      roles: row.roles,
    },
  });
  } catch (err: any) {
    console.error('[Founders Login Error]:', err?.message || err);
    res.status(503).json({
      error: 'Sign-in is temporarily unavailable. Please try again in a moment.',
    });
  }
});

foundersRouter.post('/founders/auth/logout', (_req, res) => {
  res.clearCookie('genv_founders_session', { path: '/' });
  res.json({ message: 'Signed out of Founders Portal.' });
});

// All subsequent /api/founders/* routes strictly enforce isolated Founder authorization
foundersRouter.use('/founders', requireFounderPortal);

foundersRouter.get('/founders/me', async (req, res) => {
  const f = req.founderUser!;
  res.json({
    founder: {
      id: f.id,
      email: f.email,
      displayName: f.displayName,
      roles: f.roles,
    },
  });
});

// 2. Comprehensive Founders Platform Command Overview
foundersRouter.get('/founders/overview', async (_req, res) => {
  await ensureAutonomousEngineTick(false);
  const todayStr = new Date().toISOString().slice(0, 10);

  const [
    metricsRes,
    rolesRes,
    usersRes,
    podsRes,
    rotationsRes,
    broadcastQueueRes,
    reportAuditLogsRes,
    settingsRes,
    logsRes,
    actionsRes,
    autoCtrl,
    subscriptionPlans,
    multiAccountDiscounts,
    referralConfig,
    podRotationConfig,
    bankTransferConfig,
    emailNotificationConfig,
    leaderNotificationConfig,
    paymentSubmissionsRes,
    paymentHistoryRes,
  ] = await Promise.all([
    query<any>(
      `SELECT
         (SELECT COUNT(*)::int FROM users WHERE is_demo = FALSE) AS total_users,
         (SELECT COUNT(*)::int
          FROM users u
          JOIN creator_profiles cp ON cp.user_id = u.id
          LEFT JOIN profiles p ON p.user_id = u.id
          LEFT JOIN youtube_channels yc ON yc.user_id = u.id
          WHERE NOT EXISTS (
            SELECT 1 FROM user_roles ur_f JOIN roles r_f ON r_f.id = ur_f.role_id
            WHERE ur_f.user_id = u.id AND r_f.slug = 'founder'
          )
          AND NOT (
            (cp.membership_status IN ('ACTIVE', 'WAIVED'))
            AND COALESCE(yc.google_oauth_verified, FALSE)
            AND yc.channel_id IS NOT NULL
            AND COALESCE(p.onboarding_completed, FALSE)
          )) AS in_progress_users,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'ACTIVE' AND membership_status IN ('ACTIVE', 'WAIVED')) AS active_creators,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'WARNING') AS warning_creators,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'PAUSED') AS paused_creators,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'SUSPENDED') AS suspended_creators,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'EVICTED') AS evicted_creators,
         (SELECT COUNT(DISTINCT ur.user_id)::int FROM user_roles ur JOIN roles r ON r.id = ur.role_id
            WHERE r.permission_tier IN ('admin_moderator', 'community_admin')
              AND NOT EXISTS (
                SELECT 1 FROM user_roles urf JOIN roles rf ON rf.id = urf.role_id
                WHERE urf.user_id = ur.user_id AND rf.slug = 'founder'
              )) AS total_admins,
         (SELECT COUNT(DISTINCT ur.user_id)::int FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.slug = 'pod_leader') AS total_pod_leaders,
         (SELECT COUNT(*)::int FROM pods WHERE is_active = TRUE) AS active_pods,
         (SELECT COUNT(*)::int FROM pods) AS total_pods,
         (SELECT COUNT(*)::int FROM assignments WHERE cycle_date = $1::date) AS assignments_today,
         (SELECT COUNT(*)::int FROM assignments WHERE cycle_date = $1::date AND status = 'VERIFIED') AS verified_today,
         (SELECT COALESCE(SUM(amount_ngn), 0)::int FROM payment_submissions WHERE verification_status = 'APPROVED') AS total_revenue_ngn,
         (SELECT COUNT(*)::int FROM payment_submissions WHERE verification_status = 'APPROVED') AS paid_subscriptions_count,
         (SELECT COUNT(*)::int FROM payment_submissions WHERE verification_status = 'PENDING_VERIFICATION') AS pending_payments_count,
         (SELECT COUNT(*)::int FROM payment_submissions WHERE verification_status = 'REJECTED') AS rejected_payments_count,
         (SELECT COUNT(*)::int FROM messages WHERE approval_status = 'PENDING_APPROVAL') AS pending_broadcasts,
         (SELECT COUNT(*)::int FROM reports WHERE status IN ('OPEN', 'UNDER_REVIEW', 'DEFERRED')) AS open_reports,
         (SELECT COUNT(*)::int FROM appeals WHERE status IN ('OPEN', 'UNDER_REVIEW')) AS open_appeals,
         (SELECT COUNT(*)::int FROM referrals WHERE status = 'SUCCESSFUL') AS successful_referrals`,
      [todayStr]
    ),
    query<any>(
      `SELECT
         r.id,
         r.slug,
         r.name,
         r.description,
         r.permission_tier,
         r.is_system_role,
         r.created_at,
         COUNT(ur.id)::int AS assigned_count
       FROM roles r
       LEFT JOIN user_roles ur ON ur.role_id = r.id
       GROUP BY r.id
       ORDER BY r.is_system_role DESC, r.id ASC`
    ),
    query<any>(
      `SELECT
         u.id AS user_id,
         u.email,
         (u.primary_account_id IS NULL) AS is_primary_account,
         -- Account classification is DERIVED from the user's actual registration,
         -- payment, YouTube verification and onboarding records — never from a stored
         -- flag that a background process can overwrite. Founders (platform owners)
         -- are always classified Primary. A creator is Primary/Secondary ONLY when
         -- EVERY mandatory requirement is satisfied; otherwise they remain In Progress:
         --   (1) payment verified & approved  -> cp.membership_status IN ('ACTIVE','WAIVED')
         --   (2) YouTube verification done    -> yc.google_oauth_verified
         --   (3) YouTube channel linked      -> yc.channel_id IS NOT NULL
         --   (4) onboarding complete         -> p.onboarding_completed
         CASE
           WHEN EXISTS (
             SELECT 1 FROM user_roles ur_f JOIN roles r_f ON r_f.id = ur_f.role_id
             WHERE ur_f.user_id = u.id AND r_f.slug = 'founder'
           ) THEN 'PRIMARY'
           WHEN (cp.membership_status IN ('ACTIVE', 'WAIVED'))
             AND COALESCE(yc.google_oauth_verified, FALSE)
             AND yc.channel_id IS NOT NULL
             AND COALESCE(p.onboarding_completed, FALSE) THEN
             CASE WHEN u.primary_account_id IS NULL THEN 'PRIMARY' ELSE 'SECONARY' END
           ELSE 'IN_PROGRESS'
         END AS account_classification,
         u.primary_account_id,
         u.google_id AS google_oauth_sub,
         u.created_at,
         p.full_name,
         p.display_name,
         p.city,
         p.country,
         p.timezone,
         p.phone_encrypted,
         p.alt_phone_encrypted,
         cp.member_status,
         cp.current_rank,
         cp.referral_value_earned,
         cp.membership_status,
         cp.subscription_plan,
         cp.subscription_expires_at,
         n.name AS niche_name,
         yc.channel_name,
         yc.channel_handle,
         yc.google_oauth_verified,
         yc.subscribers_count,
         yc.videos_count,
         pm.pod_id,
         pods.pod_number,
         pods.name AS pod_name,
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
             ORDER BY r.id ASC
           ),
           ARRAY[]::text[]
         ) AS roles
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       LEFT JOIN creator_profiles cp ON cp.user_id = u.id
       LEFT JOIN niches n ON n.id = cp.primary_niche_id
       LEFT JOIN youtube_channels yc ON yc.user_id = u.id
       LEFT JOIN pod_members pm ON pm.user_id = u.id
       LEFT JOIN pods ON pods.id = pm.pod_id
       ORDER BY
         CASE WHEN EXISTS (
           SELECT 1 FROM user_roles ur2 JOIN roles r2 ON r2.id = ur2.role_id
           WHERE ur2.user_id = u.id AND r2.slug = 'founder'
         ) THEN 0 ELSE 1 END ASC,
         u.created_at ASC`
    ),
    query<any>(
      `SELECT
         pods.*,
         LEAST(40, pods.capacity)::int AS capacity,
         lp.display_name AS leader_name,
         sap.display_name AS supervising_admin_name,
         COUNT(pm.id)::int AS member_count
       FROM pods
       LEFT JOIN profiles lp ON lp.user_id = pods.leader_user_id
       LEFT JOIN profiles sap ON sap.user_id = pods.supervising_admin_id
       LEFT JOIN pod_members pm ON pm.pod_id = pods.id
       GROUP BY pods.id, lp.display_name, sap.display_name
       ORDER BY pods.pod_number ASC`
    ),
    query<any>(
      `SELECT pr.*, fp.display_name AS triggered_by_name
       FROM pod_rotations pr
       LEFT JOIN profiles fp ON fp.user_id = pr.actor_user_id
       ORDER BY pr.executed_at DESC
       LIMIT 10`
    ),
    query<any>(
      `SELECT
         m.id,
         m.sender_user_id,
         m.recipient_scope,
         m.recipient_user_id,
         m.subject,
         m.body,
         m.message_type,
         m.approval_status,
         m.approved_by_founder_id,
         m.approved_at,
         m.rejection_reason,
         m.dispatched_at AS delivered_at,
         m.recipient_count,
         m.created_at,
         sp.display_name AS sender_name,
         rp.display_name AS recipient_name,
         fp.display_name AS founder_name
       FROM messages m
       LEFT JOIN profiles sp ON sp.user_id = m.sender_user_id
       LEFT JOIN profiles rp ON rp.user_id = m.recipient_user_id
       LEFT JOIN profiles fp ON fp.user_id = m.approved_by_founder_id
       ORDER BY
         CASE WHEN m.approval_status = 'PENDING_APPROVAL' THEN 0 ELSE 1 END ASC,
         m.created_at DESC
       LIMIT 50`
    ),
    query<any>(
      `SELECT
         ral.id,
         ral.report_id,
         ral.action_type,
         ral.previous_status,
         ral.new_status,
         ral.note,
         ral.created_at,
         rpp.display_name AS reporter_name,
         tgp.display_name AS reported_creator_name,
         plp.display_name AS target_pod_leader_name,
         adp.display_name AS acting_admin_name,
         r.category AS report_category
       FROM report_audit_logs ral
       LEFT JOIN reports r ON r.id = ral.report_id
       LEFT JOIN profiles rpp ON rpp.user_id = ral.reporter_user_id
       LEFT JOIN profiles tgp ON tgp.user_id = ral.reported_user_id
       LEFT JOIN profiles plp ON plp.user_id = ral.tagged_pod_leader_id
       LEFT JOIN profiles adp ON adp.user_id = ral.admin_user_id
       ORDER BY ral.created_at DESC
       LIMIT 100`
    ),
    query<any>(`SELECT key, value_json, description, updated_at FROM system_settings ORDER BY key ASC`),
    query<any>(
      `SELECT al.id, al.event_type, al.metadata, al.created_at, p.display_name, u.email
       FROM activity_logs al
       LEFT JOIN users u ON u.id = al.user_id
       LEFT JOIN profiles p ON p.user_id = al.user_id
       ORDER BY al.created_at DESC
       LIMIT 100`
    ),
    query<any>(
      `SELECT aa.id, aa.action_type, aa.target_entity, aa.reason, aa.metadata, aa.created_at, p.display_name AS actor_name
       FROM admin_actions aa
       LEFT JOIN profiles p ON p.user_id = aa.admin_user_id
       ORDER BY aa.created_at DESC
       LIMIT 80`
    ),
    getAutomationControllerState(),
    getSubscriptionPlansConfig(),
    getMultiAccountDiscountConfig(),
    getReferralConfig(),
    getPodRotationConfig(),
    getBankTransferConfig(),
    getEmailNotificationConfigStatus(),
    getLeaderNotificationConfig(),
    query<any>(
      `SELECT
         ps.*,
         p.full_name,
         p.display_name,
         fp.display_name AS reviewed_by_founder_name,
         fu.email AS reviewed_by_founder_email
       FROM payment_submissions ps
       LEFT JOIN profiles p ON p.user_id = ps.user_id
       LEFT JOIN profiles fp ON fp.user_id = ps.reviewed_by_founder_id
       LEFT JOIN users fu ON fu.id = ps.reviewed_by_founder_id
       ORDER BY
         CASE WHEN ps.verification_status = 'PENDING_VERIFICATION' THEN 0 ELSE 1 END ASC,
         ps.submitted_at DESC
       LIMIT 200`
    ),
    query<any>(
      `SELECT
         pvh.*,
         mp.full_name AS member_name,
         mu.email AS member_email,
         ap.display_name AS actor_name
       FROM payment_verification_history pvh
       LEFT JOIN users mu ON mu.id = pvh.user_id
       LEFT JOIN profiles mp ON mp.user_id = pvh.user_id
       LEFT JOIN profiles ap ON ap.user_id = pvh.actor_user_id
       ORDER BY pvh.created_at DESC
       LIMIT 150`
    ),
  ]);

  const users = usersRes.rows.map((u) => {
    const { phone_encrypted, alt_phone_encrypted, ...rest } = u;
    return {
      ...rest,
      whatsappPhone: decryptAtRest(phone_encrypted) || '',
      altPhone: decryptAtRest(alt_phone_encrypted) || '',
    };
  });

  res.json({
    metrics: metricsRes.rows[0],
    roles: rolesRes.rows,
    users,
    pods: podsRes.rows,
    podRotation: {
      config: podRotationConfig,
      history: rotationsRes.rows,
    },
    subscriptionPlans,
    multiAccountDiscounts,
    referralConfig,
    bankTransferConfig,
    emailNotificationConfig,
    leaderNotificationConfig,
    paymentSubmissions: paymentSubmissionsRes.rows,
    paymentVerificationHistory: paymentHistoryRes.rows,
    broadcastQueue: broadcastQueueRes.rows,
    reportAuditLogs: reportAuditLogsRes.rows,
    settings: settingsRes.rows,
    integration: getYouTubeIntegrationStatus(),
    supabaseInfrastructure: {
      ...getSupabaseInfrastructureStatus(),
      dbEngine: getDbEngineName(),
    },
    automationController: autoCtrl,
    activityLogs: logsRes.rows,
    adminActions: actionsRes.rows,
  });
});

// Waitlist route removed: waitlist is no longer part of the platform.

// 3. Create Custom Administrative Role
foundersRouter.post('/founders/roles', async (req, res) => {
  const founderId = req.founderUser!.id;
  const { name, slug, permissionTier = 'admin_moderator', description, assignToUserId } = req.body || {};

  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (!cleanName || cleanName.length < 2) {
    res.status(400).json({ error: 'Role name is required.' });
    return;
  }

  const validTiers = ['creator', 'pod_leader', 'admin_moderator', 'community_admin'];
  if (!validTiers.includes(String(permissionTier))) {
    res.status(400).json({ error: 'Select a valid permission tier for the administrative role.' });
    return;
  }

  const cleanSlug = slugifyRole(slug ? String(slug) : cleanName);
  if (!cleanSlug || cleanSlug.length < 2) {
    res.status(400).json({ error: 'Role identifier must contain valid letters or numbers.' });
    return;
  }

  const exists = await query(`SELECT id FROM roles WHERE slug = $1`, [cleanSlug]);
  if (exists.rows.length > 0) {
    res.status(409).json({ error: `A role with identifier "${cleanSlug}" already exists.` });
    return;
  }

  const cleanDesc =
    typeof description === 'string' && description.trim()
      ? description.trim()
      : `${cleanName} (${permissionTier} permissions)`;

  const ins = await query<{ id: number }>(
    `INSERT INTO roles (slug, name, description, permission_tier, is_system_role)
     VALUES ($1, $2, $3, $4, FALSE)
     RETURNING id`,
    [cleanSlug, cleanName, cleanDesc, permissionTier]
  );

  if (assignToUserId) {
    await query(
      `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [String(assignToUserId), ins.rows[0].id, founderId]
    );
  }

  await recordFounderAction(
    founderId,
    'CREATE_ADMIN_ROLE',
    assignToUserId ? String(assignToUserId) : null,
    'roles',
    `Created role "${cleanName}" (${cleanSlug}) with tier ${permissionTier}`,
    { slug: cleanSlug, permissionTier }
  );

  res.status(201).json({
    roleId: ins.rows[0].id,
    slug: cleanSlug,
    message: `Administrative role "${cleanName}" created.`,
  });
});

// 4. Remove Administrative Role
foundersRouter.delete('/founders/roles/:roleId', async (req, res) => {
  const founderId = req.founderUser!.id;
  const roleId = Number(req.params.roleId);

  const rRes = await query<{ id: number; slug: string; name: string; is_system_role: boolean }>(
    `SELECT id, slug, name, is_system_role FROM roles WHERE id = $1`,
    [roleId]
  );
  if (rRes.rows.length === 0) {
    res.status(404).json({ error: 'Role not found.' });
    return;
  }
  if (rRes.rows[0].is_system_role) {
    res.status(400).json({
      error: `"${rRes.rows[0].name}" is a core platform role and cannot be deleted. You can unassign it from individual users instead.`,
    });
    return;
  }

  await query(`DELETE FROM roles WHERE id = $1`, [roleId]);
  await recordFounderAction(
    founderId,
    'DELETE_ADMIN_ROLE',
    null,
    'roles',
    `Removed administrative role "${rRes.rows[0].name}" (${rRes.rows[0].slug})`
  );

  res.json({ message: `Administrative role "${rRes.rows[0].name}" removed.` });
});

// 5. Appoint / Remove Admins, Pod Leaders, or Roles on Any User
foundersRouter.post('/founders/users/:userId/roles', async (req, res) => {
  const founderId = req.founderUser!.id;
  const targetUserId = String(req.params.userId);
  const { roles, reason = 'Role assignment updated by Founder' } = req.body || {};

  if (!Array.isArray(roles) || roles.length === 0) {
    res.status(400).json({ error: 'Select at least one role for the user.' });
    return;
  }

  if (targetUserId === founderId && !roles.includes('founder')) {
    res.status(400).json({ error: 'You cannot remove the Founder role from your own active account.' });
    return;
  }

  const prevRes = await query<{ slug: string }>(
    `SELECT r.slug FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1`,
    [targetUserId]
  );
  const previousRoles = prevRes.rows.map((r) => r.slug);

  await query(`DELETE FROM user_roles WHERE user_id = $1`, [targetUserId]);
  for (const slug of roles) {
    const rRes = await query<{ id: number }>(`SELECT id FROM roles WHERE slug = $1`, [String(slug)]);
    if (rRes.rows[0]) {
      await query(
        `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [targetUserId, rRes.rows[0].id, founderId]
      );
    }
  }

  // If Admin role was removed, unassign supervised pods so another Admin can be assigned cleanly
  const stillAdmin = roles.some((s: string) => s === 'admin_moderator' || s === 'community_admin');
  if (!stillAdmin) {
    await query(`UPDATE pods SET supervising_admin_id = NULL WHERE supervising_admin_id = $1`, [
      targetUserId,
    ]);
  }

  await recordFounderAction(
    founderId,
    'UPDATE_USER_ROLES',
    targetUserId,
    'user_roles',
    String(reason),
    { previousRoles, newRoles: roles }
  );

  res.json({
    message: `Updated user roles: ${roles.join(', ')}.`,
  });
});

// 6. Founder-Exclusive Manual Subscriber Count Override (Part 1.2 & Part 1.3)
foundersRouter.post('/founders/users/:userId/subscribers', async (req, res) => {
  // Manual subscriber count overrides are no longer permitted. Subscriber counts
  // are managed exclusively by Gen V's YouTube verification, subscriber tracking,
  // and synchronization processes. The route is retained only to explicitly reject
  // any manual override attempt (e.g. a direct API call) without changing data.
  res.status(403).json({
    error: 'Manual subscriber count overrides are no longer permitted. Subscriber counts are managed automatically through YouTube verification and synchronization.',
  });
});

// 7. Founder-Exclusive Manual Pod Move (Enforces <= 20 Capacity — Part 5.1)
foundersRouter.post('/founders/users/:userId/pod', async (req, res) => {
  const founderId = req.founderUser!.id;
  const targetUserId = String(req.params.userId);
  const { podId, makeLeader = false } = req.body || {};

  if (!podId) {
    res.status(400).json({ error: 'Select a target Pod.' });
    return;
  }

  // §1.7 Data integrity: IN PROGRESS accounts must not be assigned to pods.
  const targetMembership = await query<{ membership_status: string | null }>(
    `SELECT cp.membership_status
     FROM users u
     LEFT JOIN creator_profiles cp ON cp.user_id = u.id
     WHERE u.id = $1`,
    [targetUserId]
  );
  if (targetMembership.rows[0]?.membership_status === 'IN_PROGRESS') {
    res.status(400).json({
      error: 'This account is In Progress (registration not complete). It cannot be assigned to a Pod until registration and payment are verified.',
    });
    return;
  }

  const podInfo = await query<{ id: string; name: string; capacity: number; member_count: number }>(
    `SELECT pods.id, pods.name, LEAST(40, pods.capacity)::int AS capacity,
            COUNT(pm.id) FILTER (WHERE pm.user_id <> $2)::int AS member_count
     FROM pods
     LEFT JOIN pod_members pm ON pm.pod_id = pods.id
     WHERE pods.id = $1
     GROUP BY pods.id`,
    [String(podId), targetUserId]
  );

  if (podInfo.rows.length === 0) {
    res.status(404).json({ error: 'Target Pod not found.' });
    return;
  }

  const targetPod = podInfo.rows[0];
  if (targetPod.member_count >= Math.min(MAX_POD_CAPACITY, targetPod.capacity)) {
    res.status(400).json({
      error: `${targetPod.name} is already at full capacity (40/40 members). Choose another Pod.`,
    });
    return;
  }

  await query(
    `INSERT INTO pod_members (pod_id, user_id, role_in_pod)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE SET
       pod_id = EXCLUDED.pod_id,
       role_in_pod = EXCLUDED.role_in_pod`,
    [String(podId), targetUserId, makeLeader ? 'POD_LEADER' : 'MEMBER']
  );

  if (makeLeader) {
    await query(`UPDATE pods SET leader_user_id = $2, is_active = TRUE WHERE id = $1`, [
      String(podId),
      targetUserId,
    ]);
    const plRole = await query<{ id: number }>(`SELECT id FROM roles WHERE slug = 'pod_leader'`);
    if (plRole.rows[0]) {
      await query(
        `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [targetUserId, plRole.rows[0].id, founderId]
      );
    }
  }

  await recalculateLeaderboards();
  await recordFounderAction(
    founderId,
    'MOVE_USER_POD',
    targetUserId,
    'pod_members',
    `Moved creator to ${targetPod.name}`
  );

  res.json({ message: `Creator assigned to ${targetPod.name}.` });
});

// 8. Assign Supervised Pods to an Admin (5 Admins × 6 Pods — Part 1.1)
foundersRouter.post('/founders/admins/:adminUserId/pods', async (req, res) => {
  const founderId = req.founderUser!.id;
  const adminUserId = String(req.params.adminUserId);
  const { podNumbers } = req.body || {};

  if (!Array.isArray(podNumbers)) {
    res.status(400).json({ error: 'Provide an array of podNumbers for this Admin.' });
    return;
  }

  const cleanNums = podNumbers.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 30);

  await query(`UPDATE pods SET supervising_admin_id = NULL WHERE supervising_admin_id = $1`, [
    adminUserId,
  ]);
  if (cleanNums.length > 0) {
    await query(
      `UPDATE pods SET supervising_admin_id = $1 WHERE pod_number = ANY($2::int[])`,
      [adminUserId, cleanNums]
    );
  }

  await recordFounderAction(
    founderId,
    'ASSIGN_ADMIN_SUPERVISED_PODS',
    adminUserId,
    'pods',
    `Assigned Pods [${cleanNums.join(', ')}] to Admin`,
    { podNumbers: cleanNums }
  );

  res.json({
    podNumbers: cleanNums,
    message: `Assigned ${cleanNums.length} supervised Pod(s) to Admin.`,
  });
});

// 9. Founder Account Status Intervention on Any User
foundersRouter.post('/founders/users/:userId/status', async (req, res) => {
  const founderId = req.founderUser!.id;
  const targetUserId = String(req.params.userId);
  const { newStatus, reason = 'Executive status intervention by Founder' } = req.body || {};

  const validStatuses = ['ACTIVE', 'WARNING', 'PAUSED', 'SUSPENDED', 'EVICTED'];
  if (!validStatuses.includes(String(newStatus))) {
    res.status(400).json({ error: 'Select a valid member status.' });
    return;
  }

  const prevRes = await query<{ member_status: string }>(
    `SELECT member_status FROM creator_profiles WHERE user_id = $1`,
    [targetUserId]
  );
  if (prevRes.rows.length === 0) {
    res.status(404).json({ error: 'User profile not found.' });
    return;
  }
  const previousStatus = prevRes.rows[0].member_status;

  await query(
    `UPDATE creator_profiles
     SET member_status = $2,
         paused_at = CASE WHEN $2 = 'PAUSED' THEN NOW() ELSE NULL END,
         pause_reason = CASE WHEN $2 = 'PAUSED' THEN $3 ELSE NULL END,
         warning_started_at = CASE WHEN $2 = 'WARNING' THEN NOW() WHEN $2 = 'ACTIVE' THEN NULL ELSE warning_started_at END,
         updated_at = NOW()
     WHERE user_id = $1`,
    [targetUserId, newStatus, String(reason)]
  );

  await query(
    `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by, actor_user_id)
     VALUES ($1, $2, $3, $4, 'FOUNDER', $5)`,
    [targetUserId, previousStatus, newStatus, String(reason), founderId]
  );

  await query(
    `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
     VALUES ($1, 'ACCOUNT_STATUS', $2, $3, 'dashboard')`,
    [targetUserId, `Account Status Updated: ${newStatus}`, String(reason)]
  );

  await recordFounderAction(
    founderId,
    `SET_STATUS_${newStatus}`,
    targetUserId,
    'creator_profiles',
    String(reason),
    { previousStatus, newStatus }
  );

  res.json({ message: `Status updated from ${previousStatus} to ${newStatus}.` });
});

// ============================================================================
// Modification 2 — Clickable User Profile (complete registration details)
// ============================================================================
foundersRouter.get('/founders/users/:userId/profile', async (req, res) => {
  const userId = String(req.params.userId);
  const profile = await buildUserProfile(userId);
  if (!profile) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user: profile });
});

// ============================================================================
// Modification 3 — Comprehensive User Data Export (xlsx / csv / pdf)
// ============================================================================
const EXPORT_FORMATS = ['xlsx', 'csv', 'pdf'] as const;

function buildExportRows(profiles: any[]): any[] {
  return profiles.map((p) => {
    const fmt = (v: any) => (v === null || v === undefined || v === '' ? 'Not provided' : String(v));
    const payment = p.payment;
    return {
      'Full Name': fmt(p.full_name),
      'Display Name': fmt(p.display_name),
      'Email': fmt(p.email),
      'Phone Number': fmt(p.phone),
      'Alt Phone': fmt(p.alt_phone),
      'Country': fmt(p.country),
      'City': fmt(p.city),
      'Timezone': fmt(p.timezone),
      'Bio': fmt(p.bio),
      'Date of Birth': fmt(p.date_of_birth),
      'Adult Confirmed': p.adult_confirmed ? 'Yes' : 'No',
      'NDPA Consent': p.ndpa_consent ? 'Yes' : 'No',
      'Terms Accepted': p.terms_accepted ? 'Yes' : 'No',
      'Account Created': p.account_created_at ? String(p.account_created_at) : 'Not provided',
      'Registration Completed': p.onboarding_completed ? 'Yes' : 'No',
      'Onboarding Step': p.onboarding_step != null ? String(p.onboarding_step) : 'Not provided',
      'YouTube Channel Name': fmt(p.channel_name),
      'YouTube Channel URL': fmt(p.channel_url),
      'YouTube Channel ID': fmt(p.channel_id),
      'YouTube Channel Handle': fmt(p.channel_handle),
      'YouTube Category': fmt(p.channel_category),
      'YouTube Verification Status': fmt(p.verification_status),
      'YouTube Verification Mode': fmt(p.verification_mode),
      'YouTube OAuth Verified': p.google_oauth_verified ? 'Yes' : 'No',
      'YouTube Verified At': p.verified_at ? String(p.verified_at) : 'Not provided',
      'Subscribers Count': p.subscribers_count ?? 0,
      'Videos Count': p.videos_count ?? 0,
      'Payment Plan': fmt(payment?.plan_label || payment?.plan_code),
      'Payment Amount (NGN)': payment?.amount_ngn ?? 'Not provided',
      'Payment Status': fmt(payment?.verification_status),
      'Payment Submitted At': payment?.submitted_at ? String(payment.submitted_at) : 'Not provided',
      'Payment Reviewed At': payment?.reviewed_at ? String(payment.reviewed_at) : 'Not provided',
      'Payment Rejection Reason': fmt(payment?.rejection_reason),
      'Membership Status': fmt(p.membership_status),
      'Subscription Plan': fmt(p.subscription_plan),
      'Subscription Expires At': p.subscription_expires_at ? String(p.subscription_expires_at) : 'Not provided',
      'Membership Approved At': p.membership_approved_at ? String(p.membership_approved_at) : 'Not provided',
      'Account Status': p.account_classification,
      'Member Status': fmt(p.member_status),
      'Current Rank': fmt(p.current_rank),
      'Roles': p.roles && p.roles.length ? p.roles.join(', ') : 'Not provided',
      'Pod Assignment': p.pod_assignment ? `Pod ${p.pod_assignment.pod_number} (${p.pod_assignment.pod_name})` : 'Not assigned',
      'Niches': p.niches && p.niches.length ? p.niches.map((n: any) => n.name).join(', ') : 'Not provided',
      'Skills': p.skills && p.skills.length ? p.skills.map((s: any) => s.skill_name).join(', ') : 'Not provided',
      'Target Subscribers': p.goals?.target_subscribers ?? 'Not provided',
      'GEN V Subscribers Acquired': p.goals?.genv_subscribers_acquired ?? 'Not provided',
      'Monthly Upload Goal': p.goals?.monthly_upload_goal ?? 'Not provided',
      'Reciprocity Balance': p.reciprocity_balance ?? 0,
      'Referral Value Earned': p.referral_value_earned ?? 0,
    };
  });
}

foundersRouter.get('/founders/users/export', async (req, res) => {
  const format = String(req.query.format || '').toLowerCase();
  if (!EXPORT_FORMATS.includes(format as any)) {
    res.status(400).json({
      error: `Invalid or missing format. Use one of: ${EXPORT_FORMATS.join(', ')}.`,
    });
    return;
  }

  // Export EVERY user (complete dataset, not just the current page/view).
  const userListRes = await query<{ user_id: string }>(
    `SELECT u.id AS user_id FROM users u ORDER BY u.created_at ASC`
  );

  // Build profiles sequentially to keep memory predictable for large datasets.
  const profiles: any[] = [];
  for (const { user_id } of userListRes.rows) {
    const p = await buildUserProfile(user_id);
    if (p) profiles.push(p);
  }

  const rows = buildExportRows(profiles);

  if (format === 'csv') {
    const headers = Object.keys(rows[0] || {});
    const escape = (v: any) => {
      const s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))].join('\n');
    const buf = Buffer.from('﻿' + csv, 'utf8'); // BOM for Excel compatibility
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="GenV_Users_Export.csv"');
    res.send(buf);
    return;
  }

  if (format === 'xlsx') {
    const ws = XLSX.utils.json_to_sheet(rows);
    // Auto-size columns for readability
    ws['!cols'] = Object.keys(rows[0] || {}).map((h) => ({ wch: Math.min(40, Math.max(14, h.length + 4)) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Users');
    const buf: Buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as unknown as Buffer;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="GenV_Users_Export.xlsx"');
    res.send(buf);
    return;
  }

  // pdf — one organised, readable record block per user (49 columns would be
  // unreadable as a single wide table, so each user is rendered as a clean
  // label/value record grouped by category).
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.setFontSize(14);
  doc.setTextColor(30, 41, 59);
  doc.text('GEN V — Users & Subscribers Export', 40, 36);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated ${new Date().toISOString()} · ${profiles.length} user records`, 40, 50);

  const fmtVal = (v: any) => (v === null || v === undefined || v === '' ? 'Not provided' : String(v));
  const pairsFor = (p: any): [string, string][] => {
    const pay = p.payment;
    return [
      ['FULL NAME', fmtVal(p.full_name)],
      ['DISPLAY NAME', fmtVal(p.display_name)],
      ['EMAIL', fmtVal(p.email)],
      ['PHONE NUMBER', fmtVal(p.phone)],
      ['ALTERNATIVE PHONE', fmtVal(p.alt_phone)],
      ['COUNTRY / CITY', `${fmtVal(p.country)} / ${fmtVal(p.city)}`],
      ['TIMEZONE', fmtVal(p.timezone)],
      ['BIO', fmtVal(p.bio)],
      ['DATE OF BIRTH', fmtVal(p.date_of_birth)],
      ['ADULT CONFIRMED', p.adult_confirmed ? 'Yes' : 'No'],
      ['NDPA CONSENT', p.ndpa_consent ? 'Yes' : 'No'],
      ['TERMS ACCEPTED', p.terms_accepted ? 'Yes' : 'No'],
      ['ACCOUNT CREATED', fmtVal(p.account_created_at)],
      ['REGISTRATION COMPLETED', p.onboarding_completed ? 'Yes' : 'No'],
      ['ONBOARDING STEP', p.onboarding_step != null ? String(p.onboarding_step) : 'Not provided'],
      ['NICHES', p.niches?.length ? p.niches.map((n: any) => n.name).join(', ') : 'Not provided'],
      ['SKILLS', p.skills?.length ? p.skills.map((s: any) => s.skill_name).join(', ') : 'Not provided'],
      ['TARGET SUBSCRIBERS', fmtVal(p.goals?.target_subscribers)],
      ['MONTHLY UPLOAD GOAL', fmtVal(p.goals?.monthly_upload_goal)],
      ['PERSONAL WHY', fmtVal(p.goals?.personal_why)],
      ['YOUTUBE CHANNEL NAME', fmtVal(p.channel_name)],
      ['YOUTUBE CHANNEL URL', fmtVal(p.channel_url)],
      ['YOUTUBE CHANNEL ID', fmtVal(p.channel_id)],
      ['YOUTUBE CHANNEL HANDLE', fmtVal(p.channel_handle)],
      ['YOUTUBE CATEGORY', fmtVal(p.channel_category)],
      ['YOUTUBE VERIFICATION STATUS', fmtVal(p.verification_status)],
      ['YOUTUBE OAUTH VERIFIED', p.google_oauth_verified ? 'Yes' : 'No'],
      ['YOUTUBE VERIFIED AT', fmtVal(p.verified_at)],
      ['SUBSCRIBERS', String(p.subscribers_count ?? 0)],
      ['VIDEOS', String(p.videos_count ?? 0)],
      ['PAYMENT PLAN', fmtVal(pay?.plan_label || pay?.plan_code)],
      ['PAYMENT AMOUNT (NGN)', fmtVal(pay?.amount_ngn)],
      ['PAYMENT STATUS', fmtVal(pay?.verification_status)],
      ['PAYMENT SUBMITTED AT', fmtVal(pay?.submitted_at)],
      ['PAYMENT REVIEWED AT', fmtVal(pay?.reviewed_at)],
      ['MEMBERSHIP STATUS', fmtVal(p.membership_status)],
      ['SUBSCRIPTION PLAN', fmtVal(p.subscription_plan)],
      ['SUBSCRIPTION EXPIRES', fmtVal(p.subscription_expires_at)],
      ['ACCOUNT STATUS', fmtVal(p.account_classification)],
      ['MEMBER STATUS', fmtVal(p.member_status)],
      ['CURRENT RANK', fmtVal(p.current_rank)],
      ['ROLES', p.roles?.length ? p.roles.join(', ') : 'Not provided'],
      ['POD ASSIGNMENT', p.pod_assignment ? `Pod ${p.pod_assignment.pod_number} (${p.pod_assignment.pod_name})` : 'Not assigned'],
      ['RECIPROCITY BALANCE', String(p.reciprocity_balance ?? 0)],
      ['REFERRAL VALUE EARNED', String(p.referral_value_earned ?? 0)],
    ];
  };

  let y = 68;
  for (let i = 0; i < profiles.length; i++) {
    const p = profiles[i];
    // User header bar
    doc.setFillColor(30, 41, 59);
    doc.rect(40, y, 515, 26, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(`${i + 1}. ${p.full_name || p.display_name || 'User'} — ${p.email}`, 48, y + 16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 196, 255);
    doc.text(`Status: ${p.account_classification}`, 48, y + 24);
    y += 32;

    autoTable(doc, {
      startY: y,
      head: [['Field', 'Value']],
      body: pairsFor(p).map(([label, value]) => [label, value]),
      theme: 'grid',
      styles: { fontSize: 7, cellPadding: 3 },
      headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255] },
      bodyStyles: { textColor: [15, 23, 42] },
      alternateRowStyles: { fillColor: [241, 245, 249] },
      columnStyles: { 0: { cellWidth: 160, fontStyle: 'bold', textColor: [71, 85, 105] } },
      didParseCell: (data) => {
        if (data.section === 'body' && data.cell.raw === 'Not provided') {
          data.cell.styles.textColor = [148, 163, 184];
          data.cell.styles.fontStyle = 'italic';
        }
      },
    });
    // Gap after each record (autoTable leaves the last Y on doc.lastAutoTable.finalY)
    y = (doc as any).lastAutoTable?.finalY ?? y;
    y += 10;
    // Keep the next record header on a fresh area; avoid overflow past page
    if (y > 770) {
      doc.addPage();
      y = 40;
    }
  }

  const pdfBuf: Buffer = doc.output('arraybuffer') as unknown as Buffer;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="GenV_Users_Export.pdf"');
  res.send(Buffer.from(pdfBuf));
});

// 10. Founder Pod Governance, Rebalancing & 90-Day Automatic Pod Rotation (Part 5)
foundersRouter.put('/founders/pods/:podId', async (req, res) => {
  const founderId = req.founderUser!.id;
  const podId = String(req.params.podId);
  const { name, capacity, whatsappLink, isActive, leaderUserId, supervisingAdminId } = req.body || {};

  const safeCapacity = capacity ? Math.max(2, Math.min(MAX_POD_CAPACITY, Number(capacity))) : null;

  await query(
    `UPDATE pods
     SET name = COALESCE($2, name),
         capacity = COALESCE($3, capacity),
         whatsapp_link = COALESCE($4, whatsapp_link),
         is_active = CASE WHEN $6::text IS NOT NULL AND $6::text <> '' THEN TRUE ELSE COALESCE($5, is_active) END,
         leader_user_id = CASE WHEN $6::text IS NOT NULL THEN NULLIF($6::text, '')::uuid ELSE leader_user_id END,
         supervising_admin_id = CASE WHEN $7::text IS NOT NULL THEN NULLIF($7::text, '')::uuid ELSE supervising_admin_id END
     WHERE id = $1`,
    [
      podId,
      name ? String(name).trim() : null,
      safeCapacity,
      whatsappLink !== undefined ? String(whatsappLink).trim() : null,
      isActive !== undefined ? Boolean(isActive) : null,
      leaderUserId !== undefined ? String(leaderUserId || '') : null,
      supervisingAdminId !== undefined ? String(supervisingAdminId || '') : null,
    ]
  );

  if (leaderUserId) {
    await query(
      `INSERT INTO pod_members (pod_id, user_id, role_in_pod)
       VALUES ($1, $2, 'POD_LEADER')
       ON CONFLICT (user_id) DO UPDATE SET pod_id = EXCLUDED.pod_id, role_in_pod = 'POD_LEADER'`,
      [podId, String(leaderUserId)]
    );
    const plRole = await query<{ id: number }>(`SELECT id FROM roles WHERE slug = 'pod_leader'`);
    if (plRole.rows[0]) {
      await query(
        `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [String(leaderUserId), plRole.rows[0].id, founderId]
      );
    }
  }

  await recordFounderAction(founderId, 'UPDATE_POD', leaderUserId || null, 'pods', `Updated Pod ${podId}`);
  res.json({ message: 'Pod configuration saved (40-member Pod capacity).' });
});

foundersRouter.post('/founders/pods/rebalance', async (req, res) => {
  const founderId = req.founderUser!.id;
  await rebalanceAllPodsAndAssignUnassigned();
  await recordFounderAction(
    founderId,
    'REBALANCE_PODS',
    null,
    'pods',
    'Rebalanced Pods and assigned any unassigned creators (40 members per Pod across 30 Pods)'
  );
  res.json({
    message: 'Pod rebalancing complete: all active creators assigned across Pods (40-member Pod capacity).',
  });
});

foundersRouter.put('/founders/pods/rotation-config', async (req, res) => {
  const founderId = req.founderUser!.id;
  const { autoRotationEnabled, enabled, intervalDays, nextRotationDueAt, nextRotationAt } = req.body || {};

  const patch: Record<string, any> = {};
  if (typeof autoRotationEnabled === 'boolean') patch.autoRotationEnabled = autoRotationEnabled;
  else if (typeof enabled === 'boolean') patch.autoRotationEnabled = enabled;
  if (intervalDays !== undefined) patch.intervalDays = Math.max(30, Math.min(365, Number(intervalDays) || 90));
  const dueStr = nextRotationDueAt || nextRotationAt;
  if (typeof dueStr === 'string' && dueStr.trim()) {
    patch.nextRotationDueAt = dueStr.trim();
  }

  const updated = await updatePodRotationConfig(patch, founderId);
  await recordFounderAction(
    founderId,
    'UPDATE_POD_ROTATION_CONFIG',
    null,
    'pod_rotation_config',
    `Updated 90-day Pod rotation config (autoRotationEnabled=${updated.autoRotationEnabled}, intervalDays=${updated.intervalDays})`,
    patch
  );

  res.json({ config: updated, message: 'Quarterly Pod rotation schedule updated.' });
});

foundersRouter.post('/founders/pods/rotate', async (req, res) => {
  const founderId = req.founderUser!.id;
  const outcome = await runQuarterlyPodRotation({
    triggeredBy: 'FOUNDER_EXECUTIVE',
    actorUserId: founderId,
  });
  await recordFounderAction(
    founderId,
    'TRIGGER_QUARTERLY_POD_ROTATION',
    null,
    'pod_rotations',
    `Executed quarterly Pod rotation (${outcome.membersRotated} creators rotated across 40-member Pods)`
  );

  res.json({
    outcome,
    message: `Quarterly Pod rotation completed: ${outcome.membersRotated} creators rotated across active Pods (40-member capacity) and notified.`,
  });
});

// 11. Founder-Configurable Subscription Plans, Multi-Account Discounts & Referral Rules (Parts 3, 4 & 8)
foundersRouter.put('/founders/config/subscriptions', async (req, res) => {
  const founderId = req.founderUser!.id;
  const { plans, multiAccountDiscounts } = req.body || {};

  if (Array.isArray(plans) && plans.length > 0) {
    await query(
      `INSERT INTO system_settings (key, value_json, description, updated_by, updated_at)
       VALUES ('subscription_plans_config', $1::jsonb, 'Founder-configurable 4 subscription plan tiers', $2, NOW())
       ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_by = $2, updated_at = NOW()`,
      [JSON.stringify({ plans }), founderId]
    );
  }

  if (multiAccountDiscounts && typeof multiAccountDiscounts === 'object') {
    const rawTiers = Array.isArray(multiAccountDiscounts.tiers)
      ? multiAccountDiscounts.tiers
      : [
          { accountNumber: 2, discountPct: Number(multiAccountDiscounts.secondAccountDiscountPct || 0) },
          { accountNumber: 3, discountPct: Number(multiAccountDiscounts.thirdAccountDiscountPct || 0) },
          { accountNumber: 4, discountPct: Number(multiAccountDiscounts.fourthPlusAccountDiscountPct || 0) },
        ];
    const cleanDiscounts = {
      enabled: Boolean(multiAccountDiscounts.enabled),
      tiers: rawTiers.map((t: any, idx: number) => ({
        accountNumber: Math.max(2, Number(t.accountNumber) || idx + 2),
        discountPct: Math.max(0, Math.min(100, Number(t.discountPct) || 0)),
      })),
    };
    await query(
      `INSERT INTO system_settings (key, value_json, description, updated_by, updated_at)
       VALUES ('multi_account_discount_config', $1::jsonb, 'Founder-configurable secondary account discount tiers', $2, NOW())
       ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_by = $2, updated_at = NOW()`,
      [JSON.stringify(cleanDiscounts), founderId]
    );
  }

  await recordFounderAction(
    founderId,
    'UPDATE_SUBSCRIPTION_AND_DISCOUNT_CONFIG',
    null,
    'system_settings',
    'Updated subscription plan tiers / multi-account discount configuration'
  );

  const [nextPlans, nextDiscounts] = await Promise.all([
    getSubscriptionPlansConfig(),
    getMultiAccountDiscountConfig(),
  ]);
  res.json({
    subscriptionPlans: nextPlans,
    multiAccountDiscounts: nextDiscounts,
    message: 'Subscription plans & multi-account discount rules saved.',
  });
});

foundersRouter.put('/founders/config/referrals', async (req, res) => {
  const founderId = req.founderUser!.id;
  const { enabled, valuePerReferral, futureCategoriesEnabled } = req.body || {};
  const current = await getReferralConfig();

  const updated = {
    enabled: typeof enabled === 'boolean' ? enabled : current.enabled,
    valuePerReferral:
      valuePerReferral !== undefined ? Math.max(0, Number(valuePerReferral) || 0) : current.valuePerReferral,
    futureCategoriesEnabled:
      typeof futureCategoriesEnabled === 'boolean'
        ? futureCategoriesEnabled
        : current.futureCategoriesEnabled,
  };

  await query(
    `INSERT INTO system_settings (key, value_json, description, updated_by, updated_at)
     VALUES ('referral_config', $1::jsonb, 'Founder-configurable referral value qualification rules', $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_by = $2, updated_at = NOW()`,
    [JSON.stringify(updated), founderId]
  );

  await recordFounderAction(
    founderId,
    'UPDATE_REFERRAL_CONFIG',
    null,
    'system_settings',
    `Updated referral config (enabled=${updated.enabled}, valuePerReferral=${updated.valuePerReferral})`
  );

  res.json({ referralConfig: updated, message: 'Referral value rules saved.' });
});

// 12. Mandatory Founder Broadcast Approval / Rejection Gate (Part 11.2)
foundersRouter.post('/founders/broadcasts/:id/decide', async (req, res) => {
  const founderId = req.founderUser!.id;
  const messageId = String(req.params.id);
  const { decision, reason = '' } = req.body || {}; // 'APPROVED' | 'REJECTED'

  if (!['APPROVED', 'REJECTED'].includes(String(decision))) {
    res.status(400).json({ error: 'Decision must be APPROVED or REJECTED.' });
    return;
  }

  const msgRes = await query<{
    id: string;
    sender_user_id: string;
    recipient_scope: string;
    recipient_user_id: string | null;
    recipient_pod_id: string | null;
    subject: string;
    body: string;
    message_type: string;
    approval_status: string;
    email_delivery: string;
  }>(`SELECT * FROM messages WHERE id = $1`, [messageId]);

  if (msgRes.rows.length === 0) {
    res.status(404).json({ error: 'Broadcast submission not found.' });
    return;
  }

  const msg = msgRes.rows[0];
  if (msg.approval_status !== 'PENDING_APPROVAL') {
    res.status(400).json({ error: `Broadcast has already been ${msg.approval_status.toLowerCase()}.` });
    return;
  }

  const cleanReason = String(reason || '').trim();

  if (decision === 'REJECTED') {
    await query(
      `UPDATE messages
       SET approval_status = 'REJECTED',
           approved_by_founder_id = $2,
           approved_at = NOW(),
           rejection_reason = $3,
           recipient_count = 0
       WHERE id = $1`,
      [messageId, founderId, cleanReason || 'Rejected by Founder']
    );

    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'ADMIN_MESSAGE', $2, $3, 'admin')`,
      [
        msg.sender_user_id,
        `Broadcast Rejected: "${msg.subject}"`,
        cleanReason || 'Your submitted broadcast was not approved by Founders.',
      ]
    );

    await recordFounderAction(
      founderId,
      'BROADCAST_REJECTED',
      msg.sender_user_id,
      'messages',
      `Rejected broadcast "${msg.subject}" (${msg.recipient_scope})${cleanReason ? `: ${cleanReason}` : ''}`,
      { messageId, recipientScope: msg.recipient_scope }
    );

    res.json({
      approvalStatus: 'REJECTED',
      message: `Broadcast "${msg.subject}" rejected. Zero messages delivered.`,
    });
    return;
  }

  // APPROVED -> Deliver notifications & inbox access to recipients now!
  const recipientIds = await resolveBroadcastRecipientIds(
    msg.recipient_scope,
    msg.recipient_user_id,
    msg.recipient_pod_id
  );

  await query(
    `UPDATE messages
     SET approval_status = 'APPROVED',
         approved_by_founder_id = $2,
         approved_at = NOW(),
         dispatched_at = NOW(),
         recipient_count = $3
     WHERE id = $1`,
    [messageId, founderId, recipientIds.length]
  );

  for (const uid of recipientIds) {
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'ADMIN_MESSAGE', $2, $3, 'notifications')`,
      [uid, `[GEN V Broadcast] ${msg.subject}`, msg.body]
    );
  }

  // Email delivery for broadcasts (in_app only -> skip; email/both -> dispatch)
  let broadcastEmailStatus = 'SKIPPED_IN_APP';
  let broadcastEmailsSent = 0;
  let broadcastEmailsFailed = 0;
  if (msg.email_delivery === 'email' || msg.email_delivery === 'both') {
    const origin = resolveProductionOrigin(
      `${String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim()}://${String(req.headers['x-forwarded-host'] || req.headers.host || 'joingenv.com').split(',')[0].trim()}`
    );
    const recipEmails = await query<{ user_id: string; email: string; display_name: string }>(
      `SELECT u.id AS user_id, u.email, p.display_name
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id = ANY($1::uuid[])
         AND u.email IS NOT NULL
         AND u.email <> ''`,
      [recipientIds]
    );
    for (const r of recipEmails.rows) {
      try {
        const dispatch = await sendBroadcastEmail({
          userId: r.user_id,
          toEmail: r.email,
          recipientName: r.display_name || r.email.split('@')[0],
          subject: msg.subject,
          body: msg.body,
          appOrigin: origin,
          relatedEntityId: messageId,
        });
        if (dispatch.sent) broadcastEmailsSent += 1;
        else if (dispatch.status === 'SKIPPED_DUPLICATE') broadcastEmailsSent += 1;
        else broadcastEmailsFailed += 1;
      } catch (emailErr: any) {
        console.error('[founders] broadcast email failed:', emailErr?.message || emailErr);
        broadcastEmailsFailed += 1;
      }
    }
    broadcastEmailStatus = `${broadcastEmailsSent} sent, ${broadcastEmailsFailed} failed`;
    await query(
      `UPDATE messages SET email_dispatched_at = NOW(), email_dispatch_status = $2 WHERE id = $1`,
      [messageId, broadcastEmailStatus]
    );
  }

  await query(
    `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
     VALUES ($1, 'ADMIN_MESSAGE', $2, $3, 'admin')`,
    [
      msg.sender_user_id,
      `Broadcast Approved & Delivered: "${msg.subject}"`,
      `Approved by Founder and delivered to ${recipientIds.length} recipient(s).`,
    ]
  );

  await recordFounderAction(
    founderId,
    'BROADCAST_APPROVED',
    msg.sender_user_id,
    'messages',
    `Approved & delivered broadcast "${msg.subject}" (${msg.recipient_scope}, ${recipientIds.length} recipients)`,
    {
      messageId,
      recipientScope: msg.recipient_scope,
      recipientCount: recipientIds.length,
      emailDelivery: msg.email_delivery,
      emailStatus: broadcastEmailStatus,
    }
  );

  res.json({
    approvalStatus: 'APPROVED',
    recipientCount: recipientIds.length,
    emailDelivery: msg.email_delivery,
    emailDispatch: broadcastEmailStatus,
    message: `Broadcast approved and delivered to ${recipientIds.length} recipient(s).`,
  });
});

// 13. Founder Automation Controls & System Interventions
foundersRouter.put('/founders/automation', async (req, res) => {
  const founderId = req.founderUser!.id;
  const {
    enabled,
    pausedByAdmin,
    overrideReason,
    dailyDistributionEnabled,
    accountabilityEnforcementEnabled,
    leaderboardSyncEnabled,
    quarterlyAuditAlertsEnabled,
  } = req.body || {};

  const patch: Record<string, any> = {};
  if (typeof enabled === 'boolean') patch.enabled = enabled;
  if (typeof pausedByAdmin === 'boolean') patch.pausedByAdmin = pausedByAdmin;
  if (overrideReason !== undefined) patch.overrideReason = String(overrideReason).trim();
  if (typeof dailyDistributionEnabled === 'boolean') patch.dailyDistributionEnabled = dailyDistributionEnabled;
  if (typeof accountabilityEnforcementEnabled === 'boolean') {
    patch.accountabilityEnforcementEnabled = accountabilityEnforcementEnabled;
  }
  if (typeof leaderboardSyncEnabled === 'boolean') patch.leaderboardSyncEnabled = leaderboardSyncEnabled;
  if (typeof quarterlyAuditAlertsEnabled === 'boolean') {
    patch.quarterlyAuditAlertsEnabled = quarterlyAuditAlertsEnabled;
  }

  const updated = await updateAutomationControllerState(patch, founderId);
  await recordFounderAction(
    founderId,
    'AUTOMATION_CONFIG_CHANGED',
    null,
    'automation_controller',
    updated.overrideReason || 'Founder updated automation supervisor settings',
    patch
  );

  res.json({
    automationController: updated,
    message: 'Automation controls updated.',
  });
});

foundersRouter.post('/founders/interventions/run', async (req, res) => {
  const founderId = req.founderUser!.id;
  const { action } = req.body || {};

  if (action === 'FORCE_DAILY_DISTRIBUTION') {
    const result = await runDailyAssignmentCycleForAll();
    await recordFounderAction(
      founderId,
      'INTERVENTION_DAILY_DISTRIBUTION',
      null,
      'assignments',
      `Distributed ${result.assignmentsCreated} check-ins across ${result.membersProcessed} members`
    );
    res.json({
      message: `Distributed ${result.assignmentsCreated} daily discovery check-ins across ${result.membersProcessed} eligible creators.`,
    });
    return;
  }

  if (action === 'FORCE_ACCOUNTABILITY_SCAN') {
    const result = await runAccountabilityStatusEngine();
    const audits = await checkQuarterlyPodAudits();
    await recordFounderAction(
      founderId,
      'INTERVENTION_ACCOUNTABILITY_SCAN',
      null,
      'creator_profiles',
      `Warnings: ${result.warningsIssued}, Paused: ${result.pausedIssued}, Suspended: ${result.suspendedIssued}, Audit alerts: ${audits}`
    );
    res.json({
      message: `Status & Quarterly Audit scan complete (${result.warningsIssued} warnings, ${result.pausedIssued} pauses, ${result.suspendedIssued} suspensions, ${audits} audit alerts).`,
    });
    return;
  }

  if (action === 'RECALCULATE_LEADERBOARDS') {
    await recalculateLeaderboards();
    await recordFounderAction(
      founderId,
      'INTERVENTION_RECALCULATE_RANKINGS',
      null,
      'ranking',
      'Recalculated community and pod Leaderboards'
    );
    res.json({ message: 'Community and Pod Leaderboards recalculated.' });
    return;
  }

  res.status(400).json({ error: 'Unknown intervention action.' });
});

// 14. Founder Platform Settings & Direct Executive Broadcast
foundersRouter.put('/founders/settings', async (req, res) => {
  const founderId = req.founderUser!.id;
  const { updates, runtimeYoutubeApiKey } = req.body || {};

  if (updates && typeof updates === 'object') {
    for (const [key, val] of Object.entries(updates)) {
      if (
        [
          'automation_controller',
          'organization_meta',
          'subscription_plans_config',
          'multi_account_discount_config',
          'referral_config',
          'pod_rotation_config',
        ].includes(key)
      ) {
        continue;
      }
      // Support boolean flags (e.g. activities_frozen) in addition to numeric settings.
      if (typeof val === 'boolean') {
        await query(
          `UPDATE system_settings
           SET value_json = $2::jsonb, updated_by = $3, updated_at = NOW()
           WHERE key = $1`,
          [key, JSON.stringify({ value: val }), founderId]
        );
        continue;
      }
      const numVal = Number(val);
      if (Number.isFinite(numVal)) {
        await query(
          `UPDATE system_settings
           SET value_json = $2::jsonb, updated_by = $3, updated_at = NOW()
           WHERE key = $1`,
          [key, JSON.stringify({ value: numVal }), founderId]
        );
      }
    }
  }

  if (runtimeYoutubeApiKey !== undefined && String(runtimeYoutubeApiKey).trim()) {
    process.env.YOUTUBE_API_KEY = String(runtimeYoutubeApiKey).trim();
  }

  await recordFounderAction(founderId, 'UPDATE_SETTINGS', null, 'system_settings', 'Updated platform settings');
  res.json({
    message: 'Platform settings updated.',
    integration: getYouTubeIntegrationStatus(),
  });
});

foundersRouter.post('/founders/broadcast', async (req, res) => {
  const founderId = req.founderUser!.id;
  const { recipientScope = 'ALL_CREATORS', recipientUserId = null, subject, body } = req.body || {};

  const cleanTitle = String(subject || '').trim();
  const cleanBody = String(body || '').trim();
  if (!cleanTitle || !cleanBody) {
    res.status(400).json({ error: 'Subject and message body are required.' });
    return;
  }

  const recipientIds = await resolveBroadcastRecipientIds(
    String(recipientScope),
    recipientUserId ? String(recipientUserId) : null,
    null
  );

  const ins = await query<{ id: string }>(
    `INSERT INTO messages (
       sender_user_id, recipient_scope, recipient_user_id, subject, body,
       message_type, approval_status, approved_by_founder_id, approved_at,
       dispatched_at, recipient_count
     ) VALUES ($1, $2, $3, $4, $5, 'BROADCAST', 'APPROVED', $1, NOW(), NOW(), $6)
     RETURNING id`,
    [
      founderId,
      String(recipientScope),
      recipientUserId || null,
      cleanTitle,
      cleanBody,
      recipientIds.length,
    ]
  );

  for (const uid of recipientIds) {
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'ADMIN_MESSAGE', $2, $3, 'notifications')`,
      [uid, `[Founders Notice] ${cleanTitle}`, cleanBody]
    );
  }

  await recordFounderAction(
    founderId,
    'EXECUTIVE_BROADCAST',
    recipientUserId || null,
    'messages',
    `${recipientScope}: "${cleanTitle}" (${recipientIds.length} recipients)`,
    { messageId: ins.rows[0].id }
  );

  res.json({ message: `Founders directive sent to ${recipientIds.length} recipient(s).` });
});

// ============================================================================
// Payment Verification Dashboard Routes (Part 3C — Strictly Founder-Only!)
// ============================================================================

// View Original Private Payment Screenshot (Authenticated Founders Only)
foundersRouter.get('/founders/payments/:submissionId/receipt', async (req, res) => {
  const { submissionId } = req.params;
  const subRes = await query<{
    id: string;
    receipt_storage_bucket: string;
    receipt_storage_path: string;
    receipt_mime_type: string;
  }>(
    `SELECT id, receipt_storage_bucket, receipt_storage_path, receipt_mime_type
     FROM payment_submissions
     WHERE id = $1`,
    [submissionId]
  );

  if (subRes.rows.length === 0) {
    res.status(404).json({ error: 'Payment receipt submission not found.' });
    return;
  }

  const row = subRes.rows[0];
  try {
    const file = await readPrivatePaymentReceipt({
      submissionId: row.id,
      bucket: row.receipt_storage_bucket,
      storagePath: row.receipt_storage_path,
      mimeType: row.receipt_mime_type,
    });
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.send(file.buffer);
  } catch (err: any) {
    res.status(404).json({ error: err.message || 'Could not retrieve payment screenshot.' });
  }
});

// APPROVE PAYMENT (Atomic Row-Locked Transaction — Prevents Duplicate/Conflicting Decisions)
foundersRouter.post('/founders/payments/:submissionId/approve', async (req, res) => {
  const founderId = req.founderUser!.id;
  const founderName = req.founderUser!.displayName;
  const { submissionId } = req.params;
  const { note = '' } = req.body || {};

  try {
    const outcome = await withTransaction(async (txQuery) => {
      const lockRes = await txQuery<any>(
        `SELECT ps.*, p.onboarding_completed, p.full_name, p.display_name
         FROM payment_submissions ps
         LEFT JOIN profiles p ON p.user_id = ps.user_id
         WHERE ps.id = $1
         FOR UPDATE OF ps`,
        [submissionId]
      );

      if (lockRes.rows.length === 0) {
        throw new Error('SUBMISSION_NOT_FOUND');
      }

      const sub = lockRes.rows[0];
      if (sub.verification_status !== 'PENDING_VERIFICATION') {
        throw new Error(`ALREADY_DECIDED:${sub.verification_status}`);
      }

      const updRes = await txQuery<any>(
        `UPDATE payment_submissions
         SET verification_status = 'APPROVED',
             reviewed_by_founder_id = $2,
             reviewed_at = NOW(),
             updated_at = NOW()
         WHERE id = $1 AND verification_status = 'PENDING_VERIFICATION'
         RETURNING *`,
        [submissionId, founderId]
      );

      if (updRes.rows.length === 0) {
        throw new Error('ALREADY_DECIDED:CONFLICT');
      }

      const reference = `GENV-BANK-${sub.plan_code}-${sub.id.slice(0, 8).toUpperCase()}`;
      await txQuery(
        `INSERT INTO subscription_payments (
           user_id, plan_code, duration_days, base_amount_ngn, savings_ngn,
           discount_pct, discount_amount_ngn, amount_ngn, currency,
           provider, reference, billing_period_start, billing_period_end,
           status, verified_at
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, 'NGN',
           'MANUAL_BANK_TRANSFER', $9, CURRENT_DATE,
           (CURRENT_DATE + ($3::int || ' days')::interval)::date,
           'SUCCESSFUL', NOW()
         )
         ON CONFLICT (reference) DO NOTHING`,
        [
          sub.user_id,
          sub.plan_code,
          sub.duration_days,
          sub.base_amount_ngn,
          sub.savings_ngn,
          sub.discount_pct,
          sub.discount_amount_ngn,
          sub.amount_ngn,
          reference,
        ]
      );

      await txQuery(
        `UPDATE creator_profiles
         SET membership_status = 'ACTIVE',
             subscription_plan = $2,
             membership_approved_at = NOW(),
             subscription_expires_at = GREATEST(COALESCE(subscription_expires_at, NOW()), NOW()) + ($3::int || ' days')::interval,
             updated_at = NOW()
         WHERE user_id = $1`,
        [sub.user_id, sub.plan_code, sub.duration_days]
      );

      const cleanNote =
        typeof note === 'string' && note.trim()
          ? note.trim()
          : `Approved ${sub.plan_label} (₦${Number(sub.amount_ngn).toLocaleString()}) by ${founderName}`;

      await txQuery(
        `INSERT INTO payment_verification_history (
           payment_submission_id, user_id, actor_user_id, action, previous_status, new_status, note
         ) VALUES ($1, $2, $3, 'APPROVED', 'PENDING_VERIFICATION', 'APPROVED', $4)`,
        [submissionId, sub.user_id, founderId, cleanNote]
      );

      await txQuery(
        `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
         VALUES ($1, 'ACCOUNT_STATUS', $2, $3, 'dashboard')`,
        [
          sub.user_id,
          'Payment Confirmed — Welcome to GEN V!',
          `Your ${sub.plan_label} payment of ₦${Number(sub.amount_ngn).toLocaleString()} has been verified and your GEN V account access is now active.`,
        ]
      );

      return {
        submission: updRes.rows[0],
        onboardingCompleted: Boolean(sub.onboarding_completed),
        creatorName: String(sub.full_name || sub.display_name || 'Creator'),
      };
    });

    // If the member has completed onboarding, activate Pod assignment, Daily Actions & Referral credit immediately!
    let assignedPodId: string | null = null;
    if (outcome.onboardingCompleted) {
      assignedPodId = await assignCreatorToOptimalPod(outcome.submission.user_id);
      await generateDailyAssignmentsForMember(outcome.submission.user_id);
      await ensureWeeklyVideoReviewsForMember(outcome.submission.user_id);
      await finalizeReferralIfEligible(outcome.submission.user_id);
      await recalculateLeaderboards();
    }

    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim();
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'joingenv.com')
      .split(',')[0]
      .trim();
    const appOrigin = resolveProductionOrigin(`${proto}://${host}`);

    const emailDispatch = await sendPaymentApprovedEmail({
      userId: outcome.submission.user_id,
      toEmail: outcome.submission.user_email,
      creatorName: outcome.creatorName,
      planLabel: outcome.submission.plan_label,
      amountNgn: Number(outcome.submission.amount_ngn || 0),
      appOrigin,
    });

    await recordFounderAction(
      founderId,
      'APPROVE_PAYMENT',
      outcome.submission.user_id,
      'payment_submissions',
      `Approved ${outcome.submission.plan_label} (₦${Number(outcome.submission.amount_ngn).toLocaleString()}) for ${outcome.submission.user_email}`,
      { submissionId, assignedPodId, emailStatus: emailDispatch.status }
    );

    // Leadership alert: payment verified
    try {
      await notifyLeaders({
        eventType: 'payment_verified',
        eventLabel: 'Payment Verified',
        details: `${outcome.submission.user_email}'s ${outcome.submission.plan_label} payment (₦${Number(outcome.submission.amount_ngn || 0).toLocaleString()}) has been verified and access granted.`,
        appOrigin,
      });
    } catch (leaderErr: any) {
      console.error('[founders] leader notification failed:', leaderErr?.message || leaderErr);
    }

    const emailSuffix = emailDispatch.sent
      ? ' An approval email has been sent notifying them to sign in and access their dashboard.'
      : '';

    res.json({
      submission: outcome.submission,
      assignedPodId,
      emailDispatch,
      message: `Payment approved for ${outcome.submission.user_email}. Subscription activated and account restriction removed.${emailSuffix}`,
    });
  } catch (err: any) {
    if (err.message === 'SUBMISSION_NOT_FOUND') {
      res.status(404).json({ error: 'Payment submission not found.' });
      return;
    }
    if (String(err.message).startsWith('ALREADY_DECIDED:')) {
      const st = String(err.message).split(':')[1];
      res.status(409).json({
        error: `This payment receipt was already marked as ${st} by a Founder and cannot be approved again.`,
      });
      return;
    }
    res.status(500).json({ error: err.message || 'Failed to approve payment.' });
  }
});

// REJECT PAYMENT (Requires Rejection Reason, Keeps Account Restricted, Allows Resubmission)
foundersRouter.post('/founders/payments/:submissionId/reject', async (req, res) => {
  const founderId = req.founderUser!.id;
  const { submissionId } = req.params;
  const { rejectionReason } = req.body || {};

  const cleanReason = typeof rejectionReason === 'string' ? rejectionReason.trim() : '';
  if (!cleanReason || cleanReason.length < 3) {
    res.status(400).json({
      error: 'A clear rejection reason is required when rejecting a payment receipt.',
    });
    return;
  }

  try {
    const rejectedSub = await withTransaction(async (txQuery) => {
      const lockRes = await txQuery<any>(
        `SELECT ps.*, cp.membership_status, cp.subscription_expires_at
         FROM payment_submissions ps
         LEFT JOIN creator_profiles cp ON cp.user_id = ps.user_id
         WHERE ps.id = $1
         FOR UPDATE OF ps`,
        [submissionId]
      );

      if (lockRes.rows.length === 0) {
        throw new Error('SUBMISSION_NOT_FOUND');
      }

      const sub = lockRes.rows[0];
      if (sub.verification_status !== 'PENDING_VERIFICATION') {
        throw new Error(`ALREADY_DECIDED:${sub.verification_status}`);
      }

      const updRes = await txQuery<any>(
        `UPDATE payment_submissions
         SET verification_status = 'REJECTED',
             rejection_reason = $3,
             reviewed_by_founder_id = $2,
             reviewed_at = NOW(),
             updated_at = NOW()
         WHERE id = $1 AND verification_status = 'PENDING_VERIFICATION'
         RETURNING *`,
        [submissionId, founderId, cleanReason]
      );

      if (updRes.rows.length === 0) {
        throw new Error('ALREADY_DECIDED:CONFLICT');
      }

      // Keep account restricted unless user already has an unexpired active subscription from an earlier payment
      const hasUnexpiredActive =
        (sub.membership_status === 'ACTIVE' || sub.membership_status === 'WAIVED') &&
        sub.subscription_expires_at &&
        Date.parse(sub.subscription_expires_at) > Date.now();

      if (!hasUnexpiredActive) {
        await txQuery(
          `UPDATE creator_profiles
           SET membership_status = 'REJECTED',
               updated_at = NOW()
           WHERE user_id = $1`,
          [sub.user_id]
        );
      }

      await txQuery(
        `INSERT INTO payment_verification_history (
           payment_submission_id, user_id, actor_user_id, action, previous_status, new_status, note
         ) VALUES ($1, $2, $3, 'REJECTED', 'PENDING_VERIFICATION', 'REJECTED', $4)`,
        [submissionId, sub.user_id, founderId, cleanReason]
      );

      await txQuery(
        `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
         VALUES ($1, 'ACCOUNT_STATUS', $2, $3, 'profile')`,
        [
          sub.user_id,
          'Payment Receipt Requires Correction',
          `Your ${sub.plan_label} payment receipt could not be verified: "${cleanReason}". Please sign in to upload a corrected payment screenshot.`,
        ]
      );

      return updRes.rows[0];
    });

    await recordFounderAction(
      founderId,
      'REJECT_PAYMENT',
      rejectedSub.user_id,
      'payment_submissions',
      `Rejected ${rejectedSub.plan_label} for ${rejectedSub.user_email}: ${cleanReason}`,
      { submissionId }
    );

    // Notify the user by email that their payment needs correction (non-blocking)
    const rProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim();
    const rHost = String(req.headers['x-forwarded-host'] || req.headers.host || 'joingenv.com')
      .split(',')[0]
      .trim();
    const rOrigin = resolveProductionOrigin(`${rProto}://${rHost}`);

    let rejectEmailDispatch: any = { status: 'SKIPPED' };
    try {
      rejectEmailDispatch = await sendPaymentRejectedEmail({
        userId: rejectedSub.user_id,
        toEmail: rejectedSub.user_email,
        creatorName: rejectedSub.full_name || rejectedSub.display_name || 'Creator',
        planLabel: rejectedSub.plan_label,
        rejectionReason: cleanReason,
        appOrigin: rOrigin,
      });
    } catch (emailErr: any) {
      console.error('[founders] payment rejection email failed:', emailErr?.message || emailErr);
      rejectEmailDispatch = { status: 'FAILED', error: emailErr?.message || 'Email dispatch error' };
    }

    try {
      await notifyLeaders({
        eventType: 'payment_rejected',
        eventLabel: 'Payment Rejected',
        details: `${rejectedSub.user_email}'s ${rejectedSub.plan_label} payment was rejected: ${cleanReason}`,
        appOrigin: rOrigin,
      });
    } catch (leaderErr: any) {
      console.error('[founders] leader notification failed:', leaderErr?.message || leaderErr);
    }

    res.json({
      submission: rejectedSub,
      emailDispatch: rejectEmailDispatch,
      message: `Payment rejected for ${rejectedSub.user_email}. Account remains restricted and the user has been notified to resubmit.`,
    });
  } catch (err: any) {
    if (err.message === 'SUBMISSION_NOT_FOUND') {
      res.status(404).json({ error: 'Payment submission not found.' });
      return;
    }
    if (String(err.message).startsWith('ALREADY_DECIDED:')) {
      const st = String(err.message).split(':')[1];
      res.status(409).json({
        error: `This payment receipt was already marked as ${st} by a Founder.`,
      });
      return;
    }
    res.status(500).json({ error: err.message || 'Failed to reject payment.' });
  }
});

// Configurable Bank Transfer Account Details (Part 2B — Replaceable Without Code Changes)
foundersRouter.put('/founders/config/bank-account', async (req, res) => {
  const founderId = req.founderUser!.id;
  const { accountName, bankName, accountNumber, instructions } = req.body || {};

  if (!accountName || !bankName || !accountNumber) {
    res.status(400).json({
      error: 'Bank Name, Account Name, and Account Number are required.',
    });
    return;
  }

  const updated = await updateBankTransferConfig(
    {
      accountName: String(accountName),
      bankName: String(bankName),
      accountNumber: String(accountNumber),
      instructions: instructions ? String(instructions) : undefined,
    },
    founderId
  );

  await recordFounderAction(
    founderId,
    'UPDATE_BANK_TRANSFER_CONFIG',
    null,
    'system_settings',
    `Updated bank transfer details (${updated.bankName} · ${updated.accountNumber})`
  );

  res.json({
    bankTransferConfig: updated,
    message: 'Bank transfer account details updated successfully.',
  });
});

// Configurable Outbound Transactional Email Notifications (Gmail App Password / Custom SMTP / Resend API)
foundersRouter.put('/founders/config/email-notifications', async (req, res) => {
  const founderId = req.founderUser!.id;
  const {
    enabled = true,
    provider = 'GMAIL_SMTP',
    fromName = 'GEN V',
    fromEmail = '',
    smtpHost = 'smtp.gmail.com',
    smtpPort = 465,
    smtpSecure = true,
    smtpUser = '',
    smtpPassword = '',
    resendApiKey = '',
  } = req.body || {};

  const updated = await updateEmailNotificationConfig(
    {
      enabled: Boolean(enabled),
      provider: String(provider) as any,
      fromName: String(fromName),
      fromEmail: String(fromEmail),
      smtpHost: String(smtpHost),
      smtpPort: Number(smtpPort || 465),
      smtpSecure: Boolean(smtpSecure),
      smtpUser: String(smtpUser),
      smtpPassword: smtpPassword ? String(smtpPassword) : undefined,
      resendApiKey: resendApiKey ? String(resendApiKey) : undefined,
    },
    founderId
  );

  await recordFounderAction(
    founderId,
    'UPDATE_EMAIL_NOTIFICATION_CONFIG',
    null,
    'system_settings',
    `Updated outbound email notification settings (${updated.provider} · ${updated.fromEmail || updated.smtpUser})`
  );

  res.json({
    emailNotificationConfig: updated,
    message: updated.configured
      ? 'Email notification sender settings saved and active.'
      : 'Email notification settings saved (enter your Gmail App Password or API key to activate sending).',
  });
});

foundersRouter.post('/founders/config/email-notifications/test', async (req, res) => {
  const founderId = req.founderUser!.id;
  const targetEmail = String(req.body?.toEmail || req.founderUser!.email || '').trim();
  if (!targetEmail) {
    res.status(400).json({ error: 'Provide a recipient email address for the test email.' });
    return;
  }

  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'joingenv.com')
    .split(',')[0]
    .trim();
  const appOrigin = resolveProductionOrigin(`${proto}://${host}`);

  const dispatch = await sendFounderTestEmail({
    founderUserId: founderId,
    toEmail: targetEmail,
    appOrigin,
  });

  if (!dispatch.sent) {
    res.status(400).json({
      error:
        dispatch.error ||
        'Could not send test email. Double-check your Gmail address and 16-character Google App Password.',
    });
    return;
  }

  res.json({
    dispatch,
    message: `Test email sent successfully to ${targetEmail}! Check your inbox.`,
  });
});

// Leadership Email Notification Config (who receives leader alert emails + which events)
foundersRouter.get('/founders/config/leader-notifications', async (_req, res) => {
  const config = await getLeaderNotificationConfig();
  const defaultRecipients = await query<{ user_id: string; email: string; display_name: string; role: string }>(
    `SELECT DISTINCT u.id AS user_id, u.email, p.display_name, r.slug AS role
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     JOIN users u ON u.id = ur.user_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE r.slug IN ('founder', 'community_admin', 'admin_moderator')
     ORDER BY u.email`
  );
  res.json({ config, defaultRecipients: defaultRecipients.rows });
});

foundersRouter.put('/founders/config/leader-notifications', async (req, res) => {
  const founderId = req.founderUser!.id;
  const { eventTypes, recipientUserIds } = req.body || {};

  const next = await updateLeaderNotificationConfig(
    {
      eventTypes: Array.isArray(eventTypes) ? eventTypes : undefined,
      recipientUserIds: Array.isArray(recipientUserIds) ? recipientUserIds : undefined,
    },
    founderId
  );

  await recordFounderAction(
    founderId,
    'UPDATE_LEADER_NOTIFICATION_CONFIG',
    null,
    'system_settings',
    `Updated leadership in-app notification settings (${next.recipientUserIds.length} explicit recipients, ${next.eventTypes.length} event types)`
  );

  res.json({
    config: next,
    message: 'Leadership in-app notification settings saved.',
  });
});

// In-App Leader Alerts — Founders Portal notification inbox
// (Leader alerts are delivered in-app only; no email is sent to leaders.)
foundersRouter.get('/founders/notifications', async (req, res) => {
  const founderId = req.founderUser!.id;
  const notifs = await query<any>(
    `SELECT id, notif_type, title, body, action_tab, is_read, created_at
     FROM notifications
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [founderId]
  );
  const unread = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM notifications WHERE user_id = $1 AND is_read = FALSE`,
    [founderId]
  );
  res.json({
    notifications: notifs.rows,
    unreadCount: Number(unread.rows[0]?.count || 0),
  });
});

foundersRouter.post('/founders/notifications/read-all', async (req, res) => {
  const founderId = req.founderUser!.id;
  await query(`UPDATE notifications SET is_read = TRUE WHERE user_id = $1`, [founderId]);
  res.json({ ok: true });
});

foundersRouter.post('/founders/notifications/:id/read', async (req, res) => {
  const founderId = req.founderUser!.id;
  await query(`UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2`, [
    req.params.id,
    founderId,
  ]);
  res.json({ ok: true });
});

// Create & Appoint New Admin Account (Part 5 — Pre-authorizes Google OAuth Email with Admin Role)
foundersRouter.post('/founders/admins/create', async (req, res) => {
  const founderId = req.founderUser!.id;
  const { fullName, email } = req.body || {};

  const cleanName = typeof fullName === 'string' ? fullName.trim() : '';
  const emailCheck = validateEmail(email);
  if (!cleanName || cleanName.length < 2 || !emailCheck.valid) {
    res.status(400).json({
      error: 'Provide a valid Admin full name and Google email address.',
    });
    return;
  }

  const adminRoleRes = await query<{ id: number }>(
    `SELECT id FROM roles WHERE slug = 'community_admin'`
  );
  const memberRoleRes = await query<{ id: number }>(
    `SELECT id FROM roles WHERE slug = 'creator'`
  );
  const adminRoleId = adminRoleRes.rows[0]?.id;
  if (!adminRoleId) {
    res.status(500).json({ error: 'Admin role not found in database.' });
    return;
  }

  const existing = await query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [
    emailCheck.normalized,
  ]);

  let targetUid: string;
  if (existing.rows.length > 0) {
    targetUid = existing.rows[0].id;
    await query(
      `INSERT INTO user_roles (user_id, role_id, assigned_by)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, role_id) DO NOTHING`,
      [targetUid, adminRoleId, founderId]
    );
    await query(
      `UPDATE creator_profiles SET membership_status = 'WAIVED', updated_at = NOW() WHERE user_id = $1`,
      [targetUid]
    );
  } else {
    const placeholderHash = await bcrypt.hash(
      `oauth-admin:${crypto.randomBytes(24).toString('hex')}`,
      10
    );
    const ins = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, email_verified, is_demo)
       VALUES ($1, $2, TRUE, FALSE)
       RETURNING id`,
      [emailCheck.normalized, placeholderHash]
    );
    targetUid = ins.rows[0].id;

    await query(
      `INSERT INTO profiles (
         user_id, full_name, display_name, country, city, timezone,
         ndpa_consent, terms_accepted, onboarding_step, onboarding_completed
       ) VALUES ($1, $2, $3, 'Nigeria', 'Lagos', 'Africa/Lagos', TRUE, TRUE, 4, TRUE)`,
      [targetUid, cleanName, cleanName]
    );

    await query(
      `INSERT INTO creator_profiles (user_id, member_status, membership_status, current_rank)
       VALUES ($1, 'ACTIVE', 'WAIVED', 'Builder')`,
      [targetUid]
    );

    if (memberRoleRes.rows[0]?.id) {
      await query(`INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3)`, [
        targetUid,
        memberRoleRes.rows[0].id,
        founderId,
      ]);
    }
    await query(`INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3)`, [
      targetUid,
      adminRoleId,
      founderId,
    ]);
  }

  await recordFounderAction(
    founderId,
    'APPOINT_ADMIN',
    targetUid,
    'user_roles',
    `Appointed Admin account: ${cleanName} (${emailCheck.normalized})`
  );

  res.status(201).json({
    userId: targetUid,
    message: `Admin account appointed for ${cleanName} (${emailCheck.normalized}). They can sign in with Google using ${emailCheck.normalized} to access the Admin Workspace.`,
  });
});

// Founder Self-Service Email & Password Update
foundersRouter.put('/founders/account/credentials', async (req, res) => {
  const founderId = req.founderUser!.id;
  const { currentPassword, newEmail, newPassword } = req.body || {};

  if (!currentPassword) {
    res.status(400).json({ error: 'Enter your current Founder password to confirm changes.' });
    return;
  }

  const uRes = await query<{ email: string; password_hash: string }>(
    `SELECT email, password_hash FROM users WHERE id = $1`,
    [founderId]
  );
  if (uRes.rows.length === 0) {
    res.status(404).json({ error: 'Founder account not found.' });
    return;
  }

  const valid = await bcrypt.compare(String(currentPassword), uRes.rows[0].password_hash);
  if (!valid) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }

  let updatedEmail = uRes.rows[0].email;
  if (newEmail && String(newEmail).trim()) {
    const chk = validateEmail(newEmail);
    if (!chk.valid) {
      res.status(400).json({ error: 'Enter a valid new email address.' });
      return;
    }
    updatedEmail = chk.normalized;
  }

  let updatedHash = uRes.rows[0].password_hash;
  if (newPassword && String(newPassword).length > 0) {
    if (String(newPassword).length < 10) {
      res.status(400).json({ error: 'New Founder password must be at least 10 characters.' });
      return;
    }
    updatedHash = await bcrypt.hash(String(newPassword), 12);
  }

  await query(
    `UPDATE users SET email = $2, password_hash = $3, updated_at = NOW() WHERE id = $1`,
    [founderId, updatedEmail, updatedHash]
  );

  const freshToken = await issueFoundersSessionToken(res, founderId);
  await recordFounderAction(
    founderId,
    'UPDATE_OWN_CREDENTIALS',
    founderId,
    'users',
    `Updated Founder login credentials (${updatedEmail})`
  );

  res.json({
    token: freshToken,
    email: updatedEmail,
    message: 'Founder login credentials updated.',
  });
});

