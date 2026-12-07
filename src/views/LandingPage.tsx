import React, { useState } from 'react';
import {
  ArrowRight,
  Sun,
  Moon,
  Lock,
  Mail,
  UserPlus,
  Play,
} from 'lucide-react';
import { BrandLogo, DemoBadge } from '../components/BrandLogo';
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
  const [resetCode, setResetCode] = useState('');
  const [sandboxResetHint, setSandboxResetHint] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [demoLoadingEmail, setDemoLoadingEmail] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const demoAccounts = overview?.demoAccounts || [];
  const monthlyFeeNgn = Number(overview?.monthlyFeeNgn || 1000);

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
    setAuthError(null);
    setAuthNotice(null);

    if (authMode === 'register') {
      if (!fullName.trim() || fullName.trim().length < 2) {
        setAuthError('Full name is required.');
        return;
      }
      if (!email.trim() || !email.includes('@')) {
        setAuthError('Please enter a valid email address.');
        return;
      }
      if (!password || password.length < 8) {
        setAuthError('Password must be at least 8 characters long.');
        return;
      }
    }

    setAuthLoading(true);
    try {
      if (authMode === 'register') {
        const res = await apiFetch('/auth/register', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim(), password, fullName: fullName.trim() }),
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

  return (
    <div className="min-h-screen studio-bg bg-[#090A0F] text-slate-100 flex flex-col">
      {/* Minimal Header */}
      <header className="sticky top-0 z-40 border-b border-slate-800/70 bg-[#090A0F]/90 backdrop-blur-md studio-surface">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <BrandLogo size="md" />

          <nav className="hidden md:flex items-center gap-6 text-xs text-slate-400">
            <a href="#how-it-works" className="hover:text-slate-100 transition">How it works</a>
            <a href="#membership" className="hover:text-slate-100 transition">Membership</a>
            <a href="#demo" className="hover:text-slate-100 transition">Live preview</a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              onClick={onToggleTheme}
              title="Toggle theme"
              className="p-2 rounded-lg border border-slate-800/80 text-slate-400 hover:text-slate-100 transition"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={() => {
                setAuthMode('login');
                setAuthError(null);
                setAuthModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/50 transition"
            >
              Sign in
            </button>
            <button
              onClick={() => {
                setAuthMode('register');
                setAuthError(null);
                setAuthModalOpen(true);
              }}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white keep-white transition"
            >
              Create an account
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Focused, Restrained Hero */}
        <section className="py-16 sm:py-24">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center">
            <p className="text-xs tracking-wide text-slate-400 mb-4">
              GEN V is a structured creator community and growth operating system for YouTube creators.
            </p>

            <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight leading-snug mb-5">
              Three verified peer subscribers daily. 1,000 subscribers in 360 days.
            </h1>

            <p className="text-sm sm:text-base text-slate-400 max-w-xl mx-auto leading-relaxed mb-8">
              Join an accountable 40-creator Pod, complete three daily channel subscriptions before 11:59 PM, and publish at least four videos each month.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={() => {
                  setAuthMode('register');
                  setAuthError(null);
                  setAuthModalOpen(true);
                }}
                className="px-5 py-2.5 rounded-xl text-sm font-medium bg-rose-600 hover:bg-rose-500 text-white keep-white transition inline-flex items-center gap-2"
              >
                Create an account <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  setAuthMode('login');
                  setAuthError(null);
                  setAuthModalOpen(true);
                }}
                className="px-5 py-2.5 rounded-xl text-sm font-medium border border-slate-800 bg-[#11131C] hover:border-slate-700 text-slate-200 transition studio-surface"
              >
                Sign in
              </button>
            </div>
          </div>
        </section>

        {/* Key Program Facts */}
        <section className="pb-16">
          <div className="max-w-4xl mx-auto px-4 sm:px-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { value: '3 / day', label: 'Daily channel actions' },
                { value: '40 creators', label: 'Per accountable Pod' },
                { value: '360 days', label: 'Structured cycle to 1,000' },
                { value: `₦${monthlyFeeNgn.toLocaleString()} / mo`, label: 'Monthly subscription' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-4 rounded-xl border border-slate-800/80 bg-[#11131C] text-center studio-surface"
                >
                  <div className="text-lg sm:text-xl font-semibold text-slate-100">{stat.value}</div>
                  <div className="text-xs text-slate-400 mt-1">{stat.label}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Straight-to-the-Point How It Works */}
        <section id="how-it-works" className="py-14 border-t border-slate-900">
          <div className="max-w-4xl mx-auto px-4 sm:px-6">
            <div className="mb-8">
              <h2 className="text-lg sm:text-xl font-semibold tracking-tight">How it works</h2>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                Three clear steps to steady, accountable channel growth.
              </p>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              {[
                {
                  step: '01',
                  title: 'Connect your channel',
                  body: 'Create your profile, link your YouTube channel, select your content niche, and get placed into a 40-creator Pod.',
                },
                {
                  step: '02',
                  title: 'Complete 3 daily actions',
                  body: 'Receive three peer channels each day and complete your subscriptions before 11:59 PM in your local timezone.',
                },
                {
                  step: '03',
                  title: 'Publish & grow consistently',
                  body: 'Publish at least four videos every month while tracking verified progress toward 1,000 subscribers.',
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="p-5 rounded-xl border border-slate-800/80 bg-[#11131C] studio-surface"
                >
                  <div className="text-xs font-mono text-rose-400 mb-2">{item.step}</div>
                  <h3 className="text-sm font-medium text-slate-100 mb-1.5">{item.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Clear Membership & Action Block */}
        <section id="membership" className="py-14 border-t border-slate-900">
          <div className="max-w-4xl mx-auto px-4 sm:px-6">
            <div className="p-6 sm:p-8 rounded-2xl border border-slate-800/80 bg-[#11131C] flex flex-col sm:flex-row sm:items-center justify-between gap-6 studio-surface">
              <div className="space-y-1.5 max-w-lg">
                <div className="text-xs text-slate-400">Membership</div>
                <h2 className="text-lg sm:text-xl font-semibold">
                  ₦{monthlyFeeNgn.toLocaleString()} per month
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Includes Pod placement, daily peer assignments, automated verification, consistency tracking, and creator directory access.
                </p>
              </div>
              <div className="shrink-0">
                <button
                  onClick={() => {
                    setAuthMode('register');
                    setAuthError(null);
                    setAuthModalOpen(true);
                  }}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-sm font-medium bg-rose-600 hover:bg-rose-500 text-white keep-white transition inline-flex items-center justify-center gap-2"
                >
                  Get started <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Quiet Interactive Demo Preview */}
        {demoAccounts.length > 0 && (
          <section id="demo" className="py-12 border-t border-slate-900">
            <div className="max-w-4xl mx-auto px-4 sm:px-6">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <DemoBadge />
                  <span className="text-xs font-medium text-slate-300">
                    Preview workspace roles
                  </span>
                </div>
                <button
                  onClick={() => handleDemoSwitch('creator@genv.africa')}
                  disabled={Boolean(demoLoadingEmail)}
                  className="text-xs text-slate-400 hover:text-slate-200 inline-flex items-center gap-1 transition"
                >
                  <Play className="w-3 h-3 text-emerald-400" /> Open Creator preview
                </button>
              </div>

              {authError && !authModalOpen && (
                <div className="mb-3 p-3 rounded-lg bg-rose-500/12 border border-rose-500/30 text-rose-300 text-xs">
                  {authError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {demoAccounts.map((acc: any) => (
                  <button
                    key={acc.email}
                    onClick={() => handleDemoSwitch(acc.email)}
                    disabled={Boolean(demoLoadingEmail)}
                    className="text-left p-3 rounded-xl border border-slate-800/80 hover:border-slate-700 bg-[#11131C] transition studio-surface"
                  >
                    <div className="text-[11px] text-rose-400 font-medium">{acc.label}</div>
                    <div className="text-xs font-medium text-slate-100 truncate mt-0.5">{acc.name}</div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      {demoLoadingEmail === acc.email ? 'Opening…' : acc.roleBadge}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Clean Footer */}
      <footer className="py-8 border-t border-slate-900 text-xs text-slate-500">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <BrandLogo size="sm" />
          <p className="text-center">
            GEN V is a structured creator community and growth operating system for YouTube creators.
          </p>
          <div>18+ Community · NDPA Compliant</div>
        </div>
      </footer>

      {/* Auth Modal */}
      {authModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#11131C] p-6 shadow-2xl studio-surface">
            <div className="flex items-center justify-between mb-5">
              <BrandLogo size="sm" />
              <button
                onClick={() => setAuthModalOpen(false)}
                className="text-xs text-slate-400 hover:text-white px-2 py-1 rounded"
              >
                Close ✕
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800 mb-5 text-xs font-medium studio-surface-muted">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className={`py-2 px-1.5 rounded-lg transition ${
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
                className={`py-2 px-1.5 rounded-lg transition ${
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
                className={`py-2 px-1.5 rounded-lg transition ${
                  authMode === 'reset' ? 'bg-rose-600 text-white keep-white' : 'text-slate-400'
                }`}
              >
                Reset password
              </button>
            </div>

            {authError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-500/12 border border-rose-500/30 text-xs text-rose-300">
                {authError}
              </div>
            )}
            {authNotice && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs text-emerald-300">
                {authNotice}
                {sandboxResetHint && (
                  <div className="mt-1 font-mono text-[11px]">Reset code pre-filled: {sandboxResetHint}</div>
                )}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3.5" noValidate>
              {authMode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Full Name *</label>
                  <div className="relative">
                    <UserPlus className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-rose-500"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Email Address *</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>

              {authMode === 'reset' && sandboxResetHint && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Reset Code *</label>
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
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    {authMode === 'reset' ? 'New Password (min 8 characters) *' : 'Password *'}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-rose-500"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 rounded-xl font-medium text-sm bg-rose-600 hover:bg-rose-500 text-white keep-white transition"
              >
                {authLoading
                  ? 'Please wait…'
                  : authMode === 'register'
                    ? 'Create account & continue'
                    : authMode === 'login'
                      ? 'Sign in'
                      : resetCode
                        ? 'Save new password'
                        : 'Send reset code'}
              </button>
            </form>

            {authMode !== 'reset' && (
              <div className="mt-4 pt-4 border-t border-slate-800 space-y-2">
                <button
                  type="button"
                  onClick={handleGoogleAuth}
                  className="w-full py-2 rounded-xl border border-slate-800 hover:border-slate-700 text-xs font-medium flex items-center justify-center gap-2 transition"
                >
                  <span>G</span> Continue with Google
                </button>
                <div className="text-[11px] text-slate-500 text-center">
                  Demo account password: <code className="text-slate-300">GenV2026!</code>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
