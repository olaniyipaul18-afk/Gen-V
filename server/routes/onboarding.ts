import { Router } from 'express';
import crypto from 'node:crypto';
import { query, withTransaction } from '../db/client.js';
import { decryptAtRest, encryptAtRest, hashPhoneForLookup } from '../lib/crypto.js';
import { requireAuth } from '../middleware/auth.js';
import {
  assignCreatorToOptimalPod,
  ensureWeeklyVideoReviewsForMember,
  finalizeReferralIfEligible,
  generateDailyAssignmentsForMember,
  getBankTransferConfig,
  getMultiAccountDiscountConfig,
  getSubscriptionPlansConfig,
  logActivity,
  recalculateLeaderboards,
  type SubscriptionPlanOption,
} from '../services/engine.js';
import { issueFreshSessionToken } from '../services/sessionSnapshot.js';
import {
  parseAndValidateReceiptDataUrl,
  readPrivatePaymentReceipt,
  storePrivatePaymentReceipt,
} from '../services/storage.js';
import { lookupYouTubeChannel, resolveProductionOrigin } from '../services/youtube.js';
import { sendWelcomeAwaitingApprovalEmail } from '../services/email.js';
import { sendAccountWelcomeEmail } from '../services/emailTemplates.js';
import { isActivitiesFrozen } from '../services/engine.js';
import { notifyLeaders } from '../services/leaderNotifications.js';
import { archiveFinancialRecords } from '../services/retention.js';
import { isValidTimezone, validatePhoneNumber } from '../lib/validation.js';
import { buildSessionPayload, resolveAndValidateReferrerPhone } from './auth.js';

export const onboardingRouter = Router();

export async function computePlanQuote(userId: string, planCode: string) {
  const [plans, discountCfg, userRes] = await Promise.all([
    getSubscriptionPlansConfig(),
    getMultiAccountDiscountConfig(),
    query<{ account_sequence: number; primary_account_id: string | null }>(
      `SELECT account_sequence, primary_account_id FROM users WHERE id = $1`,
      [userId]
    ),
  ]);

  const normalizedCode = String(planCode || 'MONTHLY').toUpperCase();
  const plan: SubscriptionPlanOption =
    plans.find((p) => p.code === normalizedCode) || plans[0];

  const seq = Number(userRes.rows[0]?.account_sequence || 1);
  const isSecondary = Boolean(userRes.rows[0]?.primary_account_id) || seq > 1;

  let discountPct = 0;
  if (isSecondary && discountCfg.enabled) {
    const exactTier = discountCfg.tiers.find((t) => t.accountNumber === seq);
    const highestTier = [...discountCfg.tiers]
      .filter((t) => t.accountNumber <= seq)
      .sort((a, b) => b.accountNumber - a.accountNumber)[0];
    discountPct = Number((exactTier || highestTier)?.discountPct || 0);
  }

  const baseAmountNgn = Number(plan.amountNgn);
  const discountAmountNgn = Math.round((baseAmountNgn * discountPct) / 100);
  const payableAmountNgn = Math.max(0, baseAmountNgn - discountAmountNgn);

  return {
    plan,
    accountSequence: seq,
    isSecondaryAccount: isSecondary,
    baseAmountNgn,
    regularMonthlyEquivalentNgn: plan.regularAmountNgn,
    planSavingsNgn: plan.savingsNgn,
    multiAccountDiscountPct: discountPct,
    multiAccountDiscountNgn: discountAmountNgn,
    payableAmountNgn,
  };
}

// Optional Public YouTube Data API v3 Channel Lookup Helper
onboardingRouter.post(['/youtube/lookup', '/onboarding/youtube/lookup'], requireAuth, async (req, res) => {
  const { channelInput } = req.body || {};
  if (!channelInput || typeof channelInput !== 'string') {
    res.status(400).json({ error: 'Provide your YouTube channel URL, @handle, or Channel ID.' });
    return;
  }
  try {
    const result = await lookupYouTubeChannel(channelInput);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'YouTube lookup failed.' });
  }
});

// Subscription Plans, Configurable Bank Account Details & User Payment Submissions (Part 2)
onboardingRouter.get('/subscriptions/plans', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const [plans, bankAccount, cpRes, submissionsRes] = await Promise.all([
    getSubscriptionPlansConfig(),
    getBankTransferConfig(),
    query<{
      membership_status: string;
      subscription_plan: string;
      subscription_expires_at: string | null;
    }>(
      `SELECT membership_status, subscription_plan, subscription_expires_at
       FROM creator_profiles
       WHERE user_id = $1`,
      [userId]
    ),
    query<any>(
      `SELECT
         id,
         plan_code,
         plan_label,
         duration_days,
         base_amount_ngn,
         savings_ngn,
         discount_pct,
         discount_amount_ngn,
         amount_ngn,
         currency,
         bank_name_snapshot,
         bank_account_name_snapshot,
         bank_account_number_snapshot,
         receipt_file_name,
         receipt_mime_type,
         receipt_size_bytes,
         verification_status,
         rejection_reason,
         submitted_at,
         reviewed_at
       FROM payment_submissions
       WHERE user_id = $1
       ORDER BY submitted_at DESC
       LIMIT 15`,
      [userId]
    ),
  ]);

  const quotes = await Promise.all(plans.map((p) => computePlanQuote(userId, p.code)));
  const cp = cpRes.rows[0];
  const submissions = submissionsRes.rows;
  const latestSubmission = submissions[0] || null;

  let currentPaymentStatus: 'Pending Verification' | 'Approved' | 'Rejected' | 'Not Submitted' =
    'Not Submitted';

  if (cp?.membership_status === 'ACTIVE' || cp?.membership_status === 'WAIVED') {
    currentPaymentStatus = 'Approved';
  } else if (latestSubmission?.verification_status === 'PENDING_VERIFICATION') {
    currentPaymentStatus = 'Pending Verification';
  } else if (
    latestSubmission?.verification_status === 'REJECTED' ||
    cp?.membership_status === 'REJECTED'
  ) {
    currentPaymentStatus = 'Rejected';
  } else if (latestSubmission?.verification_status === 'APPROVED') {
    currentPaymentStatus = 'Approved';
  }

  res.json({
    quotes,
    bankAccount,
    bankTransferConfig: bankAccount,
    membershipStatus: cp?.membership_status || 'PENDING_VERIFICATION',
    currentPlanCode: cp?.subscription_plan || latestSubmission?.plan_code || 'MONTHLY',
    subscriptionExpiresAt: cp?.subscription_expires_at || null,
    currentPaymentStatus,
    latestSubmission,
    submissions,
  });
});

// Submit Manual Bank Transfer Screenshot Proof (NEVER auto-activates subscription — Part 2C & 2D)
onboardingRouter.post('/payments/submit-receipt', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const userEmail = req.user!.email;
  const {
    planCode = 'MONTHLY',
    receiptDataUrl,
    imageDataUrl,
    receiptFileName,
    fileName,
  } = req.body || {};

  const effectiveDataUrl = receiptDataUrl || imageDataUrl;
  const effectiveFileName = receiptFileName || fileName;

  let parsedReceipt;
  try {
    parsedReceipt = parseAndValidateReceiptDataUrl(effectiveDataUrl, effectiveFileName);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Invalid payment receipt image.' });
    return;
  }

  // Check if user already has a PENDING_VERIFICATION submission
  const existingPending = await query<{ id: string }>(
    `SELECT id FROM payment_submissions
     WHERE user_id = $1 AND verification_status = 'PENDING_VERIFICATION'
     LIMIT 1`,
    [userId]
  );
  if (existingPending.rows.length > 0) {
    res.status(409).json({
      error:
        'You already have a payment screenshot under verification. Please wait for the Founder team to review your submission.',
    });
    return;
  }

  const [quote, bankAccount, prevRejectedRes, curCpRes] = await Promise.all([
    computePlanQuote(userId, String(planCode)),
    getBankTransferConfig(),
    query<{ id: string }>(
      `SELECT id FROM payment_submissions
       WHERE user_id = $1 AND verification_status = 'REJECTED'
       ORDER BY submitted_at DESC LIMIT 1`,
      [userId]
    ),
    query<{ membership_status: string; onboarding_step: number; onboarding_completed: boolean }>(
      `SELECT cp.membership_status, p.onboarding_step, p.onboarding_completed
       FROM creator_profiles cp
       JOIN profiles p ON p.user_id = cp.user_id
       WHERE cp.user_id = $1`,
      [userId]
    ),
  ]);

  const curOnboardingStep = Number(curCpRes.rows[0]?.onboarding_step || 1);
  const curOnboardingCompleted = Boolean(curCpRes.rows[0]?.onboarding_completed);
  if (!curOnboardingCompleted && curOnboardingStep < 2) {
    res.status(403).json({
      error:
        'Please complete Step 1 (Creator Profile & Content Niches) before submitting your payment receipt in Step 2.',
    });
    return;
  }

  const submissionId = crypto.randomUUID();
  const isResubmission = prevRejectedRes.rows.length > 0;
  const curMembership = curCpRes.rows[0]?.membership_status || 'PENDING_VERIFICATION';
  const isCurrentlyActive = curMembership === 'ACTIVE' || curMembership === 'WAIVED';

  try {
    // Upload private receipt image first (Supabase Storage private bucket or encrypted fallback)
    // Wait: if encrypted_pg fallback is used, payment_receipt_blobs references payment_submissions(id),
    // so we insert payment_submissions first inside a transaction and then store the receipt!
    const storedSubmission = await withTransaction(async (txQuery) => {
      const placeholderPath = `${userId}/${submissionId}.${parsedReceipt.extension}`;
      const ins = await txQuery<any>(
        `INSERT INTO payment_submissions (
           id, user_id, user_email, plan_code, plan_label, duration_days,
           base_amount_ngn, savings_ngn, discount_pct, discount_amount_ngn,
           amount_ngn, currency,
           bank_name_snapshot, bank_account_name_snapshot, bank_account_number_snapshot,
           receipt_storage_bucket, receipt_storage_path,
           receipt_file_name, receipt_mime_type, receipt_size_bytes,
           verification_status
         ) VALUES (
           $1, $2, $3, $4, $5, $6,
           $7, $8, $9, $10,
           $11, 'NGN',
           $12, $13, $14,
           'payment-receipts', $15,
           $16, $17, $18,
           'PENDING_VERIFICATION'
         )
         RETURNING *`,
        [
          submissionId,
          userId,
          userEmail,
          quote.plan.code,
          quote.plan.label,
          quote.plan.durationDays,
          quote.baseAmountNgn,
          quote.planSavingsNgn,
          quote.multiAccountDiscountPct,
          quote.multiAccountDiscountNgn,
          quote.payableAmountNgn,
          bankAccount.bankName,
          bankAccount.accountName,
          bankAccount.accountNumber,
          placeholderPath,
          parsedReceipt.safeFileName,
          parsedReceipt.mimeType,
          parsedReceipt.sizeBytes,
        ]
      );

      await txQuery(
        `INSERT INTO payment_verification_history (
           payment_submission_id, user_id, actor_user_id, action, previous_status, new_status, note
         ) VALUES ($1, $2, $2, $3, $4, 'PENDING_VERIFICATION', $5)`,
        [
          submissionId,
          userId,
          isResubmission ? 'RESUBMITTED' : 'SUBMITTED',
          isResubmission ? 'REJECTED' : null,
          `${quote.plan.label} (₦${quote.payableAmountNgn.toLocaleString()}) bank transfer receipt uploaded.`,
        ]
      );

      // Keep membership restricted as PENDING_VERIFICATION until a Founder approves (unless already active and renewing early)
      if (!isCurrentlyActive) {
        await txQuery(
          `UPDATE creator_profiles
           SET membership_status = 'PENDING_VERIFICATION',
               subscription_plan = $2,
               updated_at = NOW()
           WHERE user_id = $1`,
          [userId, quote.plan.code]
        );
      }

      // Allow user to advance past Step 2 (Payment) to Step 3 (YouTube Verification) while payment awaits approval
      await txQuery(
        `UPDATE profiles
         SET onboarding_step = GREATEST(onboarding_step, 3),
             updated_at = NOW()
         WHERE user_id = $1`,
        [userId]
      );

      return ins.rows[0];
    });

    const storageResult = await storePrivatePaymentReceipt({
      submissionId,
      userId,
      parsed: parsedReceipt,
    });

    await query(
      `UPDATE payment_submissions
       SET receipt_storage_bucket = $2, receipt_storage_path = $3
       WHERE id = $1`,
      [submissionId, storageResult.bucket, storageResult.storagePath]
    );

    await logActivity(userId, isResubmission ? 'PAYMENT_RECEIPT_RESUBMITTED' : 'PAYMENT_RECEIPT_SUBMITTED', {
      submissionId,
      planCode: quote.plan.code,
      amountNgn: quote.payableAmountNgn,
      storageBackend: storageResult.backend,
    });

    const token = await issueFreshSessionToken(res, userId);
    const updatedUser = await buildSessionPayload(userId);

    res.status(201).json({
      token,
      user: updatedUser,
      submission: {
        ...storedSubmission,
        receipt_storage_bucket: storageResult.bucket,
        receipt_storage_path: storageResult.storagePath,
      },
      message:
        'Your payment receipt has been submitted and is awaiting approval. Upon approval, you will be able to sign in and access your dashboard. Please proceed to Step 3 to continue your account setup.',
    });
  } catch (err: any) {
    await query(`DELETE FROM payment_submissions WHERE id = $1`, [submissionId]).catch(() => {});
    res.status(500).json({
      error: err.message || 'Could not upload your payment receipt. Please try again.',
    });
  }
});

// Member Private Receipt Access — Strictly Owner Only (Never Public, Never Accessible to Other Members or Admins!)
onboardingRouter.get('/payments/:submissionId/receipt', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const { submissionId } = req.params;

  const subRes = await query<{
    id: string;
    user_id: string;
    receipt_storage_bucket: string;
    receipt_storage_path: string;
    receipt_mime_type: string;
  }>(
    `SELECT id, user_id, receipt_storage_bucket, receipt_storage_path, receipt_mime_type
     FROM payment_submissions
     WHERE id = $1`,
    [submissionId]
  );

  if (subRes.rows.length === 0) {
    res.status(404).json({ error: 'Payment receipt not found.' });
    return;
  }

  const row = subRes.rows[0];
  if (row.user_id !== userId) {
    res.status(403).json({ error: 'You are only permitted to view your own payment receipts.' });
    return;
  }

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
    res.status(404).json({ error: err.message || 'Could not load payment receipt.' });
  }
});

/**
 * Production 5-Stage Onboarding Flow with Strict Sequential Verification Gates:
 *   Step 1: Creator Profile, Encrypted WhatsApp Phone, Content Niches (1..5), NDPA & Community Rules -> Unlocks Step 2
 *   Step 2: Subscription Plan & Bank Transfer Receipt Upload -> Without payment receipt, cannot proceed to Step 3; once submitted (even while awaiting approval), unlocks Step 3
 *   Step 3: Google Identity & YouTube Data API v3 Channel Ownership Verification -> Strictly blocks Step 4 until verified; unlocks Step 4 once verified
 *   Step 4: Starting Baseline (Current Subscribers & Published Video Count) -> Unlocks Step 5 once saved
 *   Step 5: 365-Day Growth Goal & Finalize Setup -> Sends Welcome + Awaiting Approval email and holds login/dashboard access until Founder approves payment!
 */
onboardingRouter.post('/onboarding/step', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const { step, data } = req.body || {};
  const stepPayload = data && typeof data === 'object' ? data : req.body || {};
  const stepNum = Number(step);

  if (![1, 2, 3, 4, 5].includes(stepNum)) {
    res.status(400).json({ error: 'Invalid onboarding step.' });
    return;
  }

  const curRes = await query<{
    email: string;
    google_id: string | null;
    full_name: string | null;
    display_name: string | null;
    phone_encrypted: string | null;
    ndpa_consent: boolean;
    terms_accepted: boolean;
    onboarding_step: number;
    onboarding_completed: boolean;
    membership_status: string;
    google_oauth_verified: boolean;
    channel_id: string | null;
    channel_url: string | null;
    channel_name: string | null;
    channel_handle: string | null;
    niche_count: number;
    primary_niche_id: string | null;
  }>(
    `SELECT
       u.email,
       u.google_id,
       p.full_name,
       p.display_name,
       p.phone_encrypted,
       p.ndpa_consent,
       p.terms_accepted,
       p.onboarding_step,
       p.onboarding_completed,
       cp.membership_status,
       cp.primary_niche_id,
       COALESCE(yc.google_oauth_verified, FALSE) AS google_oauth_verified,
       yc.channel_id,
       yc.channel_url,
       yc.channel_name,
       yc.channel_handle,
       (SELECT COUNT(*)::int FROM creator_niches cn WHERE cn.user_id = u.id) AS niche_count
     FROM users u
     JOIN profiles p ON p.user_id = u.id
     JOIN creator_profiles cp ON cp.user_id = u.id
     LEFT JOIN youtube_channels yc ON yc.user_id = u.id
     WHERE u.id = $1`,
    [userId]
  );

  const cur = curRes.rows[0];
  if (!cur) {
    res.status(404).json({ error: 'Account record not found.' });
    return;
  }

  const subRes = await query<{ plan_label: string; amount_ngn: number; verification_status: string }>(
    `SELECT plan_label, amount_ngn, verification_status
     FROM payment_submissions
     WHERE user_id = $1
       AND verification_status IN ('PENDING_VERIFICATION', 'APPROVED')
     ORDER BY submitted_at DESC
     LIMIT 1`,
    [userId]
  );
  const activeOrPendingSubmission = subRes.rows[0] || null;
  const isApprovedOrWaived = ['ACTIVE', 'WAIVED'].includes(cur.membership_status);
  const hasSubmittedPayment = Boolean(activeOrPendingSubmission) || isApprovedOrWaived;
  const hasNicheSelection =
    cur.primary_niche_id !== null || cur.niche_count >= 1;
  const isStep1Verified =
    Boolean(cur.full_name && cur.display_name && cur.phone_encrypted) &&
    hasNicheSelection &&
    Boolean(cur.ndpa_consent && cur.terms_accepted);
  const isYouTubeVerified = Boolean(cur.google_id && cur.google_oauth_verified && cur.channel_id);

  if (stepNum === 1) {
    const {
      email: stepEmail,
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
      selectedNicheIds,
      primaryNicheId,
      additionalNicheIds,
      ndpaConsent,
      termsAccepted,
      countryCode,
    } = stepPayload;

    // Email correction: validate format + uniqueness before any update.
    const cleanEmail = typeof stepEmail === 'string' ? stepEmail.trim().toLowerCase() : '';
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const emailOwnership = await query<{ id: string }>(
      `SELECT id FROM users WHERE lower(email) = $1 AND id <> $2`,
      [cleanEmail, userId]
    );
    if (emailOwnership.rows.length > 0) {
      res.status(400).json({ error: 'That email address is already in use by another account.' });
      return;
    }

    const cleanFullName = typeof fullName === 'string' ? fullName.trim() : '';
    const cleanDisplayName = typeof displayName === 'string' ? displayName.trim() : '';
    const cleanCountry = typeof country === 'string' ? country.trim() : '';
    const cleanCity = typeof city === 'string' ? city.trim() : '';
    const cleanTimezone = typeof timezone === 'string' ? timezone.trim() : '';
    const cleanBio = typeof bio === 'string' ? bio.trim() : '';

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
      countryCode: countryCode ? String(countryCode) : undefined,
    });
    if (!wpCheck.valid) {
      res.status(400).json({ error: wpCheck.error });
      return;
    }

    const altCheck = validatePhoneNumber(altPhone, {
      required: false,
      fieldLabel: 'Alternative Phone Number',
      countryCode: countryCode ? String(countryCode) : undefined,
    });
    if (!altCheck.valid) {
      res.status(400).json({ error: altCheck.error });
      return;
    }

    if (!cleanBio || cleanBio.length < 10) {
      res.status(400).json({
        error: 'Please describe your YouTube channel (at least 10 characters).',
      });
      return;
    }

    // §4 Niche selection: exactly ONE primary (compulsory) + up to FOUR additional (optional).
    // Support the new primary/additional payload; fall back to legacy selectedNicheIds.
    let primaryNiche: number | null = null;
    let additionalNiches: number[] = [];
    if (primaryNicheId !== undefined && primaryNicheId !== null && Number(primaryNicheId) > 0) {
      primaryNiche = Number(primaryNicheId);
      additionalNiches = Array.isArray(additionalNicheIds)
        ? Array.from(
            new Set(
              additionalNicheIds
                .map((x: any) => Number(x))
                .filter((x) => x > 0 && x !== primaryNiche)
            )
          )
        : [];
    } else if (Array.isArray(selectedNicheIds) && selectedNicheIds.length > 0) {
      // Legacy fallback: first niche becomes the primary, the rest are additional.
      const legacy = Array.from(
        new Set(selectedNicheIds.map((x: any) => Number(x)).filter((x) => x > 0))
      );
      primaryNiche = legacy[0];
      additionalNiches = legacy.slice(1);
    }

    if (!primaryNiche) {
      res.status(400).json({ error: 'Please select a primary content niche (exactly one required).' });
      return;
    }
    if (additionalNiches.length > 4) {
      res.status(400).json({
        error: 'You may select a maximum of 4 additional content niches.',
      });
      return;
    }

    if (!ndpaConsent || !termsAccepted) {
      res.status(400).json({
        error: 'NDPA data consent and GEN V Community Rules confirmations are required.',
      });
      return;
    }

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

    // Email correction: update users.email + google_identities.email when changed.
    await query(`UPDATE users SET email = $2, updated_at = NOW() WHERE id = $1`, [
      userId,
      cleanEmail,
    ]);
    await query(`UPDATE google_identities SET email = $2 WHERE user_id = $1`, [
      userId,
      cleanEmail,
    ]);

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
       ON CONFLICT (user_id, rule_version) DO UPDATE SET
         accepted_username = EXCLUDED.accepted_username,
         accepted_at = NOW()`,
      [userId, cleanDisplayName]
    );

    await query(
      `UPDATE creator_profiles SET primary_niche_id = $2, updated_at = NOW() WHERE user_id = $1`,
      [userId, primaryNiche]
    );

    // §4: primary is stored separately in primary_niche_id. creator_niches holds
    // only the ADDITIONAL niches (is_primary = FALSE), max 4.
    await query(`DELETE FROM creator_niches WHERE user_id = $1`, [userId]);
    for (const nicheId of additionalNiches) {
      await query(
        `INSERT INTO creator_niches (user_id, niche_id, is_primary)
         VALUES ($1, $2, FALSE)
         ON CONFLICT DO NOTHING`,
        [userId, nicheId]
      );
    }

    if (validRefUserId && validRefUserId !== userId && validRefPhone) {
      await query(
        `INSERT INTO referrals (referrer_user_id, referred_user_id, referrer_phone_entered, status, value_awarded)
         VALUES ($1, $2, $3, 'PENDING', 0)
         ON CONFLICT (referred_user_id) DO NOTHING`,
        [validRefUserId, userId, validRefPhone]
      );
    }
  } else if (stepNum === 2) {
    // Step 2: Must have completed Step 1 AND submitted payment + receipt (Pending Verification or Approved) before proceeding to Step 3!
    if (!isStep1Verified) {
      res.status(403).json({
        error: 'Please complete Step 1 (Creator Profile & Content Niches) before Step 2.',
      });
      return;
    }

    if (!hasSubmittedPayment) {
      res.status(400).json({
        error:
          'You cannot proceed to Step 3 without completing payment. Please transfer to the displayed bank account and upload your payment receipt first.',
      });
      return;
    }

    await query(
      `UPDATE profiles SET onboarding_step = GREATEST(onboarding_step, 3), updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  } else if (stepNum === 3) {
    // Step 3: Mandatory Payment Gate + Google Authentication & YouTube Data API v3 Channel Verification!
    if (!isStep1Verified) {
      res.status(403).json({
        error: 'Complete Step 1 (Creator Profile & Content Niches) first.',
      });
      return;
    }
    if (!hasSubmittedPayment) {
      res.status(403).json({
        error: 'Complete Step 2 (Payment & Receipt Upload) before proceeding to Step 3.',
      });
      return;
    }
    if (!cur.google_id) {
      res.status(403).json({
        error: 'Google OAuth 2.0 authentication is required before proceeding.',
      });
      return;
    }
    if (!isYouTubeVerified) {
      res.status(403).json({
        error:
          'YouTube channel verification is incomplete. Click "Verify YouTube Channel with Google" so GEN V can confirm your YouTube Channel ID before proceeding to Step 4.',
      });
      return;
    }

    const cleanUrl = typeof stepPayload.channelUrl === 'string' ? stepPayload.channelUrl.trim() : '';
    const cleanName =
      typeof stepPayload.channelName === 'string' ? stepPayload.channelName.trim() : '';
    const cleanHandle =
      typeof stepPayload.channelHandle === 'string' ? stepPayload.channelHandle.trim() : '';

    if (cleanUrl || cleanName || cleanHandle) {
      await query(
        `UPDATE youtube_channels
         SET channel_url = COALESCE(NULLIF($2, ''), channel_url),
             channel_name = COALESCE(NULLIF($3, ''), channel_name),
             channel_handle = COALESCE(NULLIF($4, ''), channel_handle)
         WHERE user_id = $1`,
        [userId, cleanUrl, cleanName, cleanHandle]
      );
    }

    await query(
      `UPDATE profiles SET onboarding_step = GREATEST(onboarding_step, 4), updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  } else if (stepNum === 4) {
    // Step 4: Starting Baseline — Requires Steps 1, 2 (Payment), and 3 (YouTube Verification) completed!
    if (!isStep1Verified || !hasSubmittedPayment || !isYouTubeVerified) {
      res.status(403).json({
        error:
          'Complete Creator Profile (Step 1), Payment Receipt (Step 2), and YouTube Channel Verification (Step 3) before Step 4.',
      });
      return;
    }

    const { baselineSubscribers = 0, baselineVideosCount = 0 } = stepPayload;
    const cleanSubs = Math.max(0, Math.floor(Number(baselineSubscribers) || 0));
    const cleanVids = Math.max(0, Math.floor(Number(baselineVideosCount) || 0));

    // The 1,000-subscriber goal is a system-defined GEN V programme milestone,
    // NOT user-configurable. Existing YouTube subscribers are stored as the
    // channel baseline but do NOT contribute to GEN V progress.
    await query(
      `INSERT INTO creator_goals (
         user_id, baseline_subscribers, target_subscribers,
         baseline_videos_count, genv_subscribers_acquired,
         monthly_upload_goal, target_date, updated_at
       )
       VALUES ($1, $2, 1000, $3, 0, 4, CURRENT_DATE + INTERVAL '365 days', NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         baseline_subscribers = EXCLUDED.baseline_subscribers,
         baseline_videos_count = EXCLUDED.baseline_videos_count,
         target_subscribers = 1000,
         genv_subscribers_acquired = 0,
         updated_at = NOW()`,
      [userId, cleanSubs, cleanVids]
    );

    // Capture the YouTube channel baseline at Step 4 if it hasn't been captured yet.
    // The baseline is the starting subscriber count for "net growth since joining"
    // and is never overwritten on later refreshes.
    await query(
      `UPDATE youtube_channels
       SET baseline_subscribers = CASE
             WHEN baseline_subscribers = 0 THEN COALESCE(NULLIF(subscribers_count, 0), $2)
             ELSE baseline_subscribers
           END,
           baseline_at = COALESCE(baseline_at, NOW())
       WHERE user_id = $1`,
      [userId, cleanSubs]
    );

    await query(
      `UPDATE profiles SET onboarding_step = GREATEST(onboarding_step, 5), updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  } else if (stepNum === 5) {
    // Step 5: Final Stage — 365-Day Growth Goal
    if (!isStep1Verified) {
      res.status(403).json({
        error: 'Complete Step 1 (Creator Profile & Content Niches) before finishing account setup.',
      });
      return;
    }
    if (!hasSubmittedPayment) {
      res.status(403).json({
        error: 'A submitted payment receipt is required before completing account setup.',
      });
      return;
    }
    if (!isYouTubeVerified) {
      res.status(403).json({
        error:
          'Google OAuth & YouTube channel verification must be completed before finishing account setup.',
      });
      return;
    }
    if (Number(cur.onboarding_step || 1) < 5) {
      res.status(403).json({
        error: 'Please save your Starting Baseline (Step 4) before completing Step 5.',
      });
      return;
    }

    const { postingFrequencyMonthly = 4, targetSubscribers = 1000 } = stepPayload;
    const freq = Math.floor(Number(postingFrequencyMonthly) || 4);
    if (freq < 4) {
      res.status(400).json({ error: 'Minimum upload commitment is 4 videos per month.' });
      return;
    }

    // The 1,000-subscriber goal is a system-defined GEN V programme milestone.
    // Backend enforces it: reject any submitted value that is not exactly 1,000.
    const requestedTarget = Math.floor(Number(targetSubscribers) || 1000);
    if (requestedTarget !== 1000) {
      res.status(400).json({
        error:
          'The 1,000-subscriber goal is a fixed GEN V programme milestone and cannot be changed.',
      });
      return;
    }

    // target_subscribers is hardcoded to the fixed 1,000 milestone (not a parameter) so it
    // can never be altered. Only user_id ($1) and monthly_upload_goal ($2) are bound.
    await query(
      `UPDATE creator_goals
       SET target_subscribers = 1000,
           monthly_upload_goal = $2,
           target_date = CURRENT_DATE + INTERVAL '365 days',
           updated_at = NOW()
       WHERE user_id = $1`,
      [userId, freq]
    );

    await query(
      `UPDATE creator_profiles
       SET posting_frequency_monthly = $2,
           target_completion_date = CURRENT_DATE + INTERVAL '365 days',
           updated_at = NOW()
       WHERE user_id = $1`,
      [userId, freq]
    );

    await query(
      `UPDATE profiles
       SET onboarding_step = 5,
           onboarding_completed = TRUE,
           updated_at = NOW()
       WHERE user_id = $1`,
      [userId]
    );

    // Resolve app origin once (used for the emails below).
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim();
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'joingenv.com')
      .split(',')[0]
      .trim();
    const appOrigin = resolveProductionOrigin(`${proto}://${host}`);

    // Launch-hold: while activities are frozen, no daily assignments are generated.
    const activitiesFrozen = await isActivitiesFrozen();

    // Account-created welcome email — sent to every creator whose account is now set up,
    // stating that activities (daily assignments + 365-day growth) are fully operational by January.
    const welcomeDispatch = await sendAccountWelcomeEmail({
      userId,
      toEmail: cur.email,
      creatorName: cur.full_name || cur.display_name || 'Creator',
      appOrigin,
    });

    if (isApprovedOrWaived) {
      const assignedPodId = await assignCreatorToOptimalPod(userId);
      // Generate daily assignments + weekly reviews ONLY when activities are not frozen.
      let assignmentsGenerated = 0;
      if (!activitiesFrozen) {
        assignmentsGenerated = await generateDailyAssignmentsForMember(userId);
        await ensureWeeklyVideoReviewsForMember(userId);
      }
      await finalizeReferralIfEligible(userId);
      await recalculateLeaderboards();
      await logActivity(userId, 'ONBOARDING_COMPLETED_ACTIVE', {
        assignedPodId,
        assignmentsGenerated,
        activitiesFrozen,
        welcomeEmailStatus: welcomeDispatch.status,
      });
    } else {
      // Payment-verification email: payment submitted, awaiting Founder approval.
      const emailDispatch = await sendWelcomeAwaitingApprovalEmail({
        userId,
        toEmail: cur.email,
        creatorName: cur.full_name || cur.display_name || 'Creator',
        planLabel: activeOrPendingSubmission?.plan_label || null,
        amountNgn: activeOrPendingSubmission?.amount_ngn || null,
        appOrigin,
      });

      await logActivity(userId, 'ONBOARDING_COMPLETED_PENDING_PAYMENT_VERIFICATION', {
        membershipStatus: cur.membership_status,
        welcomeEmailStatus: emailDispatch.status,
      });

      // Leadership alert: new account created + payment proof submitted, awaiting verification
      try {
        await notifyLeaders({
          eventType: 'payment_awaiting_verification',
          eventLabel: 'Payment Awaiting Verification',
          details: `${cur.full_name || cur.display_name || cur.email} (${cur.email}) submitted payment proof for ${activeOrPendingSubmission?.plan_label || 'GEN V'} and is awaiting verification.`,
          appOrigin,
        });
      } catch (leaderErr: any) {
        console.error('[onboarding] leader notification failed:', leaderErr?.message || leaderErr);
      }

      // Hold login access until Founder approves payment!
      res.clearCookie('genv_session', { path: '/' });
      res.json({
        stepCompleted: 5,
        awaitingPaymentApproval: true,
        email: cur.email,
        emailDispatch,
        welcomeEmailDispatch: welcomeDispatch,
        message: `Your payment is awaiting approval. Access to login will be granted as soon as your payment is approved, and you will be notified via the email provided (${cur.email}).`,
      });
      return;
    }
  }

  const freshToken = await issueFreshSessionToken(res, userId);
  const updatedUser = await buildSessionPayload(userId);
  res.json({
    stepCompleted: stepNum,
    awaitingPaymentApproval: false,
    token: freshToken,
    user: updatedUser,
  });
});

// Profile Settings Update
onboardingRouter.put('/profile', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const {
    displayName,
    country,
    city,
    timezone,
    bio,
    whatsappPhone,
    phone,
    altPhone,
    postingFrequencyMonthly,
    countryCode,
    primaryNicheId,
    additionalNicheIds,
  } = req.body || {};

  if (!displayName || String(displayName).trim().length < 2) {
    res.status(400).json({ error: 'Display name must be at least 2 characters.' });
    return;
  }
  if (timezone && !isValidTimezone(String(timezone))) {
    res.status(400).json({ error: 'Invalid timezone selected.' });
    return;
  }

  const primaryRaw = whatsappPhone !== undefined ? whatsappPhone : phone;
  let encryptedWp: string | null | undefined = undefined;
  let wpHash: string | null | undefined = undefined;
  if (primaryRaw !== undefined) {
    const wpCheck = validatePhoneNumber(primaryRaw, {
      required: true,
      fieldLabel: 'WhatsApp Phone Number',
      countryCode: countryCode ? String(countryCode) : undefined,
    });
    if (!wpCheck.valid) {
      res.status(400).json({ error: wpCheck.error });
      return;
    }
    encryptedWp = encryptAtRest(wpCheck.formatted);
    wpHash = hashPhoneForLookup(wpCheck.formatted);
  }

  let encryptedAlt: string | null | undefined = undefined;
  if (altPhone !== undefined) {
    const altCheck = validatePhoneNumber(altPhone, {
      required: false,
      fieldLabel: 'Alternative Phone Number',
      countryCode: countryCode ? String(countryCode) : undefined,
    });
    if (!altCheck.valid) {
      res.status(400).json({ error: altCheck.error });
      return;
    }
    encryptedAlt = altCheck.formatted ? encryptAtRest(altCheck.formatted) : null;
  }

  await query(
    `UPDATE profiles
     SET display_name = $2,
         country = COALESCE($3, country),
         city = COALESCE($4, city),
         timezone = COALESCE($5, timezone),
         bio = COALESCE($6, bio),
         phone_encrypted = COALESCE($7, phone_encrypted),
         phone_hash = COALESCE($8, phone_hash),
         alt_phone_encrypted = CASE WHEN $9::boolean THEN $10 ELSE alt_phone_encrypted END,
         updated_at = NOW()
     WHERE user_id = $1`,
    [
      userId,
      String(displayName).trim(),
      country ? String(country).trim() : null,
      city ? String(city).trim() : null,
      timezone ? String(timezone).trim() : null,
      bio !== undefined ? String(bio).trim() : null,
      encryptedWp ?? null,
      wpHash ?? null,
      altPhone !== undefined,
      encryptedAlt ?? null,
    ]
  );

  if (postingFrequencyMonthly !== undefined) {
    const freq = Math.max(4, Math.floor(Number(postingFrequencyMonthly) || 4));
    await query(
      `UPDATE creator_profiles SET posting_frequency_monthly = $2, updated_at = NOW() WHERE user_id = $1`,
      [userId, freq]
    );
  }

  // §4 Edit Profile: allow changing the primary niche and managing additional niches.
  if (primaryNicheId !== undefined || additionalNicheIds !== undefined) {
    const newPrimary =
      primaryNicheId !== undefined && primaryNicheId !== null && Number(primaryNicheId) > 0
        ? Number(primaryNicheId)
        : null;
    if (primaryNicheId !== undefined && !newPrimary) {
      res.status(400).json({ error: 'A valid primary content niche is required.' });
      return;
    }
    let newAdditional: number[] = [];
    if (additionalNicheIds !== undefined) {
      if (!Array.isArray(additionalNicheIds)) {
        res.status(400).json({ error: 'Additional niches must be a list of niche IDs.' });
        return;
      }
      newAdditional = Array.from(
        new Set(
          additionalNicheIds
            .map((x: any) => Number(x))
            .filter((x) => x > 0 && x !== newPrimary)
        )
      );
      if (newAdditional.length > 4) {
        res.status(400).json({ error: 'You may select a maximum of 4 additional content niches.' });
        return;
      }
    }
    if (newPrimary !== null) {
      await query(
        `UPDATE creator_profiles SET primary_niche_id = $2, updated_at = NOW() WHERE user_id = $1`,
        [userId, newPrimary]
      );
    }
    // Rebuild additional niches only when both fields are provided (full sync from Edit Profile).
    if (primaryNicheId !== undefined && additionalNicheIds !== undefined) {
      await query(`DELETE FROM creator_niches WHERE user_id = $1`, [userId]);
      for (const nicheId of newAdditional) {
        await query(
          `INSERT INTO creator_niches (user_id, niche_id, is_primary)
           VALUES ($1, $2, FALSE)
           ON CONFLICT DO NOTHING`,
          [userId, nicheId]
        );
      }
    }
  }

  const freshToken = await issueFreshSessionToken(res, userId);
  const updatedUser = await buildSessionPayload(userId);
  res.json({
    token: freshToken,
    user: updatedUser,
    message: 'Profile settings saved.',
  });
});

onboardingRouter.get('/profile/account-details', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const pRes = await query<{
    phone_encrypted: string | null;
    alt_phone_encrypted: string | null;
    referred_by_phone: string | null;
    ndpa_consent: boolean;
    ndpa_consent_at: string | null;
  }>(
    `SELECT phone_encrypted, alt_phone_encrypted, referred_by_phone, ndpa_consent, ndpa_consent_at
     FROM profiles
     WHERE user_id = $1`,
    [userId]
  );
  const row = pRes.rows[0];
  res.json({
    whatsappPhone: decryptAtRest(row?.phone_encrypted) || '',
    altPhone: decryptAtRest(row?.alt_phone_encrypted) || '',
    referredByPhone: row?.referred_by_phone || '',
    ndpaConsent: Boolean(row?.ndpa_consent),
    ndpaConsentAt: row?.ndpa_consent_at || null,
  });
});

onboardingRouter.get('/profile/privacy-export', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const [profile, payments, videos, referrals] = await Promise.all([
    buildSessionPayload(userId),
    query(
      `SELECT id, plan_code, plan_label, amount_ngn, currency, verification_status, rejection_reason, submitted_at, reviewed_at
       FROM payment_submissions WHERE user_id = $1 ORDER BY submitted_at DESC`,
      [userId]
    ),
    query(`SELECT * FROM video_logs WHERE user_id = $1 ORDER BY published_at DESC`, [userId]),
    query(`SELECT * FROM referrals WHERE referrer_user_id = $1`, [userId]),
  ]);

  res.json({
    exportedAt: new Date().toISOString(),
    compliance: 'Nigeria Data Protection Act (NDPA)',
    profile,
    paymentSubmissions: payments.rows,
    videoLogs: videos.rows,
    referrals: referrals.rows,
  });
});

onboardingRouter.delete('/profile/account', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  // Retain payment/financial records for the 6-year legal/accounting retention
  // window, with personal identifiers minimized. Must run BEFORE the delete
  // cascade removes the source rows from payment_submissions / subscription_payments.
  try {
    await archiveFinancialRecords(userId);
  } catch (e) {
    console.error('[Account Deletion] Financial record archival failed:', e);
  }
  await query(`DELETE FROM users WHERE id = $1`, [userId]);
  res.clearCookie('genv_session', { path: '/' });
  res.json({
    message:
      'Your GEN V account and personal data have been permanently deleted. Payment and financial records have been retained for legal and accounting purposes in line with our retention policy.',
  });
});

// --- Founder-only account-type correction (§4.6) ---
// Corrects a user incorrectly tagged as a primary account via Add Account.
// Must be called by a Founder after ownership verification. Does NOT
// auto-merge or delete any accounts.
onboardingRouter.post('/profile/correct-account-type', requireAuth, async (req, res) => {
  const actorId = req.user!.id;
  const { targetUserId, newPrimaryUserId } = req.body || {};

  if (!targetUserId || !newPrimaryUserId) {
    res.status(400).json({ error: 'Both target user and new primary user are required.' });
    return;
  }

  // Only Founders can perform this correction.
  const actorRoles = req.user!.roles || [];
  if (!actorRoles.includes('founder')) {
    res.status(403).json({ error: 'Only Founders can correct account types.' });
    return;
  }

  // Verify the new primary user exists and is actually a primary account (or becomes one).
  const newPrimaryRes = await query<{ id: string; primary_account_id: string | null }>(
    `SELECT id, primary_account_id FROM users WHERE id = $1`,
    [String(newPrimaryUserId)]
  );
  if (newPrimaryRes.rows.length === 0) {
    res.status(404).json({ error: 'Target primary account not found.' });
    return;
  }

  const newPrimary = newPrimaryRes.rows[0];
  // The new primary must itself be a primary (no parent) — it becomes the root.
  const newPrimaryRoot = newPrimary.primary_account_id || newPrimary.id;

  // Verify the target user exists.
  const targetRes = await query<{ id: string; primary_account_id: string | null }>(
    `SELECT id, primary_account_id FROM users WHERE id = $1`,
    [String(targetUserId)]
  );
  if (targetRes.rows.length === 0) {
    res.status(404).json({ error: 'Target user not found.' });
    return;
  }

  // Do not allow correction if the target is already correctly a secondary of the new primary.
  const target = targetRes.rows[0];
  const targetRoot = target.primary_account_id || target.id;
  if (targetRoot === newPrimaryRoot) {
    res.status(400).json({ error: 'Target user is already correctly linked to this primary account.' });
    return;
  }

  // Perform the correction: set the target's primary_account_id to the new primary root.
  // If the new primary has no parent, it stays as-is. If the new primary is itself a
  // secondary, we use its root as the actual primary.
  await query(
    `UPDATE users
     SET primary_account_id = $2, updated_at = NOW()
     WHERE id = $1`,
    [String(targetUserId), newPrimaryRoot]
  );

  // Recalculate account_sequence if the target is now under the new primary.
  await query(
    `UPDATE users
     SET account_sequence = (
       SELECT COUNT(*)::int FROM users WHERE primary_account_id = $2
     )
     WHERE id = $1 AND primary_account_id = $2`,
    [String(targetUserId), newPrimaryRoot]
  );

  await logActivity(actorId, 'ACCOUNT_TYPE_CORRECTED', {
    target_user_id: String(targetUserId),
    new_primary_user_id: String(newPrimaryUserId),
  });

  res.json({
    message: 'Account type corrected. The target user is now properly linked as a secondary account.',
  });
});
