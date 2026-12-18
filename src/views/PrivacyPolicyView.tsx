import React, { useEffect, useState } from 'react';
import { ArrowLeft, ShieldCheck, Mail } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';

interface PrivacyPolicyProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

export function PrivacyPolicyView({ theme, onToggleTheme }: PrivacyPolicyProps) {
  return (
    <div className="min-h-screen bg-[#090A0F] text-slate-100 antialiased">
      {/* Header */}
      <header className="sticky top-0 z-40 h-16 border-b border-slate-900 bg-[#0D0F17]/95 backdrop-blur-xl px-4 sm:px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              window.history.pushState({}, '', '/');
              window.location.reload();
            }}
            className="p-2 rounded-lg border border-slate-800 text-slate-400 hover:text-white transition"
            title="Back to GEN V"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <BrandLogo size="sm" />
          <span className="px-2.5 py-0.5 rounded-full bg-slate-800/60 border border-slate-700 text-slate-400 text-[11px] font-medium">
            Privacy Policy
          </span>
        </div>
        <button
          onClick={onToggleTheme}
          className="p-2 rounded-lg border border-slate-800 text-slate-300 hover:text-white"
          title="Toggle theme"
        >
          {theme === 'dark' ? (
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
              <circle cx="12" cy="12" r="4" />
              <path strokeLinecap="round" d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
          ) : (
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
            </svg>
          )}
        </button>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
        <div className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-6 studio-surface mb-8">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] font-semibold mb-3">
              <ShieldCheck className="w-3.5 h-3.5" />
              Nigeria Data Protection Act (NDPA) Compliant
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold">Privacy Policy</h1>
            <p className="text-sm text-slate-400 mt-2">
              Gen V — Creator Community & Growth Operating System
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Last updated: December 18, 2026
            </p>
          </div>
        </div>

        <div className="space-y-10">
          {/* 1. Introduction */}
          <Section number="1" title="Introduction and Scope">
            <p>
              Gen V ("GEN V", "we", "our", or "us") is a creator community and growth operating
              system for YouTube creators. We help creators stay consistent, grow their channels
              through genuine peer discovery, and track their growth over a 360-day cycle.
            </p>
            <p>
              This Privacy Policy explains what information GEN V collects, how we use it, how we
              protect it, and the choices you have over your personal data. This policy applies to
              all information collected through the GEN V website and application at{' '}
              <span className="font-medium text-slate-300">joingenv.com</span>, including pages you
              visit without an account (such as the landing page and waitlist) and areas where you
              create an account and connect your YouTube channel.
            </p>
            <p>
              By using GEN V, you agree to the practices described in this policy. If you do not
              agree, please do not use the platform.
            </p>
          </Section>

          {/* 2. Information collected during registration */}
          <Section number="2" title="Information Collected During Account Registration">
            <p>
              When you create a GEN V account, we collect the information necessary to establish and
              maintain your account. This includes:
            </p>
            <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-300">
              <li>
                <strong className="text-slate-100">Email address</strong> — used as your primary
                account identifier and for authentication.
              </li>
              <li>
                <strong className="text-slate-100">Google account identity</strong> — when you sign
                in with Google, we receive your Google-verified email address, Google account
                subject ID, and basic profile information (name and avatar, if you choose to share
                them).
              </li>
              <li>
                <strong className="text-slate-100">Referrer phone number (optional)</strong> — if you
                join through a referral, the phone number of the person who referred you, used to
                validate the referral relationship.
              </li>
            </ul>
            <p className="text-sm text-slate-400">
              GEN V does not ask for or store your Google password. All Google sign-in happens
              directly through Google's official OAuth 2.0 authorization screen.
            </p>
          </Section>

          {/* 3. Personal information and profile details */}
          <Section number="3" title="Personal Information and Profile Details">
            <p>
              After registration, you may provide additional profile information to personalize your
              GEN V experience. This includes:
            </p>
            <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-300">
              <li>Display name and full name</li>
              <li>Country and city</li>
              <li>Time zone</li>
              <li>Bio or channel description</li>
              <li>WhatsApp phone number and, optionally, an alternative phone number</li>
              <li>Content niche, sub-niche, and posting frequency preferences</li>
            </ul>
            <p className="text-sm text-slate-400">
              Phone numbers you provide are encrypted at rest and are visible only to your Pod
              Leader and Platform Administrators, where they are used for accountability support and
              referral validation.
            </p>
            <p className="text-sm text-slate-400">
              You may also record the dates you publish videos (video logs) and track your growth
              metrics within the platform.
            </p>
          </Section>

          {/* 4. Google account authentication */}
          <Section number="4" title="Google Account Authentication and Sign-In">
            <p>
              GEN V uses Google OAuth 2.0 with OpenID Connect and PKCE (Proof Key for Code
              Exchange) for sign-in and account creation. When you choose to sign in with Google:
            </p>
            <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-300">
              <li>
                You are redirected to Google's official authorization screen to grant GEN V
                permission to access certain information from your Google account.
              </li>
              <li>
                We receive a Google-verified email address, your Google account subject ID, and the
                profile details (name, avatar) you authorize.
              </li>
              <li>
                GEN V receives an authorization code from Google, exchanges it server-side for
                short-lived access and refresh tokens, and stores the access token in an
                encrypted form to maintain your session.
              </li>
            </ul>
            <p className="text-sm text-slate-400">
              GEN V never sees or stores your Google password. You can revoke GEN V's access to your
              Google account at any time through your Google account security settings.
            </p>
          </Section>

          {/* 5. YouTube account connection */}
          <Section number="5" title="YouTube Account Connection and YouTube Data API Integration">
            <p>
              GEN V integrates with the YouTube Data API v3 to verify ownership of your YouTube
              channel and to track your channel growth. To connect your YouTube channel, you grant
              GEN V read-only access to your YouTube account using the{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[11px] text-sky-300">
                youtube.readonly
              </code>{' '}
              OAuth scope.
            </p>
            <p>
              This integration allows GEN V to verify that you own the YouTube channel you
              declare, and to display and track channel-level metrics.
            </p>
          </Section>

          {/* 6. Information accessed through YouTube */}
          <Section number="6" title="Information Accessed Through YouTube When You Connect Your Channel">
            <p>
              When you connect your YouTube channel and grant the{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[11px] text-sky-300">
                youtube.readonly
              </code>{' '}
              permission, GEN V accesses the following YouTube channel information via the YouTube
              Data API v3:
            </p>
            <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-300">
              <li>Channel ID and channel URL / handle (custom URL)</li>
              <li>Channel title (name)</li>
              <li>Channel description</li>
              <li>Channel thumbnail image URL</li>
              <li>Channel statistics: subscriber count, video count, and total view count</li>
            </ul>
            <p className="text-sm text-slate-400">
              GEN V does not access your YouTube video content, watch history, private data, or any
              information outside the channel-level metadata listed above. The YouTube access token
              is stored in encrypted form and is used solely to retrieve this channel-level
              information for verification and growth tracking.
            </p>
            <p className="text-sm text-slate-400">
              If you disconnect your YouTube channel or revoke the YouTube permission through your
              Google account settings, GEN V will no longer be able to access your YouTube channel
              information.
            </p>
          </Section>

          {/* 7. How information is used */}
          <Section number="7" title="How Collected Information Is Used">
            <p>GEN V uses the information it collects to:</p>
            <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-300">
              <li>Create, maintain, and authenticate your GEN V account</li>
              <li>Verify ownership of your YouTube channel</li>
              <li>Display your channel metrics (subscriber count, video count, views) for growth tracking</li>
              <li>Assign you to a peer growth pod and facilitate genuine peer discovery</li>
              <li>Deliver daily accountability tasks and growth-tracking features</li>
              <li>Process and verify subscription payments</li>
              <li>Send transactional and account-related emails (e.g., waitlist confirmation, payment status updates, account notifications)</li>
              <li>Provide support and respond to your enquiries</li>
              <li>Maintain platform security, prevent abuse, and enforce community rules</li>
            </ul>
          </Section>

          {/* 8. Storage, protection, retention */}
          <Section number="8" title="How User Information Is Stored, Protected, and Retained">
            <p>
              <strong className="text-slate-100">Storage:</strong> Your information is stored in a
              secure cloud database. Sensitive fields, including phone numbers and OAuth access
              tokens, are encrypted at rest before being stored.
            </p>
            <p>
              <strong className="text-slate-100">Protection:</strong> GEN V uses industry-standard
              security measures, including encrypted storage of sensitive data, secure session
              tokens, and restricted access controls. Access to user data is limited to personnel
              and systems that require it to operate the platform.
            </p>
            <p>
              <strong className="text-slate-100">Retention:</strong> We retain your personal data
              no longer than necessary for the purposes for which it was collected, in line with
              the Nigeria Data Protection Act (NDPA). Our retention schedule is as follows:
            </p>
            <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-300">
              <li>
                <strong className="text-slate-100">Account, profile, YouTube-connection and
                growth data</strong> — retained while your account is active and permanently
                deleted when you delete your account.
              </li>
              <li>
                <strong className="text-slate-100">In-app notifications</strong> — retained for{' '}
                <strong>90 days</strong>, then automatically removed.
              </li>
              <li>
                <strong className="text-slate-100">Waitlist submissions</strong> (pre-account
                leads) — retained for <strong>12 months</strong>, then automatically removed if
                they have not converted to an account.
              </li>
              <li>
                <strong className="text-slate-100">Payment and financial records</strong> — retained
                for <strong>6 years</strong> to satisfy legal and accounting obligations. These
                records are retained after account deletion, but all directly-identifying personal
                identifiers (such as your email and bank account details) are removed or minimized;
                only the financial facts and the payment receipt are kept.
              </li>
              <li>
                <strong className="text-slate-100">Security and audit logs</strong> — retained for{' '}
                <strong>24 months</strong>, then automatically removed.
              </li>
              <li>
                <strong className="text-slate-100">Backups</strong> — retained for
                <strong> 30 days</strong> on a rolling basis, then automatically purged.
              </li>
            </ul>
            <p className="text-sm text-slate-400">
              Automated cleanup processes run regularly to enforce these retention periods. See
              Section 12 for details on account and data deletion.
            </p>
          </Section>

          {/* 9. Third-party services */}
          <Section number="9" title="Third-Party Services and Integrations">
            <p>
              GEN V uses the following third-party services to operate the platform. Each processes
              data in accordance with its own privacy policy:
            </p>
            <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-300">
              <li>
                <strong className="text-slate-100">Google</strong> — for Google OAuth 2.0
                authentication and YouTube Data API v3 integration.
              </li>
              <li>
                <strong className="text-slate-100">Supabase</strong> — as the cloud database and
                object storage provider for account data and uploaded payment receipts.
              </li>
              <li>
                <strong className="text-slate-100">Resend</strong> — as the email delivery service
                for transactional and account-related emails.
              </li>
            </ul>
            <p className="text-sm text-slate-400">
              GEN V is responsible for the data it shares with these service providers and requires
              them to handle your data appropriately. These providers process data in accordance
              with their own privacy policies, which you should review.
            </p>
          </Section>

          {/* 10. Google and YouTube API Services */}
          <Section number="10" title="Google and YouTube API Services — Usage and Data Handling">
            <p>
              GEN V's use of the YouTube Data API follows the{' '}
              <a
                href="https://developers.google.com/terms/aapi/user-data-policy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-400 hover:underline"
              >
                Google API Services User Data Policy
              </a>
              , including its{' '}
              <strong className="text-slate-100">Limited Use</strong> requirements.
            </p>
            <p className="text-sm text-slate-400">
              Specifically:
            </p>
            <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-300">
              <li>
                GEN V accesses YouTube user data only with your explicit consent through the
                <code className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[11px] text-sky-300">
                  {' '}
                  youtube.readonly{' '}
                </code>
                OAuth scope, which you grant on Google's consent screen.
              </li>
              <li>
                GEN V uses YouTube user data solely to provide the features you requested —
                channel verification and growth tracking — and does not use it for any other
                purpose, including advertising, improving unrelated products, or sharing with
                third parties for their own purposes.
              </li>
              <li>
                GEN V does not use YouTube data to build or improve any product or service
                unrelated to the GEN V creator growth platform.
              </li>
            </ul>
          </Section>

          {/* 11. User rights */}
          <Section number="11" title="User Rights and Control Over Your Information">
            <p>You have the following rights over your personal data on GEN V:</p>
            <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-300">
              <li>
                <strong className="text-slate-100">Access and export</strong> — you can download a
                JSON copy of your account data (profile, payment history, video logs, and
                referrals) from the "Data &amp; Privacy" section of your account settings.
              </li>
              <li>
                <strong className="text-slate-100">Correction</strong> — you can update your
                profile information (name, location, time zone, bio, phone numbers) through your
                account settings.
              </li>
              <li>
                <strong className="text-slate-100">Deletion</strong> — you can permanently delete
                your GEN V account and all associated personal data at any time. See Section 12.
              </li>
              <li>
                <strong className="text-slate-100">Withdraw consent</strong> — you can revoke
                GEN V's access to your Google account (including YouTube) at any time through your
                Google account security settings. Revoking access will prevent GEN V from fetching
                your YouTube channel data going forward.
              </li>
            </ul>
          </Section>

          {/* 12. Account and data deletion */}
          <Section number="12" title="Account Deletion and Data Deletion Procedures">
            <p>
              You can permanently delete your GEN V account and personal data at any time from the
              "Data &amp; Privacy" section of your account settings. When you delete your account:
            </p>
            <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-300">
              <li>Your account record and all associated personal data (profile, YouTube connection, growth records, community activity) are permanently removed.</li>
              <li>Your YouTube connection is no longer maintained, and GEN V will not be able to access your YouTube channel data.</li>
              <li>You will be logged out and will no longer be able to access your GEN V account.</li>
              <li>
                Your payment and financial records are retained for{' '}
                <strong className="text-slate-100">6 years</strong> to satisfy legal and accounting
                obligations, but all directly-identifying personal identifiers are removed or
                minimized. See Section 8 for details.
              </li>
            </ul>
            <p className="text-sm text-slate-400">
              Deletion is permanent and cannot be undone. If you have questions about deletion
              before proceeding, contact us at the email in Section 14.
            </p>
          </Section>

          {/* 13. Cookies */}
          <Section number="13" title="Cookies and Similar Technologies">
            <p>
              GEN V uses cookies and browser storage mechanisms, including HTTP cookies and
              browser-local storage, to maintain your authentication session and remember your
              preferences (such as your theme preference). These technologies do not contain
              sensitive credentials and are used solely to keep you signed in and personalize your
              experience.
            </p>
            <p className="text-sm text-slate-400">
              You can clear cookies and browser storage through your browser settings at any time.
              Clearing them will sign you out of GEN V.
            </p>
          </Section>

          {/* 14. Policy updates */}
          <Section number="14" title="Policy Updates">
            <p>
              We may update this Privacy Policy from time to time as the platform evolves or as
              legal requirements change. When we do, we will update the "Last updated" date at the
              top of this page. Material changes will be communicated through the platform or by
              other reasonable means.
            </p>
            <p className="text-sm text-slate-400">
              Your continued use of GEN V after an updated policy takes effect constitutes your
              acceptance of the revised policy.
            </p>
          </Section>

          {/* 15. Contact */}
          <Section number="15" title="Contact Information for Privacy-Related Enquiries">
            <p>
              If you have questions, concerns, or requests about this Privacy Policy or how GEN V
              handles your personal data, contact us at:
            </p>
            <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center gap-2.5">
              <Mail className="w-4 h-4 text-rose-400 shrink-0" />
              <a
                href="mailto:hello@joingenv.com"
                className="text-sm text-sky-400 hover:underline"
              >
                hello@joingenv.com
              </a>
            </div>
            <p className="text-sm text-slate-400 mt-2">
              We will respond to privacy-related enquiries as promptly as possible.
            </p>
          </Section>
        </div>

        {/* Back to home */}
        <div className="mt-12 pt-6 border-t border-slate-800 text-center">
          <a
            href="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-sm font-bold transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to GEN V
          </a>
        </div>
      </main>
    </div>
  );
}

function Section({
  number,
  title,
  children,
}: {
  number: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold flex items-center gap-2">
        <span className="text-rose-500 font-mono text-sm">{number}.</span>
        {title}
      </h2>
      <div className="text-sm text-slate-300 leading-relaxed space-y-2.5">{children}</div>
    </section>
  );
}
