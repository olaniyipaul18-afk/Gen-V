import { Router } from 'express';
import { query } from '../db/client.js';
import { validateEmail, validatePhoneNumber } from '../lib/validation.js';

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
  res.json({ referralSources: REFERRAL_SOURCES });
});

// Submit a waitlist signup (public — no auth required)
waitlistRouter.post('/waitlist/join', async (req, res) => {
  const { fullName, email, whatsappPhone, whatsappNumber, phone, referralSource } = req.body || {};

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
    const existing = await query<{ id: string }>(
      `SELECT id FROM waitlist_submissions WHERE lower(email) = lower($1)`,
      [cleanEmail]
    );
    if (existing.rows.length > 0) {
      res.status(409).json({
        error: 'This email address is already on the waitlist. We will notify you as soon as spots open up.',
      });
      return;
    }

    const inserted = await query<{ id: string; created_at: string }>(
      `INSERT INTO waitlist_submissions (full_name, email, whatsapp_number, referral_source)
       VALUES ($1, $2, $3, $4)
       RETURNING id, created_at`,
      [cleanFullName, cleanEmail, phoneCheck.formatted, cleanSource]
    );

    res.status(201).json({
      success: true,
      message:
        'You are on the GEN V waitlist! We appreciate your interest and will reach out to you at the email address provided as soon as spots open up.',
      submission: {
        id: inserted.rows[0].id,
        email: cleanEmail,
        created_at: inserted.rows[0].created_at,
      },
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
