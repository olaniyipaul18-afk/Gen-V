import {
  sendTrackedEmail,
  wrapGenVEmailHtml,
  buildIdempotencyKey,
  type EmailDispatchResult,
} from './email.js';
import { resolveProductionOrigin } from './youtube.js';

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const DEFAULT_ORIGIN = 'https://gen-v-nine.vercel.app';

// ---------------------------------------------------------------------------
// 1. Waitlist Registration Confirmation
// ---------------------------------------------------------------------------
export async function sendWaitlistConfirmationEmail(params: {
  toEmail: string;
  fullName: string;
  appOrigin?: string;
}): Promise<EmailDispatchResult> {
  const name = params.fullName?.trim() || 'there';
  const origin = resolveProductionOrigin(params.appOrigin || DEFAULT_ORIGIN);
  const subject = "Welcome to Gen V — We've Received Your Registration!";

  const text = [
    `Hi ${name},`,
    '',
    'Thank you for your interest in Gen V! We have received your waitlist registration.',
    '',
    'Gen V is a collaborative creator community built to help you stay consistent, grow against all odds, and land 3 new YouTube subscribers every day toward 1,000 in 360 days.',
    '',
    'Gen V operations officially start in January. We will notify you the moment you can create your account, so keep an eye on your inbox for further updates.',
    '',
    'Welcome to the Gen V community — we look forward to having you with us.',
    '',
    '— The Gen V Team',
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;">Hi <strong style="color:#ffffff;">${escapeHtml(name)}</strong>,</p>
    <p style="margin:0 0 14px;">
      <strong>Thank you for your interest in Gen V!</strong> We have received your waitlist registration and added you to the list.
    </p>
    <p style="margin:0 0 14px;">
      Gen V is a collaborative creator community built to help you stay consistent, grow against all odds, and land
      <strong>3 new YouTube subscribers every day</strong> toward 1,000 in 360 days.
    </p>
    <div style="padding:16px 18px;border-radius:14px;background-color:#1c1917;border:1px solid #f59e0b55;margin:18px 0;">
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#fbbf24;margin-bottom:6px;">
        Gen V Launches in January
      </div>
      <div style="color:#fde68a;font-size:13.5px;line-height:1.6;">
        Gen V operations officially start in January. We will notify you the moment you can create your account, so keep an eye on your inbox for further updates.
      </div>
    </div>
    <p style="margin:14px 0 0;">
      Welcome to the Gen V community — we look forward to having you with us.
    </p>
  `;

  return sendTrackedEmail({
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: 'Waitlist Confirmed',
      badgeColor: '#059669',
      heading: `Welcome to Gen V, ${name}!`,
      bodyHtml,
      ctaLabel: 'Join the Waitlist Page',
      ctaUrl: origin,
    }),
    template: 'WAITLIST_CONFIRMATION',
    idempotencyKey: buildIdempotencyKey('waitlist_confirmation', [params.toEmail]),
    relatedEntityType: 'waitlist_submissions',
    relatedEntityId: params.toEmail,
  });
}

// ---------------------------------------------------------------------------
// 1b. Account Created — Welcome (activities operational by January)
// ---------------------------------------------------------------------------
export async function sendAccountWelcomeEmail(params: {
  userId: string;
  toEmail: string;
  creatorName: string;
  appOrigin?: string;
}): Promise<EmailDispatchResult> {
  const name = params.creatorName?.trim() || 'Creator';
  const origin = resolveProductionOrigin(params.appOrigin || DEFAULT_ORIGIN);
  const subject = 'Welcome to Gen V — Your Account Is Created';

  const text = [
    `Hi ${name},`,
    '',
    'Welcome to Gen V! Your account has been created successfully and you are now part of the community.',
    '',
    'You can now sign in and complete your onboarding to explore your Gen V workspace, set up your creator profile, and connect your YouTube channel.',
    '',
    'Please note: Gen V activities — including daily subscriber assignments and the 360-day growth system — will be fully operational by January. Until then, your account is set up and ready, but assignments will not begin.',
    '',
    `Platform URL: ${origin}`,
    '',
    'We are excited to have you with us as we build toward launch.',
    '— The Gen V Team',
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;">Hi <strong style="color:#ffffff;">${escapeHtml(name)}</strong>,</p>
    <p style="margin:0 0 14px;">
      <strong>Welcome to Gen V!</strong> Your account has been created successfully and you are now part of the community.
    </p>
    <p style="margin:0 0 14px;">
      You can now sign in and complete your onboarding to explore your Gen V workspace, set up your creator
      profile, and connect your YouTube channel.
    </p>
    <div style="padding:16px 18px;border-radius:14px;background-color:#1c1917;border:1px solid #f59e0b55;margin:18px 0;">
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#fbbf24;margin-bottom:6px;">
        Gen V Activities Launch in January
      </div>
      <div style="color:#fde68a;font-size:13.5px;line-height:1.6;">
        Gen V activities — including daily subscriber assignments and the 360-day growth system — will be
        <strong>fully operational by January</strong>. Until then, your account is set up and ready, but assignments
        will not begin.
      </div>
    </div>
    <p style="margin:0;">
      We are excited to have you with us as we build toward launch.
    </p>
  `;

  return sendTrackedEmail({
    userId: params.userId,
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: 'Account Created',
      badgeColor: '#059669',
      heading: `Welcome to Gen V, ${name}!`,
      bodyHtml,
      ctaLabel: 'Sign In to Gen V',
      ctaUrl: origin,
    }),
    template: 'ACCOUNT_WELCOME',
    idempotencyKey: buildIdempotencyKey('account_welcome', [params.userId]),
    relatedEntityType: 'users',
    relatedEntityId: params.userId,
  });
}

// ---------------------------------------------------------------------------
// 2. Payment Rejected / Requires Correction
// ---------------------------------------------------------------------------
export async function sendPaymentRejectedEmail(params: {
  userId: string;
  toEmail: string;
  creatorName: string;
  planLabel: string;
  rejectionReason: string;
  appOrigin?: string;
}): Promise<EmailDispatchResult> {
  const name = params.creatorName?.trim() || 'Creator';
  const origin = resolveProductionOrigin(params.appOrigin || DEFAULT_ORIGIN);
  const subject = 'Action Required: Your Gen V Payment Verification';

  const text = [
    `Hi ${name},`,
    '',
    `Your submitted payment proof for the ${params.planLabel} plan could not be verified.`,
    '',
    `Reason provided: ${params.rejectionReason}`,
    '',
    'Please sign in to your Gen V account and upload a corrected payment screenshot so our leadership team can complete the verification.',
    '',
    `Platform URL: ${origin}`,
    '',
    '— The Gen V Team',
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;">Hi <strong style="color:#ffffff;">${escapeHtml(name)}</strong>,</p>
    <div style="padding:16px 18px;border-radius:14px;background-color:#2a1414;border:1px solid #ef444466;margin:14px 0 18px;">
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#f87171;margin-bottom:6px;">
        Payment Verification — Action Required
      </div>
      <div style="color:#fecaca;font-size:13.5px;line-height:1.6;">
        Your submitted payment proof for the <strong>${escapeHtml(params.planLabel)}</strong> plan could not be verified.
      </div>
    </div>
    <p style="margin:0 0 8px;">
      <strong>Reason provided:</strong> ${escapeHtml(params.rejectionReason)}
    </p>
    <p style="margin:0 0 14px;">
      Please sign in to your Gen V account and upload a corrected payment screenshot so our leadership team can complete the verification. Your account remains restricted until verification is complete.
    </p>
  `;

  return sendTrackedEmail({
    userId: params.userId,
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: 'Action Required',
      badgeColor: '#b91c1c',
      heading: 'Your Gen V Payment Needs Correction',
      bodyHtml,
      ctaLabel: 'Sign In & Resubmit Payment',
      ctaUrl: origin,
    }),
    template: 'PAYMENT_REJECTED',
    idempotencyKey: buildIdempotencyKey('payment_rejected', [params.userId, params.planLabel, params.rejectionReason]),
    relatedEntityType: 'payment_submissions',
    relatedEntityId: params.userId,
  });
}

// ---------------------------------------------------------------------------
// 3. Account Approved
// ---------------------------------------------------------------------------
export async function sendAccountApprovedEmail(params: {
  userId: string;
  toEmail: string;
  creatorName: string;
  appOrigin?: string;
}): Promise<EmailDispatchResult> {
  const name = params.creatorName?.trim() || 'Creator';
  const origin = resolveProductionOrigin(params.appOrigin || DEFAULT_ORIGIN);
  const subject = 'Your Gen V Account Has Been Approved';

  const text = [
    `Hi ${name},`,
    '',
    'Great news — your Gen V account has been approved.',
    '',
    'You can now sign in and access your Gen V workspace.',
    `Platform URL: ${origin}`,
    '',
    'Welcome aboard!',
    '— The Gen V Team',
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;">Hi <strong style="color:#ffffff;">${escapeHtml(name)}</strong>,</p>
    <div style="padding:16px 18px;border-radius:14px;background-color:#052e16;border:1px solid #10b98166;margin:14px 0 18px;">
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#34d399;margin-bottom:6px;">
        Account Approved
      </div>
      <div style="color:#d1fae5;font-size:13.5px;line-height:1.6;">
        Your Gen V account has been approved. You can now sign in and access your workspace.
      </div>
    </div>
  `;

  return sendTrackedEmail({
    userId: params.userId,
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: 'Account Approved',
      badgeColor: '#059669',
      heading: 'Your Gen V Account Is Approved',
      bodyHtml,
      ctaLabel: 'Sign In',
      ctaUrl: origin,
    }),
    template: 'ACCOUNT_APPROVED',
    idempotencyKey: buildIdempotencyKey('account_approved', [params.userId]),
    relatedEntityType: 'users',
    relatedEntityId: params.userId,
  });
}

// ---------------------------------------------------------------------------
// 4. Account Rejected
// ---------------------------------------------------------------------------
export async function sendAccountRejectedEmail(params: {
  userId: string;
  toEmail: string;
  creatorName: string;
  reason?: string | null;
  appOrigin?: string;
}): Promise<EmailDispatchResult> {
  const name = params.creatorName?.trim() || 'Creator';
  const origin = resolveProductionOrigin(params.appOrigin || DEFAULT_ORIGIN);
  const subject = 'Update on Your Gen V Account Application';

  const text = [
    `Hi ${name},`,
    '',
    'Your Gen V account application was not approved at this time.',
    params.reason ? `Reason: ${params.reason}` : '',
    '',
    'If you believe this decision needs review, please reach out to the Gen V team.',
    `Platform URL: ${origin}`,
    '',
    '— The Gen V Team',
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;">Hi <strong style="color:#ffffff;">${escapeHtml(name)}</strong>,</p>
    <div style="padding:16px 18px;border-radius:14px;background-color:#2a1414;border:1px solid #ef444466;margin:14px 0 18px;">
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#f87171;margin-bottom:6px;">
        Account Application Update
      </div>
      <div style="color:#fecaca;font-size:13.5px;line-height:1.6;">
        Your Gen V account application was not approved at this time.
      </div>
    </div>
    ${params.reason ? `<p style="margin:0 0 14px;"><strong>Reason:</strong> ${escapeHtml(params.reason)}</p>` : ''}
    <p style="margin:0;">If you believe this decision needs review, please reach out to the Gen V team.</p>
  `;

  return sendTrackedEmail({
    userId: params.userId,
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: 'Application Update',
      badgeColor: '#b91c1c',
      heading: 'Update on Your Gen V Account',
      bodyHtml,
      ctaLabel: 'Visit Gen V',
      ctaUrl: origin,
    }),
    template: 'ACCOUNT_REJECTED',
    idempotencyKey: buildIdempotencyKey('account_rejected', [params.userId, params.reason || '']),
    relatedEntityType: 'users',
    relatedEntityId: params.userId,
  });
}

// ---------------------------------------------------------------------------
// 5. Password Reset
// ---------------------------------------------------------------------------
export async function sendPasswordResetEmail(params: {
  userId: string;
  toEmail: string;
  resetUrl: string;
  appOrigin?: string;
}): Promise<EmailDispatchResult> {
  const origin = resolveProductionOrigin(params.appOrigin || DEFAULT_ORIGIN);
  const subject = 'Reset Your Gen V Password';

  const text = [
    'We received a request to reset the password for your Gen V account.',
    '',
    'Click the button below to choose a new password. This link is secure and time-limited, and can be used only once.',
    params.resetUrl,
    '',
    'If you did not request a password reset, you can safely ignore this email — your account will remain unchanged.',
    '',
    '— The Gen V Team',
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;">
      We received a request to reset the password for your Gen V account.
    </p>
    <p style="margin:0 0 18px;">
      Click the button below to choose a new password. This link is secure, time-limited, and can be used only once.
    </p>
  `;

  return sendTrackedEmail({
    userId: params.userId,
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: 'Password Reset',
      badgeColor: '#d97706',
      heading: 'Reset Your Gen V Password',
      bodyHtml,
      ctaLabel: 'Reset My Password',
      ctaUrl: params.resetUrl,
    }),
    template: 'PASSWORD_RESET',
    idempotencyKey: buildIdempotencyKey('password_reset', [params.userId, params.resetUrl]),
    relatedEntityType: 'users',
    relatedEntityId: params.userId,
  });
}

// ---------------------------------------------------------------------------
// 6. Founder / Admin Leader Notification
// ---------------------------------------------------------------------------
export async function sendLeaderNotificationEmail(params: {
  toEmail: string;
  leaderName: string;
  eventLabel: string;
  details: string;
  appOrigin?: string;
}): Promise<EmailDispatchResult> {
  const name = params.leaderName?.trim() || 'Leader';
  const origin = resolveProductionOrigin(params.appOrigin || DEFAULT_ORIGIN);
  const subject = `GEN V Leadership Alert: ${params.eventLabel}`;

  const text = [
    `Hi ${name},`,
    '',
    `A new GEN V leadership notification: ${params.eventLabel}.`,
    '',
    params.details,
    '',
    `Open the dashboard to review: ${origin}`,
    '',
    '— The Gen V Team',
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;">Hi <strong style="color:#ffffff;">${escapeHtml(name)}</strong>,</p>
    <div style="padding:16px 18px;border-radius:14px;background-color:#1c1917;border:1px solid #f59e0b55;margin:14px 0 18px;">
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#fbbf24;margin-bottom:6px;">
        Leadership Notification
      </div>
      <div style="color:#fde68a;font-size:13.5px;line-height:1.6;">
        <strong>${escapeHtml(params.eventLabel)}</strong>
      </div>
    </div>
    <p style="margin:0 0 14px;">${escapeHtml(params.details)}</p>
  `;

  return sendTrackedEmail({
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: 'Leadership',
      badgeColor: '#d97706',
      heading: `GEN V Leadership Alert: ${params.eventLabel}`,
      bodyHtml,
      ctaLabel: 'Open Dashboard',
      ctaUrl: origin,
    }),
    template: 'LEADER_NOTIFICATION',
    idempotencyKey: buildIdempotencyKey('leader_notification', [params.toEmail, params.eventLabel, params.details]),
  });
}

// ---------------------------------------------------------------------------
// 7. Broadcast Message
// ---------------------------------------------------------------------------
export async function sendBroadcastEmail(params: {
  userId: string;
  toEmail: string;
  recipientName: string;
  subject: string;
  body: string;
  appOrigin?: string;
  relatedEntityId?: string | null;
}): Promise<EmailDispatchResult> {
  const name = params.recipientName?.trim() || 'Creator';
  const subject = `[GEN V Broadcast] ${params.subject}`;

  const text = [
    `Hi ${name},`,
    '',
    `A new GEN V broadcast has been delivered to you:`,
    '',
    `${params.subject}`,
    '',
    params.body,
    '',
    '— The Gen V Team',
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;">Hi <strong style="color:#ffffff;">${escapeHtml(name)}</strong>,</p>
    <div style="padding:16px 18px;border-radius:14px;background-color:#11131C;border:1px solid #1e293b;margin:14px 0 18px;">
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#f43f5e;margin-bottom:8px;">
        GEN V Broadcast
      </div>
      <div style="color:#e2e8f0;font-size:14px;font-weight:700;margin-bottom:10px;">
        ${escapeHtml(params.subject)}
      </div>
      <div style="color:#cbd5e1;font-size:14px;line-height:1.7;white-space:pre-wrap;">
        ${escapeHtml(params.body)}
      </div>
    </div>
  `;

  return sendTrackedEmail({
    userId: params.userId,
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: 'Broadcast',
      badgeColor: '#e11d48',
      heading: `GEN V Broadcast: ${params.subject}`,
      bodyHtml,
    }),
    template: 'BROADCAST_EMAIL',
    idempotencyKey: buildIdempotencyKey('broadcast_email', [params.userId, params.subject, params.body]),
    relatedEntityType: 'messages',
    relatedEntityId: params.relatedEntityId || null,
  });
}
