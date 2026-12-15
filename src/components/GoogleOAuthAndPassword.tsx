import React, { useState } from 'react';
import { Eye, EyeOff, ShieldCheck, CheckCircle2, X, Video } from 'lucide-react';
import { apiFetch, setStoredToken } from '../lib/api';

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
  className = '',
}: {
  isPrimaryAccount?: boolean;
  accountSequence?: number;
  className?: string;
}) {
  const primary = isPrimaryAccount !== false && Number(accountSequence || 1) === 1;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
        primary
          ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/30'
          : 'bg-sky-500/12 text-sky-300 border-sky-500/30'
      } ${className}`}
    >
      {primary ? 'Primary Account' : `Linked Account #${accountSequence}`}
    </span>
  );
}

interface GoogleOAuthModalProps {
  open: boolean;
  stateToken: string;
  intent: 'register' | 'login' | 'verify_step3' | 'add_account';
  defaultEmail?: string;
  defaultName?: string;
  defaultChannelUrl?: string;
  defaultChannelName?: string;
  multiAccountDiscountInfo?: string | null;
  onClose: () => void;
  onSuccess: (user: any, token: string) => void;
}

export function GoogleOAuthConsentModal({
  open,
  stateToken,
  intent,
  defaultEmail = '',
  defaultName = '',
  defaultChannelUrl = '',
  defaultChannelName = '',
  multiAccountDiscountInfo = null,
  onClose,
  onSuccess,
}: GoogleOAuthModalProps) {
  const [googleEmail, setGoogleEmail] = useState(defaultEmail);
  const [googleFullName, setGoogleFullName] = useState(defaultName);
  const [youtubeChannelName, setYoutubeChannelName] = useState(defaultChannelName);
  const [youtubeChannelUrl, setYoutubeChannelUrl] = useState(defaultChannelUrl);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (open) {
      setGoogleEmail(defaultEmail);
      setGoogleFullName(defaultName);
      setYoutubeChannelName(defaultChannelName);
      setYoutubeChannelUrl(defaultChannelUrl);
      setError('');
    }
  }, [open, defaultEmail, defaultName, defaultChannelName, defaultChannelUrl]);

  if (!open) return null;

  const titleMap: Record<GoogleOAuthModalProps['intent'], string> = {
    register: 'Continue with Google OAuth 2.0',
    login: 'Sign in with Google OAuth 2.0',
    verify_step3: 'Verify YouTube Channel via Google OAuth 2.0',
    add_account: 'Add Secondary YouTube Account via Google OAuth',
  };

  async function handleAuthorize(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch('/auth/google/sandbox-consent', {
        method: 'POST',
        body: JSON.stringify({
          state: stateToken,
          googleEmail: googleEmail.trim(),
          googleFullName: googleFullName.trim(),
          youtubeChannelName: youtubeChannelName.trim(),
          youtubeChannelUrl: youtubeChannelUrl.trim(),
        }),
      });
      if (res.token) {
        setStoredToken(res.token);
      }
      onSuccess(res.user, res.token);
    } catch (err: any) {
      setError(err.message || 'Google OAuth authorization failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#11131C] border border-slate-800 p-6 shadow-2xl studio-surface">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white flex items-center justify-center shrink-0">
              <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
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
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">{titleMap[intent]}</h3>
              <p className="text-[11px] text-slate-400">
                Passwordless OAuth 2.0 Consent · Google passwords are never requested or stored
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {multiAccountDiscountInfo && (
          <div className="mb-4 p-3 rounded-xl bg-sky-500/10 border border-sky-500/30 text-xs text-sky-200">
            {multiAccountDiscountInfo}
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/12 border border-rose-500/30 text-xs text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleAuthorize} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Google Account Email *
            </label>
            <input
              type="email"
              required
              value={googleEmail}
              onChange={(e) => setGoogleEmail(e.target.value)}
              placeholder="creator@gmail.com"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-rose-500"
            />
          </div>

          {intent !== 'login' && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Account Holder / Creator Name *
              </label>
              <input
                type="text"
                required
                value={googleFullName}
                onChange={(e) => setGoogleFullName(e.target.value)}
                placeholder="e.g., Adaeze Nwosu"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-rose-500"
              />
            </div>
          )}

          {(intent === 'verify_step3' || intent === 'add_account') && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1.5">
                  <Video className="w-3.5 h-3.5 text-rose-400" /> YouTube Channel Name *
                </label>
                <input
                  type="text"
                  required
                  value={youtubeChannelName}
                  onChange={(e) => setYoutubeChannelName(e.target.value)}
                  placeholder="e.g., Adaeze Tech Studio"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  YouTube Channel URL or Handle *
                </label>
                <input
                  type="text"
                  required
                  value={youtubeChannelUrl}
                  onChange={(e) => setYoutubeChannelUrl(e.target.value)}
                  placeholder="https://www.youtube.com/@AdaezeTech"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-rose-500"
                />
              </div>
            </>
          )}

          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-[11px] text-slate-400 space-y-1">
            <div className="flex items-center gap-1.5 text-emerald-400 font-medium">
              <ShieldCheck className="w-3.5 h-3.5" /> Requested OAuth 2.0 Read-Only Scopes:
            </div>
            <div>• Verify Google identity (`openid`, `email`, `profile`)</div>
            <div>• Verify YouTube channel ownership (`youtube.readonly`)</div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-800 text-xs font-medium text-slate-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'Authorizing…' : 'Grant Google OAuth Consent'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
