import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  ShieldCheck,
  BarChart3,
  Target,
  Video,
  Lock,
  Sparkles,
  LogOut,
  Search,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import {
  GoogleOAuthConsentModal,
  PrimaryAccountBadge,
} from '../components/GoogleOAuthAndPassword';
import { apiFetch, setStoredToken } from '../lib/api';

interface OnboardingProps {
  user: any;
  niches: any[];
  subscriptionPlans?: any[];
  onUpdatedUser: (user: any) => void;
  onSwitchLinkedAccount?: (targetUserId: string) => void;
  onLogout: () => void;
}

const TIMEZONES = [
  'Africa/Lagos',
  'Africa/Accra',
  'Africa/Nairobi',
  'Africa/Johannesburg',
  'Africa/Cairo',
  'Africa/Kigali',
  'Africa/Kampala',
  'Africa/Dar_es_Salaam',
  'Europe/London',
  'America/New_York',
  'UTC',
];

export function OnboardingWizard({
  user,
  niches,
  onUpdatedUser,
  onSwitchLinkedAccount,
  onLogout,
}: OnboardingProps) {
  const unlockedStep = Math.max(1, Math.min(5, Number(user?.onboarding_step || 1)));
  const [step, setStep] = useState<number>(unlockedStep);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Step 1 state (max 5 niches; NO Open to Collaboration, Available to Mentor, or Creator's Track)
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [displayName, setDisplayName] = useState(user?.display_name || '');
  const [country, setCountry] = useState(user?.country || 'Nigeria');
  const [city, setCity] = useState(user?.city || 'Lagos');
  const [timezone, setTimezone] = useState(user?.timezone || 'Africa/Lagos');
  const [whatsappPhone, setWhatsappPhone] = useState(user?.phone || '');
  const [altPhone, setAltPhone] = useState(user?.alt_phone || '');
  const [referrerPhone, setReferrerPhone] = useState(user?.referred_by_phone || '');
  const [channelUrl, setChannelUrl] = useState(user?.channel_url || '');
  const [channelName, setChannelName] = useState(user?.channel_name || '');
  const [channelHandle, setChannelHandle] = useState(user?.channel_handle || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [selectedNicheIds, setSelectedNicheIds] = useState<number[]>(() =>
    Array.isArray(user?.selected_niche_ids) && user.selected_niche_ids.length > 0
      ? user.selected_niche_ids.slice(0, 5)
      : []
  );
  const [adultConfirmed, setAdultConfirmed] = useState(true);
  const [ndpaConsent, setNdpaConsent] = useState(true);
  const [termsAccepted, setTermsAccepted] = useState(true);
  const [lookupBusy, setLookupBusy] = useState(false);

  // Step 2 state — 4 Subscription Plans & Verified Payment (BEFORE Step 3!)
  const [plansPayload, setPlansPayload] = useState<any>(null);
  const [selectedPlanCode, setSelectedPlanCode] = useState<string>(
    user?.subscription_plan || 'MONTHLY'
  );
  const [pendingPaymentRef, setPendingPaymentRef] = useState<string>('');
  const [paymentBusy, setPaymentBusy] = useState(false);

  // Step 3 state — Google OAuth Channel Verification ONLY
  const [step3OAuthState, setStep3OAuthState] = useState('');
  const [step3ModalOpen, setStep3ModalOpen] = useState(false);

  // Step 4 state — Starting Baseline (ONLY Current Subscribers & Published Video Count!)
  const [baselineSubscribers, setBaselineSubscribers] = useState<string>(
    user?.subscribers_count !== undefined ? String(user.subscribers_count) : '0'
  );
  const [baselineVideosCount, setBaselineVideosCount] = useState<string>(
    user?.videos_count !== undefined ? String(user.videos_count) : '0'
  );

  // Step 5 state — Growth Goal & Pod Placement
  const [targetSubscribers, setTargetSubscribers] = useState<string>('1000');
  const [postingFrequencyMonthly, setPostingFrequencyMonthly] = useState<string>('4');

  useEffect(() => {
    const nextUnlocked = Math.max(1, Math.min(5, Number(user?.onboarding_step || 1)));
    if (step > nextUnlocked) {
      setStep(nextUnlocked);
    }
  }, [user?.onboarding_step, step]);

  async function loadSubscriptionPlans() {
    try {
      const res = await apiFetch('/subscriptions/plans');
      setPlansPayload(res);
      if (res?.currentPlanCode) {
        setSelectedPlanCode(res.currentPlanCode);
      }
      const latestPending = (res?.payments || []).find((p: any) => p.status === 'PENDING');
      if (latestPending?.reference) {
        setPendingPaymentRef(latestPending.reference);
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    if (step === 2) {
      loadSubscriptionPlans();
    }
  }, [step]);

  function toggleNiche(nicheId: number) {
    setError('');
    if (selectedNicheIds.includes(nicheId)) {
      setSelectedNicheIds(selectedNicheIds.filter((id) => id !== nicheId));
      return;
    }
    if (selectedNicheIds.length >= 5) {
      setError('Maximum of 5 content niches allowed.');
      return;
    }
    setSelectedNicheIds([...selectedNicheIds, nicheId]);
  }

  async function handleChannelLookup() {
    if (!channelUrl.trim()) return;
    setLookupBusy(true);
    setError('');
    try {
      const res = await apiFetch('/youtube/lookup', {
        method: 'POST',
        body: JSON.stringify({ channelInput: channelUrl.trim() }),
      });
      if (res.channelUrl) setChannelUrl(res.channelUrl);
      if (res.channelName) setChannelName(res.channelName);
      if (res.channelHandle) setChannelHandle(res.channelHandle);
      if (res.description && !bio.trim()) setBio(res.description.slice(0, 240));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLookupBusy(false);
    }
  }

  async function submitStep1(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (selectedNicheIds.length === 0 || selectedNicheIds.length > 5) {
      setError('Please select between 1 and 5 content niches.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch('/onboarding/step', {
        method: 'POST',
        body: JSON.stringify({
          step: 1,
          data: {
            fullName,
            displayName,
            country,
            city,
            timezone,
            whatsappPhone,
            altPhone,
            referrerPhone,
            channelUrl,
            channelName,
            channelHandle,
            bio,
            selectedNicheIds,
            adultConfirmed,
            ndpaConsent,
            termsAccepted,
          },
        }),
      });
      if (res.user) onUpdatedUser(res.user);
      setStep(2);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleInitializePayment() {
    setError('');
    setNotice('');
    setPaymentBusy(true);
    try {
      const res = await apiFetch('/subscriptions/initialize', {
        method: 'POST',
        body: JSON.stringify({ planCode: selectedPlanCode }),
      });
      setPendingPaymentRef(res.reference);
      await loadSubscriptionPlans();
      if (res.authorizationUrl) {
        window.open(res.authorizationUrl, '_blank', 'noopener,noreferrer');
      }
      setNotice(
        `Payment reference ${res.reference} initialized (Status: Pending). Complete verification below to activate your subscription.`
      );
    } catch (err: any) {
      setError(err.message);
    } finally {
      setPaymentBusy(false);
    }
  }

  async function handleVerifyPayment(simulateFailed = false) {
    if (!pendingPaymentRef) {
      setError('Click "Initialize Payment" first to generate a payment transaction.');
      return;
    }
    setError('');
    setNotice('');
    setPaymentBusy(true);
    try {
      const res = await apiFetch('/subscriptions/verify', {
        method: 'POST',
        body: JSON.stringify({
          reference: pendingPaymentRef,
          simulateStatus: simulateFailed ? 'FAILED' : undefined,
        }),
      });
      if (res.token) setStoredToken(res.token);
      if (res.user) onUpdatedUser(res.user);
      await loadSubscriptionPlans();
      setNotice(res.message || 'Subscription payment verified!');
    } catch (err: any) {
      await loadSubscriptionPlans();
      setError(err.message);
    } finally {
      setPaymentBusy(false);
    }
  }

  async function handleAdvanceFromStep2() {
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch('/onboarding/step', {
        method: 'POST',
        body: JSON.stringify({ step: 2, data: {} }),
      });
      if (res.user) onUpdatedUser(res.user);
      setStep(3);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleStartStep3GoogleOAuth() {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await apiFetch('/youtube/oauth-url', { method: 'POST' });
      if (res.configured && res.authUrl) {
        window.location.assign(res.authUrl);
        return;
      }
      setStep3OAuthState(res.state || '');
      setStep3ModalOpen(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleAdvanceFromStep3() {
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch('/onboarding/step', {
        method: 'POST',
        body: JSON.stringify({ step: 3, data: {} }),
      });
      if (res.user) onUpdatedUser(res.user);
      setStep(4);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function submitStep4(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch('/onboarding/step', {
        method: 'POST',
        body: JSON.stringify({
          step: 4,
          data: {
            baselineSubscribers: Number(baselineSubscribers),
            baselineVideosCount: Number(baselineVideosCount),
          },
        }),
      });
      if (res.user) onUpdatedUser(res.user);
      setStep(5);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function submitStep5(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch('/onboarding/step', {
        method: 'POST',
        body: JSON.stringify({
          step: 5,
          data: {
            targetSubscribers: Number(targetSubscribers),
            postingFrequencyMonthly: Number(postingFrequencyMonthly),
          },
        }),
      });
      if (res.token) setStoredToken(res.token);
      if (res.user) onUpdatedUser(res.user);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const stepsMeta = [
    { num: 1, title: 'Creator Info', icon: Video },
    { num: 2, title: 'Payment Plan', icon: CreditCard },
    { num: 3, title: 'Google OAuth', icon: ShieldCheck },
    { num: 4, title: 'Baseline', icon: BarChart3 },
    { num: 5, title: 'Growth Goal', icon: Target },
  ];

  const quotes: any[] = plansPayload?.quotes || [
    {
      plan: {
        code: 'MONTHLY',
        label: 'Monthly Plan',
        toggleLabel: 'One Month',
        durationDays: 30,
        amountNgn: 1000,
        regularAmountNgn: 1000,
        savingsNgn: 0,
        savingsLabel: null,
      },
      payableAmountNgn: 1000,
      planSavingsNgn: 0,
      multiAccountDiscountPct: 0,
      multiAccountDiscountNgn: 0,
    },
    {
      plan: {
        code: 'QUARTERLY',
        label: 'Quarterly Plan',
        toggleLabel: 'Three Months',
        durationDays: 90,
        amountNgn: 2500,
        regularAmountNgn: 3000,
        savingsNgn: 500,
        savingsLabel: 'Save ₦500',
      },
      payableAmountNgn: 2500,
      planSavingsNgn: 500,
      multiAccountDiscountPct: 0,
      multiAccountDiscountNgn: 0,
    },
    {
      plan: {
        code: 'SIX_MONTHS',
        label: 'Six Months Plan',
        toggleLabel: 'Six Months',
        durationDays: 180,
        amountNgn: 5000,
        regularAmountNgn: 6000,
        savingsNgn: 1000,
        savingsLabel: 'Save ₦1,000',
      },
      payableAmountNgn: 5000,
      planSavingsNgn: 1000,
      multiAccountDiscountPct: 0,
      multiAccountDiscountNgn: 0,
    },
    {
      plan: {
        code: 'ANNUAL',
        label: 'Annual Plan',
        toggleLabel: 'Annual',
        durationDays: 365,
        amountNgn: 10000,
        regularAmountNgn: 12000,
        savingsNgn: 2000,
        savingsLabel: 'Save ₦2,000',
      },
      payableAmountNgn: 10000,
      planSavingsNgn: 2000,
      multiAccountDiscountPct: 0,
      multiAccountDiscountNgn: 0,
    },
  ];

  const activeQuote = quotes.find((q) => q.plan.code === selectedPlanCode) || quotes[0];
  const paymentStatus: string =
    plansPayload?.currentPaymentStatus ||
    (user?.membership_status === 'ACTIVE' ? 'Successful' : 'Pending');
  const isPaymentVerified =
    paymentStatus === 'Successful' ||
    user?.membership_status === 'ACTIVE' ||
    user?.membership_status === 'WAIVED';
  const isStep3Verified = Boolean(user?.google_oauth_verified);
  const linkedAccounts: any[] = Array.isArray(user?.linked_accounts) ? user.linked_accounts : [];

  return (
    <div className="min-h-screen studio-bg bg-[#090A0F] text-slate-100 flex flex-col">
      <header className="h-16 border-b border-slate-800/80 bg-[#0D0F17]/90 px-4 sm:px-6 flex items-center justify-between gap-3 studio-surface">
        <div className="flex items-center gap-3">
          <BrandLogo size="sm" />
          <PrimaryAccountBadge
            isPrimaryAccount={user?.is_primary_account}
            accountSequence={user?.account_sequence}
          />
        </div>

        <div className="flex items-center gap-2">
          {linkedAccounts.length > 1 && onSwitchLinkedAccount && (
            <select
              value={user.id}
              onChange={(e) => onSwitchLinkedAccount(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-sky-300"
            >
              {linkedAccounts.map((acc: any) => (
                <option key={acc.id} value={acc.id}>
                  {acc.is_primary_account ? 'Primary' : `Account #${acc.account_sequence}`}:{' '}
                  {acc.channel_name || acc.display_name}
                </option>
              ))}
            </select>
          )}
          <button
            onClick={onLogout}
            className="px-3 py-1.5 rounded-lg border border-slate-800 text-xs text-slate-400 hover:text-rose-400 inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </button>
        </div>
      </header>

      <div className="max-w-3xl w-full mx-auto px-4 py-8 flex-1">
        {/* Sequential 5-Step Stepper */}
        <div className="grid grid-cols-5 gap-2 mb-6">
          {stepsMeta.map((s) => {
            const unlocked = s.num <= unlockedStep;
            const active = step === s.num;
            const done = s.num < unlockedStep;
            return (
              <button
                key={s.num}
                type="button"
                disabled={!unlocked}
                onClick={() => unlocked && setStep(s.num)}
                className={`p-2.5 rounded-xl border text-left transition ${
                  active
                    ? 'border-rose-500 bg-rose-500/15 text-white'
                    : done
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                    : 'border-slate-800 bg-slate-950/60 text-slate-500 cursor-not-allowed'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                  <span>Step {s.num}</span>
                  {done ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : !unlocked ? (
                    <Lock className="w-3 h-3 text-slate-600" />
                  ) : null}
                </div>
                <div className="text-xs font-semibold mt-1 truncate">{s.title}</div>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="mb-5 p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="mb-5 p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">
            {notice}
          </div>
        )}

        {/* STEP 1: Creator Profile & Content Niches (Max 5 Niches; NO Collab/Mentor/Creator's Track) */}
        {step === 1 && (
          <form
            onSubmit={submitStep1}
            className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface"
          >
            <div>
              <h2 className="text-lg font-bold">Step 1: Creator Profile &amp; Channel Details</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Complete your creator details and choose up to 5 content niches for accurate Pod placement.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Creator Display Name *
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Country *</label>
                <input
                  type="text"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">City *</label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Timezone *</label>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                >
                  {TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  WhatsApp Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  placeholder="+234 803 123 4567"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Alternative Phone Number <span className="text-slate-500 font-normal">(Optional)</span>
                </label>
                <input
                  type="tel"
                  value={altPhone}
                  onChange={(e) => setAltPhone(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Referrer&apos;s Phone Number <span className="text-slate-500 font-normal">(Optional)</span>
                </label>
                <input
                  type="tel"
                  value={referrerPhone}
                  onChange={(e) => setReferrerPhone(e.target.value)}
                  placeholder="Optional — Registered GEN V member phone"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  YouTube Channel URL or @Handle *
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={channelUrl}
                    onChange={(e) => setChannelUrl(e.target.value)}
                    placeholder="https://www.youtube.com/@YourChannel"
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                  <button
                    type="button"
                    disabled={lookupBusy}
                    onClick={handleChannelLookup}
                    className="px-3.5 py-2 rounded-xl border border-slate-700 hover:border-slate-600 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Search className="w-3.5 h-3.5" />
                    {lookupBusy ? 'Checking…' : 'Lookup'}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  YouTube Channel Name *
                </label>
                <input
                  type="text"
                  required
                  value={channelName}
                  onChange={(e) => setChannelName(e.target.value)}
                  placeholder="Your YouTube Channel Title"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Channel @Handle
                </label>
                <input
                  type="text"
                  value={channelHandle}
                  onChange={(e) => setChannelHandle(e.target.value)}
                  placeholder="@YourChannel"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Channel Focus &amp; Bio *
                </label>
                <textarea
                  rows={2}
                  required
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Describe what your YouTube channel teaches, entertains, or documents…"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>
            </div>

            {/* Content Niches — Strictly 1 to 5 Niches */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-300">
                  Select Content Niches (Maximum 5) *
                </label>
                <span
                  className={`text-xs font-bold ${
                    selectedNicheIds.length >= 5 ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                >
                  {selectedNicheIds.length} / 5 selected
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {niches.map((n: any) => {
                  const chosen = selectedNicheIds.includes(n.id);
                  const disabled = !chosen && selectedNicheIds.length >= 5;
                  return (
                    <button
                      key={n.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => toggleNiche(n.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition ${
                        chosen
                          ? 'bg-rose-600 border-rose-500 text-white keep-white'
                          : disabled
                          ? 'bg-slate-950/40 border-slate-800/60 text-slate-600 cursor-not-allowed'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {n.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-800/80 text-xs text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={adultConfirmed}
                  onChange={(e) => setAdultConfirmed(e.target.checked)}
                  className="rounded border-slate-700"
                />
                <span>I confirm that I am 18 years of age or older.</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ndpaConsent}
                  onChange={(e) => setNdpaConsent(e.target.checked)}
                  className="rounded border-slate-700"
                />
                <span>I consent to encrypted data processing under the Nigeria Data Protection Act (NDPA).</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="rounded border-slate-700"
                />
                <span>I accept the GEN V Community Rules &amp; YouTube Policy Compliance standards.</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-sm font-bold transition"
            >
              {loading ? 'Saving Step 1…' : 'Save & Continue to Step 2 (Payment)'}
            </button>
          </form>
        )}

        {/* STEP 2: Subscription Plan & Verified Payment (MUST precede Step 3!) */}
        {step === 2 && (
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold">Step 2: Subscription Plan &amp; Payment</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Select your membership duration. Verified payment is required before Step 3 Google OAuth channel verification.
                </p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold border self-start ${
                  paymentStatus === 'Successful'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                    : paymentStatus === 'Failed' || paymentStatus === 'Expired'
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                }`}
              >
                Payment Status: {paymentStatus}
              </span>
            </div>

            {/* 4-Plan Duration Toggle */}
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
                      <div className="mt-2 text-[11px] text-slate-500">Standard monthly</div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Selected Plan Breakdown */}
            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Selected Plan</span>
                <span className="font-semibold text-white">
                  {activeQuote.plan.label} ({activeQuote.plan.durationDays} days)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Regular Monthly Equivalent</span>
                <span className="text-slate-300">
                  ₦{Number(activeQuote.plan.regularAmountNgn).toLocaleString()}
                </span>
              </div>
              {activeQuote.planSavingsNgn > 0 && (
                <div className="flex items-center justify-between text-emerald-400">
                  <span>Multi-Month Plan Savings</span>
                  <span className="font-semibold">
                    -₦{Number(activeQuote.planSavingsNgn).toLocaleString()}
                  </span>
                </div>
              )}
              {activeQuote.multiAccountDiscountPct > 0 && (
                <div className="flex items-center justify-between text-sky-400">
                  <span>
                    Linked Account #{activeQuote.accountSequence} Discount ({activeQuote.multiAccountDiscountPct}%)
                  </span>
                  <span className="font-semibold">
                    -₦{Number(activeQuote.multiAccountDiscountNgn).toLocaleString()}
                  </span>
                </div>
              )}
              <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-sm font-bold">
                <span className="text-white">Total Payable Amount</span>
                <span className="text-rose-400 text-base">
                  ₦{Number(activeQuote.payableAmountNgn).toLocaleString()}
                </span>
              </div>
              {plansPayload?.subscriptionExpiresAt && (
                <div className="pt-1 flex items-center justify-between text-[11px] text-emerald-300">
                  <span>Active Subscription Expiry Date</span>
                  <span>{new Date(plansPayload.subscriptionExpiresAt).toLocaleDateString()}</span>
                </div>
              )}
            </div>

            {!isPaymentVerified ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={paymentBusy}
                    onClick={handleInitializePayment}
                    className="py-2.5 px-4 rounded-xl border border-slate-700 hover:border-slate-500 text-xs font-bold text-white transition"
                  >
                    {paymentBusy ? 'Initializing…' : '1. Initialize Payment Transaction'}
                  </button>

                  <button
                    type="button"
                    disabled={paymentBusy || !pendingPaymentRef}
                    onClick={() => handleVerifyPayment(false)}
                    className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white keep-white text-xs font-bold transition"
                  >
                    {paymentBusy ? 'Verifying…' : '2. Verify & Activate Subscription'}
                  </button>
                </div>

                {pendingPaymentRef && (
                  <div className="text-[11px] text-slate-400 flex items-center justify-between">
                    <span>
                      Active Reference: <code className="text-slate-200">{pendingPaymentRef}</code>
                    </span>
                    <button
                      type="button"
                      disabled={paymentBusy}
                      onClick={() => handleVerifyPayment(true)}
                      className="text-rose-400 hover:underline"
                    >
                      Test Failed Payment
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-emerald-500/12 border border-emerald-500/35 text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Subscription payment verified! You can now proceed to Step 3 (Google OAuth Channel Verification).
                </span>
              </div>
            )}

            <button
              type="button"
              disabled={!isPaymentVerified || loading}
              onClick={handleAdvanceFromStep2}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white keep-white text-sm font-bold transition"
            >
              {loading ? 'Proceeding…' : 'Continue to Step 3 (Google OAuth Verification)'}
            </button>
          </div>
        )}

        {/* STEP 3: Mandatory Google OAuth Channel Verification */}
        {step === 3 && (
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface">
            <div>
              <h2 className="text-lg font-bold">Step 3: Google OAuth Channel Verification</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Authenticate your YouTube channel ownership exclusively through Google OAuth 2.0. Step 4 remains locked until Google OAuth succeeds.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">YouTube Channel</span>
                <span className="font-semibold text-white">{user?.channel_name || channelName || '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Verification Method</span>
                <span className="font-semibold text-sky-300">Google OAuth 2.0 (Mandatory)</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">OAuth Verification Status</span>
                <span
                  className={`font-bold ${
                    isStep3Verified ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {isStep3Verified ? 'VERIFIED VIA GOOGLE OAUTH' : 'AWAITING GOOGLE OAUTH'}
                </span>
              </div>
            </div>

            {!isStep3Verified ? (
              <button
                type="button"
                disabled={loading}
                onClick={handleStartStep3GoogleOAuth}
                className="w-full py-3 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-sm font-bold flex items-center justify-center gap-2 transition"
              >
                <span className="font-black text-rose-600">G</span>
                {loading ? 'Connecting Google OAuth…' : 'Verify Channel with Google OAuth 2.0'}
              </button>
            ) : (
              <div className="p-3.5 rounded-xl bg-emerald-500/12 border border-emerald-500/35 text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Google OAuth channel verification confirmed! Step 4 (Starting Baseline) is now unlocked.
                </span>
              </div>
            )}

            <button
              type="button"
              disabled={!isStep3Verified || loading}
              onClick={handleAdvanceFromStep3}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white keep-white text-sm font-bold transition"
            >
              {loading ? 'Unlocking Step 4…' : 'Continue to Step 4 (Starting Baseline)'}
            </button>
          </div>
        )}

        {/* STEP 4: Starting Baseline — ONLY Current Subscribers & Published Video Count! */}
        {step === 4 && (
          <form
            onSubmit={submitStep4}
            className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface"
          >
            <div>
              <h2 className="text-lg font-bold">Step 4: Starting Baseline</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Record your channel&apos;s starting metrics today so GEN V accurately tracks your progress to 1,000 subscribers.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Current Subscribers *
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={baselineSubscribers}
                  onChange={(e) => setBaselineSubscribers(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Published Video Count *
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={baselineVideosCount}
                  onChange={(e) => setBaselineVideosCount(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-sm font-bold transition"
            >
              {loading ? 'Saving Baseline…' : 'Save Baseline & Continue to Step 5'}
            </button>
          </form>
        )}

        {/* STEP 5: Growth Goal & Automatic System Pod Allocation (40 members/Pod across 30 Pods) */}
        {step === 5 && (
          <form
            onSubmit={submitStep5}
            className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface"
          >
            <div>
              <h2 className="text-lg font-bold">Step 5: Growth Goal &amp; Pod Placement</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Set your 360-day subscriber goal and monthly publishing cadence. The system automatically places you into an active Pod (40 members per Pod across 30 Pods — or directly into your referring Pod Leader&apos;s Pod if within their 20 direct slots).
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  360-Day Subscriber Target *
                </label>
                <input
                  type="number"
                  min={100}
                  required
                  value={targetSubscribers}
                  onChange={(e) => setTargetSubscribers(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Monthly Video Upload Commitment (min 4) *
                </label>
                <input
                  type="number"
                  min={4}
                  max={60}
                  required
                  value={postingFrequencyMonthly}
                  onChange={(e) => setPostingFrequencyMonthly(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white text-sm font-bold shadow-lg shadow-rose-600/25 transition"
            >
              {loading ? 'Assigning Pod & Launching Studio…' : 'Complete Onboarding & Enter GEN V'}
            </button>
          </form>
        )}
      </div>

      <GoogleOAuthConsentModal
        open={step3ModalOpen}
        stateToken={step3OAuthState}
        intent="verify_step3"
        defaultEmail={user?.email || ''}
        defaultName={user?.full_name || fullName || ''}
        defaultChannelName={user?.channel_name || channelName || ''}
        defaultChannelUrl={user?.channel_url || channelUrl || ''}
        onClose={() => setStep3ModalOpen(false)}
        onSuccess={(verifiedUser) => {
          setStep3ModalOpen(false);
          onUpdatedUser(verifiedUser);
          setNotice('Google OAuth channel verification succeeded!');
        }}
      />
    </div>
  );
}
