import nodemailer from 'nodemailer';
import { query } from '../db/client.js';
import { decryptAtRest, encryptAtRest } from '../lib/crypto.js';
import { logActivity } from './engine.js';
import { resolveProductionOrigin } from './youtube.js';

export type EmailProviderMode = 'GMAIL_SMTP' | 'CUSTOM_SMTP' | 'RESEND_API';

interface StoredEmailConfig {
  enabled?: boolean;
  provider?: EmailProviderMode;
  fromName?: string;
  fromEmail?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpSecure?: boolean;
  smtpUser?: string;
  smtpPassEncrypted?: string | null;
  resendApiKeyEncrypted?: string | null;
  updatedAt?: string | null;
  updatedByFounderId?: string | null;
}

export interface SanitizedEmailConfigStatus {
  enabled: boolean;
  configured: boolean;
  source: 'database' | 'environment' | 'unconfigured';
  provider: EmailProviderMode;
  fromName: string;
  fromEmail: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  hasSecretConfigured: boolean;
  updatedAt: string | null;
}

export interface EmailDispatchResult {
  sent: boolean;
  status: 'SENT' | 'CAPTURED_MEMORY' | 'SKIPPED_DISABLED' | 'SKIPPED_UNCONFIGURED' | 'SKIPPED_DUPLICATE' | 'FAILED';
  provider?: string;
  messageId?: string;
  error?: string;
}

export interface CapturedTestEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
  template: string;
  sentAt: string;
}

const capturedEmails: CapturedTestEmail[] = [];

export function getCapturedTestEmails(): CapturedTestEmail[] {
  return [...capturedEmails];
}

export function clearCapturedTestEmails(): void {
  capturedEmails.length = 0;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function readStoredEmailConfig(): Promise<StoredEmailConfig> {
  try {
    const res = await query<{ value_json: any }>(
      `SELECT value_json FROM system_settings WHERE key = 'email_notification_config'`
    );
    return (res.rows[0]?.value_json as StoredEmailConfig) || {};
  } catch {
    return {};
  }
}

interface ResolvedEmailTransport {
  enabled: boolean;
  configured: boolean;
  source: 'database' | 'environment' | 'unconfigured';
  provider: EmailProviderMode;
  fromName: string;
  fromEmail: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  secret: string;
  updatedAt: string | null;
}

async function resolveEmailTransport(): Promise<ResolvedEmailTransport> {
  const stored = await readStoredEmailConfig();
  const enabled = stored.enabled !== false;

  const dbSmtpPass = stored.smtpPassEncrypted ? decryptAtRest(stored.smtpPassEncrypted) : '';
  const dbResendKey = stored.resendApiKeyEncrypted ? decryptAtRest(stored.resendApiKeyEncrypted) : '';

  // 1. Database configuration saved by Founders in /founders
  if (stored.provider === 'RESEND_API' && dbResendKey && stored.fromEmail) {
    return {
      enabled,
      configured: true,
      source: 'database',
      provider: 'RESEND_API',
      fromName: (stored.fromName || 'GEN V').trim(),
      fromEmail: stored.fromEmail.trim(),
      smtpHost: 'smtp.gmail.com',
      smtpPort: 465,
      smtpSecure: true,
      smtpUser: '',
      secret: dbResendKey.trim(),
      updatedAt: stored.updatedAt || null,
    };
  }

  if (
    (stored.provider === 'GMAIL_SMTP' || !stored.provider) &&
    stored.smtpUser &&
    dbSmtpPass
  ) {
    const cleanUser = stored.smtpUser.trim();
    // Google displays App Passwords as 4 groups of 4 chars with spaces — strip spaces cleanly
    const cleanAppPassword = dbSmtpPass.replace(/\s+/g, '');
    return {
      enabled,
      configured: true,
      source: 'database',
      provider: 'GMAIL_SMTP',
      fromName: (stored.fromName || 'GEN V').trim(),
      fromEmail: (stored.fromEmail || cleanUser).trim(),
      smtpHost: 'smtp.gmail.com',
      smtpPort: 465,
      smtpSecure: true,
      smtpUser: cleanUser,
      secret: cleanAppPassword,
      updatedAt: stored.updatedAt || null,
    };
  }

  if (
    stored.provider === 'CUSTOM_SMTP' &&
    stored.smtpHost &&
    stored.smtpUser &&
    dbSmtpPass
  ) {
    const port = Number(stored.smtpPort || 465);
    return {
      enabled,
      configured: true,
      source: 'database',
      provider: 'CUSTOM_SMTP',
      fromName: (stored.fromName || 'GEN V').trim(),
      fromEmail: (stored.fromEmail || stored.smtpUser).trim(),
      smtpHost: stored.smtpHost.trim(),
      smtpPort: port,
      smtpSecure: stored.smtpSecure ?? port === 465,
      smtpUser: stored.smtpUser.trim(),
      secret: dbSmtpPass,
      updatedAt: stored.updatedAt || null,
    };
  }

  // 2. Environment Variable Fallbacks
  const envGmailUser = process.env.GMAIL_USER?.trim() || '';
  const envGmailPass = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  if (envGmailUser && envGmailPass) {
    return {
      enabled,
      configured: true,
      source: 'environment',
      provider: 'GMAIL_SMTP',
      fromName: (process.env.EMAIL_FROM_NAME || 'GEN V').trim(),
      fromEmail: (process.env.EMAIL_FROM || envGmailUser).trim(),
      smtpHost: 'smtp.gmail.com',
      smtpPort: 465,
      smtpSecure: true,
      smtpUser: envGmailUser,
      secret: envGmailPass,
      updatedAt: stored.updatedAt || null,
    };
  }

  const envSmtpHost = process.env.SMTP_HOST?.trim() || '';
  const envSmtpUser = process.env.SMTP_USER?.trim() || '';
  const envSmtpPass = process.env.SMTP_PASS?.trim() || '';
  if (envSmtpHost && envSmtpUser && envSmtpPass) {
    const port = Number(process.env.SMTP_PORT || 465);
    return {
      enabled,
      configured: true,
      source: 'environment',
      provider: 'CUSTOM_SMTP',
      fromName: (process.env.EMAIL_FROM_NAME || 'GEN V').trim(),
      fromEmail: (process.env.EMAIL_FROM || envSmtpUser).trim(),
      smtpHost: envSmtpHost,
      smtpPort: port,
      smtpSecure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
      smtpUser: envSmtpUser,
      secret: envSmtpPass,
      updatedAt: stored.updatedAt || null,
    };
  }

  const envResendKey = process.env.RESEND_API_KEY?.trim() || '';
  const envFromEmail = process.env.EMAIL_FROM?.trim() || '';
  if (envResendKey && envFromEmail) {
    return {
      enabled,
      configured: true,
      source: 'environment',
      provider: 'RESEND_API',
      fromName: (process.env.EMAIL_FROM_NAME || 'GEN V').trim(),
      fromEmail: envFromEmail,
      smtpHost: 'smtp.gmail.com',
      smtpPort: 465,
      smtpSecure: true,
      smtpUser: '',
      secret: envResendKey,
      updatedAt: stored.updatedAt || null,
    };
  }

  return {
    enabled,
    configured: false,
    source: 'unconfigured',
    provider: stored.provider || 'GMAIL_SMTP',
    fromName: (stored.fromName || 'GEN V').trim(),
    fromEmail: (stored.fromEmail || stored.smtpUser || '').trim(),
    smtpHost: (stored.smtpHost || 'smtp.gmail.com').trim(),
    smtpPort: Number(stored.smtpPort || 465),
    smtpSecure: stored.smtpSecure ?? true,
    smtpUser: (stored.smtpUser || '').trim(),
    secret: '',
    updatedAt: stored.updatedAt || null,
  };
}

export async function getEmailNotificationConfigStatus(): Promise<SanitizedEmailConfigStatus> {
  const resolved = await resolveEmailTransport();
  return {
    enabled: resolved.enabled,
    configured: resolved.configured,
    source: resolved.source,
    provider: resolved.provider,
    fromName: resolved.fromName,
    fromEmail: resolved.fromEmail,
    smtpHost: resolved.smtpHost,
    smtpPort: resolved.smtpPort,
    smtpSecure: resolved.smtpSecure,
    smtpUser: resolved.smtpUser,
    hasSecretConfigured: Boolean(resolved.secret),
    updatedAt: resolved.updatedAt,
  };
}

export async function updateEmailNotificationConfig(
  patch: {
    enabled?: boolean;
    provider?: EmailProviderMode;
    fromName?: string;
    fromEmail?: string;
    smtpHost?: string;
    smtpPort?: number;
    smtpSecure?: boolean;
    smtpUser?: string;
    smtpPassword?: string;
    resendApiKey?: string;
  },
  founderUserId: string
): Promise<SanitizedEmailConfigStatus> {
  const existing = await readStoredEmailConfig();
  const provider: EmailProviderMode =
    patch.provider && ['GMAIL_SMTP', 'CUSTOM_SMTP', 'RESEND_API'].includes(patch.provider)
      ? patch.provider
      : existing.provider || 'GMAIL_SMTP';

  const cleanUser =
    patch.smtpUser !== undefined ? String(patch.smtpUser).trim() : existing.smtpUser || '';
  const cleanFromEmail =
    patch.fromEmail !== undefined
      ? String(patch.fromEmail).trim()
      : existing.fromEmail || cleanUser;

  let smtpPassEncrypted = existing.smtpPassEncrypted || null;
  if (typeof patch.smtpPassword === 'string' && patch.smtpPassword.trim().length > 0) {
    const rawPass =
      provider === 'GMAIL_SMTP'
        ? patch.smtpPassword.replace(/\s+/g, '')
        : patch.smtpPassword.trim();
    smtpPassEncrypted = encryptAtRest(rawPass);
  }

  let resendApiKeyEncrypted = existing.resendApiKeyEncrypted || null;
  if (typeof patch.resendApiKey === 'string' && patch.resendApiKey.trim().length > 0) {
    resendApiKeyEncrypted = encryptAtRest(patch.resendApiKey.trim());
  }

  const next: StoredEmailConfig = {
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : existing.enabled !== false,
    provider,
    fromName: String(patch.fromName ?? existing.fromName ?? 'GEN V').trim() || 'GEN V',
    fromEmail: cleanFromEmail || cleanUser,
    smtpHost:
      provider === 'GMAIL_SMTP'
        ? 'smtp.gmail.com'
        : String(patch.smtpHost ?? existing.smtpHost ?? 'smtp.gmail.com').trim(),
    smtpPort:
      provider === 'GMAIL_SMTP' ? 465 : Number(patch.smtpPort ?? existing.smtpPort ?? 465),
    smtpSecure:
      provider === 'GMAIL_SMTP'
        ? true
        : patch.smtpSecure !== undefined
        ? Boolean(patch.smtpSecure)
        : existing.smtpSecure ?? true,
    smtpUser: cleanUser,
    smtpPassEncrypted,
    resendApiKeyEncrypted,
    updatedAt: new Date().toISOString(),
    updatedByFounderId: founderUserId,
  };

  await query(
    `INSERT INTO system_settings (key, value_json, description, updated_by, updated_at)
     VALUES ('email_notification_config', $1::jsonb, 'Outbound transactional email sender configuration (encrypted credentials)', $2, NOW())
     ON CONFLICT (key) DO UPDATE SET
       value_json = EXCLUDED.value_json,
       updated_by = $2,
       updated_at = NOW()`,
    [JSON.stringify(next), founderUserId]
  );

  return getEmailNotificationConfigStatus();
}

export async function sendEmail(params: {
  userId?: string | null;
  to: string;
  subject: string;
  text: string;
  html: string;
  template: string;
}): Promise<EmailDispatchResult> {
  const toClean = String(params.to || '').trim();
  if (!toClean) {
    return { sent: false, status: 'FAILED', error: 'Recipient email address is empty.' };
  }

  if (process.env.EMAIL_CAPTURE_MODE === 'memory') {
    capturedEmails.push({
      to: toClean,
      subject: params.subject,
      text: params.text,
      html: params.html,
      template: params.template,
      sentAt: new Date().toISOString(),
    });
    return {
      sent: true,
      status: 'CAPTURED_MEMORY',
      provider: 'MEMORY_TEST',
      messageId: `mem-${capturedEmails.length}`,
    };
  }

  const transportCfg = await resolveEmailTransport();
  if (!transportCfg.enabled) {
    return { sent: false, status: 'SKIPPED_DISABLED' };
  }

  if (!transportCfg.configured) {
    if (params.userId) {
      await logActivity(params.userId, 'EMAIL_DISPATCH_SKIPPED_UNCONFIGURED', {
        to: toClean,
        template: params.template,
      }).catch(() => {});
    }
    return {
      sent: false,
      status: 'SKIPPED_UNCONFIGURED',
      error:
        'Email sender is not configured yet. Configure Gmail App Password or SMTP in the Founders Portal (/founders).',
    };
  }

  const formattedFrom = transportCfg.fromName
    ? `"${transportCfg.fromName.replace(/"/g, '')}" <${transportCfg.fromEmail}>`
    : transportCfg.fromEmail;

  try {
    if (transportCfg.provider === 'RESEND_API') {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${transportCfg.secret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: formattedFrom,
          to: [toClean],
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
      });
      const payload: any = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(payload?.message || `Resend API HTTP ${resp.status}`);
      }
      if (params.userId) {
        await logActivity(params.userId, 'EMAIL_DISPATCH_SENT', {
          to: toClean,
          template: params.template,
          provider: 'RESEND_API',
          messageId: payload?.id,
        }).catch(() => {});
      }
      return {
        sent: true,
        status: 'SENT',
        provider: 'RESEND_API',
        messageId: payload?.id,
      };
    }

    const transporter = nodemailer.createTransport({
      host: transportCfg.smtpHost,
      port: transportCfg.smtpPort,
      secure: transportCfg.smtpSecure,
      auth: {
        user: transportCfg.smtpUser,
        pass: transportCfg.secret,
      },
    });

    const info = await transporter.sendMail({
      from: formattedFrom,
      to: toClean,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });

    if (params.userId) {
      await logActivity(params.userId, 'EMAIL_DISPATCH_SENT', {
        to: toClean,
        template: params.template,
        provider: transportCfg.provider,
        messageId: info.messageId,
      }).catch(() => {});
    }

    return {
      sent: true,
      status: 'SENT',
      provider: transportCfg.provider,
      messageId: info.messageId,
    };
  } catch (err: any) {
    const errMsg = err?.message || 'Failed to send email.';
    if (params.userId) {
      await logActivity(params.userId, 'EMAIL_DISPATCH_FAILED', {
        to: toClean,
        template: params.template,
        provider: transportCfg.provider,
        error: errMsg,
      }).catch(() => {});
    }
    return {
      sent: false,
      status: 'FAILED',
      provider: transportCfg.provider,
      error: errMsg,
    };
  }
}

export function wrapGenVEmailHtml(params: {
  badgeText: string;
  badgeColor: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
}): string {
  const ctaBlock =
    params.ctaLabel && params.ctaUrl
      ? `<div style="margin:28px 0 8px;">
           <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;padding:13px 26px;border-radius:12px;background:linear-gradient(90deg,#e11d48,#ef4444);color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;">
             ${escapeHtml(params.ctaLabel)}
           </a>
         </div>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:24px 12px;background-color:#090A0F;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f1f5f9;">
  <div style="max-width:560px;margin:0 auto;background-color:#11131C;border:1px solid #1e293b;border-radius:20px;padding:32px 28px;">
    <div style="margin-bottom:20px;">
      <span style="font-size:22px;font-weight:900;letter-spacing:-0.5px;color:#ffffff;">GEN <span style="color:#f43f5e;">V</span></span>
      <span style="display:inline-block;margin-left:10px;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;background:${params.badgeColor};color:#ffffff;vertical-align:middle;">
        ${escapeHtml(params.badgeText)}
      </span>
    </div>
    <h1 style="margin:0 0 16px;font-size:21px;line-height:1.35;font-weight:800;color:#ffffff;">
      ${escapeHtml(params.heading)}
    </h1>
    <div style="font-size:14px;line-height:1.68;color:#cbd5e1;">
      ${params.bodyHtml}
    </div>
    ${ctaBlock}
    <hr style="border:none;border-top:1px solid #1e293b;margin:28px 0 16px;" />
    <div style="font-size:12px;color:#64748b;line-height:1.5;">
      GEN V (Generation Value) · 3 New YouTube Subscribers Every Day · 1,000 in 360 Days
    </div>
    <div style="font-size:12px;color:#64748b;line-height:1.5;margin-top:8px;">
      Need assistance? Contact us at
      <a href="mailto:hello@joingenv.com" style="color:#94a3b8;text-decoration:underline;">hello@joingenv.com</a>.
    </div>
  </div>
</body>
</html>`;
}

/**
 * Email #1: Sent upon completing account creation setup while payment is awaiting approval.
 * Includes a warm Welcome to GEN V message + clear notice that payment is awaiting approval
 * and access to sign in will be granted as soon as payment is approved.
 */
export async function sendWelcomeAwaitingApprovalEmail(params: {
  userId: string;
  toEmail: string;
  creatorName: string;
  planLabel?: string | null;
  amountNgn?: number | null;
  appOrigin?: string;
}): Promise<EmailDispatchResult> {
  const name = params.creatorName?.trim() || 'Creator';
  const origin = resolveProductionOrigin(params.appOrigin || 'https://gen-v-nine.vercel.app');
  const planSummary =
    params.planLabel && params.amountNgn
      ? `${params.planLabel} (₦${Number(params.amountNgn).toLocaleString()})`
      : params.planLabel || 'GEN V Membership';

  const subject = 'Welcome to Gen V — Your Payment Is Awaiting Verification';
  const text = [
    `Welcome to GEN V, ${name}!`,
    '',
    'We are thrilled to welcome you to GEN V (Generation Value) — our collaborative creator community built to help you stay consistent and grow by 3 new YouTube subscribers every day toward 1,000 subscribers in 360 days.',
    '',
    'Your account setup steps and payment receipt have been received.',
    '',
    `Payment Status (${planSummary}): Awaiting Verification`,
    'Your payment is currently awaiting verification by our team. You will be able to sign in and enter your GEN V dashboard as soon as this verification is completed, and you will be notified via this email address.',
    '',
    `Platform URL: ${origin}`,
    '',
    '— The GEN V Team',
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;">Hello <strong style="color:#ffffff;">${escapeHtml(name)}</strong>,</p>
    <p style="margin:0 0 14px;">
      <strong>Welcome to GEN V (Generation Value)!</strong> We are excited to have you join a disciplined community of YouTube creators committed to consistent publishing, authentic reciprocity, and landing <strong>3 new subscribers every day — 1,000 in 360 days</strong>.
    </p>
    <p style="margin:0 0 16px;">
      You have completed your account creation setup, and your payment receipt for <strong style="color:#ffffff;">${escapeHtml(planSummary)}</strong> has been received.
    </p>
    <div style="padding:16px 18px;border-radius:14px;background-color:#1c1917;border:1px solid #f59e0b55;margin:18px 0;">
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#fbbf24;margin-bottom:6px;">
        Payment Awaiting Verification
      </div>
      <div style="color:#fde68a;font-size:13.5px;line-height:1.6;">
        Your payment is currently awaiting verification by our team. You will be able to sign in and enter your GEN V dashboard as soon as verification is completed, and you will be notified at this email address (<strong>${escapeHtml(params.toEmail)}</strong>).
      </div>
    </div>
    <p style="margin:14px 0 0;">
      Keep an eye on your inbox — as soon as a Founder completes verification of your payment, we will email you right away so you can sign in and start growing!
    </p>
  `;

  return sendEmail({
    userId: params.userId,
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: 'Awaiting Verification',
      badgeColor: '#d97706',
      heading: `Welcome to Gen V, ${name}!`,
      bodyHtml,
    }),
    template: 'WELCOME_PAYMENT_AWAITING_APPROVAL',
  });
}

/**
 * Email #2: Sent immediately when a Founder approves a creator's payment receipt.
 * Notifies the creator that their payment is now approved and they can proceed to sign in and access their dashboard.
 */
export async function sendPaymentApprovedEmail(params: {
  userId: string;
  toEmail: string;
  creatorName: string;
  planLabel: string;
  amountNgn: number;
  appOrigin?: string;
}): Promise<EmailDispatchResult> {
  const name = params.creatorName?.trim() || 'Creator';
  const origin = resolveProductionOrigin(params.appOrigin || 'https://gen-v-nine.vercel.app');
  const formattedAmount = `₦${Number(params.amountNgn || 0).toLocaleString()}`;

  const subject = 'Your Gen V Payment Has Been Verified — You\'re In!';
  const text = [
    `Hello ${name},`,
    '',
    `Great news! Your GEN V payment for ${params.planLabel} (${formattedAmount}) is now approved.`,
    '',
    'Your login access has been activated — you can now proceed to sign in and access your GEN V creator dashboard, Pod placement, and Daily Actions:',
    origin,
    '',
    'Welcome aboard, and let’s grow together!',
    '— The GEN V Team',
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;">Hello <strong style="color:#ffffff;">${escapeHtml(name)}</strong>,</p>
    <div style="padding:16px 18px;border-radius:14px;background-color:#052e16;border:1px solid #10b98166;margin:14px 0 18px;">
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#34d399;margin-bottom:6px;">
        Payment Approved — Access Granted
      </div>
      <div style="color:#d1fae5;font-size:13.5px;line-height:1.6;">
        Your payment for <strong>${escapeHtml(params.planLabel)} (${escapeHtml(formattedAmount)})</strong> is now approved! You can now proceed to sign in and access your GEN V creator dashboard.
      </div>
    </div>
    <p style="margin:0 0 8px;">
      Click the button below to sign in with your Google account and access your Pod, Daily Actions, and 360-day growth tracker.
    </p>
  `;

  return sendEmail({
    userId: params.userId,
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: 'Payment Approved',
      badgeColor: '#059669',
      heading: 'Your Payment Is Approved — Welcome In!',
      bodyHtml,
      ctaLabel: 'Sign In & Access Your Dashboard',
      ctaUrl: origin,
    }),
    template: 'PAYMENT_APPROVED_ACCESS_GRANTED',
  });
}

export async function sendFounderTestEmail(params: {
  founderUserId: string;
  toEmail: string;
  appOrigin?: string;
}): Promise<EmailDispatchResult> {
  const origin = resolveProductionOrigin(params.appOrigin || 'https://gen-v-nine.vercel.app');
  const subject = 'GEN V Email Notification Test — Connected Successfully';
  const text = `Your GEN V outbound email notifications are live and working properly on ${origin}. Creators will now automatically receive Welcome + Awaiting Approval and Payment Approved emails.`;
  const bodyHtml = `
    <p style="margin:0 0 12px;">
      Your <strong>GEN V</strong> outbound email sender is properly configured and delivering emails to creator inboxes.
    </p>
    <p style="margin:0;">
      Creators will automatically receive:
      <br />• <strong>Welcome + Payment Awaiting Approval</strong> emails when completing account setup
      <br />• <strong>Payment Approved — Sign In to Dashboard</strong> emails as soon as a Founder approves their payment
    </p>
  `;
  return sendEmail({
    userId: params.founderUserId,
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: 'Test Passed',
      badgeColor: '#059669',
      heading: 'GEN V Email Notifications Connected!',
      bodyHtml,
      ctaLabel: 'Open GEN V',
      ctaUrl: origin,
    }),
    template: 'FOUNDER_TEST_EMAIL',
  });
}

// ---------------------------------------------------------------------------
// Idempotency & Delivery Logging
// ---------------------------------------------------------------------------

/** Build a stable idempotency key so the same event never produces a duplicate email. */
export function buildIdempotencyKey(prefix: string, parts: Array<string | number | null | undefined>): string {
  const cleaned = parts
    .map((p) => (p === null || p === undefined ? '' : String(p).trim().toLowerCase()))
    .filter(Boolean);
  return `${prefix}:${cleaned.join('|')}`;
}

interface TrackedEmailParams {
  userId?: string | null;
  to: string;
  subject: string;
  text: string;
  html: string;
  template: string;
  idempotencyKey: string;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
}

/** Returns true if this idempotency key was already successfully sent/captured (duplicate). */
export async function isDuplicateEmail(idempotencyKey: string): Promise<boolean> {
  try {
    const res = await query<{ status: string }>(
      `SELECT status FROM email_logs WHERE idempotency_key = $1`,
      [idempotencyKey]
    );
    const row = res.rows[0];
    if (!row) return false;
    return ['SENT', 'CAPTURED_MEMORY'].includes(row.status);
  } catch {
    return false;
  }
}

async function recordEmailOutcome(params: {
  idempotencyKey: string;
  recipientEmail: string;
  recipientUserId?: string | null;
  emailType: string;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
  status: string;
  provider?: string | null;
  messageId?: string | null;
  failureReason?: string | null;
  attempts?: number;
}): Promise<void> {
  await query(
    `INSERT INTO email_logs (
       idempotency_key, recipient_email, recipient_user_id, email_type,
       related_entity_type, related_entity_id, status, provider, message_id,
       failure_reason, attempts, retry_count, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 0, NOW())
     ON CONFLICT (idempotency_key) DO UPDATE SET
       status = EXCLUDED.status,
       provider = EXCLUDED.provider,
       message_id = EXCLUDED.message_id,
       failure_reason = EXCLUDED.failure_reason,
       attempts = email_logs.attempts + 1,
       updated_at = NOW()`,
    [
      params.idempotencyKey,
      params.recipientEmail,
      params.recipientUserId || null,
      params.emailType,
      params.relatedEntityType || null,
      params.relatedEntityId || null,
      params.status,
      params.provider || null,
      params.messageId || null,
      params.failureReason || null,
      params.attempts ?? 1,
    ]
  ).catch(() => {});
}

/**
 * Send an email with idempotency + delivery logging.
 * If the same idempotency key was already sent successfully, the email is skipped
 * (preventing duplicate confirmation emails on resubmit / refresh / reprocess).
 */
export async function sendTrackedEmail(
  params: TrackedEmailParams
): Promise<EmailDispatchResult> {
  if (await isDuplicateEmail(params.idempotencyKey)) {
    return {
      sent: false,
      status: 'SKIPPED_DUPLICATE',
      error: 'An email for this event was already sent.',
    };
  }

  const result = await sendEmail({
    userId: params.userId,
    to: params.to,
    subject: params.subject,
    text: params.text,
    html: params.html,
    template: params.template,
  });

  await recordEmailOutcome({
    idempotencyKey: params.idempotencyKey,
    recipientEmail: params.to,
    recipientUserId: params.userId,
    emailType: params.template,
    relatedEntityType: params.relatedEntityType,
    relatedEntityId: params.relatedEntityId,
    status: result.status,
    provider: result.provider,
    messageId: result.messageId,
    failureReason: result.error,
    attempts: 1,
  });

  return result;
}
