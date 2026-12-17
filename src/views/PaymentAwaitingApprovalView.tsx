import React, { useState } from 'react';
import { Mail, Clock, ShieldCheck, RefreshCw, Sun, Moon, CheckCircle2 } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { GoogleAuthButton } from '../components/GoogleOAuthAndPassword';

interface AwaitingApprovalProps {
  email: string;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onDismiss: () => void;
}

/**
 * Sign-in hold screen shown when a creator who has completed all 5 onboarding
 * steps attempts to log in while their payment is still awaiting Founder approval.
 * Displays the exact same response as the Step 5 onboarding completion view.
 */
export function PaymentAwaitingApprovalView({
  email,
  theme,
  onToggleTheme,
  onDismiss,
}: AwaitingApprovalProps) {
  const [checking, setChecking] = useState(false);

  async function handleRecheck() {
    setChecking(true);
    // The user must sign in again to re-trigger the approval check; after approval
    // the sign-in flow will proceed normally and this screen disappears.
    setTimeout(() => {
      setChecking(false);
      onDismiss();
    }, 1400);
  }

  return (
    <div className="min-h-screen studio-bg bg-[#090A0F] text-slate-100 flex flex-col">
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#090A0F]/85 backdrop-blur-xl studio-surface">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <BrandLogo size="sm" />
          <button
            onClick={onToggleTheme}
            title="Switch Studio Theme"
            className="p-2 rounded-lg border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white transition"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <div className="max-w-3xl w-full mx-auto px-4 py-12 flex-1 flex flex-col justify-center">
        <div className="p-6 sm:p-8 rounded-3xl border border-amber-500/40 bg-[#11131C] shadow-2xl space-y-6 studio-surface">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
              <Mail className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 mb-2">
                Status: Payment Awaiting Approval
              </span>
              <h1 className="text-xl sm:text-2xl font-extrabold text-white">
                Your payment is awaiting approval
              </h1>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-slate-300 leading-relaxed space-y-2">
            <p>
              Your payment is awaiting approval. Access to login will be granted as soon as your payment is
              approved, and you will be notified via the email provided (<strong className="text-white">{email}</strong>).
            </p>
            <p className="text-slate-400">
              Your onboarding setup is already complete. A Founder is reviewing your bank transfer screenshot —
              once approved, you will receive a confirmation email and can sign in to your GEN V dashboard immediately.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400 inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                Onboarding Status
              </span>
              <span className="font-bold text-emerald-300">COMPLETED (5 / 5 Steps)</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400 inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                Payment Status
              </span>
              <span className="font-bold text-amber-300">AWAITING APPROVAL</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400 inline-flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-amber-400" />
                Notification Email
              </span>
              <span className="font-semibold text-white">{email}</span>
            </div>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-slate-500 inline mr-1.5 -mt-0.5" />
            You do not need to do anything else right now. When your payment is approved, login access is granted
            automatically and you will receive a confirmation email.
          </p>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleRecheck}
              disabled={checking}
              className="flex-1 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 disabled:opacity-60 text-white keep-white text-sm font-bold transition inline-flex items-center justify-center gap-2"
            >
              <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
              {checking ? 'Checking…' : 'Re-check Approval Status'}
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="flex-1 py-3 rounded-xl border border-slate-700 bg-[#0F111A] hover:border-rose-500/60 text-white keep-white text-sm font-bold transition inline-flex items-center justify-center gap-2"
            >
              Back to Home
            </button>
          </div>

          <div className="pt-1 border-t border-slate-800/80">
            <GoogleAuthButton intent="login" labelOverride="Try Signing In Again" variant="light" />
          </div>
        </div>
      </div>
    </div>
  );
}
