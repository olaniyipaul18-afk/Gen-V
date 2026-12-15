import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Download,
  Lock,
  PlusCircle,
  Settings,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { PrimaryAccountBadge } from '../components/GoogleOAuthAndPassword';
import { apiFetch, setStoredToken } from '../lib/api';
import { SUPPORTED_TIMEZONES, validateClientPhone } from '../lib/timezones';

interface ProfileProps {
  user: any;
  onUpdatedUser: (u: any) => void;
  onStartAddAccount?: () => void;
  onSwitchLinkedAccount?: (targetUserId: string) => void;
  onLoggedOut: () => void;
}

export function ProfileAndRulesView({
  user,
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
  const [pendingRef, setPendingRef] = useState<string>('');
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
  const [bio, setBio] = useState(user?.bio || '');
  const [postingFreq, setPostingFreq] = useState(user?.posting_frequency_monthly || 4);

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
      const latestPending = (plans?.payments || []).find((p: any) => p.status === 'PENDING');
      if (latestPending?.reference) {
        setPendingRef(latestPending.reference);
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadAll();
  }, [user?.id]);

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
        }),
      });
      setFeedback(res.message);
      onUpdatedUser(res.user);
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handleInitializePlan() {
    setPayBusy(true);
    setErr(null);
    setFeedback(null);
    try {
      const res = await apiFetch('/subscriptions/initialize', {
        method: 'POST',
        body: JSON.stringify({ planCode: selectedPlanCode }),
      });
      setPendingRef(res.reference);
      if (res.authorizationUrl) {
        window.open(res.authorizationUrl, '_blank', 'noopener,noreferrer');
      }
      setFeedback(
        `Payment reference ${res.reference} created (Pending). Click "Verify & Activate Plan" once paid.`
      );
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setPayBusy(false);
    }
  }

  async function handleVerifyPlan() {
    if (!pendingRef) return;
    setPayBusy(true);
    setErr(null);
    setFeedback(null);
    try {
      const res = await apiFetch('/subscriptions/verify', {
        method: 'POST',
        body: JSON.stringify({ reference: pendingRef }),
      });
      if (res.token) setStoredToken(res.token);
      if (res.user) onUpdatedUser(res.user);
      setPendingRef('');
      setFeedback(res.message);
      await loadAll();
    } catch (e: any) {
      setErr(e.message);
      await loadAll();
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
                  WhatsApp Phone Number (Also Your Referral Phone) *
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
                  Alternative Phone Number{' '}
                  <span className="text-slate-500 font-normal">(Optional)</span>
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
                placeholder="Describe what your YouTube channel covers…"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs leading-relaxed"
              />
            </div>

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
                      <div className="text-[11px] text-slate-400 mt-0.5">{acc.email}</div>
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
                      <div className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                        <Sparkles className="w-3 h-3" /> Save ₦{Number(q.plan.savingsNgn).toLocaleString()}
                      </div>
                    ) : (
                      <div className="mt-2 text-[11px] text-slate-500">30 days</div>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {activeQuote && (
            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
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

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={payBusy}
                  onClick={handleInitializePlan}
                  className="px-3.5 py-2 rounded-xl border border-slate-700 hover:border-slate-500 text-white font-semibold"
                >
                  {payBusy ? 'Processing…' : 'Initialize Renewal'}
                </button>
                {pendingRef && (
                  <button
                    type="button"
                    disabled={payBusy}
                    onClick={handleVerifyPlan}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white font-semibold"
                  >
                    Verify &amp; Activate Plan
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="space-y-2 pt-2">
            <div className="text-xs font-semibold text-slate-300">Payment History</div>
            {(plansPayload?.payments || accountDetails?.payments || []).map((pay: any) => (
              <div
                key={pay.id}
                className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between text-xs studio-surface-muted"
              >
                <div>
                  <div className="font-medium text-slate-200">
                    ₦{Number(pay.amount_ngn || 1000).toLocaleString()} ·{' '}
                    {pay.plan_code || 'MONTHLY'} ({pay.provider})
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {pay.reference}
                    {pay.billing_period_end ? ` · Until ${String(pay.billing_period_end).slice(0, 10)}` : ''}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded font-medium ${
                    pay.status === 'SUCCESSFUL' || pay.status === 'PAID'
                      ? 'bg-emerald-500/12 text-emerald-400'
                      : pay.status === 'FAILED' || pay.status === 'EXPIRED'
                      ? 'bg-rose-500/12 text-rose-400'
                      : 'bg-amber-500/12 text-amber-400'
                  }`}
                >
                  {pay.status === 'PAID' ? 'SUCCESSFUL' : pay.status}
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
