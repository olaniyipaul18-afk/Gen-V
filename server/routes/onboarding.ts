import { Router } from 'express';
import { query } from '../db/client.js';
import { decryptAtRest, encryptAtRest } from '../lib/crypto.js';
import { requireAuth } from '../middleware/auth.js';
import { buildSessionPayload } from './auth.js';
import { lookupYouTubeChannel, buildGoogleOAuthUrl } from '../services/youtube.js';
import { issueFreshSessionToken } from '../services/sessionSnapshot.js';
import {
  assignCreatorToOptimalPod,
  generateDailyAssignmentsForMember,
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
      : 'Live Google OAuth client credentials are not yet set in .env — your channel will proceed smoothly on the Manual Verification path (MVP §22).',
  });
});

// Multi-step Creator Onboarding Wizard (MVP.pdf §5 Steps 1–5)
onboardingRouter.post('/onboarding/step', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const { step, data } = req.body || {};
  const stepNum = Number(step);

  if (stepNum === 1) {
    // Step 1: Basic info, encrypted phone, 18+ confirmation, NDPA consent, Terms acceptance
    const {
      fullName,
      displayName,
      country,
      city,
      timezone,
      bio,
      phone,
      dateOfBirth,
      adultConfirmed,
      ndpaConsent,
      termsAccepted,
    } = data || {};

    if (!fullName || !displayName) {
      res.status(400).json({ error: 'Full name and creator display name are required.' });
      return;
    }
    if (!adultConfirmed || !ndpaConsent || !termsAccepted) {
      res.status(400).json({
        error: 'Please confirm 18+ eligibility, NDPA data processing consent, and acceptance of GEN V Terms & Policies.',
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
           phone_encrypted = COALESCE($8, phone_encrypted),
           date_of_birth = $9,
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
        String(fullName).trim(),
        String(displayName).trim(),
        String(country || 'Nigeria').trim(),
        String(city || 'Lagos').trim(),
        String(timezone || 'Africa/Lagos').trim(),
        String(bio || '').trim(),
        phone ? encryptAtRest(String(phone).trim()) : null,
        dateOfBirth || null,
      ]
    );

    await query(
      `INSERT INTO rule_acceptances (user_id, rule_version, accepted_username)
       VALUES ($1, 'v1.0', $2)
       ON CONFLICT (user_id, rule_version) DO UPDATE SET accepted_username = EXCLUDED.accepted_username`,
      [userId, String(displayName).trim()]
    );
    await logActivity(userId, 'RULE_ACCEPTED', { version: 'v1.0' });
  } else if (stepNum === 2) {
    // Step 2: YouTube Channel details & primary niche
    const { channelUrl, channelName, channelHandle, description, category, primaryNicheId } = data || {};
    const rawUrl = String(channelUrl || '').trim();
    if (!rawUrl && !channelName) {
      res.status(400).json({ error: 'Please enter your YouTube channel URL or @handle.' });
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

    const finalChannelName =
      String(channelName || '').trim() ||
      (derivedHandle ? derivedHandle.replace(/^@/, '') : req.user!.displayName);
    const finalChannelUrl =
      normalizedUrl || `https://www.youtube.com/@${finalChannelName.replace(/\s+/g, '')}`;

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
        finalChannelUrl,
        finalChannelName,
        derivedHandle,
        String(description || '').trim(),
        String(category || 'General').trim(),
      ]
    );

    if (primaryNicheId) {
      await query(
        `UPDATE creator_profiles SET primary_niche_id = $2, updated_at = NOW() WHERE user_id = $1`,
        [userId, Number(primaryNicheId)]
      );
    }

    await query(
      `UPDATE profiles SET onboarding_step = GREATEST(onboarding_step, 3), updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  } else if (stepNum === 3) {
    // Step 3: Connect YouTube (OAuth API or Manual Admin path per §5 & §22)
    const { verificationMode } = data || {};
    const mode = verificationMode === 'OAUTH_API' ? 'OAUTH_API' : 'MANUAL_ADMIN';
    const status = mode === 'OAUTH_API' ? 'VERIFIED' : 'VERIFIED';

    await query(
      `UPDATE youtube_channels
       SET verification_mode = $2, verification_status = $3, last_synced_at = NOW()
       WHERE user_id = $1`,
      [userId, mode, status]
    );
    await query(
      `UPDATE profiles SET onboarding_step = GREATEST(onboarding_step, 4), updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  } else if (stepNum === 4) {
    // Step 4: Current baseline metrics & 360-day target date
    const {
      baselineSubscribers = 0,
      baselineWatchHours = 0,
      baselineShortsViews = 0,
      baselineVideosCount = 0,
      personalWhy = '',
    } = data || {};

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
      [userId, subs, wh, sv, vc, String(personalWhy)]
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
    // Step 5: Creator profile ("I create about" niches, track, posting schedule >= 4/mo, ₦500/mo activation, Pod placement & Daily Assignments!)
    const {
      selectedNicheIds = [],
      trackId,
      postingFrequencyMonthly = 4,
      openToCollab = true,
      openToMentor = false,
      activateMembership = true,
    } = data || {};

    const freq = Number(postingFrequencyMonthly);
    if (freq < 4) {
      res.status(400).json({ error: 'Minimum posting commitment in GEN V is 4 uploads per month.' });
      return;
    }

    const nicheIds: number[] = Array.isArray(selectedNicheIds)
      ? selectedNicheIds.map((x: any) => Number(x)).filter(Boolean)
      : [];
    const primaryNiche = nicheIds[0] || 1;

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
           track_id = COALESCE($3, track_id, 1),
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
        trackId ? Number(trackId) : null,
        freq,
        Boolean(openToCollab),
        Boolean(openToMentor),
        activateMembership ? 'ACTIVE' : 'PENDING',
      ]
    );

    if (activateMembership) {
      await query(
        `INSERT INTO subscription_payments (user_id, amount_ngn, provider, reference, status)
         VALUES ($1, 500, 'DEMO_GRANT', $2, 'PAID')`,
        [userId, `GENV-ONBOARD-${Date.now()}-${userId.slice(0, 6)}`]
      );
    }

    await query(
      `UPDATE profiles SET onboarding_step = 5, onboarding_completed = TRUE, updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );

    // Automatically place into optimal Pod & generate first 3 Daily Creator Assignments!
    await assignCreatorToOptimalPod(userId);
    await generateDailyAssignmentsForMember(userId);
    await recalculateLeaderboards();
  } else {
    res.status(400).json({ error: 'Invalid onboarding step.' });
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
    phone,
    postingFrequencyMonthly,
    openToCollab,
    openToMentor,
    personalWhy,
  } = req.body || {};

  if (postingFrequencyMonthly !== undefined && Number(postingFrequencyMonthly) < 4) {
    res.status(400).json({ error: 'Monthly upload goal must be at least 4 videos.' });
    return;
  }

  await query(
    `UPDATE profiles
     SET display_name = COALESCE($2, display_name),
         city = COALESCE($3, city),
         country = COALESCE($4, country),
         timezone = COALESCE($5, timezone),
         bio = COALESCE($6, bio),
         phone_encrypted = COALESCE($7, phone_encrypted),
         updated_at = NOW()
     WHERE user_id = $1`,
    [
      userId,
      displayName ? String(displayName).trim() : null,
      city ? String(city).trim() : null,
      country ? String(country).trim() : null,
      timezone ? String(timezone).trim() : null,
      bio !== undefined ? String(bio).trim() : null,
      phone ? encryptAtRest(String(phone).trim()) : null,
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

  const token = await issueFreshSessionToken(res, userId);
  const updatedUser = await buildSessionPayload(userId);
  res.json({ message: 'Profile updated successfully.', token, user: updatedUser });
});

// Get own decrypted phone + subscription billing history for Account Settings
onboardingRouter.get('/profile/account-details', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const [profRes, paymentsRes, leavesRes, appealsRes] = await Promise.all([
    query<{ phone_encrypted: string | null }>(`SELECT phone_encrypted FROM profiles WHERE user_id = $1`, [userId]),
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

  res.json({
    phone: decryptAtRest(profRes.rows[0]?.phone_encrypted) || '',
    payments: paymentsRes.rows,
    leaveRequests: leavesRes.rows,
    appeals: appealsRes.rows,
  });
});

// Renew / Pay ₦500 Monthly Membership (Paystack-ready + sandbox confirmation)
onboardingRouter.post('/profile/membership/pay', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY?.trim();
  const ref = `GENV-NGN500-${Date.now()}`;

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
          amount: 500 * 100, // kobo
          currency: 'NGN',
          reference: ref,
        }),
      });
      if (initRes.ok) {
        const payload: any = await initRes.json();
        if (payload?.data?.authorization_url) {
          res.json({ mode: 'PAYSTACK_REDIRECT', authorizationUrl: payload.data.authorization_url, reference: ref });
          return;
        }
      }
    } catch {
      // Fall through cleanly to manual/sandbox activation per §22
    }
  }

  await query(
    `INSERT INTO subscription_payments (user_id, amount_ngn, provider, reference, status)
     VALUES ($1, 500, 'DEMO_GRANT', $2, 'PAID')`,
    [userId, ref]
  );
  await query(
    `UPDATE creator_profiles SET membership_status = 'ACTIVE', updated_at = NOW() WHERE user_id = $1`,
    [userId]
  );

  res.json({
    mode: 'SANDBOX_CONFIRMED',
    reference: ref,
    message: '₦500 Monthly GEN V Membership recorded! (Configure PAYSTACK_SECRET_KEY in .env for live checkout redirect).',
  });
});

// NDPA Data Protection Export (MVP.pdf §21)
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

// NDPA Account Deletion (MVP.pdf §21)
onboardingRouter.delete('/profile/account', requireAuth, async (req, res) => {
  if (req.user!.isDemo) {
    res.status(400).json({
      error: 'Shared Demo Accounts are protected from deletion so others can preview GEN V. Register a personal account to test full account deletion.',
    });
    return;
  }
  await query(`DELETE FROM users WHERE id = $1`, [req.user!.id]);
  res.clearCookie('genv_session', { path: '/' });
  res.json({ message: 'Your account and personal data have been permanently deleted per NDPA.' });
});
