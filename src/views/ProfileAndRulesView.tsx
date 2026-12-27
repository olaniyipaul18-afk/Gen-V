import React, { useEffect, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  Lock,
  PlusCircle,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { PrimaryAccountBadge } from '../components/GoogleOAuthAndPassword';
import { apiFetch, setStoredToken } from '../lib/api';
import { SUPPORTED_TIMEZONES } from '../lib/timezones';
import { COUNTRY_OPTIONS_UNIQUE, getDialCode, validateClientPhone } from '../lib/phone';

interface ProfileProps {
  user: any;
  niches?: any[];
  onUpdatedUser: (u: any) => void;
  onStartAddAccount?: () => void;
  onSwitchLinkedAccount?: (targetUserId: string) => void;
  onLoggedOut: () => void;
}

export function ProfileAndRulesView({
  user,
  niches = [],
  onUpdatedUser,
  onStartAddAccount,
  onSwitchLinkedAccount,
  onLoggedOut,
}: ProfileProps) {
  const [subTab, setSubTab] = useState<'profile' | 'billing' | 'privacy'>('profile');
  const [accountDetails, setAccountDetails] = useState<any>(null);
  const [plansPayload, setPlansPayload] = useState<any>(null);
  const [selectedPlanCode, setSelectedPlanCode] = useState<string>(
    user?.subscription_plan || 'MONTHLY'
  );
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string>('');
  const [copiedAcct, setCopiedAcct] = useState(false);
  const [payBusy, setPayBusy] = useState(false);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Editable profile fields (Open to Collab & Available to Mentor removed — Part 13.4)
  const [displayName, setDisplayName] = useState(user?.display_name || '');
  const [city, setCity] = useState(user?.city || '');
  const [country, setCountry] = useState(user?.country || 'Nigeria');
  const [timezone, setTimezone] = useState(user?.timezone || 'Africa/Lagos');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [altPhone, setAltPhone] = useState('');
  const [phoneCountry, setPhoneCountry] = useState('NG');
  const [bio, setBio] = useState(user?.bio || '');
  const [postingFreq, setPostingFreq] = useState(user?.posting_frequency_monthly || 4);

  // §4 Niche selection state (primary compulsory + up to 4 additional)
  const [primaryNicheId, setPrimaryNicheId] = useState<number | null>(
    Number(user?.primary_niche_id) > 0 ? Number(user?.primary_niche_id) : null
  );
  const [additionalNicheIds, setAdditionalNicheIds] = useState<number[]>(
    Array.isArray(user?.additional_niche_ids) ? user.additional_niche_ids.slice(0, 4) : []
  );

  async function loadAll() {
    try {
      const [acc, plans] = await Promise.all([
        apiFetch('/profile/account-details'),
        apiFetch('/subscriptions/plans'),
      ]);
      setAccountDetails(acc);
      setPlansPayload(plans);
      setWhatsappPhone(acc.whatsappPhone || acc.phone || '');
      setAltPhone(acc.altPhone || '');
      if (plans?.currentPlanCode) {
        setSelectedPlanCode(plans.currentPlanCode);
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadAll();
  }, [user?.id]);

  function setPrimaryNiche(nicheId: number) {
    setPrimaryNicheId(nicheId);
    setAdditionalNicheIds((prev) => prev.filter((id) => id !== nicheId));
  }

  function toggleAdditionalNiche(nicheId: number) {
    if (nicheId === primaryNicheId) return;
    if (additionalNicheIds.includes(nicheId)) {
      setAdditionalNicheIds(additionalNicheIds.filter((id) => id !== nicheId));
      return;
    }
    if (additionalNicheIds.length >= 4) {
      setErr('Maximum of 4 additional content niches allowed.');
      return;
    }
    setAdditionalNicheIds([...additionalNicheIds, nicheId]);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setFeedback(null);

    const wpCheck = validateClientPhone(whatsappPhone, true, 'WhatsApp Phone Number', phoneCountry);
    if (!wpCheck.valid) {
      setErr(wpCheck.error || 'Enter a valid WhatsApp Phone Number.');
      return;
    }
    const altCheck = validateClientPhone(altPhone, false, 'Alternative Phone Number', phoneCountry);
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
          countryCode: phoneCountry,
          bio,
          postingFrequencyMonthly: postingFreq,
          primaryNicheId,
          additionalNicheIds,
        }),
      });
      setFeedback(res.message);
      onUpdatedUser(res.user);
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  function handlePickRenewalReceipt(e: React.ChangeEvent<HTMLInputElement>) {
    setErr(null);
    setFeedback(null);
    const f = e.target.files?.[0];
    if (!f) return;
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(f.type.toLowerCase())) {
      setErr('Please select a JPG, JPEG, PNG, or WebP payment screenshot.');
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      setErr('Payment screenshot must be 5 MB or smaller.');
      return;
    }
    setReceiptFile(f);
    const reader = new FileReader();
    reader.onload = () => {
      setReceiptPreview(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsDataURL(f);
  }

  async function handleSubmitRenewalReceipt() {
    if (!receiptFile || !receiptPreview) {
      setErr('Please choose a screenshot of your bank transfer first.');
      return;
    }
    setPayBusy(true);
    setErr(null);
    setFeedback(null);
    try {
      const res = await apiFetch('/payments/submit-receipt', {
        method: 'POST',
        body: JSON.stringify({
          planCode: selectedPlanCode,
          fileName: receiptFile.name,
          mimeType: receiptFile.type,
          imageDataUrl: receiptPreview,
        }),
      });
      if (res.token) setStoredToken(res.token);
      setReceiptFile(null);
      setReceiptPreview('');
      setFeedback(res.message || 'Renewal receipt uploaded and queued for Founder verification.');
      const me = await apiFetch('/auth/me');
      if (me?.user) onUpdatedUser(me.user);
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setPayBusy(false);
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

  const quotes: any[] = plansPayload?.quotes || [];
  const activeQuote = quotes.find((q) => q.plan.code === selectedPlanCode) || quotes[0];
  const paymentStatus = plansPayload?.currentPaymentStatus || 'Successful';
  const linkedAccounts: any[] = Array.isArray(user?.linked_accounts) ? user.linked_accounts : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'profile', label: 'Account Settings', icon: Settings },
          { id: 'billing', label: 'Subscription Plans', icon: CreditCard },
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
        <div className="space-y-6">
          <form
            onSubmit={handleSaveProfile}
            className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Profile &amp; Channel Preferences</h2>
              <PrimaryAccountBadge
                isPrimaryAccount={user?.is_primary_account}
                accountSequence={user?.account_sequence}
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Display Name *
                </label>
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
                  Country / Dialing Code
                </label>
                <select
                  value={phoneCountry}
                  onChange={(e) => setPhoneCountry(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                >
                  {COUNTRY_OPTIONS_UNIQUE.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name} ({c.dialCode})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  WhatsApp Phone Number (Also Your Referral Phone) *
                </label>
                <div className="flex gap-2">
                  <span className="inline-flex items-center px-3 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 text-xs whitespace-nowrap">
                    {phoneCountry ? getDialCode(phoneCountry) : '+'}
                  </span>
                  <input
                    type="tel"
                    required
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    placeholder={`${phoneCountry ? getDialCode(phoneCountry) : '+'} 803 000 0000`}
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Alternative Phone Number{' '}
                  <span className="text-slate-500 font-normal">(Optional)</span>
                </label>
                <div className="flex gap-2">
                  <span className="inline-flex items-center px-3 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 text-xs whitespace-nowrap">
                    {phoneCountry ? getDialCode(phoneCountry) : '+'}
                  </span>
                  <input
                    type="tel"
                    value={altPhone}
                    onChange={(e) => setAltPhone(e.target.value)}
                    placeholder={`${phoneCountry ? getDialCode(phoneCountry) : '+'} 809 000 0000`}
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                  />
                </div>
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
                placeholder="Describe what your YouTube channel covers…"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs leading-relaxed"
              />
            </div>

            {/* §4 Niche selection — Primary (compulsory) + Additional (optional, max 4) */}
            {niches.length > 0 && (
              <div className="pt-2 border-t border-slate-800/80 space-y-5">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-semibold text-slate-300">
                      SECTION 1: YOUR PRIMARY NICHE *
                    </label>
                    <span className="text-xs font-bold text-emerald-400">
                      {primaryNicheId ? '1 selected' : 'Required'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mb-2">
                    Your primary niche is used for your public-facing identity.
                  </p>
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap gap-1.5">
                    {niches.map((n: any) => {
                      const active = primaryNicheId === n.id;
                      return (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => setPrimaryNiche(n.id)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition ${
                            active
                              ? 'bg-emerald-600 text-white keep-white border-emerald-500'
                              : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          {n.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-semibold text-slate-300">
                      SECTION 2: OTHER NICHES (OPTIONAL)
                    </label>
                    <span className="text-xs font-bold text-sky-400">
                      {additionalNicheIds.length} / 4 selected
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mb-2">
                    Add up to four additional niches (zero allowed).
                  </p>
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap gap-1.5">
                    {niches.map((n: any) => {
                      const active = additionalNicheIds.includes(n.id);
                      const isPrimary = primaryNicheId === n.id;
                      return (
                        <button
                          key={n.id}
                          type="button"
                          disabled={isPrimary}
                          onClick={() => toggleAdditionalNiche(n.id)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition ${
                            isPrimary
                              ? 'opacity-40 cursor-not-allowed bg-slate-900/40 text-slate-600 border-slate-800'
                              : active
                                ? 'bg-sky-600 text-white keep-white border-sky-500'
                                : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          {n.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-semibold transition"
            >
              Save Changes
            </button>
          </form>

          {/* Linked YouTube Accounts & Add Account (Part 4) */}
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold inline-flex items-center gap-2">
                  <Users className="w-4 h-4 text-sky-400" /> Linked YouTube Accounts
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Your first account is your Primary Account (full standard pricing). Add secondary YouTube channels under your Primary Account via Google OAuth.
                </p>
              </div>
              {onStartAddAccount && (
                <button
                  type="button"
                  onClick={onStartAddAccount}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  <PlusCircle className="w-3.5 h-3.5" /> Add Account
                </button>
              )}
            </div>

            <div className="space-y-2">
              {(linkedAccounts.length > 0 ? linkedAccounts : [user]).map((acc: any) => {
                const isCurrent = acc.id === user.id;
                return (
                  <div
                    key={acc.id}
                    className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs ${
                      isCurrent
                        ? 'border-emerald-500/35 bg-emerald-500/5'
                        : 'border-slate-800 bg-slate-950/60'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-white">
                          {acc.channel_name || acc.display_name}
                        </span>
                        <PrimaryAccountBadge
                          isPrimaryAccount={acc.is_primary_account}
                          accountSequence={acc.account_sequence}
                        />
                      </div>
                      <div className="text-sm text-slate-400 mt-0.5">{acc.email}</div>
                    </div>

                    {isCurrent ? (
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 font-semibold inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Active
                      </span>
                    ) : (
                      onSwitchLinkedAccount && (
                        <button
                          type="button"
                          onClick={() => onSwitchLinkedAccount(acc.id)}
                          className="px-3 py-1.5 rounded-lg border border-slate-700 hover:border-slate-500 text-sky-300 font-medium"
                        >
                          Switch to Account
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {subTab === 'billing' && (
        <div className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">GEN V Subscription Plans</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Current Status:{' '}
                <strong className="text-emerald-400">{paymentStatus}</strong>
                {plansPayload?.subscriptionExpiresAt
                  ? ` · Expires ${new Date(plansPayload.subscriptionExpiresAt).toLocaleDateString()}`
                  : ''}
              </p>
            </div>
            <PrimaryAccountBadge
              isPrimaryAccount={user?.is_primary_account}
              accountSequence={user?.account_sequence}
            />
          </div>

          {quotes.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {quotes.map((q: any) => {
                const selected = q.plan.code === selectedPlanCode;
                return (
                  <button
                    key={q.plan.code}
                    type="button"
                    onClick={() => setSelectedPlanCode(q.plan.code)}
                    className={`p-3.5 rounded-xl border text-left transition flex flex-col justify-between ${
                      selected
                        ? 'border-rose-500 bg-rose-500/15 text-white'
                        : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold">{q.plan.toggleLabel}</div>
                      <div className="text-lg font-black mt-1">
                        ₦{Number(q.payableAmountNgn).toLocaleString()}
                      </div>
                    </div>
                    {q.plan.savingsNgn > 0 ? (
                      <div className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-emerald-400">
                        <Sparkles className="w-3 h-3" /> Save ₦{Number(q.plan.savingsNgn).toLocaleString()}
                      </div>
                    ) : (
                      <div className="mt-2 text-sm text-slate-500">30 days</div>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {activeQuote && (
            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-4 text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-1">
                  <div className="font-semibold text-white text-sm">
                    {activeQuote.plan.label} ({activeQuote.plan.durationDays} days) — ₦
                    {Number(activeQuote.payableAmountNgn).toLocaleString()}
                  </div>
                  <div className="text-slate-400">
                    {activeQuote.planSavingsNgn > 0
                      ? `Saves ₦${Number(activeQuote.planSavingsNgn).toLocaleString()} vs monthly rate`
                      : 'Standard 30-day billing cycle'}
                    {activeQuote.multiAccountDiscountPct > 0
                      ? ` · Includes ${activeQuote.multiAccountDiscountPct}% multi-account discount`
                      : ''}
                  </div>
                </div>
              </div>

              {/* Bank Transfer Instructions */}
              {(() => {
                const bank = plansPayload?.bankTransferConfig || {
                  accountName: 'GEN V TECHNOLOGIES',
                  bankName: 'Example Bank',
                  accountNumber: '0123456789',
                  instructions:
                    'Make payment to the bank account displayed above. After completing your transfer, upload a screenshot of your successful payment for verification.',
                };
                return (
                  <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-3">
                    <div className="flex items-center gap-1.5 font-bold text-amber-400 uppercase tracking-wider text-sm">
                      <Building2 className="w-3.5 h-3.5" />
                      <span>Manual Bank Transfer Account</span>
                    </div>
                    <div className="grid sm:grid-cols-3 gap-2.5">
                      <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                        <div className="text-sm text-slate-400">Bank Name</div>
                        <div className="font-bold text-white mt-0.5">{bank.bankName}</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                        <div className="text-sm text-slate-400">Account Name</div>
                        <div className="font-bold text-white mt-0.5">{bank.accountName}</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-sm text-slate-400">Account Number</div>
                          <div className="font-black font-mono text-emerald-300 mt-0.5">
                            {bank.accountNumber}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(bank.accountNumber);
                              setCopiedAcct(true);
                              setTimeout(() => setCopiedAcct(false), 2000);
                            } catch {
                              // ignore
                            }
                          }}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-white inline-flex items-center gap-1"
                        >
                          {copiedAcct ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" /> Copy
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                    <p className="text-sm text-slate-300 leading-relaxed">{bank.instructions}</p>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
                      <label className="flex-1 px-3 py-2 rounded-xl border border-dashed border-slate-700 hover:border-rose-500/60 cursor-pointer flex items-center gap-2 text-slate-200">
                        <Upload className="w-4 h-4 text-rose-400 shrink-0" />
                        <span className="truncate">
                          {receiptFile
                            ? receiptFile.name
                            : 'Choose renewal transfer screenshot (JPG/PNG/WebP)'}
                        </span>
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                          onChange={handlePickRenewalReceipt}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={payBusy || !receiptFile}
                        onClick={handleSubmitRenewalReceipt}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white keep-white font-semibold whitespace-nowrap"
                      >
                        {payBusy ? 'Uploading…' : 'Upload Renewal Proof'}
                      </button>
                    </div>

                    {receiptPreview && (
                      <div className="rounded-lg border border-slate-800 bg-black/50 p-2 max-h-48 flex justify-center">
                        <img
                          src={receiptPreview}
                          alt="Renewal screenshot preview"
                          className="max-h-44 object-contain rounded"
                        />
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          <div className="space-y-2 pt-2">
            <div className="text-xs font-semibold text-slate-300">Payment Submissions &amp; History</div>
            {(plansPayload?.submissions || []).map((sub: any) => (
              <div
                key={sub.id}
                className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between text-xs studio-surface-muted"
              >
                <div>
                  <div className="font-medium text-slate-200">
                    ₦{Number(sub.amount_ngn || 1000).toLocaleString()} · {sub.plan_label} (Bank Transfer)
                  </div>
                  <div className="text-sm text-slate-500">
                    Submitted {new Date(sub.submitted_at).toLocaleString()}
                    {sub.rejection_reason ? ` · Reason: ${sub.rejection_reason}` : ''}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded font-medium ${
                    sub.verification_status === 'APPROVED'
                      ? 'bg-emerald-500/12 text-emerald-400'
                      : sub.verification_status === 'REJECTED'
                      ? 'bg-rose-500/12 text-rose-400'
                      : 'bg-amber-500/12 text-amber-400'
                  }`}
                >
                  {sub.verification_status === 'PENDING_VERIFICATION'
                    ? 'Pending Verification'
                    : sub.verification_status === 'APPROVED'
                    ? 'Approved'
                    : 'Rejected'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'privacy' && (
        <div className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface">
          <div>
            <h2 className="text-lg font-semibold">Data Protection &amp; Privacy</h2>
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
