import { Router } from 'express';
import { query } from '../db/client.js';
import { validateEmail, validatePhoneNumber } from '../lib/validation.js';
import { sendWaitlistConfirmationEmail } from '../services/emailTemplates.js';
import { notifyLeaders } from '../services/leaderNotifications.js';
import { getSystemConfig } from '../services/engine.js';

export const waitlistRouter = Router();

// Allowed "How did you hear about us" options (kept in sync with the UI dropdown)
const REFERRAL_SOURCES = [
  'Friends and Family',
  'Social Media',
  'WhatsApp Groups',
  'Google Search',
  'Online Advertisements',
  'Blog or Online Articles',
  'Events or Conferences',
  'Influencer or Content Creator Referral',
  'Other',
] as const;

waitlistRouter.get('/waitlist/options', async (_req, res) => {
  const cfg = await getSystemConfig();
  // Count how many creators have already had their payment approved toward the
  // early-access cap shown in the "Be among the first N to make payment" header.
  const spotsRes = await query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM payment_submissions WHERE verification_status = 'APPROVED'`
  );
  const spotsTaken = Math.min(spotsRes.rows[0]?.cnt || 0, cfg.earlyAccessPaymentLimit);
  res.json({
    referralSources: REFERRAL_SOURCES,
    earlyAccessPaymentLimit: cfg.earlyAccessPaymentLimit,
    earlyAccessSpotsTaken: spotsTaken,
    earlyAccessSpotsRemaining: Math.max(0, cfg.earlyAccessPaymentLimit - spotsTaken),
  });
});

// Submit a waitlist signup (public — no auth required)
waitlistRouter.post('/waitlist/join', async (req, res) => {
  const {
    fullName,
    email,
    whatsappPhone,
    whatsappNumber,
    phone,
    referralSource,
    paymentIntent,
  } = req.body || {};

  // Payment intent: 'pay_now' funnels the user into account creation + payment
  // immediately (waitlist details are still saved); 'skip' just joins the waitlist.
  const cleanIntent = paymentIntent === 'pay_now' ? 'PAY_NOW' : 'SKIP';

  const cleanFullName = typeof fullName === 'string' ? fullName.trim() : '';
  if (!cleanFullName || cleanFullName.length < 2) {
    res.status(400).json({ error: 'Please enter your full name.' });
    return;
  }

  const emailCheck = validateEmail(email);
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }
  const cleanEmail = emailCheck.normalized;

  const rawPhone = whatsappPhone !== undefined ? whatsappPhone : (whatsappNumber !== undefined ? whatsappNumber : phone);
  const phoneCheck = validatePhoneNumber(rawPhone, {
    required: true,
    fieldLabel: 'WhatsApp Number',
  });
  if (!phoneCheck.valid) {
    res.status(400).json({ error: phoneCheck.error });
    return;
  }

  const cleanSource = typeof referralSource === 'string' ? referralSource.trim() : '';
  if (!REFERRAL_SOURCES.includes(cleanSource as (typeof REFERRAL_SOURCES)[number])) {
    res.status(400).json({
      error: 'Please select how you heard about us.',
    });
    return;
  }

  try {
    const existing = await query<{ id: string; payment_intent: string }>(
      `SELECT id, payment_intent FROM waitlist_submissions WHERE lower(email) = lower($1)`,
      [cleanEmail]
    );
    if (existing.rows.length > 0) {
      // If they previously skipped but now want to pay, upgrade the existing entry.
      if (cleanIntent === 'PAY_NOW' && existing.rows[0].payment_intent !== 'PAY_NOW') {
        await query(
          `UPDATE waitlist_submissions SET payment_intent = 'PAY_NOW' WHERE id = $1`,
          [existing.rows[0].id]
        );
      } else {
        res.status(409).json({
          error: 'This email address is already on the waitlist. We will notify you as soon as spots open up.',
        });
        return;
      }
    } else {
      await query(
        `INSERT INTO waitlist_submissions (full_name, email, whatsapp_number, referral_source, payment_intent)
         VALUES ($1, $2, $3, $4, $5)`,
        [cleanFullName, cleanEmail, phoneCheck.formatted, cleanSource, cleanIntent]
      );
    }

    const existingSubmission = await query<{ id: string; created_at: string }>(
      `SELECT id, created_at FROM waitlist_submissions WHERE lower(email) = lower($1)`,
      [cleanEmail]
    );

    // Email dispatch: only the waitlist-confirmation email is sent on the SKIP path.
    // PAY_NOW users receive their payment-verification + welcome emails after the
    // account is created (see onboarding Step 5).
    let emailDispatch: any = { status: cleanIntent === 'PAY_NOW' ? 'DEFERRED' : 'SKIPPED' };
    if (cleanIntent !== 'PAY_NOW') {
      try {
        emailDispatch = await sendWaitlistConfirmationEmail({
          toEmail: cleanEmail,
          fullName: cleanFullName,
        });
      } catch (emailErr: any) {
        console.error('[waitlist] confirmation email failed:', emailErr?.message || emailErr);
        emailDispatch = { status: 'FAILED', error: emailErr?.message || 'Email dispatch error' };
      }
    }

    // Leadership alert for new waitlist registration (non-blocking)
    try {
      await notifyLeaders({
        eventType: 'waitlist_registration',
        eventLabel: 'New Waitlist Registration',
        details: `${cleanFullName} (${cleanEmail}) joined the Gen V waitlist via "${cleanSource}".`,
      });
    } catch (leaderErr: any) {
      console.error('[waitlist] leader notification failed:', leaderErr?.message || leaderErr);
    }

    res.status(201).json({
      success: true,
      // PAY_NOW: next step is to create the account (Google OAuth) and make payment.
      nextAction: cleanIntent === 'PAY_NOW' ? 'create_account' : 'joined_waitlist',
      paymentIntent: cleanIntent,
      message:
        cleanIntent === 'PAY_NOW'
          ? 'Your details have been saved. Continue to create your account and complete payment to secure your spot.'
          : 'You are on the GEN V waitlist! We appreciate your interest and will reach out to you at the email address provided as soon as spots open up.',
      submission: {
        id: existingSubmission.rows[0].id,
        email: cleanEmail,
        created_at: existingSubmission.rows[0].created_at,
      },
      emailDispatch,
    });
  } catch (err: any) {
    // Unique constraint race condition -> treat as already signed up
    if (err?.code === '23505') {
      res.status(409).json({
        error: 'This email address is already on the waitlist. We will notify you as soon as spots open up.',
      });
      return;
    }
    console.error('[waitlist] join failed:', err?.message || err);
    res.status(500).json({ error: 'Could not save your waitlist entry. Please try again.' });
  }
});
