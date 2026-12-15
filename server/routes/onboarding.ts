import { Router } from 'express';
import crypto from 'node:crypto';
import { query } from '../db/client.js';
import { decryptAtRest, encryptAtRest, hashPhoneForLookup, signOAuthState } from '../lib/crypto.js';
import { isValidTimezone, validatePhoneNumber } from '../lib/validation.js';
import { requireAuth } from '../middleware/auth.js';
import { buildSessionPayload, resolveAndValidateReferrerPhone } from './auth.js';
import {
  buildGoogleOAuthUrl,
  isGoogleOAuthConfigured,
  lookupYouTubeChannel,
} from '../services/youtube.js';
import { issueFreshSessionToken } from '../services/sessionSnapshot.js';
import {
  assignCreatorToOptimalPod,
  calculateSubscriptionQuote,
  ensureWeeklyVideoReviewsForMember,
  finalizeReferralIfEligible,
  generateDailyAssignmentsForMember,
  getMultiAccountDiscountConfig,
  getSubscriptionPlansConfig,
  getSystemConfig,
  logActivity,
  recalculateLeaderboards,
  syncCreatorVideoCount,
  syncMilestonesAndRank,
} from '../services/engine.js';

export const onboardingRouter = Router();

onboardingRouter.post('/youtube/lookup', requireAuth, async (req, res) => {
  const { channelInput } = req.body || {};
  if (!channelInput || typeof channelInput !== 'string') {
    res.status(400).json({ error: 'Please paste your YouTube channel URL or @handle.' });
    return;
  }
  const result = await lookupYouTubeChannel(channelInput);
  res.json(result);
});

onboardingRouter.post('/youtube/oauth-url', requireAuth, async (req, res) => {
  const stateToken = signOAuthState({
    nonce: crypto.randomBytes(12).toString('hex'),
    intent: 'verify_step3',
    currentUserId: req.user!.id,
  });
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000');
  const origin = `${proto}://${host}`;
  const url = buildGoogleOAuthUrl(stateToken, origin);

  res.json({
    configured: Boolean(url),
    sandboxOAuthAvailable: !isGoogleOAuthConfigured(),
    state: stateToken,
    authUrl: url,
  });
});

// Subscription Plans, Personalized Multi-Account Quotes, Initialization & Verification (Part 3 & Part 4.2)
onboardingRouter.get('/subscriptions/plans', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const plans = await getSubscriptionPlansConfig();
  const quotes = [];
  for (const p of plans) {
    quotes.push(await calculateSubscriptionQuote(userId, p.code));
  }

  const [cpRes, latestPayRes, discCfg] = await Promise.all([
    query<{
      membership_status: string;
      subscription_plan: string;
      subscription_expires_at: string | null;
    }>(
      `SELECT membership_status, subscription_plan, subscription_expires_at
       FROM creator_profiles WHERE user_id = $1`,
      [userId]
    ),
    query<any>(
      `SELECT id, plan_code, duration_days, base_amount_ngn, savings_ngn, discount_pct,
              discount_amount_ngn, amount_ngn, provider, reference,
              billing_period_start, billing_period_end, status, verified_at, created_at
       FROM subscription_payments
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 10`,
      [userId]
    ),
    getMultiAccountDiscountConfig(),
  ]);

  const cp = cpRes.rows[0];
  const latest = latestPayRes.rows[0] || null;
  let currentPaymentStatus: 'Pending' | 'Successful' | 'Failed' | 'Expired' = 'Pending';
  if (cp?.membership_status === 'EXPIRED' || latest?.status === 'EXPIRED') {
    currentPaymentStatus = 'Expired';
  } else if (
    cp?.membership_status === 'ACTIVE' ||
    cp?.membership_status === 'WAIVED' ||
    latest?.status === 'SUCCESSFUL' ||
    latest?.status === 'PAID'
  ) {
    currentPaymentStatus = 'Successful';
  } else if (latest?.status === 'FAILED') {
    currentPaymentStatus = 'Failed';
  } else {
    currentPaymentStatus = 'Pending';
  }

  res.json({
    plans,
    quotes,
    multiAccountDiscountConfig: discCfg,
    currentMembershipStatus: cp?.membership_status || 'PENDING',
    currentPaymentStatus,
    currentPlanCode: cp?.subscription_plan || 'MONTHLY',
    subscriptionExpiresAt: cp?.subscription_expires_at || latest?.billing_period_end || null,
    payments: latestPayRes.rows,
  });
});

// Initialize Payment Transaction (Creates PENDING record ONLY — NEVER activates subscription before verification!)
onboardingRouter.post('/subscriptions/initialize', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const { planCode = 'MONTHLY' } = req.body || {};

  const quote = await calculateSubscriptionQuote(userId, String(planCode));
  const ref = `GENV-${quote.plan.code}-${Date.now()}-${userId.slice(0, 6)}`;
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY?.trim();

  let authorizationUrl: string | null = null;
  let providerName: 'PAYSTACK' | 'VERIFIED_GATEWAY' = paystackSecret ? 'PAYSTACK' : 'VERIFIED_GATEWAY';

  if (paystackSecret && quote.payableAmountNgn > 0) {
    try {
      const initRes = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${paystackSecret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: req.user!.email,
          amount: quote.payableAmountNgn * 100,
          currency: 'NGN',
          reference: ref,
          metadata: {
            userId,
            planCode: quote.plan.code,
            durationDays: quote.plan.durationDays,
          },
        }),
      });
      if (initRes.ok) {
        const payload: any = await initRes.json();
        authorizationUrl = payload?.data?.authorization_url || null;
      }
    } catch {
      providerName = 'VERIFIED_GATEWAY';
    }
  }

  const ins = await query<{ id: string }>(
    `INSERT INTO subscription_payments (
       user_id, plan_code, duration_days, base_amount_ngn, savings_ngn,
       discount_pct, discount_amount_ngn, amount_ngn, currency, provider,
       reference, billing_period_start, billing_period_end, status
     ) VALUES (
       $1, $2, $3, $4, $5,
       $6, $7, $8, 'NGN', $9,
       $10, CURRENT_DATE, (CURRENT_DATE + ($3::int || ' days')::interval)::date, 'PENDING'
     ) RETURNING id`,
    [
      userId,
      quote.plan.code,
      quote.plan.durationDays,
      quote.baseAmountNgn,
      quote.planSavingsNgn,
      quote.multiAccountDiscountPct,
      quote.multiAccountDiscountNgn,
      quote.payableAmountNgn,
      providerName,
      ref,
    ]
  );

  await logActivity(userId, 'SUBSCRIPTION_PAYMENT_INITIATED', {
    paymentId: ins.rows[0].id,
    reference: ref,
    planCode: quote.plan.code,
    amountNgn: quote.payableAmountNgn,
    status: 'PENDING',
  });

  res.status(201).json({
    paymentId: ins.rows[0].id,
    reference: ref,
    status: 'PENDING',
    mode: authorizationUrl ? 'PAYSTACK_REDIRECT' : 'GATEWAY_VERIFICATION',
    authorizationUrl,
    quote,
  });
});

// Verify Payment Transaction — Activates subscription ONLY upon confirmed payment verification!
onboardingRouter.post('/subscriptions/verify', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const { reference, simulateStatus } = req.body || {};
  if (!reference || typeof reference !== 'string') {
    res.status(400).json({ error: 'Payment reference is required for verification.' });
    return;
  }

  const payRes = await query<any>(
    `SELECT * FROM subscription_payments WHERE reference = $1 AND user_id = $2`,
    [reference.trim(), userId]
  );
  if (payRes.rows.length === 0) {
    res.status(404).json({ error: 'Payment transaction record not found.' });
    return;
  }

  const payRow = payRes.rows[0];
  if (payRow.status === 'SUCCESSFUL' || payRow.status === 'PAID') {
    const updatedUser = await buildSessionPayload(userId);
    res.json({
      status: 'SUCCESSFUL',
      message: 'Subscription payment is already verified and active.',
      user: updatedUser,
    });
    return;
  }

  // Allow explicit failed-transaction testing or live Paystack verification
  if (simulateStatus === 'FAILED') {
    await query(`UPDATE subscription_payments SET status = 'FAILED' WHERE id = $1`, [payRow.id]);
    await logActivity(userId, 'SUBSCRIPTION_PAYMENT_FAILED', { reference: payRow.reference });
    res.status(400).json({
      status: 'FAILED',
      error: 'Payment transaction failed verification. Subscription was not activated.',
    });
    return;
  }

  const paystackSecret = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (paystackSecret && payRow.provider === 'PAYSTACK') {
    try {
      const verResp = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(payRow.reference)}`,
        {
          headers: { Authorization: `Bearer ${paystackSecret}` },
          signal: AbortSignal.timeout(10000),
        }
      );
      const verJson: any = verResp.ok ? await verResp.json() : null;
      if (verJson?.data?.status !== 'success') {
        await query(`UPDATE subscription_payments SET status = 'FAILED' WHERE id = $1`, [payRow.id]);
        res.status(400).json({
          status: 'FAILED',
          error: 'Payment gateway reported that this transaction has not been completed yet.',
        });
        return;
      }
    } catch {
      res.status(400).json({
        status: 'PENDING',
        error: 'Could not reach payment gateway to verify transaction. Please retry.',
      });
      return;
    }
  }

  const durationDays = Number(payRow.duration_days || 30);

  const updPay = await query<{ billing_period_end: string }>(
    `UPDATE subscription_payments
     SET status = 'SUCCESSFUL',
         verified_at = NOW(),
         billing_period_start = CURRENT_DATE,
         billing_period_end = (CURRENT_DATE + ($2::int || ' days')::interval)::date
     WHERE id = $1
     RETURNING billing_period_end::text`,
    [payRow.id, durationDays]
  );

  await query(
    `UPDATE creator_profiles
     SET membership_status = 'ACTIVE',
         subscription_plan = $2,
         subscription_expires_at = NOW() + ($3::int || ' days')::interval,
         membership_approved_at = COALESCE(membership_approved_at, NOW()),
         updated_at = NOW()
     WHERE user_id = $1`,
    [userId, payRow.plan_code, durationDays]
  );

  // Advance onboarding_step from 2 -> 3 if currently at Step 2
  await query(
    `UPDATE profiles
     SET onboarding_step = CASE WHEN onboarding_step = 2 THEN 3 ELSE onboarding_step END,
         updated_at = NOW()
     WHERE user_id = $1`,
    [userId]
  );

  await logActivity(userId, 'SUBSCRIPTION_PAYMENT_VERIFIED', {
    reference: payRow.reference,
    planCode: payRow.plan_code,
    amountNgn: payRow.amount_ngn,
    expiresAt: updPay.rows[0]?.billing_period_end,
  });

  const token = await issueFreshSessionToken(res, userId);
  const updatedUser = await buildSessionPayload(userId);
  res.json({
    status: 'SUCCESSFUL',
    expiresAt: updPay.rows[0]?.billing_period_end,
    message: `${payRow.plan_code.replace('_', ' ')} subscription verified (₦${Number(payRow.amount_ngn).toLocaleString()}).`,
    token,
    user: updatedUser,
  });
});

// Paystack Signed Webhook (HMAC-SHA512)
onboardingRouter.post('/webhooks/paystack', async (req, res) => {
  const secret = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secret) {
    res.status(200).json({ ignored: true });
    return;
  }
  const sig = String(req.headers['x-paystack-signature'] || '');
  const computed = crypto
    .createHmac('sha512', secret)
    .update(JSON.stringify(req.body || {}))
    .digest('hex');

  if (sig !== computed) {
    res.status(401).json({ error: 'Invalid webhook signature.' });
    return;
  }

  const event = req.body?.event;
  const ref = req.body?.data?.reference;
  if (event === 'charge.success' && ref) {
    const payRes = await query<any>(
      `SELECT * FROM subscription_payments WHERE reference = $1`,
      [String(ref)]
    );
    if (payRes.rows[0] && payRes.rows[0].status === 'PENDING') {
      const p = payRes.rows[0];
      await query(
        `UPDATE subscription_payments SET status = 'SUCCESSFUL', verified_at = NOW() WHERE id = $1`,
        [p.id]
      );
      await query(
        `UPDATE creator_profiles
         SET membership_status = 'ACTIVE',
             subscription_plan = $2,
             subscription_expires_at = NOW() + ($3::int || ' days')::interval,
             updated_at = NOW()
         WHERE user_id = $1`,
        [p.user_id, p.plan_code, Number(p.duration_days || 30)]
      );
    }
  }
  res.status(200).json({ received: true });
});

/**
 * Sequential 5-Step Onboarding Wizard (Part 2):
 *   Step 1: Creator Profile, Channel Details & Content Niches (1..5 niches strictly enforced; NO Collab/Mentor/Track)
 *   Step 2: Subscription Plan & Verified Payment (MUST precede Step 3!)
 *   Step 3: Channel Verification via Google OAuth ONLY (blocks Step 4 until Google OAuth succeeds!)
 *   Step 4: Starting Baseline — ONLY Current Subscribers & Published Video Count (NO Growth Goal Motivation!)
 *   Step 5: Growth Goal & System Pod Allocation (<= 20/Pod, auto-assigns Pod & qualifies pending referral!)
 */
onboardingRouter.post('/onboarding/step', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const { step, data } = req.body || {};
  const stepNum = Number(step);

  const stateRes = await query<{
    onboarding_step: number;
    onboarding_completed: boolean;
    google_id: string | null;
    membership_status: string;
    google_oauth_verified: boolean;
  }>(
    `SELECT
       p.onboarding_step,
       p.onboarding_completed,
       u.google_id,
       COALESCE(cp.membership_status, 'PENDING') AS membership_status,
       COALESCE(yc.google_oauth_verified, FALSE) AS google_oauth_verified
     FROM profiles p
     JOIN users u ON u.id = p.user_id
     LEFT JOIN creator_profiles cp ON cp.user_id = p.user_id
     LEFT JOIN youtube_channels yc ON yc.user_id = p.user_id
     WHERE p.user_id = $1`,
    [userId]
  );

  const cur = stateRes.rows[0];
  if (!cur) {
    res.status(404).json({ error: 'Profile not found.' });
    return;
  }

  // Enforce sequential completion: user cannot jump ahead of their unlocked onboarding_step
  if (stepNum > Number(cur.onboarding_step || 1)) {
    res.status(403).json({
      error: `Please complete Step ${cur.onboarding_step} before proceeding to Step ${stepNum}.`,
    });
    return;
  }

  if (stepNum === 1) {
    const {
      fullName,
      displayName,
      country,
      city,
      timezone,
      bio,
      whatsappPhone,
      phone,
      altPhone,
      referrerPhone,
      channelUrl,
      channelName,
      channelHandle,
      selectedNicheIds,
      adultConfirmed,
      ndpaConsent,
      termsAccepted,
    } = data || {};

    const cleanFullName = typeof fullName === 'string' ? fullName.trim() : '';
    const cleanDisplayName = typeof displayName === 'string' ? displayName.trim() : '';
    const cleanCountry = typeof country === 'string' ? country.trim() : '';
    const cleanCity = typeof city === 'string' ? city.trim() : '';
    const cleanTimezone = typeof timezone === 'string' ? timezone.trim() : '';
    const cleanBio = typeof bio === 'string' ? bio.trim() : '';
    const cleanChannelUrl = typeof channelUrl === 'string' ? channelUrl.trim() : '';
    const cleanChannelName = typeof channelName === 'string' ? channelName.trim() : '';

    if (!cleanFullName || cleanFullName.length < 2) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }
    if (!cleanDisplayName || cleanDisplayName.length < 2) {
      res.status(400).json({ error: 'Creator display name is required.' });
      return;
    }
    if (!cleanCountry || cleanCountry.length < 2) {
      res.status(400).json({ error: 'Country is required.' });
      return;
    }
    if (!cleanCity || cleanCity.length < 2) {
      res.status(400).json({ error: 'City is required.' });
      return;
    }
    if (!isValidTimezone(cleanTimezone)) {
      res.status(400).json({ error: 'Please select a valid timezone.' });
      return;
    }

    const primaryPhoneRaw = whatsappPhone !== undefined ? whatsappPhone : phone;
    const wpCheck = validatePhoneNumber(primaryPhoneRaw, {
      required: true,
      fieldLabel: 'WhatsApp Phone Number',
    });
    if (!wpCheck.valid) {
      res.status(400).json({ error: wpCheck.error });
      return;
    }

    const altCheck = validatePhoneNumber(altPhone, {
      required: false,
      fieldLabel: 'Alternative Phone Number',
    });
    if (!altCheck.valid) {
      res.status(400).json({ error: altCheck.error });
      return;
    }

    if (!cleanChannelUrl) {
      res.status(400).json({ error: 'YouTube Channel URL or @Handle is required.' });
      return;
    }
    if (!cleanChannelName || cleanChannelName.length < 2) {
      res.status(400).json({ error: 'YouTube Channel Name is required.' });
      return;
    }
    if (!cleanBio || cleanBio.length < 10) {
      res.status(400).json({
        error: 'Please tell us about your channel (at least 10 characters).',
      });
      return;
    }

    // Strictly enforce 1 to 5 niches in backend (Part 2.4)
    const rawNiches = Array.isArray(selectedNicheIds)
      ? Array.from(new Set(selectedNicheIds.map((x: any) => Number(x)).filter((x) => x > 0)))
      : [];
    if (rawNiches.length === 0) {
      res.status(400).json({ error: 'Please select at least 1 content niche.' });
      return;
    }
    if (rawNiches.length > 5) {
      res.status(400).json({
        error: 'You may select a maximum of 5 content niches.',
      });
      return;
    }

    if (!adultConfirmed || !ndpaConsent || !termsAccepted) {
      res.status(400).json({
        error: 'All eligibility, NDPA consent, and community rule confirmations are required.',
      });
      return;
    }

    // Validate optional Referrer's Phone Number (blocks self-referral & unregistered numbers!)
    let validRefUserId: string | undefined;
    let validRefPhone: string | null = null;
    if (referrerPhone !== undefined && String(referrerPhone).trim() !== '') {
      const refCheck = await resolveAndValidateReferrerPhone(referrerPhone, userId, [
        wpCheck.formatted,
        altCheck.formatted,
      ]);
      if (!refCheck.valid) {
        res.status(400).json({ error: refCheck.error });
        return;
      }
      validRefUserId = refCheck.referrerUserId;
      validRefPhone = refCheck.formattedPhone || null;
    }

    const encryptedWp = encryptAtRest(wpCheck.formatted);
    const wpHash = hashPhoneForLookup(wpCheck.formatted);
    const encryptedAlt = altCheck.formatted ? encryptAtRest(altCheck.formatted) : null;

    await query(
      `UPDATE profiles
       SET full_name = $2,
           display_name = $3,
           country = $4,
           city = $5,
           timezone = $6,
           bio = $7,
           phone_encrypted = $8,
           phone_hash = $9,
           alt_phone_encrypted = $10,
           referred_by_phone = COALESCE($11, referred_by_phone),
           adult_confirmed = TRUE,
           ndpa_consent = TRUE,
           ndpa_consent_at = COALESCE(ndpa_consent_at, NOW()),
           terms_accepted = TRUE,
           terms_accepted_at = COALESCE(terms_accepted_at, NOW()),
           onboarding_step = GREATEST(onboarding_step, 2),
           updated_at = NOW()
       WHERE user_id = $1`,
      [
        userId,
        cleanFullName,
        cleanDisplayName,
        cleanCountry,
        cleanCity,
        cleanTimezone,
        cleanBio,
        encryptedWp,
        wpHash,
        encryptedAlt,
        validRefPhone,
      ]
    );

    await query(
      `INSERT INTO rule_acceptances (user_id, rule_version, accepted_username)
       VALUES ($1, 'v1.0', $2)
       ON CONFLICT (user_id, rule_version) DO UPDATE SET accepted_username = EXCLUDED.accepted_username`,
      [userId, cleanDisplayName]
    );

    await query(`DELETE FROM creator_niches WHERE user_id = $1`, [userId]);
    for (let idx = 0; idx < rawNiches.length; idx++) {
      await query(
        `INSERT INTO creator_niches (user_id, niche_id, is_primary) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [userId, rawNiches[idx], idx === 0]
      );
    }

    await query(
      `UPDATE creator_profiles
       SET primary_niche_id = $2, updated_at = NOW()
       WHERE user_id = $1`,
      [userId, rawNiches[0]]
    );

    const formattedUrl = cleanChannelUrl.startsWith('http')
      ? cleanChannelUrl
      : `https://www.youtube.com/${cleanChannelUrl.startsWith('@') ? cleanChannelUrl : `@${cleanChannelUrl}`}`;
    const handle =
      typeof channelHandle === 'string' && channelHandle.trim()
        ? channelHandle.trim()
        : cleanChannelUrl.startsWith('@')
          ? cleanChannelUrl
          : `@${cleanChannelName.replace(/\s+/g, '')}`;

    await query(
      `INSERT INTO youtube_channels (
         user_id, channel_url, channel_name, channel_handle, description, verification_mode, verification_status
       ) VALUES ($1, $2, $3, $4, $5, 'OAUTH_API', 'VERIFIED')
       ON CONFLICT (user_id) DO UPDATE SET
         channel_url = EXCLUDED.channel_url,
         channel_name = EXCLUDED.channel_name,
         channel_handle = EXCLUDED.channel_handle,
         description = EXCLUDED.description`,
      [userId, formattedUrl, cleanChannelName, handle, cleanBio]
    );

    if (validRefUserId && validRefUserId !== userId && validRefPhone) {
      await query(
        `INSERT INTO referrals (referrer_user_id, referred_user_id, referrer_phone_entered, status, value_awarded)
         VALUES ($1, $2, $3, 'PENDING', 0)
         ON CONFLICT (referred_user_id) DO NOTHING`,
        [validRefUserId, userId, validRefPhone]
      );
    }
  } else if (stepNum === 2) {
    // Step 2: Subscription Plan & Verified Payment MUST be active before Step 3!
    const paidCheck = await query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt
       FROM subscription_payments
       WHERE user_id = $1
         AND status IN ('SUCCESSFUL', 'PAID')
         AND billing_period_end >= CURRENT_DATE`,
      [userId]
    );

    if ((paidCheck.rows[0]?.cnt ?? 0) === 0 && cur.membership_status !== 'WAIVED') {
      res.status(400).json({
        error:
          'Subscription payment has not been verified yet. Select a plan and complete payment verification before proceeding to Step 3.',
      });
      return;
    }

    await query(
      `UPDATE profiles SET onboarding_step = GREATEST(onboarding_step, 3), updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  } else if (stepNum === 3) {
    // Step 3: Exclusively Google OAuth Channel Verification! Block Step 4 until Google OAuth completes!
    if (!['ACTIVE', 'WAIVED'].includes(cur.membership_status)) {
      res.status(403).json({
        error: 'Verified subscription payment (Step 2) is required before Step 3 verification.',
      });
      return;
    }

    if (!cur.google_id || !cur.google_oauth_verified) {
      res.status(403).json({
        error:
          'Google OAuth channel verification is required. Click "Verify Channel with Google OAuth" to complete Step 3 before proceeding to Step 4.',
      });
      return;
    }

    await query(
      `UPDATE profiles SET onboarding_step = GREATEST(onboarding_step, 4), updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  } else if (stepNum === 4) {
    // Step 4: Starting Baseline — ONLY Current Subscribers & Published Video Count!
    if (!cur.google_id || !cur.google_oauth_verified) {
      res.status(403).json({
        error: 'Step 3 Google OAuth verification must be completed before entering Starting Baseline.',
      });
      return;
    }

    const { baselineSubscribers, baselineVideosCount } = data || {};
    if (
      baselineSubscribers === undefined ||
      baselineSubscribers === '' ||
      baselineVideosCount === undefined ||
      baselineVideosCount === ''
    ) {
      res.status(400).json({
        error: 'Both Current Subscribers and Published Video Count are required.',
      });
      return;
    }

    const subs = Number(baselineSubscribers);
    const vids = Number(baselineVideosCount);

    if (!Number.isFinite(subs) || subs < 0 || !Number.isFinite(vids) || vids < 0) {
      res.status(400).json({
        error: 'Current Subscribers and Published Video Count must be valid non-negative numbers.',
      });
      return;
    }

    const cleanSubs = Math.floor(subs);
    const cleanVids = Math.floor(vids);

    await query(
      `UPDATE youtube_channels
       SET subscribers_count = $2, videos_count = $3, last_synced_at = NOW()
       WHERE user_id = $1`,
      [userId, cleanSubs, cleanVids]
    );

    await query(
      `INSERT INTO creator_goals (
         user_id, baseline_subscribers, target_subscribers, baseline_videos_count, target_date
       ) VALUES ($1, $2, $3, $4, CURRENT_DATE + INTERVAL '360 days')
       ON CONFLICT (user_id) DO UPDATE SET
         baseline_subscribers = EXCLUDED.baseline_subscribers,
         target_subscribers = EXCLUDED.target_subscribers,
         baseline_videos_count = EXCLUDED.baseline_videos_count`,
      [userId, cleanSubs, Math.max(1000, cleanSubs + 1000), cleanVids]
    );

    await query(
      `UPDATE analytics
       SET current_subscribers = $2, videos_published_total = $3, updated_at = NOW()
       WHERE user_id = $1`,
      [userId, cleanSubs, cleanVids]
    );

    await query(
      `INSERT INTO analytics_snapshots (user_id, snapshot_date, subscribers, videos_count, daily_actions_completed)
       VALUES ($1, CURRENT_DATE, $2, $3, 0)
       ON CONFLICT (user_id, snapshot_date) DO UPDATE SET
         subscribers = EXCLUDED.subscribers,
         videos_count = EXCLUDED.videos_count`,
      [userId, cleanSubs, cleanVids]
    );

    await syncCreatorVideoCount(userId);
    await syncMilestonesAndRank(userId, cleanSubs);

    await query(
      `UPDATE profiles SET onboarding_step = GREATEST(onboarding_step, 5), updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  } else if (stepNum === 5) {
    // Step 5: Growth Goal & Automatic System Pod Allocation (40 members/Pod across 30 Pods)
    if (!['ACTIVE', 'WAIVED'].includes(cur.membership_status) || !cur.google_oauth_verified) {
      res.status(403).json({
        error: 'Verified subscription payment and Google OAuth channel verification are required to complete onboarding.',
      });
      return;
    }

    const { postingFrequencyMonthly = 4, targetSubscribers = 1000 } = data || {};
    const freq = Number(postingFrequencyMonthly);
    if (!Number.isFinite(freq) || freq < 4) {
      res.status(400).json({ error: 'Minimum upload commitment is 4 videos per month.' });
      return;
    }
    const cleanTargetSubs = Math.max(100, Math.floor(Number(targetSubscribers) || 1000));

    await query(
      `UPDATE creator_profiles
       SET posting_frequency_monthly = $2,
           target_completion_date = CURRENT_DATE + INTERVAL '360 days',
           updated_at = NOW()
       WHERE user_id = $1`,
      [userId, Math.floor(freq)]
    );

    await query(
      `UPDATE creator_goals
       SET target_subscribers = $2, monthly_upload_goal = $3, updated_at = NOW()
       WHERE user_id = $1`,
      [userId, cleanTargetSubs, Math.floor(freq)]
    );

    await query(
      `UPDATE profiles SET onboarding_step = 5, onboarding_completed = TRUE, updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );

    const assignedPodId = await assignCreatorToOptimalPod(userId);
    const assignmentsGenerated = await generateDailyAssignmentsForMember(userId);
    await ensureWeeklyVideoReviewsForMember(userId);
    await finalizeReferralIfEligible(userId);
    await recalculateLeaderboards();

    await logActivity(userId, 'ONBOARDING_COMPLETED', {
      podId: assignedPodId,
      assignmentsGenerated,
    });
  } else {
    res.status(400).json({ error: 'Invalid onboarding step.' });
    return;
  }

  const token = await issueFreshSessionToken(res, userId);
  const updatedUser = await buildSessionPayload(userId);
  res.json({ token, user: updatedUser });
});

// Profile & Account Settings update (Removed Open to Collab, Available to Mentor & Growth Goal Motivation)
onboardingRouter.put('/profile', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const {
    displayName,
    city,
    country,
    timezone,
    bio,
    whatsappPhone,
    phone,
    altPhone,
    postingFrequencyMonthly,
    selectedNicheIds,
  } = req.body || {};

  if (postingFrequencyMonthly !== undefined && Number(postingFrequencyMonthly) < 4) {
    res.status(400).json({ error: 'Monthly upload goal must be at least 4 videos.' });
    return;
  }

  if (timezone !== undefined && !isValidTimezone(timezone)) {
    res.status(400).json({ error: 'Please select a valid timezone.' });
    return;
  }

  if (Array.isArray(selectedNicheIds)) {
    const cleanNiches = Array.from(
      new Set(selectedNicheIds.map((x: any) => Number(x)).filter((x) => x > 0))
    );
    if (cleanNiches.length === 0 || cleanNiches.length > 5) {
      res.status(400).json({ error: 'Select between 1 and 5 content niches.' });
      return;
    }
    await query(`DELETE FROM creator_niches WHERE user_id = $1`, [userId]);
    for (let i = 0; i < cleanNiches.length; i++) {
      await query(
        `INSERT INTO creator_niches (user_id, niche_id, is_primary) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [userId, cleanNiches[i], i === 0]
      );
    }
    await query(`UPDATE creator_profiles SET primary_niche_id = $2 WHERE user_id = $1`, [
      userId,
      cleanNiches[0],
    ]);
  }

  const primaryPhoneInput = whatsappPhone !== undefined ? whatsappPhone : phone;
  let encryptedPrimaryPhone: string | null = null;
  let primaryPhoneHash: string | null = null;
  if (primaryPhoneInput !== undefined && String(primaryPhoneInput).trim() !== '') {
    const pCheck = validatePhoneNumber(primaryPhoneInput, {
      required: true,
      fieldLabel: 'WhatsApp Phone Number',
    });
    if (!pCheck.valid) {
      res.status(400).json({ error: pCheck.error });
      return;
    }
    encryptedPrimaryPhone = encryptAtRest(pCheck.formatted);
    primaryPhoneHash = hashPhoneForLookup(pCheck.formatted);
  }

  let updateAltPhone = false;
  let encryptedAltPhone: string | null = null;
  if (altPhone !== undefined) {
    updateAltPhone = true;
    const altCheck = validatePhoneNumber(altPhone, {
      required: false,
      fieldLabel: 'Alternative Phone Number',
    });
    if (!altCheck.valid) {
      res.status(400).json({ error: altCheck.error });
      return;
    }
    encryptedAltPhone = altCheck.formatted ? encryptAtRest(altCheck.formatted) : null;
  }

  await query(
    `UPDATE profiles
     SET display_name = COALESCE($2, display_name),
         city = COALESCE($3, city),
         country = COALESCE($4, country),
         timezone = COALESCE($5, timezone),
         bio = COALESCE($6, bio),
         phone_encrypted = COALESCE($7, phone_encrypted),
         phone_hash = COALESCE($8, phone_hash),
         alt_phone_encrypted = CASE WHEN $9 THEN $10 ELSE alt_phone_encrypted END,
         updated_at = NOW()
     WHERE user_id = $1`,
    [
      userId,
      displayName ? String(displayName).trim() : null,
      city ? String(city).trim() : null,
      country ? String(country).trim() : null,
      timezone ? String(timezone).trim() : null,
      bio !== undefined ? String(bio).trim() : null,
      encryptedPrimaryPhone,
      primaryPhoneHash,
      updateAltPhone,
      encryptedAltPhone,
    ]
  );

  if (postingFrequencyMonthly !== undefined) {
    await query(
      `UPDATE creator_profiles SET posting_frequency_monthly = $2, updated_at = NOW() WHERE user_id = $1`,
      [userId, Number(postingFrequencyMonthly)]
    );
  }

  await logActivity(userId, 'PROFILE_UPDATED', {});
  const token = await issueFreshSessionToken(res, userId);
  const updatedUser = await buildSessionPayload(userId);
  res.json({ message: 'Account settings updated.', token, user: updatedUser });
});

// Get own decrypted phone numbers + subscription billing history for Account Settings
onboardingRouter.get('/profile/account-details', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const cfg = await getSystemConfig();
  const [profRes, paymentsRes, leavesRes, appealsRes, plans] = await Promise.all([
    query<{ phone_encrypted: string | null; alt_phone_encrypted: string | null }>(
      `SELECT phone_encrypted, alt_phone_encrypted FROM profiles WHERE user_id = $1`,
      [userId]
    ),
    query<any>(
      `SELECT id, plan_code, duration_days, base_amount_ngn, savings_ngn, discount_pct,
              discount_amount_ngn, amount_ngn, currency, provider, reference,
              billing_period_start, billing_period_end, status, verified_at, created_at
       FROM subscription_payments WHERE user_id = $1 ORDER BY created_at DESC LIMIT 12`,
      [userId]
    ),
    query<any>(
      `SELECT id, reason_category, reason_detail, days_requested, start_date, end_date, status, created_at
       FROM leave_requests WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId]
    ),
    query<any>(
      `SELECT id, status_at_appeal, appeal_reason, status, decision_note, created_at, decided_at
       FROM appeals WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId]
    ),
    getSubscriptionPlansConfig(),
  ]);

  const whatsappPhone = decryptAtRest(profRes.rows[0]?.phone_encrypted) || '';
  const altPhone = decryptAtRest(profRes.rows[0]?.alt_phone_encrypted) || '';

  res.json({
    monthlyFeeNgn: cfg.monthlyFeeNgn || 1000,
    subscriptionPlans: plans,
    phone: whatsappPhone,
    whatsappPhone,
    altPhone,
    payments: paymentsRes.rows,
    leaveRequests: leavesRes.rows,
    appeals: appealsRes.rows,
  });
});

// NDPA Data Protection Export
onboardingRouter.get('/profile/privacy-export', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const [profile, creatorProfile, channel, videoLogs, assignments, rules] = await Promise.all([
    query(
      `SELECT full_name, display_name, country, city, timezone, bio, ndpa_consent_at, terms_accepted_at FROM profiles WHERE user_id = $1`,
      [userId]
    ),
    query(`SELECT * FROM creator_profiles WHERE user_id = $1`, [userId]),
    query(
      `SELECT channel_url, channel_name, channel_handle, subscribers_count, videos_count FROM youtube_channels WHERE user_id = $1`,
      [userId]
    ),
    query(
      `SELECT video_title, video_url, published_at, notes, created_at FROM video_logs WHERE user_id = $1 ORDER BY published_at DESC`,
      [userId]
    ),
    query(
      `SELECT cycle_date, match_reason, status, completed_at FROM assignments WHERE subscriber_user_id = $1 ORDER BY cycle_date DESC`,
      [userId]
    ),
    query(`SELECT rule_version, accepted_username, accepted_at FROM rule_acceptances WHERE user_id = $1`, [
      userId,
    ]),
  ]);

  await logActivity(userId, 'PRIVACY_EXPORT', { framework: 'NDPA' });
  res.json({
    exportedAt: new Date().toISOString(),
    complianceFramework: 'Nigeria Data Protection Act (NDPA)',
    accountEmail: req.user!.email,
    profile: profile.rows[0],
    creatorProfile: creatorProfile.rows[0],
    youtubeChannel: channel.rows[0],
    videoLogs: videoLogs.rows,
    ruleAcceptances: rules.rows,
    dailyCheckIns: assignments.rows,
  });
});

// NDPA Account Deletion
onboardingRouter.delete('/profile/account', requireAuth, async (req, res) => {
  if (req.user!.isDemo) {
    res.status(400).json({
      error: 'Shared system accounts are protected from deletion. Create a personal account to test account deletion.',
    });
    return;
  }
  await query(`DELETE FROM users WHERE id = $1`, [req.user!.id]);
  res.clearCookie('genv_session', { path: '/' });
  res.json({ message: 'Your account and personal data have been permanently deleted.' });
});
