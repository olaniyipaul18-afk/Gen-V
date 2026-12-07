import React, { useEffect, useState } from 'react';
import {
  CreditCard,
  Download,
  Lock,
  Settings,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { SUPPORTED_TIMEZONES, validateClientPhone } from '../lib/timezones';

interface ProfileProps {
  user: any;
  onUpdatedUser: (u: any) => void;
  onLoggedOut: () => void;
}

export function ProfileAndRulesView({
  user,
  onUpdatedUser,
  onLoggedOut,
}: ProfileProps) {
  const [subTab, setSubTab] = useState<'profile' | 'billing' | 'privacy'>('profile');
  const [accountDetails, setAccountDetails] = useState<any>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Editable profile fields
  const [displayName, setDisplayName] = useState(user?.display_name || '');
  const [city, setCity] = useState(user?.city || '');
  const [country, setCountry] = useState(user?.country || 'Nigeria');
  const [timezone, setTimezone] = useState(user?.timezone || 'Africa/Lagos');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [altPhone, setAltPhone] = useState('');
  const [bio, setBio] = useState(user?.bio || '');
  const [postingFreq, setPostingFreq] = useState(user?.posting_frequency_monthly || 4);
  const [openCollab, setOpenCollab] = useState(Boolean(user?.open_to_collab));
  const [openMentor, setOpenMentor] = useState(Boolean(user?.open_to_mentor));

  async function loadAll() {
    const acc = await apiFetch('/profile/account-details');
    setAccountDetails(acc);
    setWhatsappPhone(acc.whatsappPhone || acc.phone || '');
    setAltPhone(acc.altPhone || '');
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setFeedback(null);

    const wpCheck = validateClientPhone(whatsappPhone, true, 'WhatsApp Phone Number');
    if (!wpCheck.valid) {
      setErr(wpCheck.error || 'Enter a valid WhatsApp Phone Number.');
      return;
    }
    const altCheck = validateClientPhone(altPhone, false, 'Alternative Phone Number');
    if (!altCheck.valid) {
      setErr(altCheck.error || 'Enter a valid Alternative Phone Number.');
      return;
    }

    try {
      const res = await apiFetch('/profile', {
        method: 'PUT',
        body: JSON.stringify({
          displayName,
          city,
          country,
          timezone,
          whatsappPhone,
          altPhone,
          bio,
          postingFrequencyMonthly: postingFreq,
          openToCollab: openCollab,
          openToMentor: openMentor,
        }),
      });
      setFeedback(res.message);
      onUpdatedUser(res.user);
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handlePayMembership() {
    setErr(null);
    setFeedback(null);
    try {
      const res = await apiFetch('/profile/membership/pay', { method: 'POST' });
      if (res.mode === 'PAYSTACK_REDIRECT' && res.authorizationUrl) {
        window.open(res.authorizationUrl, '_blank', 'noopener,noreferrer');
      } else {
        setFeedback(res.message);
        await loadAll();
      }
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handlePrivacyExport() {
    try {
      const data = await apiFetch('/profile/privacy-export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `genv-data-export-${user.email}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback('Your personal data export has been downloaded.');
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handleDeleteAccount() {
    if (!window.confirm('Are you sure you want to permanently delete your GEN V account and data?')) {
      return;
    }
    try {
      await apiFetch('/profile/account', { method: 'DELETE' });
      onLoggedOut();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  const monthlyFeeNgn = Number(accountDetails?.monthlyFeeNgn || 1000);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'profile', label: 'Account Settings', icon: Settings },
          { id: 'billing', label: `₦${monthlyFeeNgn.toLocaleString()} Membership`, icon: CreditCard },
          { id: 'privacy', label: 'Data & Privacy', icon: Lock },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id as any)}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 border transition ${
              subTab === t.id
                ? 'bg-rose-600 text-white keep-white border-rose-500'
                : 'bg-[#11131C] text-slate-300 border-slate-800 hover:border-slate-700 studio-surface'
            }`}
          >
            <t.icon className="w-3.5 h-3.5" /> {t.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs text-emerald-300">
          {feedback}
        </div>
      )}
      {err && (
        <div className="p-3.5 rounded-xl bg-rose-500/12 border border-rose-500/30 text-xs text-rose-300">
          {err}
        </div>
      )}

      {subTab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface"
        >
          <h2 className="text-lg font-semibold">Profile & Channel Preferences</h2>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Display Name *</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Time Zone *</label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              >
                {SUPPORTED_TIMEZONES.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Country *</label>
              <input
                type="text"
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">City *</label>
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                WhatsApp Phone Number *
              </label>
              <input
                type="tel"
                required
                value={whatsappPhone}
                onChange={(e) => setWhatsappPhone(e.target.value)}
                placeholder="+234 803 000 0000"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Alternative Phone Number <span className="text-slate-500 font-normal">(Optional)</span>
              </label>
              <input
                type="tel"
                value={altPhone}
                onChange={(e) => setAltPhone(e.target.value)}
                placeholder="+234 809 000 0000"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Monthly Upload Target (Min 4) *
              </label>
              <input
                type="number"
                min={4}
                required
                value={postingFreq}
                onChange={(e) => setPostingFreq(Math.max(4, Number(e.target.value)))}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Tell us about your Channel *
            </label>
            <textarea
              rows={3}
              required
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Describe what your YouTube channel covers, the topics you make videos about, and who your videos are for."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs leading-relaxed"
            />
          </div>

          <div className="flex flex-wrap gap-5 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={openCollab}
                onChange={(e) => setOpenCollab(e.target.checked)}
                className="accent-rose-500"
              />
              <span>Open to collaborations</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={openMentor}
                onChange={(e) => setOpenMentor(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>Available to mentor newer creators</span>
            </label>
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-medium transition"
          >
            Save Changes
          </button>
        </form>
      )}

      {subTab === 'billing' && (
        <div className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold">
                GEN V Monthly Subscription (₦{monthlyFeeNgn.toLocaleString()} / Month)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Current Membership Status:{' '}
                <strong className="text-emerald-400">{user.membership_status}</strong>
              </p>
            </div>
            <button
              onClick={handlePayMembership}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-medium shrink-0 transition"
            >
              Renew ₦{monthlyFeeNgn.toLocaleString()} Monthly Pass
            </button>
          </div>

          <div className="space-y-2 pt-2">
            {(accountDetails?.payments || []).map((pay: any) => (
              <div
                key={pay.id}
                className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between text-xs studio-surface-muted"
              >
                <div>
                  <div className="font-medium text-slate-200">
                    ₦{Number(pay.amount_ngn || monthlyFeeNgn).toLocaleString()} · {pay.provider}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">{pay.reference}</div>
                </div>
                <span className="px-2 py-0.5 rounded bg-emerald-500/12 text-emerald-400 font-medium">
                  {pay.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'privacy' && (
        <div className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface">
          <div>
            <h2 className="text-lg font-semibold">Data Protection & Privacy</h2>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Export a copy of your account records or permanently delete your account in accordance with the Nigeria Data Protection Act (NDPA).
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={handlePrivacyExport}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white keep-white text-xs font-medium flex items-center gap-2 transition"
            >
              <Download className="w-4 h-4" /> Download My Data (JSON)
            </button>

            <button
              onClick={handleDeleteAccount}
              className="px-4 py-2.5 rounded-xl border border-rose-500/40 text-rose-400 hover:bg-rose-500/10 text-xs font-medium flex items-center gap-2 transition"
            >
              <Trash2 className="w-4 h-4" /> Delete Account
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
