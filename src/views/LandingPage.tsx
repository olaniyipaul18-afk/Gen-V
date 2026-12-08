import React, { useState } from 'react';
import {
  ArrowRight,
  Users,
  TrendingUp,
  ShieldCheck,
  Award,
  GraduationCap,
  Calendar,
  CheckCircle2,
  Sparkles,
  Sun,
  Moon,
  Lock,
  Mail,
  UserPlus,
  Handshake,
  MessageSquare,
  Zap,
  AtSign,
  LogIn,
  ThumbsUp,
  Share2,
  Eye,
  BadgeDollarSign,
  Bell,
} from 'lucide-react';
import { BrandLogo, DemoBadge, RankBadge } from '../components/BrandLogo';
import { apiFetch, setStoredToken } from '../lib/api';

interface LandingProps {
  overview: any;
  onAuthenticated: (user: any) => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

export function LandingPage({ overview, onAuthenticated, theme, onToggleTheme }: LandingProps) {
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'reset'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [sandboxResetHint, setSandboxResetHint] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [demoLoadingEmail, setDemoLoadingEmail] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Interactive 360-day calculator state
  const [calcStartSubs, setCalcStartSubs] = useState(45);
  const [calcUploadsPerMonth, setCalcUploadsPerMonth] = useState(5);

  const monthlyFee = Number(overview?.monthlyFeeNgn || 1000);
  const projectedPeerSubs = 3 * 360; // 1,080 peer subs across 360 days (buffered for 1,000+)
  const projectedOrganicBonus = Math.round(calcUploadsPerMonth * 12 * 3.5);
  const projectedTotal = calcStartSubs + 1000 + projectedOrganicBonus;

  async function handleDemoSwitch(demoEmail: string) {
    setDemoLoadingEmail(demoEmail);
    setAuthError(null);
    try {
      const res = await apiFetch('/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ email: demoEmail }),
      });
      setStoredToken(res.token);
      onAuthenticated(res.user);
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setDemoLoadingEmail(null);
    }
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      if (authMode === 'register') {
        const cleanFull = fullName.trim();
        const cleanDisplay = (displayName.trim() || cleanFull.split(/\s+/)[0] || '').trim();
        if (!cleanFull || cleanFull.length < 2) {
          setAuthError('Please enter your full name.');
          setAuthLoading(false);
          return;
        }
        if (!cleanDisplay || cleanDisplay.length < 2) {
          setAuthError('Please enter your creator display name.');
          setAuthLoading(false);
          return;
        }
        const res = await apiFetch('/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim(),
            password,
            fullName: cleanFull,
            displayName: cleanDisplay,
          }),
        });
        setStoredToken(res.token);
        onAuthenticated(res.user);
      } else if (authMode === 'login') {
        const res = await apiFetch('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim(), password }),
        });
        setStoredToken(res.token);
        onAuthenticated(res.user);
      } else {
        if (!resetCode) {
          const res = await apiFetch('/auth/forgot-password', {
            method: 'POST',
            body: JSON.stringify({ email: email.trim() }),
          });
          setAuthNotice(res.message);
          if (res.sandboxResetCode) {
            setSandboxResetHint(res.sandboxResetCode);
            setResetCode(res.sandboxResetCode);
          }
        } else {
          const res = await apiFetch('/auth/reset-password', {
            method: 'POST',
            body: JSON.stringify({ token: resetCode, newPassword: password }),
          });
          setAuthNotice(res.message);
          setAuthMode('login');
          setResetCode('');
          setSandboxResetHint(null);
        }
      }
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleGoogleAuth() {
    setAuthError(null);
    try {
      const res = await apiFetch('/auth/google/init', { method: 'POST' });
      if (res.configured && res.authUrl) {
        window.location.href = res.authUrl;
      } else {
        setAuthNotice(res.message);
      }
    } catch (err: any) {
      setAuthError(err.message);
    }
  }

  const demoAccounts = overview?.demoAccounts || [];

  return (
    <div className="min-h-screen studio-bg bg-[#090A0F] text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#090A0F]/85 backdrop-blur-xl studio-surface">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <BrandLogo size="md" showTagline />

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-300">
            <a href="#reality" className="hover:text-rose-400 transition">The Reality</a>
            <a href="#system" className="hover:text-rose-400 transition">Growth OS</a>
            <a href="#beyond" className="hover:text-rose-400 transition">Academy & Events</a>
            <a href="#blueprint" className="hover:text-rose-400 transition">30-Pod Structure</a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              onClick={onToggleTheme}
              title="Switch Studio Theme"
              className="p-2 rounded-lg border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white transition"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={() => {
                setAuthMode('login');
                setAuthError(null);
                setAuthModalOpen(true);
              }}
              className="px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold text-slate-200 hover:bg-slate-800/60 transition whitespace-nowrap"
            >
              Sign in
            </button>
            <button
              onClick={() => {
                setAuthMode('register');
                setAuthError(null);
                setAuthModalOpen(true);
              }}
              className="px-3.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-bold bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white shadow-lg shadow-rose-600/25 hover:brightness-110 transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>Create an account</span>
              <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 hidden xs:inline" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-10 pb-16 sm:pt-18 sm:pb-20">
        <div className="absolute inset-0 pointer-events-none opacity-35">
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[760px] h-[360px] bg-rose-600/25 blur-[130px] rounded-full" />
          <div className="absolute top-48 right-12 w-[360px] h-[260px] bg-emerald-500/15 blur-[120px] rounded-full" />
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 relative">
          {/* Wide Desktop Floating YouTube Icons & Buttons Orbiting the Hero */}
          <div aria-hidden="true" className="hidden xl:block pointer-events-none select-none">
            {/* Top-Left: Iconic Red Subscribe Button */}
            <div
              style={{ ['--tw-rotate' as any]: '-6deg' }}
              className="hero-float-a absolute top-0 left-4 2xl:left-8 z-10 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-gradient-to-r from-red-600 to-rose-600 text-white keep-white text-xs font-extrabold shadow-xl shadow-rose-600/35 border border-rose-400/40"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current shrink-0">
                <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z" />
              </svg>
              <span>Subscribe</span>
              <Bell className="w-3.5 h-3.5 opacity-90" />
            </div>

            {/* Mid-Left: Like Button */}
            <div
              style={{ ['--tw-rotate' as any]: '4deg', animationDelay: '0.8s' }}
              className="hero-float-b absolute top-28 left-0 2xl:left-2 z-10 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#121521]/90 backdrop-blur-md border border-slate-700/80 text-slate-100 text-xs font-bold shadow-xl studio-surface"
            >
              <span className="w-6 h-6 rounded-full bg-sky-500/15 border border-sky-500/30 flex items-center justify-center">
                <ThumbsUp className="w-3.5 h-3.5 text-sky-400" />
              </span>
              <span>Like</span>
            </div>

            {/* Lower-Left: Comment Button */}
            <div
              style={{ ['--tw-rotate' as any]: '-4deg', animationDelay: '1.6s' }}
              className="hero-float-a absolute top-56 left-6 2xl:left-12 z-10 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#121521]/90 backdrop-blur-md border border-slate-700/80 text-slate-100 text-xs font-bold shadow-xl studio-surface"
            >
              <span className="w-6 h-6 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
                <MessageSquare className="w-3.5 h-3.5 text-amber-400" />
              </span>
              <span>Comment</span>
            </div>

            {/* Top-Right: Monetized YouTube Partner Badge */}
            <div
              style={{ ['--tw-rotate' as any]: '6deg', animationDelay: '0.4s' }}
              className="hero-float-b absolute top-0 right-4 2xl:right-8 z-10 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-emerald-500/15 backdrop-blur-md border border-emerald-500/40 text-emerald-300 text-xs font-extrabold shadow-xl shadow-emerald-500/15"
            >
              <BadgeDollarSign className="w-4 h-4 text-emerald-400" />
              <span>Monetized</span>
            </div>

            {/* Mid-Right: Watch / Views Icon */}
            <div
              style={{ ['--tw-rotate' as any]: '-5deg', animationDelay: '1.2s' }}
              className="hero-float-a absolute top-28 right-0 2xl:right-2 z-10 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#121521]/90 backdrop-blur-md border border-slate-700/80 text-slate-100 text-xs font-bold shadow-xl studio-surface"
            >
              <span className="w-6 h-6 rounded-full bg-rose-500/15 border border-rose-500/30 flex items-center justify-center">
                <Eye className="w-3.5 h-3.5 text-rose-400" />
              </span>
              <span>Views & Watch</span>
            </div>

            {/* Lower-Right: Share Button */}
            <div
              style={{ ['--tw-rotate' as any]: '5deg', animationDelay: '2s' }}
              className="hero-float-b absolute top-56 right-6 2xl:right-12 z-10 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#121521]/90 backdrop-blur-md border border-slate-700/80 text-slate-100 text-xs font-bold shadow-xl studio-surface"
            >
              <span className="w-6 h-6 rounded-full bg-violet-500/15 border border-violet-500/30 flex items-center justify-center">
                <Share2 className="w-3.5 h-3.5 text-violet-400" />
              </span>
              <span>Share</span>
            </div>
          </div>

          <div className="max-w-3xl mx-auto text-center relative z-20">
            {/* Mobile & Tablet Floating YouTube Pills Row */}
            <div
              aria-hidden="true"
              className="xl:hidden flex flex-wrap items-center justify-center gap-2 mb-6 pointer-events-none select-none"
            >
              <span className="hero-float-c inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gradient-to-r from-red-600 to-rose-600 text-white keep-white text-[11px] font-extrabold shadow-md">
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current">
                  <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z" />
                </svg>
                Subscribe
              </span>
              <span
                style={{ animationDelay: '0.5s' }}
                className="hero-float-c inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#121521]/90 border border-slate-700/80 text-slate-200 text-[11px] font-bold studio-surface"
              >
                <ThumbsUp className="w-3 h-3 text-sky-400" /> Like
              </span>
              <span
                style={{ animationDelay: '1s' }}
                className="hero-float-c inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#121521]/90 border border-slate-700/80 text-slate-200 text-[11px] font-bold studio-surface"
              >
                <MessageSquare className="w-3 h-3 text-amber-400" /> Comment
              </span>
              <span
                style={{ animationDelay: '1.4s' }}
                className="hero-float-c inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#121521]/90 border border-slate-700/80 text-slate-200 text-[11px] font-bold studio-surface"
              >
                <Share2 className="w-3 h-3 text-violet-400" /> Share
              </span>
              <span
                style={{ animationDelay: '1.8s' }}
                className="hero-float-c inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#121521]/90 border border-slate-700/80 text-slate-200 text-[11px] font-bold studio-surface"
              >
                <Eye className="w-3 h-3 text-rose-400" /> Views
              </span>
              <span
                style={{ animationDelay: '2.2s' }}
                className="hero-float-c inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-extrabold"
              >
                <BadgeDollarSign className="w-3.5 h-3.5 text-emerald-400" /> Monetized
              </span>
            </div>

            <h1 className="text-3xl sm:text-5xl md:text-6xl font-black tracking-tight leading-[1.1] mb-6">
              <span className="block">3 New YouTube Subscribers Every Day.</span>
              <span className="block mt-1.5 sm:mt-2 bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400 bg-clip-text text-transparent">
                1,000 in 360 Days.
              </span>
            </h1>

            <p className="text-lg sm:text-xl text-slate-300 font-medium mb-3">
              And we’re just getting started…
            </p>
            <p className="text-base sm:text-lg text-slate-400 max-w-2xl mx-auto leading-relaxed mb-8">
              <strong className="text-slate-100">Gen V</strong> gives creators the systems and tools to stay consistent, grow against all odds, and land 3 new YouTube subscribers every day for 360 days.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3.5 max-w-md sm:max-w-none mx-auto mb-12">
              <button
                onClick={() => {
                  setAuthMode('register');
                  setAuthError(null);
                  setAuthModalOpen(true);
                }}
                className="px-7 py-3.5 rounded-xl font-bold text-base bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white shadow-xl shadow-rose-600/30 hover:scale-[1.01] transition flex items-center justify-center gap-2"
              >
                Create an account <ArrowRight className="w-5 h-5" />
              </button>
              <button
                onClick={() => {
                  setAuthMode('login');
                  setAuthError(null);
                  setAuthModalOpen(true);
                }}
                className="px-7 py-3.5 rounded-xl font-bold text-base border border-slate-700 bg-slate-900/80 hover:border-rose-500/60 text-slate-100 transition flex items-center justify-center gap-2 studio-surface"
              >
                <LogIn className="w-4 h-4 text-emerald-400" />
                Sign in
              </button>
            </div>
          </div>

          {/* Hero Visual Showcase — African Creators in Studio */}
          <div className="max-w-6xl mx-auto mb-12">
            <div className="relative rounded-2xl sm:rounded-3xl overflow-hidden border border-slate-800/90 bg-[#11131C] shadow-2xl">
              <img
                src="/images/hero-african-creators.jpg"
                alt="African YouTube creators filming an episode together in a modern creator studio"
                className="w-full h-[250px] sm:h-[380px] lg:h-[460px] object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#090A0F] via-[#090A0F]/25 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 p-4 sm:p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-600/90 text-white keep-white text-[11px] font-bold uppercase tracking-wider mb-2">
                    Built for African Creators
                  </span>
                  <h2 className="text-lg sm:text-2xl font-black text-white keep-white leading-snug">
                    Real Creators. Real Accountability. 30 Active Pods.
                  </h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  <div className="px-3.5 py-2 rounded-xl bg-slate-950/85 backdrop-blur-md border border-slate-800 text-xs">
                    <span className="text-emerald-400 font-black">+3 / day</span>{' '}
                    <span className="text-slate-300">verified subscribers</span>
                  </div>
                  <div className="px-3.5 py-2 rounded-xl bg-slate-950/85 backdrop-blur-md border border-slate-800 text-xs">
                    <span className="text-amber-400 font-black">₦{monthlyFee.toLocaleString()}</span>{' '}
                    <span className="text-slate-300">/ month</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Live Interactive Role Switcher Strip */}
          {demoAccounts.length > 0 && (
            <div className="max-w-6xl mx-auto rounded-2xl border border-slate-800/90 bg-[#11131C]/90 p-5 sm:p-6 shadow-2xl studio-surface">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <DemoBadge />
                  <span className="text-sm font-bold text-slate-200">
                    Instant Interactive Workspace Preview — Test Any Role Live
                  </span>
                </div>
                <span className="text-xs text-slate-400">
                  Real PostgreSQL database · Live Reciprocity Ledger · Role-scoped permissions
                </span>
              </div>

              {authError && !authModalOpen && (
                <div className="mb-4 p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-sm">
                  {authError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {demoAccounts.map((acc: any) => (
                  <button
                    key={acc.email}
                    onClick={() => handleDemoSwitch(acc.email)}
                    disabled={Boolean(demoLoadingEmail)}
                    className="text-left p-3.5 rounded-xl border border-slate-800 hover:border-rose-500/60 bg-slate-950/70 hover:bg-slate-900/90 transition group flex flex-col justify-between studio-surface-muted"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-rose-400 group-hover:text-rose-300">
                          {acc.label}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-rose-400 group-hover:translate-x-0.5 transition" />
                      </div>
                      <div className="font-bold text-sm text-slate-100 truncate">{acc.name}</div>
                      <div className="text-[11px] font-medium text-emerald-400 mt-0.5">{acc.roleBadge}</div>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-2 pt-2 border-t border-slate-800/70 line-clamp-2">
                      {demoLoadingEmail === acc.email ? 'Signing in…' : acc.highlight}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Section 1: The Creator Reality */}
      <section id="reality" className="py-16 border-t border-slate-900">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-6 space-y-4">
            <div className="text-xs font-bold uppercase tracking-widest text-amber-400">
              The Creator Reality
            </div>
            <h2 className="text-3xl sm:text-4xl font-black tracking-tight">
              Talent isn’t why most creators quit before 1,000 subscribers. Isolation is.
            </h2>

            <div className="rounded-2xl overflow-hidden border border-slate-800 bg-[#11131C] shadow-lg">
              <img
                src="/images/reality-creator-editing.jpg"
                alt="African female YouTube creator editing her video timeline in a studio"
                className="w-full h-52 sm:h-64 object-cover object-center"
                loading="lazy"
              />
            </div>

            <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 text-slate-300 text-sm leading-relaxed studio-surface">
              <p>
                You spend <strong>4 days</strong> brainstorming the concept. <strong>4 hours</strong> shooting it under pressure.{' '}
                <strong className="text-amber-400">₦40,000 on fuel</strong> just to keep the lights on — let’s not even count what you paid the camera guy. Then another <strong>4 hours</strong> editing it down into a tight 4-minute clip.
              </p>
              <p className="text-base font-bold text-rose-400">
                You hit publish. And what do you get? 40 views and 4 subscribers.
              </p>
              <p className="text-slate-400">
                Without accountability, peers, or a proven operating system, solo burnout is almost inevitable. <strong className="text-slate-200">GEN V</strong> turns YouTube growth from a lonely gamble into a structured, collective 360-day achievement.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 leading-relaxed">
              <strong>Let’s be clear:</strong> GEN V is not a get-rich-quick scheme, a bot trap, or an overnight viral gimmick. Every daily subscription is paired with niche-aware peer discovery, watch-and-comment engagement, and a 4+ video/month publishing standard.
            </div>
          </div>

          {/* Interactive 360-Day Compounding Simulator */}
          <div className="lg:col-span-6 rounded-2xl border border-slate-800 bg-[#11131C] p-6 shadow-xl lg:sticky lg:top-24 studio-surface">
            <div className="flex items-center justify-between mb-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  Math-Backed Roadmap
                </div>
                <h3 className="text-xl font-bold">Your 360-Day GEN V Trajectory</h3>
              </div>
              <RankBadge rank="Icon" size="md" />
            </div>

            <div className="space-y-5">
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1.5">
                  <span className="text-slate-400">Your Current Subscribers Today</span>
                  <span className="text-slate-100 font-bold">{calcStartSubs} subs</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={500}
                  step={5}
                  value={calcStartSubs}
                  onChange={(e) => setCalcStartSubs(Number(e.target.value))}
                  className="w-full accent-rose-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold mb-1.5">
                  <span className="text-slate-400">Monthly Original Videos Published (Min 4)</span>
                  <span className="text-slate-100 font-bold">{calcUploadsPerMonth} videos / mo</span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={16}
                  step={1}
                  value={calcUploadsPerMonth}
                  onChange={(e) => setCalcUploadsPerMonth(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:gap-3 pt-2">
                <div className="p-3 sm:p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 studio-surface-muted">
                  <div className="text-[11px] text-slate-400">Daily Benchmark</div>
                  <div className="text-lg sm:text-xl font-black text-rose-400">+3 / day</div>
                  <div className="text-[10px] text-slate-500">{projectedPeerSubs} annual capacity</div>
                </div>
                <div className="p-3 sm:p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 studio-surface-muted">
                  <div className="text-[11px] text-slate-400">12-Mo Uploads</div>
                  <div className="text-lg sm:text-xl font-black text-amber-400">{calcUploadsPerMonth * 12} vids</div>
                  <div className="text-[10px] text-slate-500">+{projectedOrganicBonus} organic est.</div>
                </div>
                <div className="p-3 sm:p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                  <div className="text-[11px] text-emerald-300">Day 360 Target</div>
                  <div className="text-lg sm:text-xl font-black text-emerald-400">{projectedTotal.toLocaleString()}+</div>
                  <div className="text-[10px] text-emerald-300/80">YPP Monetization Ready</div>
                </div>
              </div>

              <div className="pt-2">
                <div className="text-xs text-slate-400 mb-2 font-medium">
                  GEN V Rank Progression Milestones:
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { sub: 100, r: 'Spark' },
                    { sub: 250, r: 'Riser' },
                    { sub: 500, r: 'Builder' },
                    { sub: 750, r: 'Trailblazer' },
                    { sub: 1000, r: 'Icon' },
                  ].map((m) => (
                    <div
                      key={m.sub}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950/70 border border-slate-800 text-xs studio-surface-muted"
                    >
                      <span className="font-bold text-slate-300">{m.sub}:</span>
                      <RankBadge rank={m.r} />
                    </div>
                  ))}
                </div>
              </div>

              <button
                onClick={() => {
                  setAuthMode('register');
                  setAuthError(null);
                  setAuthModalOpen(true);
                }}
                className="w-full py-3 rounded-xl font-bold text-sm bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white shadow-lg shadow-rose-600/25 hover:brightness-110 transition flex items-center justify-center gap-2"
              >
                Create an account <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: The GEN V Growth Operating System */}
      <section id="system" className="py-16 border-t border-slate-900 bg-[#0C0E16] studio-bg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <div className="text-xs font-bold uppercase tracking-widest text-rose-400 mb-2">
              CREATE · CONNECT · CONTRIBUTE · IMPROVE · PUBLISH · MEASURE · GROW
            </div>
            <h2 className="text-3xl sm:text-4xl font-black tracking-tight mb-3">
              The GEN V Growth Operating System
            </h2>
            <p className="text-slate-400 text-sm sm:text-base">
              Engineered around accountability, fair reciprocity, and measurable daily execution.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                icon: Zap,
                color: 'text-rose-400',
                title: '3 Daily Peer Assignments',
                desc: 'Niche-matched & fair-rotation engine assigns 3 active creators every 24h with a 30-day cooldown and 11:59 PM local deadline.',
              },
              {
                icon: ShieldCheck,
                color: 'text-emerald-400',
                title: 'Reciprocity Credit Ledger',
                desc: 'Every verified outbound action earns +1 credit; inbound slots spend -1 credit. Contribution always precedes reward.',
              },
              {
                icon: Users,
                color: 'text-cyan-400',
                title: '40-Creator Niche Pods',
                desc: '30 coordinated Pods led by dedicated Pod Leaders with weekly accountability, quarterly audits, and WhatsApp sync.',
              },
              {
                icon: TrendingUp,
                color: 'text-amber-400',
                title: 'Consistency Leaderboards',
                desc: 'Ranked by streaks, completion rate, and publishing discipline — so brand-new channels compete on equal footing.',
              },
            ].map((item, idx) => (
              <div
                key={idx}
                className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] hover:border-slate-700 transition studio-surface"
              >
                <item.icon className={`w-7 h-7 ${item.color} mb-3`} />
                <h3 className="font-bold text-base mb-1.5">{item.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 3: Beyond Subscriber Growth + Pod Collaboration Showcase */}
      <section id="beyond" className="py-16 border-t border-slate-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid lg:grid-cols-12 gap-8 items-center mb-12">
            <div className="lg:col-span-6 space-y-3">
              <div className="text-xs font-bold uppercase tracking-widest text-violet-400">
                Beyond Subscriber Growth
              </div>
              <h2 className="text-3xl sm:text-4xl font-black tracking-tight">
                A Complete Creator-Development & Networking Ecosystem
              </h2>
              <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
                Subscribers open the door; craft, relationships, and skill keep viewers watching. Connect with fellow African creators for collaborations, workshops, and peer support across 46+ niches.
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <button
                  onClick={() => {
                    setAuthMode('register');
                    setAuthError(null);
                    setAuthModalOpen(true);
                  }}
                  className="px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white shadow-lg shadow-rose-600/20 hover:brightness-110 transition inline-flex items-center gap-1.5"
                >
                  Create an account <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError(null);
                    setAuthModalOpen(true);
                  }}
                  className="px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm border border-slate-700 hover:border-slate-600 text-slate-200 transition"
                >
                  Sign in
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-2xl sm:rounded-3xl overflow-hidden border border-slate-800 bg-[#11131C] shadow-xl">
                <img
                  src="/images/community-pod-collab.jpg"
                  alt="Four African YouTube creators collaborating around cameras, audio gear, and laptops"
                  className="w-full h-60 sm:h-72 lg:h-80 object-cover object-center"
                  loading="lazy"
                />
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              {
                icon: GraduationCap,
                badge: 'Training & Capacity',
                title: 'Creator Academy & Curriculum',
                desc: 'Practical modules on 30-second retention hooks, budget lighting & audio, CTR thumbnail psychology, and monetization beyond AdSense.',
              },
              {
                icon: Calendar,
                badge: 'Live & Physical Gatherings',
                title: 'Conferences, Workshops & Masterclasses',
                desc: 'Hybrid physical summits in Lagos & Ibadan, virtual pan-African conferences, and live pre-publish thumbnail/hook critique labs.',
              },
              {
                icon: Handshake,
                badge: 'Peer Ecosystem',
                title: 'Mentorship, Crew Swaps & Collaborations',
                desc: 'Match with Builder, Trailblazer, and Icon creators for script clinics, dual-channel collab episodes, and local weekend filming swaps.',
              },
              {
                icon: Award,
                badge: 'Skill Sharpening',
                title: 'Creative Competitions & Challenges',
                desc: 'High-energy storytelling sprints and thumbnail makeover showdowns with community voting and spotlight rewards.',
              },
              {
                icon: MessageSquare,
                badge: 'Knowledge Sharing',
                title: 'Community Discussions & Town Halls',
                desc: 'Active discussion boards across gear, solar studio power, retention wins, and transparent monthly accountability Town Halls.',
              },
              {
                icon: Sparkles,
                badge: '46 Creator Niches',
                title: 'Cross-Niche Creator Discovery',
                desc: 'Explore verified creators across Tech, Finance, Nollywood, Food, Agriculture, Music, Education, Faith, Sports, and 37+ more niches.',
              },
            ].map((card, i) => (
              <div
                key={i}
                className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-col justify-between studio-surface"
              >
                <div>
                  <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-violet-400 mb-3">
                    <card.icon className="w-4 h-4" /> {card.badge}
                  </div>
                  <h3 className="text-lg font-bold mb-2">{card.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{card.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 4: Organization & Structure Blueprint */}
      <section id="blueprint" className="py-16 border-t border-slate-900 bg-[#0C0E16] studio-bg">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="rounded-3xl border border-slate-800 bg-[#11131C] p-6 sm:p-10 studio-surface">
            <div className="grid md:grid-cols-2 gap-8 items-center">
              <div>
                <div className="text-xs font-bold uppercase tracking-widest text-emerald-400 mb-2">
                  Operational Architecture
                </div>
                <h2 className="text-2xl sm:text-3xl font-black mb-3">
                  Built as a Transparent Social Enterprise
                </h2>
                <p className="text-sm text-slate-400 leading-relaxed mb-6">
                  GEN V (Generation Value) combines an engineered web platform with human Pod Leadership so 1,000+ creators move forward in lockstep for 360 days.
                </p>
                <div className="space-y-2.5 text-sm">
                  <div className="flex items-center gap-2 text-slate-300">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span><strong>Founders:</strong> Korede Fagbola (Founder) & Paul Olaniyi (Co-Founder)</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span><strong>Tribe Scale:</strong> 25 Target Pods (1,000–1,023 Creators) · 30 Enrolled Pods (1,200 w/ buffer)</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span><strong>Pod Unit:</strong> 40 Creators across ~5 diverse niches + Dedicated Pod Leader</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span><strong>Accessible Entry:</strong> ₦{monthlyFee.toLocaleString()} Monthly Social Enterprise Subscription</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 studio-surface-muted">
                  <div className="text-2xl sm:text-3xl font-black text-rose-500">1,000</div>
                  <div className="text-xs font-semibold text-slate-300 mt-1">Subscriber Target</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Within one 360-day cycle</div>
                </div>
                <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 studio-surface-muted">
                  <div className="text-2xl sm:text-3xl font-black text-emerald-400">30 × 40</div>
                  <div className="text-xs font-semibold text-slate-300 mt-1">Pods × Members</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">1,200 enrolled capacity</div>
                </div>
                <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 studio-surface-muted">
                  <div className="text-2xl sm:text-3xl font-black text-amber-400">₦{monthlyFee.toLocaleString()}</div>
                  <div className="text-xs font-semibold text-slate-300 mt-1">Monthly Commitment</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Sustains tools & operations</div>
                </div>
                <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 studio-surface-muted">
                  <div className="text-2xl sm:text-3xl font-black text-violet-400">46+</div>
                  <div className="text-xs font-semibold text-slate-300 mt-1">Creator Niches</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Unlimited admin categories</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-10 border-t border-slate-900 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <BrandLogo size="sm" />
          <div>
            Gen V gives creators the systems and tools to stay consistent, grow against all odds, and land 3 new YouTube subscribers every day for 360 days.
          </div>
          <div>NDPA Compliant · 18+ Creator Community</div>
        </div>
      </footer>

      {/* Auth Modal (Register / Login / Password Reset / Google OAuth) */}
      {authModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#11131C] p-6 shadow-2xl studio-surface">
            <div className="flex items-center justify-between mb-5">
              <BrandLogo size="sm" />
              <button
                onClick={() => setAuthModalOpen(false)}
                className="text-xs font-semibold text-slate-400 hover:text-white px-2 py-1 rounded"
              >
                Close ✕
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800 mb-5 text-[11px] sm:text-xs font-bold studio-surface-muted">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className={`py-2 px-1.5 rounded-lg transition leading-tight ${
                  authMode === 'register' ? 'bg-rose-600 text-white keep-white' : 'text-slate-400'
                }`}
              >
                Create an account
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className={`py-2 px-1.5 rounded-lg transition leading-tight ${
                  authMode === 'login' ? 'bg-rose-600 text-white keep-white' : 'text-slate-400'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('reset');
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className={`py-2 px-1.5 rounded-lg transition leading-tight ${
                  authMode === 'reset' ? 'bg-rose-600 text-white keep-white' : 'text-slate-400'
                }`}
              >
                Reset Pass
              </button>
            </div>

            {authError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
                {authError}
              </div>
            )}
            {authNotice && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">
                {authNotice}
                {sandboxResetHint && (
                  <div className="mt-1 font-mono text-[11px]">Reset Code pre-filled: {sandboxResetHint}</div>
                )}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3.5">
              {authMode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Full Name *</label>
                    <div className="relative">
                      <UserPlus className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Tolu Ogunyemi"
                        className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-rose-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Creator Display Name *</label>
                    <div className="relative">
                      <AtSign className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="e.g. ToluCreates"
                        className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-rose-500"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Email Address *</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@creator.com"
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>

              {authMode === 'reset' && sandboxResetHint && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Reset Code</label>
                  <input
                    type="text"
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono"
                  />
                </div>
              )}

              {(authMode !== 'reset' || Boolean(resetCode)) && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {authMode === 'reset' ? 'New Password (min 8 chars) *' : 'Password *'}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-rose-500"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 rounded-xl font-bold text-sm bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white shadow-lg shadow-rose-600/25 hover:brightness-110 transition"
              >
                {authLoading
                  ? 'Please wait…'
                  : authMode === 'register'
                  ? 'Create an account'
                  : authMode === 'login'
                  ? 'Sign in'
                  : resetCode
                  ? 'Confirm New Password'
                  : 'Generate Password Reset Code'}
              </button>
            </form>

            {authMode !== 'reset' && (
              <div className="mt-4 pt-4 border-t border-slate-800 space-y-2.5">
                <button
                  type="button"
                  onClick={handleGoogleAuth}
                  className="w-full py-2.5 rounded-xl border border-slate-700 hover:border-slate-600 text-xs font-semibold flex items-center justify-center gap-2 transition"
                >
                  <span>G</span> Continue with Google (OAuth 2.0)
                </button>
                <div className="text-[11px] text-slate-500 text-center">
                  Demo password for all seeded demo accounts: <code className="text-slate-300">GenV2026!</code>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
