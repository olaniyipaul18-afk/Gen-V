import React, { useState } from 'react';
import { ArrowLeft, Users, Mail, Phone, User, MessageCircle, X } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';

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
];

interface WaitlistViewProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onBack: () => void;
}

export function WaitlistView({ theme, onToggleTheme, onBack }: WaitlistViewProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [referralSource, setReferralSource] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function validateFields(): string | null {
    if (fullName.trim().length < 2) return 'Please enter your full name.';
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    if (!emailRe.test(email.trim())) return 'Please enter a valid email address.';
    const digits = whatsappPhone.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      return 'WhatsApp number must be between 7 and 15 digits (include the country code, e.g. +234...).';
    }
    if (!referralSource) return 'Please select how you heard about us.';
    return null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const validationError = validateFields();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/waitlist/join', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          whatsappPhone: whatsappPhone.trim(),
          referralSource,
        }),
      });
      // Waitlist registered — automatically redirect back to the homepage.
      onBack();
    } catch (err: any) {
      setError(err?.message || 'Could not save your waitlist entry. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen studio-bg bg-[#090A0F] text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#090A0F]/85 backdrop-blur-xl studio-surface">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              title="Back to home"
              className="p-2 rounded-lg border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white transition"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <BrandLogo size="md" showTagline />
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onToggleTheme}
              title="Switch Studio Theme"
              className="p-2 rounded-lg border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white transition"
            >
              {theme === 'dark' ? (
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></svg>
              ) : (
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <div>
          <div className="mb-8">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-semibold mb-4">
              <Users className="w-3.5 h-3.5" />
              Join the Waitlist
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight leading-tight">
              Be first to join <span className="bg-gradient-to-r from-rose-500 to-amber-400 bg-clip-text text-transparent">GEN V</span>
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-400 leading-relaxed max-w-lg">
              Gen V gives creators the systems and tools to stay consistent, grow against all odds, and land 3 new
              YouTube subscribers every day for 360 days.
              <br />
              <span className="bg-gradient-to-r from-rose-500 to-amber-400 bg-clip-text text-transparent">
                GEN V operations officially start in January.
              </span>{' '}
              Drop your details below and we'll notify you the moment we launch!
            </p>
            <p className="mt-3 text-xs sm:text-sm text-slate-300 leading-relaxed max-w-lg bg-amber-500/10 border border-amber-500/25 rounded-xl px-4 py-3">
              <span className="font-semibold text-amber-300">Monthly membership: ₦1,000.</span>{' '}
              Once GEN V operations are live, membership is a simple ₦1,000 monthly subscription — no payment
              required to join the waitlist today.
            </p>
          </div>

          <form
            onSubmit={submit}
            className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 sm:p-7 space-y-5 studio-surface"
            noValidate
          >
            {error && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 flex items-start gap-2">
                <X className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <Field
              icon={<User className="w-4 h-4" />}
              label="Full Name"
              htmlFor="fullName"
            >
              <input
                id="fullName"
                type="text"
                required
                autoComplete="name"
                placeholder="e.g. Jane Doe"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-500/50 focus:border-rose-500/60 transition"
              />
            </Field>

            <Field icon={<Mail className="w-4 h-4" />} label="Email" htmlFor="email">
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                placeholder="e.g. jane@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-500/50 focus:border-rose-500/60 transition"
              />
            </Field>

            <Field icon={<Phone className="w-4 h-4" />} label="WhatsApp Number" htmlFor="whatsappPhone">
              <input
                id="whatsappPhone"
                type="tel"
                required
                autoComplete="tel"
                placeholder="e.g. +234 803 123 4567"
                value={whatsappPhone}
                onChange={(e) => setWhatsappPhone(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-500/50 focus:border-rose-500/60 transition"
              />
            </Field>

            <Field icon={<MessageCircle className="w-4 h-4" />} label="How did you hear about us?" htmlFor="referralSource">
              <select
                id="referralSource"
                required
                value={referralSource}
                onChange={(e) => setReferralSource(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:ring-2 focus:ring-rose-500/50 focus:border-rose-500/60 transition appearance-none bg-[length:18px] bg-[right_0.75rem_center] bg-no-repeat"
                style={{
                  backgroundImage:
                    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='%2394a3b8' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E\")",
                }}
              >
                <option value="" disabled className="bg-slate-950">
                  Select an option…
                </option>
                {REFERRAL_SOURCES.map((source) => (
                  <option key={source} value={source} className="bg-slate-950">
                    {source}
                  </option>
                ))}
              </select>
            </Field>

            <button
              type="submit"
              disabled={submitting}
              className="w-full px-5 py-3 rounded-xl text-sm font-bold bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white shadow-lg shadow-rose-600/25 hover:brightness-110 disabled:opacity-60 disabled:cursor-not-allowed transition inline-flex items-center justify-center gap-2"
            >
              {submitting ? (
                <>
                  <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                  Joining…
                </>
              ) : (
                <>
                  <Users className="w-4 h-4" />
                  Join the Waitlist
                </>
              )}
            </button>

            <p className="text-[11px] text-slate-500 text-center leading-relaxed">
              By joining the waitlist, you'll be among the first to be notified when GEN V membership spots open up.
              We won't share your details with anyone else.
            </p>
          </form>

          <p className="mt-5 text-center text-xs text-slate-500 leading-relaxed">
            Questions about joining Gen V? Reach us at{' '}
            <a
              href="mailto:hello@joingenv.com"
              className="text-slate-400 hover:text-rose-400 underline underline-offset-2 transition"
            >
              hello@joingenv.com
            </a>
            .
          </p>
        </div>
      </main>
    </div>
  );
}

function Field({
  icon,
  label,
  htmlFor,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="block text-sm font-semibold text-slate-200 mb-1.5">
        <span className="inline-flex items-center gap-1.5">
          <span className="text-rose-400">{icon}</span>
          {label}
        </span>
      </label>
      {children}
    </div>
  );
}
