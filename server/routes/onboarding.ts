import { Router } from 'express';
import { query } from '../db/client.js';
import { decryptAtRest, encryptAtRest } from '../lib/crypto.js';
import { isValidTimezone, validatePhoneNumber } from '../lib/validation.js';
import { requireAuth } from '../middleware/auth.js';
import { buildSessionPayload } from './auth.js';
import { lookupYouTubeChannel, buildGoogleOAuthUrl } from '../services/youtube.js';
import { issueFreshSessionToken } from '../services/sessionSnapshot.js';
import {
  assignCreatorToOptimalPod,
  generateDailyAssignmentsForMember,
  getSystemConfig,
  logActivity,
  recalculateLeaderboards,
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
  const url = buildGoogleOAuthUrl(req.user!.id);
  res.json({
    configured: Boolean(url),
    authUrl: url,
    fallbackNote: url
      ? undefined
      : 'Google OAuth client credentials are not configured yet — your channel will proceed smoothly on the standard verification path.',
  });
});

// Multi-step Creator Registration & Onboarding Wizard (Steps 1–5)
onboardingRouter.post('/onboarding/step', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const { step, data } = req.body || {};
  const stepNum = Number(step);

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
      dateOfBirth,
      adultConfirmed,
      ndpaConsent,
      termsAccepted,
    } = data || {};

    const cleanFullName = typeof fullName === 'string' ? fullName.trim() : '';
    const cleanDisplayName = typeof displayName === 'string' ? displayName.trim() : '';
    const cleanCountry = typeof country === 'string' ? country.trim() : '';
    const cleanCity = typeof city === 'string' ? city.trim() : '';
    const cleanTimezone = typeof timezone === 'string' ? timezone.trim() : '';
    const cleanChannelAbout = typeof bio === 'string' ? bio.trim() : '';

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
    const whatsappCheck = validatePhoneNumber(primaryPhoneRaw, {
      required: true,
      fieldLabel: 'WhatsApp Phone Number',
    });
    if (!whatsappCheck.valid) {
      res.status(400).json({ error: whatsappCheck.error });
      return;
    }

    const altPhoneCheck = validatePhoneNumber(altPhone, {
      required: false,
      fieldLabel: 'Alternative Phone Number',
    });
    if (!altPhoneCheck.valid) {
      res.status(400).json({ error: altPhoneCheck.error });
      return;
    }

    if (!cleanChannelAbout || cleanChannelAbout.length < 10) {
      res.status(400).json({
        error: 'Please tell us about your channel (at least 10 characters).',
      });
      return;
    }

    if (!adultConfirmed || !ndpaConsent || !termsAccepted) {
      res.status(400).json({
        error: 'Please confirm 18+ eligibility, NDPA consent, and acceptance of the Community Terms.',
      });
      return;
    }

    await query(
      `UPDATE profiles
       SET full_name = $2,
           display_name = $3,
           country = $4,
           city = $5,
           timezone = $6,
           bio = $7,
           phone_encrypted = $8,
           alt_phone_encrypted = $9,
           date_of_birth = $10,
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
        cleanChannelAbout,
        encryptAtRest(whatsappCheck.formatted),
        altPhoneCheck.formatted ? encryptAtRest(altPhoneCheck.formatted) : null,
        dateOfBirth || null,
      ]
    );

    await query(
      `INSERT INTO rule_acceptances (user_id, rule_version, accepted_username)
       VALUES ($1, 'v1.0', $2)
       ON CONFLICT (user_id, rule_version) DO UPDATE SET accepted_username = EXCLUDED.accepted_username`,
      [userId, cleanDisplayName]
    );
    await logActivity(userId, 'ONBOARDING_STEP_1_COMPLETED', { timezone: cleanTimezone, country: cleanCountry });
  } else if (stepNum === 2) {
    const { channelUrl, channelName, channelHandle, description, category, primaryNicheId } = data || {};
    const rawUrl = typeof channelUrl === 'string' ? channelUrl.trim() : '';
    const cleanChannelName = typeof channelName === 'string' ? channelName.trim() : '';

    if (!rawUrl) {
      res.status(400).json({ error: 'YouTube channel URL or @handle is required.' });
      return;
    }
    if (!cleanChannelName || cleanChannelName.length < 2) {
      res.status(400).json({ error: 'Channel name is required.' });
      return;
    }
    if (!primaryNicheId || Number(primaryNicheId) <= 0) {
      res.status(400).json({ error: 'Please select a primary niche for your channel.' });
      return;
    }

    let normalizedUrl = rawUrl;
    let derivedHandle = String(channelHandle || '').trim();
    if (normalizedUrl && !normalizedUrl.startsWith('http')) {
      const cleanHandle = normalizedUrl.startsWith('@') ? normalizedUrl : `@${normalizedUrl.replace(/\s+/g, '')}`;
      normalizedUrl = `https://www.youtube.com/${cleanHandle}`;
      if (!derivedHandle) derivedHandle = cleanHandle;
    }
    if (!derivedHandle && normalizedUrl.includes('/@')) {
      derivedHandle = `@${normalizedUrl.split('/@')[1].split(/[/?#]/)[0]}`;
    }

    // Use provided description or Step 1 channel description fallback
    let cleanDesc = typeof description === 'string' ? description.trim() : '';
    if (!cleanDesc) {
      const profRes = await query<{ bio: string | null }>(`SELECT bio FROM profiles WHERE user_id = $1`, [userId]);
      cleanDesc = String(profRes.rows[0]?.bio || '').trim();
    }
    if (!cleanDesc) {
      res.status(400).json({ error: 'Channel description is required.' });
      return;
    }

    await query(
      `INSERT INTO youtube_channels (user_id, channel_url, channel_name, channel_handle, description, category, verification_mode, verification_status)
       VALUES ($1, $2, $3, $4, $5, $6, 'MANUAL_ADMIN', 'PENDING')
       ON CONFLICT (user_id) DO UPDATE SET
         channel_url = EXCLUDED.channel_url,
         channel_name = EXCLUDED.channel_name,
         channel_handle = EXCLUDED.channel_handle,
         description = EXCLUDED.description,
         category = EXCLUDED.category`,
      [
        userId,
        normalizedUrl,
        cleanChannelName,
        derivedHandle,
        cleanDesc,
        String(category || 'General').trim(),
      ]
    );

    await query(
      `UPDATE creator_profiles SET primary_niche_id = $2, updated_at = NOW() WHERE user_id = $1`,
      [userId, Number(primaryNicheId)]
    );

    await query(
      `UPDATE profiles SET onboarding_step = GREATEST(onboarding_step, 3), updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  } else if (stepNum === 3) {
    const { verificationMode } = data || {};
    if (!verificationMode || !['OAUTH_API', 'MANUAL_ADMIN'].includes(String(verificationMode))) {
      res.status(400).json({ error: 'Please select a channel verification option.' });
      return;
    }
    const mode = verificationMode === 'OAUTH_API' ? 'OAUTH_API' : 'MANUAL_ADMIN';

    await query(
      `UPDATE youtube_channels
       SET verification_mode = $2, verification_status = 'VERIFIED', last_synced_at = NOW()
       WHERE user_id = $1`,
      [userId, mode]
    );
    await query(
      `UPDATE profiles SET onboarding_step = GREATEST(onboarding_step, 4), updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  } else if (stepNum === 4) {
    const {
      baselineSubscribers,
      baselineWatchHours,
      baselineShortsViews,
      baselineVideosCount,
      personalWhy,
    } = data || {};

    if (
      baselineSubscribers === undefined ||
      baselineSubscribers === '' ||
      baselineWatchHours === undefined ||
      baselineWatchHours === '' ||
      baselineShortsViews === undefined ||
      baselineShortsViews === '' ||
      baselineVideosCount === undefined ||
      baselineVideosCount === ''
    ) {
      res.status(400).json({ error: 'All channel baseline metrics are required (enter 0 if starting fresh).' });
      return;
    }

    const cleanWhy = typeof personalWhy === 'string' ? personalWhy.trim() : '';
    if (!cleanWhy || cleanWhy.length < 5) {
      res.status(400).json({ error: 'Please enter your growth goal motivation.' });
      return;
    }

    const subs = Math.max(0, Number(baselineSubscribers) || 0);
    const wh = Math.max(0, Number(baselineWatchHours) || 0);
    const sv = Math.max(0, Number(baselineShortsViews) || 0);
    const vc = Math.max(0, Number(baselineVideosCount) || 0);

    await query(
      `UPDATE creator_goals
       SET baseline_subscribers = $2,
           target_subscribers = GREATEST(1000, $2 + 1000),
           baseline_watch_hours = $3,
           baseline_shorts_views = $4,
           baseline_videos_count = $5,
           target_date = CURRENT_DATE + INTERVAL '360 days',
           personal_why = $6,
           updated_at = NOW()
       WHERE user_id = $1`,
      [userId, subs, wh, sv, vc, cleanWhy]
    );

    await query(
      `UPDATE youtube_channels
       SET subscribers_count = $2, watch_hours = $3, shorts_views = $4, videos_count = $5
       WHERE user_id = $1`,
      [userId, subs, wh, sv, vc]
    );

    await query(
      `UPDATE analytics
       SET current_subscribers = $2, watch_hours_total = $3, shorts_views_total = $4, videos_published_total = $5
       WHERE user_id = $1`,
      [userId, subs, wh, sv, vc]
    );

    await syncMilestonesAndRank(userId, subs);
    await query(
      `UPDATE profiles SET onboarding_step = GREATEST(onboarding_step, 5), updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  } else if (stepNum === 5) {
    const {
      selectedNicheIds = [],
      trackId,
      postingFrequencyMonthly,
      openToCollab = true,
      openToMentor = false,
      activateMembership = true,
    } = data || {};

    const nicheIds: number[] = Array.isArray(selectedNicheIds)
      ? selectedNicheIds.map((x: any) => Number(x)).filter(Boolean)
      : [];
    if (nicheIds.length === 0) {
      res.status(400).json({ error: 'Please select at least one content niche.' });
      return;
    }

    if (!trackId || Number(trackId) <= 0) {
      res.status(400).json({ error: 'Please select your creator track.' });
      return;
    }

    const freq = Number(postingFrequencyMonthly);
    if (!Number.isFinite(freq) || freq < 4) {
      res.status(400).json({ error: 'Minimum upload commitment is 4 videos per month.' });
      return;
    }

    const cfg = await getSystemConfig();
    const feeNgn = cfg.monthlyFeeNgn || 1000;
    const primaryNiche = nicheIds[0];

    await query(`DELETE FROM creator_niches WHERE user_id = $1`, [userId]);
    for (let idx = 0; idx < nicheIds.length; idx++) {
      await query(
        `INSERT INTO creator_niches (user_id, niche_id, is_primary) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [userId, nicheIds[idx], idx === 0]
      );
    }

    await query(
      `UPDATE creator_profiles
       SET primary_niche_id = $2,
           track_id = $3,
           posting_frequency_monthly = $4,
           open_to_collab = $5,
           open_to_mentor = $6,
           membership_status = $7,
           membership_approved_at = NOW(),
           target_completion_date = CURRENT_DATE + INTERVAL '360 days',
           updated_at = NOW()
       WHERE user_id = $1`,
      [
        userId,
        primaryNiche,
        Number(trackId),
        freq,
        Boolean(openToCollab),
        Boolean(openToMentor),
        activateMembership ? 'ACTIVE' : 'PENDING',
      ]
    );

    if (activateMembership) {
      await query(
        `INSERT INTO subscription_payments (user_id, amount_ngn, provider, reference, status)
         VALUES ($1, $2, 'DEMO_GRANT', $3, 'PAID')`,
        [userId, feeNgn, `GENV-ONBOARD-${Date.now()}-${userId.slice(0, 6)}`]
      );
    }

    await query(
      `UPDATE profiles SET onboarding_step = 5, onboarding_completed = TRUE, updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );

    const assignedPodId = await assignCreatorToOptimalPod(userId);
    const assignmentsGenerated = await generateDailyAssignmentsForMember(userId);
    await recalculateLeaderboards();
    await logActivity(userId, 'ONBOARDING_COMPLETED', {
      podId: assignedPodId,
      assignmentsGenerated,
      monthlyFeeNgn: feeNgn,
    });
  } else {
    res.status(400).json({ error: 'Invalid registration step.' });
    return;
  }

  const token = await issueFreshSessionToken(res, userId);
  const updatedUser = await buildSessionPayload(userId);
  res.json({ token, user: updatedUser });
});

// Profile & Account Settings update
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
    openToCollab,
    openToMentor,
    personalWhy,
  } = req.body || {};

  if (postingFrequencyMonthly !== undefined && Number(postingFrequencyMonthly) < 4) {
    res.status(400).json({ error: 'Monthly upload goal must be at least 4 videos.' });
    return;
  }

  if (timezone !== undefined && !isValidTimezone(timezone)) {
    res.status(400).json({ error: 'Please select a valid timezone.' });
    return;
  }

  const primaryPhoneInput = whatsappPhone !== undefined ? whatsappPhone : phone;
  let encryptedPrimaryPhone: string | null = null;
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
         alt_phone_encrypted = CASE WHEN $8 THEN $9 ELSE alt_phone_encrypted END,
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
      updateAltPhone,
      encryptedAltPhone,
    ]
  );

  await query(
    `UPDATE creator_profiles
     SET posting_frequency_monthly = COALESCE($2, posting_frequency_monthly),
         open_to_collab = COALESCE($3, open_to_collab),
         open_to_mentor = COALESCE($4, open_to_mentor),
         updated_at = NOW()
     WHERE user_id = $1`,
    [
      userId,
      postingFrequencyMonthly ? Number(postingFrequencyMonthly) : null,
      openToCollab !== undefined ? Boolean(openToCollab) : null,
      openToMentor !== undefined ? Boolean(openToMentor) : null,
    ]
  );

  if (personalWhy !== undefined) {
    await query(`UPDATE creator_goals SET personal_why = $2, updated_at = NOW() WHERE user_id = $1`, [
      userId,
      String(personalWhy),
    ]);
  }

  await logActivity(userId, 'PROFILE_UPDATED', {});
  const token = await issueFreshSessionToken(res, userId);
  const updatedUser = await buildSessionPayload(userId);
  res.json({ message: 'Profile updated.', token, user: updatedUser });
});

// Get own decrypted phone numbers + subscription billing history for Account Settings
onboardingRouter.get('/profile/account-details', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const cfg = await getSystemConfig();
  const [profRes, paymentsRes, leavesRes, appealsRes] = await Promise.all([
    query<{ phone_encrypted: string | null; alt_phone_encrypted: string | null }>(
      `SELECT phone_encrypted, alt_phone_encrypted FROM profiles WHERE user_id = $1`,
      [userId]
    ),
    query<any>(
      `SELECT id, amount_ngn, currency, provider, reference, billing_period_start, billing_period_end, status, created_at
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
  ]);

  const whatsappPhone = decryptAtRest(profRes.rows[0]?.phone_encrypted) || '';
  const altPhone = decryptAtRest(profRes.rows[0]?.alt_phone_encrypted) || '';

  res.json({
    monthlyFeeNgn: cfg.monthlyFeeNgn || 1000,
    phone: whatsappPhone,
    whatsappPhone,
    altPhone,
    payments: paymentsRes.rows,
    leaveRequests: leavesRes.rows,
    appeals: appealsRes.rows,
  });
});

// Renew / Pay ₦1,000 Monthly Membership
onboardingRouter.post('/profile/membership/pay', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const cfg = await getSystemConfig();
  const feeNgn = cfg.monthlyFeeNgn || 1000;
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY?.trim();
  const ref = `GENV-NGN${feeNgn}-${Date.now()}`;

  if (paystackSecret) {
    try {
      const initRes = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${paystackSecret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: req.user!.email,
          amount: feeNgn * 100, // kobo
          currency: 'NGN',
          reference: ref,
        }),
      });
      if (initRes.ok) {
        const payload: any = await initRes.json();
        if (payload?.data?.authorization_url) {
          res.json({
            mode: 'PAYSTACK_REDIRECT',
            authorizationUrl: payload.data.authorization_url,
            reference: ref,
            amountNgn: feeNgn,
          });
          return;
        }
      }
    } catch {
      // Fall through cleanly to sandbox confirmation
    }
  }

  await query(
    `INSERT INTO subscription_payments (user_id, amount_ngn, provider, reference, status)
     VALUES ($1, $2, 'DEMO_GRANT', $3, 'PAID')`,
    [userId, feeNgn, ref]
  );
  await query(
    `UPDATE creator_profiles SET membership_status = 'ACTIVE', updated_at = NOW() WHERE user_id = $1`,
    [userId]
  );
  await logActivity(userId, 'SUBSCRIPTION_PAYMENT_RECORDED', { amountNgn: feeNgn, reference: ref });

  res.json({
    mode: 'SANDBOX_CONFIRMED',
    reference: ref,
    amountNgn: feeNgn,
    message: `₦${feeNgn.toLocaleString()} monthly GEN V membership recorded.`,
  });
});

// NDPA Data Protection Export
onboardingRouter.get('/profile/privacy-export', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const [profile, creatorProfile, channel, ledger, assignments, rules] = await Promise.all([
    query(`SELECT full_name, display_name, country, city, timezone, bio, ndpa_consent_at, terms_accepted_at FROM profiles WHERE user_id = $1`, [userId]),
    query(`SELECT * FROM creator_profiles WHERE user_id = $1`, [userId]),
    query(`SELECT channel_url, channel_name, channel_handle, subscribers_count, watch_hours, videos_count FROM youtube_channels WHERE user_id = $1`, [userId]),
    query(`SELECT delta, balance_after, entry_type, description, created_at FROM reciprocity_ledger WHERE user_id = $1 ORDER BY created_at DESC`, [userId]),
    query(`SELECT cycle_date, match_reason, status, completed_at FROM assignments WHERE subscriber_user_id = $1 ORDER BY cycle_date DESC`, [userId]),
    query(`SELECT rule_version, accepted_username, accepted_at FROM rule_acceptances WHERE user_id = $1`, [userId]),
  ]);

  await logActivity(userId, 'PRIVACY_EXPORT', { framework: 'NDPA' });
  res.json({
    exportedAt: new Date().toISOString(),
    complianceFramework: 'Nigeria Data Protection Act (NDPA)',
    accountEmail: req.user!.email,
    profile: profile.rows[0],
    creatorProfile: creatorProfile.rows[0],
    youtubeChannel: channel.rows[0],
    ruleAcceptances: rules.rows,
    reciprocityLedger: ledger.rows,
    outboundAssignments: assignments.rows,
  });
});

// NDPA Account Deletion
onboardingRouter.delete('/profile/account', requireAuth, async (req, res) => {
  if (req.user!.isDemo) {
    res.status(400).json({
      error: 'Shared demo accounts are protected from deletion. Create a personal account to test account deletion.',
    });
    return;
  }
  await query(`DELETE FROM users WHERE id = $1`, [req.user!.id]);
  res.clearCookie('genv_session', { path: '/' });
  res.json({ message: 'Your account and personal data have been permanently deleted.' });
});
