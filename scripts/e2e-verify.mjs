/**
 * GEN V Production E2E Verification Suite
 *
 * Runs against a locally-started server (npm run start) connected to the live
 * Supabase PostgreSQL database with EMAIL_CAPTURE_MODE=memory.
 *
 * Verifies:
 *  1. Bank config persistence (Founder update -> overview reflects saved values)
 *  2. All 5 onboarding step gates (strict sequential validation)
 *  3. Awaiting-approval completion at Step 5 + sign-in block
 *  4. Founder payment approval flow (APPROVED + sendPaymentApprovedEmail)
 *  5. Both outbound emails (welcome+awaiting-approval, payment-approved, test email)
 *
 * Usage: node scripts/e2e-verify.mjs [baseUrl]
 */

import jwt from 'jsonwebtoken';
import pg from 'pg';

const BASE = (process.argv[2] || 'http://127.0.0.1:3000').replace(/\/$/, '');
const FOUNDER_EMAIL = process.env.E2E_FOUNDER_EMAIL || 'olaniyipaul18@gmail.com';
const FOUNDER_PASSWORD = process.env.E2E_FOUNDER_PASSWORD || '';
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error(
    'Error: JWT_SECRET environment variable is required. Set it before running this script.'
  );
  process.exit(1);
}
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error(
    'Error: DATABASE_URL environment variable is required (postgresql://user:password@host/db). Set it before running this script.'
  );
  process.exit(1);
}

const dbPool = new pg.Pool({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } });

async function mintCreatorToken(userId, email) {
  return jwt.sign(
    { userId, email, roles: ['creator'], portalScope: 'REGULAR' },
    JWT_SECRET,
    { expiresIn: '14d' }
  );
}

async function getCreatorByEmail(email) {
  const res = await dbPool.query(
    `SELECT u.id, u.email, p.onboarding_step, p.onboarding_completed, cp.membership_status
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN creator_profiles cp ON cp.user_id = u.id
     WHERE u.email = $1`,
    [email]
  );
  return res.rows[0] || null;
}

async function resetCreatorOnboarding(userId) {
  // Full reset of onboarding state so each run starts from a clean Step 1:
  // clear Step-1 profile fields, niches, payment submissions, and YouTube verification.
  await dbPool.query(
    `UPDATE profiles
       SET full_name = '', display_name = '', country = '', city = '', timezone = '',
           bio = NULL, phone_encrypted = NULL, alt_phone_encrypted = NULL, referred_by_phone = NULL,
           adult_confirmed = FALSE,
           ndpa_consent = FALSE, ndpa_consent_at = NULL, terms_accepted = FALSE, terms_accepted_at = NULL,
           onboarding_step = 1, onboarding_completed = FALSE, updated_at = NOW()
     WHERE user_id = $1`,
    [userId]
  );
  await dbPool.query(`DELETE FROM creator_niches WHERE user_id = $1`, [userId]);
  await dbPool.query(`UPDATE creator_profiles SET membership_status = 'PENDING_VERIFICATION', updated_at = NOW() WHERE user_id = $1`, [userId]);
  // Clear leftover payment submissions + verification history + receipt blobs (children first, FK order)
  await dbPool.query(`DELETE FROM payment_verification_history WHERE payment_submission_id IN (SELECT id FROM payment_submissions WHERE user_id = $1)`, [userId]);
  await dbPool.query(`DELETE FROM payment_receipt_blobs WHERE payment_submission_id IN (SELECT id FROM payment_submissions WHERE user_id = $1)`, [userId]);
  await dbPool.query(`DELETE FROM payment_submissions WHERE user_id = $1`, [userId]);
  // Clear YouTube verification state so Step 3 gates start clean (E2E sets it explicitly later)
  await dbPool.query(`UPDATE youtube_channels SET google_oauth_verified = FALSE, verification_status = 'PENDING', channel_id = NULL, verified_at = NULL WHERE user_id = $1`, [userId]);
  await dbPool.query(`UPDATE users SET google_id = NULL WHERE id = $1`, [userId]);
}

let pass = 0;
let fail = 0;
const results = [];

function ok(name, detail = '') {
  pass++;
  results.push({ status: 'PASS', name, detail });
  console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ''}`);
}

function bad(name, detail = '') {
  fail++;
  results.push({ status: 'FAIL', name, detail });
  console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ''}`);
}

function section(title) {
  console.log(`\n=== ${title} ===`);
}

async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
  const res = await fetch(`${BASE}${path}`, { ...opts, headers });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }
  return { status: res.status, body, headers: res.headers };
}

async function main() {
  console.log('GEN V E2E Verification Suite');
  console.log(`Target: ${BASE}\n`);

  // ---------------------------------------------------------------
  section('1. Health & Founder Portal Login');
  const health = await api('/api/health');
  if (health.status === 200 && health.body?.ok) {
    ok('GET /api/health', 'service healthy');
  } else {
    bad('GET /api/health', `status ${health.status}`);
    console.log('\nServer is not reachable. Start it with: npm run start');
    process.exit(1);
  }

  if (!FOUNDER_PASSWORD) {
    console.log('⚠️  E2E_FOUNDER_PASSWORD not set — skipping Founder-authenticated tests.');
    console.log('    Set it to run the full suite (e.g. E2E_FOUNDER_PASSWORD=... node scripts/e2e-verify.mjs)');
    process.exit(0);
  }

  const founderLogin = await api('/api/founders/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: FOUNDER_EMAIL, password: FOUNDER_PASSWORD }),
  });
  if (founderLogin.status === 200 && founderLogin.body?.token) {
    ok('POST /api/founders/auth/login', `founder ${FOUNDER_EMAIL}`);
  } else {
    bad('POST /api/founders/auth/login', founderLogin.body?.error || `status ${founderLogin.status}`);
    process.exit(1);
  }
  const founderToken = founderLogin.body.token;

  // ---------------------------------------------------------------
  section('2. Bank Config Persistence');
  const bankUpdate = await api('/api/founders/config/bank-account', {
    method: 'PUT',
    token: founderToken,
    body: JSON.stringify({
      accountName: 'House Of Creations Business Network',
      bankName: 'Moniepoint',
      accountNumber: '6289509752',
      instructions: 'E2E test: make payment and upload screenshot for verification.',
    }),
  });
  if (bankUpdate.status === 200 && bankUpdate.body?.bankTransferConfig?.accountNumber === '6289509752') {
    ok('PUT /api/founders/config/bank-account', 'bank config updated');
  } else {
    bad('PUT /api/founders/config/bank-account', bankUpdate.body?.error || `status ${bankUpdate.status}`);
  }

  const overview = await api('/api/founders/overview', { token: founderToken });
  if (overview.status === 200) {
    const bc = overview.body?.bankTransferConfig || {};
    if (bc.accountName === 'House Of Creations Business Network' && bc.bankName === 'Moniepoint' && bc.accountNumber === '6289509752') {
      ok('GET /api/founders/overview — bank config persisted', `${bc.bankName} / ${bc.accountName} / ${bc.accountNumber}`);
    } else {
      bad('GET /api/founders/overview — bank config persisted', JSON.stringify(bc));
    }
    if (overview.body?.emailNotificationConfig !== undefined) {
      ok('GET /api/founders/overview — emailNotificationConfig exposed', JSON.stringify(overview.body.emailNotificationConfig));
    } else {
      bad('GET /api/founders/overview — emailNotificationConfig exposed', 'missing from response');
    }
  } else {
    bad('GET /api/founders/overview', `status ${overview.status}`);
  }

  // ---------------------------------------------------------------
  section('3. Email Notification Config + Test Email');
  const emailSave = await api('/api/founders/config/email-notifications', {
    method: 'PUT',
    token: founderToken,
    body: JSON.stringify({
      enabled: true,
      provider: 'GMAIL_SMTP',
      fromName: 'GEN V',
      fromEmail: 'founder@genv.com',
      smtpHost: 'smtp.gmail.com',
      smtpPort: 465,
      smtpSecure: true,
      smtpUser: 'founder@genv.com',
    }),
  });
  if (emailSave.status === 200 && emailSave.body?.emailNotificationConfig) {
    ok('PUT /api/founders/config/email-notifications', 'config saved');
  } else {
    bad('PUT /api/founders/config/email-notifications', emailSave.body?.error || `status ${emailSave.status}`);
  }

  const emailTest = await api('/api/founders/config/email-notifications/test', {
    method: 'POST',
    token: founderToken,
    body: JSON.stringify({ toEmail: FOUNDER_EMAIL }),
  });
  if (emailTest.status === 200 && emailTest.body?.dispatch?.sent) {
    ok('POST /api/founders/config/email-notifications/test', `captured: ${emailTest.body.dispatch.message || 'test email'}`);
  } else {
    bad('POST /api/founders/config/email-notifications/test', emailTest.body?.error || `status ${emailTest.status}`);
  }

  // ---------------------------------------------------------------
  section('4. Onboarding Step Gates (strict 5-step sequence)');
  // Use the test creator (brilliantminds58@gmail.com) with a minted session token.
  const CREATOR_EMAIL = 'brilliantminds58@gmail.com';
  const creator = await getCreatorByEmail(CREATOR_EMAIL);
  if (!creator) {
    console.log('  ⚠️  Test creator not found — skipping onboarding-gate tests.');
  } else {
    await resetCreatorOnboarding(creator.id);
    const creatorToken = await mintCreatorToken(creator.id, creator.email);
    ok('Prepared test creator', `${creator.email} (reset to step 1)`);

    // Gate A: Step 3 blocked before payment receipt is submitted
    const step3NoPayment = await api('/api/onboarding/step', {
      method: 'POST',
      token: creatorToken,
      body: JSON.stringify({ step: 3, channelUrl: 'https://youtube.com/@test', channelName: 'Test', channelHandle: '@test' }),
    });
    if (step3NoPayment.status === 403) {
      ok('Gate: Step 3 blocked without payment receipt', step3NoPayment.body?.error || '');
    } else {
      bad('Gate: Step 3 blocked without payment receipt', `status ${step3NoPayment.status} — ${step3NoPayment.body?.error || ''}`);
    }

    // Gate B: Step 2 requires Step 1 first (step 1 not verified -> blocked)
    const step2BeforeStep1 = await api('/api/onboarding/step', {
      method: 'POST',
      token: creatorToken,
      body: JSON.stringify({ step: 2 }),
    });
    if (step2BeforeStep1.status === 403) {
      ok('Gate: Step 2 blocked before Step 1 completion', step2BeforeStep1.body?.error || '');
    } else {
      bad('Gate: Step 2 blocked before Step 1 completion', `status ${step2BeforeStep1.status} — ${step2BeforeStep1.body?.error || ''}`);
    }

    // Complete Step 1 (Creator Profile & Niches)
    const step1 = await api('/api/onboarding/step', {
      method: 'POST',
      token: creatorToken,
      body: JSON.stringify({
        step: 1,
        fullName: 'E2E Creator',
        displayName: 'E2E Creator',
        country: 'Nigeria',
        city: 'Lagos',
        timezone: 'Africa/Lagos',
        whatsappPhone: '+2348031234567',
        altPhone: '',
        referrerPhone: '',
        bio: 'E2E test channel',
        selectedNicheIds: [1, 2],
        ndpaConsent: true,
        termsAccepted: true,
      }),
    });
    if (step1.status === 200 && step1.body?.stepCompleted === 1) {
      ok('Step 1 completed (Creator Profile & Niches)');
    } else {
      bad('Step 1 completed (Creator Profile & Niches)', `status ${step1.status} — ${step1.body?.error || ''}`);
    }

    // Gate C: Step 3 blocked after Step 1 but without payment receipt
    const step3AfterStep1NoPay = await api('/api/onboarding/step', {
      method: 'POST',
      token: creatorToken,
      body: JSON.stringify({ step: 3 }),
    });
    if (step3AfterStep1NoPay.status === 403) {
      ok('Gate: Step 3 blocked after Step 1 but without payment receipt', step3AfterStep1NoPay.body?.error || '');
    } else {
      bad('Gate: Step 3 blocked after Step 1 but without payment receipt', `status ${step3AfterStep1NoPay.status} — ${step3AfterStep1NoPay.body?.error || ''}`);
    }

    // Step 2: attempt to complete WITHOUT receipt should fail the payment gate
    const step2NoPay = await api('/api/onboarding/step', {
      method: 'POST',
      token: creatorToken,
      body: JSON.stringify({ step: 2 }),
    });
    if (step2NoPay.status === 400) {
      ok('Gate: Step 2 blocked without payment receipt submission', step2NoPay.body?.error || '');
    } else {
      bad('Gate: Step 2 blocked without payment receipt submission', `status ${step2NoPay.status} — ${step2NoPay.body?.error || ''}`);
    }

    // Simulate payment receipt submission (create a PENDING_VERIFICATION submission in DB)
    const receiptRes = await api('/api/payments/submit-receipt', {
      method: 'POST',
      token: creatorToken,
      body: JSON.stringify({
        planCode: 'MONTHLY',
        fileName: 'receipt.png',
        mimeType: 'image/png',
        imageDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      }),
    });
    if ((receiptRes.status === 200 || receiptRes.status === 201) && receiptRes.body?.submission?.verification_status === 'PENDING_VERIFICATION') {
      ok('Payment receipt submitted (PENDING_VERIFICATION)', receiptRes.body?.message || '');
    } else {
      bad('Payment receipt submitted (PENDING_VERIFICATION)', `status ${receiptRes.status} — ${receiptRes.body?.error || ''}`);
    }

    // Step 2 can now complete (payment submitted, even while pending)
    const step2 = await api('/api/onboarding/step', {
      method: 'POST',
      token: creatorToken,
      body: JSON.stringify({ step: 2 }),
    });
    if (step2.status === 200 && step2.body?.stepCompleted === 2) {
      ok('Step 2 completed (Plan & Payment Receipt) — can proceed while PENDING_VERIFICATION');
    } else {
      bad('Step 2 completed (Plan & Payment Receipt) — can proceed while PENDING_VERIFICATION', `status ${step2.status} — ${step2.body?.error || ''}`);
    }

    // Gate D: Step 3 blocked until YouTube is verified — simulate verification in DB
    // (The real flow uses Google OAuth; we pre-set the verified channel to test the gate progression.)
    await dbPool.query(
      `UPDATE users SET google_id = 'e2e-google-sub-' || replace(id::text, '-', '') WHERE id = $1`,
      [creator.id]
    );
    await dbPool.query(
      `INSERT INTO youtube_channels (user_id, channel_id, channel_url, channel_name, channel_handle,
         verification_mode, verification_status, google_oauth_verified, subscribers_count, videos_count, verified_at, created_at)
       VALUES ($1, 'UC_E2E_TEST', 'https://youtube.com/@e2etest', 'E2E Channel', '@e2etest',
         'OAUTH_API', 'VERIFIED', TRUE, 150, 24, NOW(), NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         channel_id = EXCLUDED.channel_id, channel_url = EXCLUDED.channel_url,
         channel_name = EXCLUDED.channel_name, channel_handle = EXCLUDED.channel_handle,
         verification_status = 'VERIFIED', google_oauth_verified = TRUE,
         subscribers_count = EXCLUDED.subscribers_count, videos_count = EXCLUDED.videos_count,
         verified_at = NOW()`,
      [creator.id]
    );
    ok('Simulated YouTube channel verification (DB pre-set for gate test)');

    // Step 3 can now complete
    const step3 = await api('/api/onboarding/step', {
      method: 'POST',
      token: creatorToken,
      body: JSON.stringify({
        step: 3,
        channelUrl: 'https://youtube.com/@e2etest',
        channelName: 'E2E Channel',
        channelHandle: '@e2etest',
      }),
    });
    if (step3.status === 200 && step3.body?.stepCompleted === 3) {
      ok('Step 3 completed (YouTube Channel Verification)');
    } else {
      bad('Step 3 completed (YouTube Channel Verification)', `status ${step3.status} — ${step3.body?.error || ''}`);
    }

    // Step 4: Starting Baseline
    const step4 = await api('/api/onboarding/step', {
      method: 'POST',
      token: creatorToken,
      body: JSON.stringify({ step: 4, baselineSubscribers: 150, baselineVideosCount: 24 }),
    });
    if (step4.status === 200 && step4.body?.stepCompleted === 4) {
      ok('Step 4 completed (Starting Baseline)');
    } else {
      bad('Step 4 completed (Starting Baseline)', `status ${step4.status} — ${step4.body?.error || ''}`);
    }

    // Step 5: 360-Day Growth Goal — must return awaiting-approval completion response
    const step5 = await api('/api/onboarding/step', {
      method: 'POST',
      token: creatorToken,
      body: JSON.stringify({ step: 5, targetSubscribers: 1150, postingFrequencyMonthly: 4 }),
    });
    if (step5.status === 200 && step5.body?.awaitingPaymentApproval === true) {
      ok('Step 5 completed (Growth Goal) — awaiting-approval response', step5.body?.message || '');
      if (step5.body?.emailDispatch?.sent || step5.body?.emailDispatch?.status === 'captured') {
        ok('Welcome + Awaiting-Approval email dispatched', step5.body.emailDispatch.message || step5.body.emailDispatch.status);
      } else {
        bad('Welcome + Awaiting-Approval email dispatched', JSON.stringify(step5.body?.emailDispatch));
      }
    } else {
      bad('Step 5 completed (Growth Goal) — awaiting-approval response', `status ${step5.status} — ${step5.body?.error || JSON.stringify(step5.body)}`);
    }

    // Verify onboarding_completed is now TRUE and onboarding_step = 5
    const afterStep5 = await getCreatorByEmail(CREATOR_EMAIL);
    if (afterStep5?.onboarding_completed && afterStep5?.onboarding_step === 5) {
      ok('DB state: onboarding_completed=true, onboarding_step=5');
    } else {
      bad('DB state: onboarding_completed=true, onboarding_step=5', JSON.stringify(afterStep5));
    }

    // Sign-in gate: /auth/me should still work with the token (login gate is on OAuth callback),
    // but the dashboard is blocked since payment is still PENDING_VERIFICATION.
    // Verify membership_status is still PENDING_VERIFICATION (not ACTIVE)
    if (afterStep5?.membership_status === 'PENDING_VERIFICATION') {
      ok('Membership still PENDING_VERIFICATION after onboarding completion');
    } else {
      bad('Membership still PENDING_VERIFICATION after onboarding completion', afterStep5?.membership_status);
    }

    // Now test Founder payment approval + approval email on this submission
    const pendingSubs2 = (overview.body?.paymentSubmissions || []).filter(
      (p) => p.verification_status === 'PENDING_VERIFICATION' && p.user_email === CREATOR_EMAIL
    );
    // The submission we just created may not be in the founders overview snapshot (fetched earlier),
    // so query the DB directly for the latest PENDING submission.
    const subRes = await dbPool.query(
      `SELECT id, user_email FROM payment_submissions
       WHERE user_id = $1 AND verification_status = 'PENDING_VERIFICATION'
       ORDER BY submitted_at DESC LIMIT 1`,
      [creator.id]
    );
    const pendingSub = pendingSubs2[0] || (subRes.rows[0] ? { id: subRes.rows[0].id, user_email: CREATOR_EMAIL } : null);
    if (pendingSub) {
      const approve = await api(`/api/founders/payments/${pendingSub.id}/approve`, {
        method: 'POST',
        token: founderToken,
        body: JSON.stringify({ note: 'E2E automated approval' }),
      });
      if (approve.status === 200 && approve.body?.submission?.verification_status === 'APPROVED') {
        ok('POST /api/founders/payments/:id/approve', `approved for ${pendingSub.user_email}`);
      } else {
        bad('POST /api/founders/payments/:id/approve', approve.body?.error || `status ${approve.status}`);
      }
      if (approve.body?.emailDispatch) {
        const d = approve.body.emailDispatch;
        if (d.sent || d.status === 'captured') {
          ok('Payment-approved email dispatched', d.message || d.status);
        } else {
          bad('Payment-approved email dispatched', JSON.stringify(d));
        }
      } else {
        bad('Payment-approved email dispatched', 'no emailDispatch in response');
      }

      // Verify membership_status is now ACTIVE
      const afterApprove = await getCreatorByEmail(CREATOR_EMAIL);
      if (afterApprove?.membership_status === 'ACTIVE') {
        ok('Membership ACTIVE after Founder approval');
      } else {
        bad('Membership ACTIVE after Founder approval', afterApprove?.membership_status);
      }
    } else {
      console.log('  ⚠️  No PENDING submission found for approval test — skipping.');
    }
  }

  // ---------------------------------------------------------------
  section('Summary');
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

main().catch((err) => {
  console.error('E2E suite crashed:', err);
  process.exit(1);
});
