import React, { useState, useEffect } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Lock, X } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';

interface ResetPasswordViewProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onBack: () => void;
}

export function ResetPasswordView({ theme, onToggleTheme, onBack }: ResetPasswordViewProps) {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    const match = window.location.hash.match(/[#&?]reset-password=([^&]+)/);
    if (match) {
      setToken(decodeURIComponent(match[1]));
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!token) {
      setError('Reset link is invalid. Please request a new password reset link.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/password/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Could not reset the password. Please try again.');
        setSubmitting(false);
        return;
      }
      setSuccess(true);
    } catch {
      setError('Could not reach the server. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen studio-bg bg-[#090A0F] text-slate-100">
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
      </header>

      <main className="max-w-md mx-auto px-4 sm:px-6 py-10 sm:py-14">
        {success ? (
          <div className="rounded-2xl border border-emerald-500/35 bg-[#11131C] p-8 text-center studio-surface">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-emerald-500/15 border border-emerald-500/40 mb-5">
              <CheckCircle2 className="w-8 h-8 text-emerald-400" />
            </div>
            <h1 className="text-2xl font-black text-white tracking-tight">Password Reset Successful</h1>
            <p className="mt-4 text-sm text-slate-300 leading-relaxed">
              Your GEN V password has been updated. You can now sign in with your new password.
            </p>
            <button
              onClick={onBack}
              className="mt-8 px-5 py-2.5 rounded-xl text-sm font-bold bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white shadow-lg shadow-rose-600/25 hover:brightness-110 transition inline-flex items-center gap-1.5"
            >
              Back to GEN V
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div>
            <div className="mb-8">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold mb-4">
                <Lock className="w-3.5 h-3.5" />
                Reset Password
              </div>
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight leading-tight">
                Set a New <span className="bg-gradient-to-r from-rose-500 to-amber-400 bg-clip-text text-transparent">Password</span>
              </h1>
              <p className="mt-3 text-sm text-slate-400 leading-relaxed max-w-lg">
                Choose a strong, unique password for your GEN V account.
              </p>
            </div>

            <form
              onSubmit={handleSubmit}
              className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 sm:p-7 space-y-5 studio-surface"
              noValidate
            >
              {error && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 flex items-start gap-2">
                  <X className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {!token && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
                  This reset link is missing a token. Please use the link from your reset email, or request a new one.
                </div>
              )}

              <div>
                <label htmlFor="password" className="block text-sm font-semibold text-slate-200 mb-1.5">
                  New Password
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-500/50 focus:border-rose-500/60 transition"
                />
              </div>

              <div>
                <label htmlFor="confirm" className="block text-sm font-semibold text-slate-200 mb-1.5">
                  Confirm New Password
                </label>
                <input
                  id="confirm"
                  type="password"
                  required
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Re-enter your new password"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-500/50 focus:border-rose-500/60 transition"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || !token}
                className="w-full px-5 py-3 rounded-xl text-sm font-bold bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white shadow-lg shadow-rose-600/25 hover:brightness-110 disabled:opacity-60 disabled:cursor-not-allowed transition inline-flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                    Resetting…
                  </>
                ) : (
                  'Reset Password'
                )}
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
