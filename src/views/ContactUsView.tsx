import React from 'react';
import { ArrowLeft, Phone, Play, Mail, MessageCircleQuestion } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';

interface ContactUsProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

const CONTACT_PHONE = '+234 902 889 1724';
const CONTACT_PHONE_TEL = '+2349028891724';
const CONTACT_PHONE_SMS = 'sms:+2349028891724';
const CONTACT_PHONE_WA = 'https://wa.me/2349028891724';
const CONTACT_EMAIL = 'hello@joingenv.com';
const CONTACT_YOUTUBE = 'https://youtube.com/@joingenv';

export function ContactUsView({ theme, onToggleTheme }: ContactUsProps) {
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
          <span className="px-2.5 py-0.5 rounded-full bg-slate-800/60 border border-slate-700 text-slate-400 text-sm font-medium">
            Contact Us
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
        {/* Hero */}
        <div className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface mb-8">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">CONTACT US</h1>
            <p className="text-sm text-slate-400 mt-2">
              Have a question about GEN V, your account, or the creator community? Reach out using any
              of the contact channels below — we&apos;re happy to help.
            </p>
          </div>
        </div>

        {/* Contact Channels */}
        <div className="space-y-4">
          <div className="group flex items-center gap-4 p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface hover:border-rose-500/40 hover:bg-[#14161f] transition">
            <span className="flex items-center justify-center w-11 h-11 rounded-xl bg-rose-500/12 border border-rose-500/30 text-rose-400 shrink-0">
              <Phone className="w-5 h-5" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-xs uppercase tracking-wide text-slate-500">Phone</span>
              <span className="block text-base font-semibold text-white group-hover:text-rose-400 transition truncate">
                {CONTACT_PHONE}
              </span>
            </span>
            <div className="shrink-0 flex flex-col items-end gap-1.5">
              <span className="text-[10px] sm:text-xs text-slate-500 whitespace-nowrap">
                Call/SMS/WhatsApp Chat
              </span>
              <div className="flex items-center gap-1.5">
                <a
                  href={`tel:${CONTACT_PHONE_TEL}`}
                  className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-xs font-semibold text-slate-200 hover:border-rose-500/40 hover:text-rose-400 transition whitespace-nowrap"
                >
                  Call
                </a>
                <a
                  href={CONTACT_PHONE_SMS}
                  className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-xs font-semibold text-slate-200 hover:border-rose-500/40 hover:text-rose-400 transition whitespace-nowrap"
                >
                  SMS
                </a>
                <a
                  href={CONTACT_PHONE_WA}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-xs font-semibold text-slate-200 hover:border-rose-500/40 hover:text-rose-400 transition whitespace-nowrap"
                >
                  WhatsApp
                </a>
              </div>
            </div>
          </div>

          <a
            href={CONTACT_YOUTUBE}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center gap-4 p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface hover:border-rose-500/40 hover:bg-[#14161f] transition"
          >
            <span className="flex items-center justify-center w-11 h-11 rounded-xl bg-rose-500/12 border border-rose-500/30 text-rose-400">
              <Play className="w-5 h-5" />
            </span>
            <span className="flex-1">
              <span className="block text-xs uppercase tracking-wide text-slate-500">YouTube</span>
              <span className="block text-base font-semibold text-white group-hover:text-rose-400 transition break-all">
                {CONTACT_YOUTUBE}
              </span>
            </span>
            <span className="text-slate-600 group-hover:text-rose-400 transition">Watch</span>
          </a>

          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="group flex items-center gap-4 p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface hover:border-rose-500/40 hover:bg-[#14161f] transition"
          >
            <span className="flex items-center justify-center w-11 h-11 rounded-xl bg-rose-500/12 border border-rose-500/30 text-rose-400">
              <Mail className="w-5 h-5" />
            </span>
            <span className="flex-1">
              <span className="block text-xs uppercase tracking-wide text-slate-500">Email</span>
              <span className="block text-base font-semibold text-white group-hover:text-rose-400 transition">
                {CONTACT_EMAIL}
              </span>
            </span>
            <span className="text-slate-600 group-hover:text-rose-400 transition">Email us</span>
          </a>
        </div>

        {/* Structure reserved for future FAQ — no placeholder content added */}
        <section
          id="faq"
          className="mt-12"
          aria-label="Frequently Asked Questions"
        >
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
            <div className="flex items-center gap-2 mb-3">
              <MessageCircleQuestion className="w-4 h-4 text-rose-400" />
              <h2 className="text-lg font-semibold">Frequently Asked Questions</h2>
            </div>
            <p className="text-sm text-slate-400">
              For quick answers, start with the contact channels above. A dedicated FAQ section will be
              added here as common questions come up.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
