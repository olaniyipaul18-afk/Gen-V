import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { apiFetch } from '../lib/api';

interface PasswordInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  wrapperClassName?: string;
}

export function PasswordInput({
  wrapperClassName = '',
  className = '',
  ...inputProps
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className={`relative ${wrapperClassName}`}>
      <input
        {...inputProps}
        type={visible ? 'text' : 'password'}
        className={`${className} pr-10`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        title={visible ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-200 transition"
      >
        {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  );
}

export function PrimaryAccountBadge({
  isPrimaryAccount,
  accountSequence = 1,
  accountClassification,
  className = '',
}: {
  isPrimaryAccount?: boolean;
  accountSequence?: number;
  accountClassification?: 'PRIMARY' | 'SECONARY' | 'IN_PROGRESS';
  className?: string;
}) {
  // §1.3–1.6: IN PROGRESS registrations are distinct from Primary/Secondary.
  if (accountClassification === 'IN_PROGRESS') {
    return (
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-sm font-medium border bg-amber-500/12 text-amber-300 border-amber-500/30 ${className}`}
      >
        In Progress
      </span>
    );
  }
  const primary = isPrimaryAccount !== false && Number(accountSequence || 1) === 1;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-sm font-medium border ${
        primary
          ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/30'
          : 'bg-sky-500/12 text-sky-300 border-sky-500/30'
      } ${className}`}
    >
      {primary ? 'Primary Account' : `Linked Account #${accountSequence}`}
    </span>
  );
}

export function GoogleBrandIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v2.98h3.88c2.27-2.09 3.54-5.17 3.54-8.8z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-2.98c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.31c-.24-.72-.38-1.49-.38-2.31s.14-1.59.38-2.31V6.6H1.29C.47 8.23 0 10.06 0 12s.47 3.77 1.29 5.4l3.99-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.6l3.99 3.09c.95-2.85 3.6-4.94 6.72-4.94z"
      />
    </svg>
  );
}

/**
 * Initiates a genuine Google OAuth 2.0 + OpenID Connect Authorization Code + PKCE flow
 * on the backend and navigates the browser directly to accounts.google.com.
 */
export async function initiateRealGoogleOAuth(options: {
  intent: 'login' | 'register' | 'verify_youtube' | 'add_account';
  referrerPhone?: string;
  primaryAccountUserId?: string;
}): Promise<void> {
  const res = await apiFetch('/auth/google/init', {
    method: 'POST',
    body: JSON.stringify({
      intent: options.intent,
      referrerPhone: options.referrerPhone || '',
      primaryAccountUserId: options.primaryAccountUserId,
    }),
  });

  if (!res?.authUrl) {
    throw new Error('Google OAuth authorization URL could not be generated.');
  }

  window.location.assign(res.authUrl);
}

interface GoogleAuthButtonProps {
  intent: 'login' | 'register' | 'verify_youtube' | 'add_account';
  referrerPhone?: string;
  primaryAccountUserId?: string;
  labelOverride?: string;
  variant?: 'light' | 'brand';
  className?: string;
  disabled?: boolean;
  onError?: (message: string) => void;
}

export function GoogleAuthButton({
  intent,
  referrerPhone,
  primaryAccountUserId,
  labelOverride,
  variant = 'light',
  className = '',
  disabled = false,
  onError,
}: GoogleAuthButtonProps) {
  const [busy, setBusy] = useState(false);

  const defaultLabel =
    intent === 'login'
      ? 'Sign in with Google'
      : intent === 'verify_youtube'
      ? 'Verify YouTube Channel with Google'
      : 'Continue with Google';

  const label = labelOverride || defaultLabel;

  async function handleClick() {
    if (busy || disabled) return;
    setBusy(true);
    try {
      await initiateRealGoogleOAuth({ intent, referrerPhone, primaryAccountUserId });
    } catch (err: any) {
      setBusy(false);
      onError?.(err.message || 'Unable to start Google OAuth flow.');
    }
  }

  return (
    <button
      type="button"
      disabled={busy || disabled}
      onClick={handleClick}
      className={`w-full py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-3 transition disabled:opacity-60 ${
        variant === 'light'
          ? 'bg-white text-slate-900 hover:bg-slate-100 border border-slate-200 shadow-sm'
          : 'bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white shadow-lg shadow-rose-600/25 hover:brightness-110'
      } ${className}`}
    >
      <span className="w-6 h-6 rounded-md bg-white flex items-center justify-center shrink-0 shadow-xs">
        <GoogleBrandIcon className="w-4 h-4" />
      </span>
      <span>{busy ? 'Redirecting to Google…' : label}</span>
    </button>
  );
}
