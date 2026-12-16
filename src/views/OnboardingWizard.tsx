import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  LogOut,
  Search,
  Lock,
  Copy,
  Check,
  Upload,
  Building2,
  AlertTriangle,
  Video,
  Clock,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import {
  GoogleAuthButton,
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

const ALLOWED_RECEIPT_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB

export function OnboardingWizard({
  user,
  niches,
  onUpdatedUser,
  onSwitchLinkedAccount,
  onLogout,
}: OnboardingProps) {
  const unlockedStep = Math.max(1, Math.min(4, Number(user?.onboarding_step || 1)));
  const [step, setStep] = useState<number>(unlockedStep);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Step 1 — Subscription Plan & Manual Bank Transfer Proof Upload
  const [plansPayload, setPlansPayload] = useState<any>(null);
  const [selectedPlanCode, setSelectedPlanCode] = useState<string>(
    user?.subscription_plan || 'MONTHLY'
  );
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string>('');
  const [receiptDataUrl, setReceiptDataUrl] = useState<string>('');
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  // Step 2 — Google Account & YouTube Channel Verification
  const [channelUrl, setChannelUrl] = useState(user?.channel_url || '');
  const [channelName, setChannelName] = useState(user?.channel_name || '');
  const [channelHandle, setChannelHandle] = useState(user?.channel_handle || '');
  const [lookupBusy, setLookupBusy] = useState(false);

  // Step 3 — Creator Profile & Content Niches (1 to 5 niches)
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [displayName, setDisplayName] = useState(user?.display_name || '');
  const [country, setCountry] = useState(user?.country || 'Nigeria');
  const [city, setCity] = useState(user?.city || 'Lagos');
  const [timezone, setTimezone] = useState(user?.timezone || 'Africa/Lagos');
  const [whatsappPhone, setWhatsappPhone] = useState(user?.phone || '');
  const [altPhone, setAltPhone] = useState(user?.alt_phone || '');
  const [referrerPhone, setReferrerPhone] = useState(user?.referred_by_phone || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [selectedNicheIds, setSelectedNicheIds] = useState<number[]>(() =>
    Array.isArray(user?.selected_niche_ids) && user.selected_niche_ids.length > 0
      ? user.selected_niche_ids.slice(0, 5)
      : []
  );
  const [ndpaConsent, setNdpaConsent] = useState(true);
  const [termsAccepted, setTermsAccepted] = useState(true);

  // Step 4 — Starting Baseline & 360-Day Growth Goal
  const [baselineSubscribers, setBaselineSubscribers] = useState<string>(
    user?.subscribers_count !== undefined ? String(user.subscribers_count) : '0'
  );
  const [baselineVideosCount, setBaselineVideosCount] = useState<string>(
    user?.videos_count !== undefined ? String(user.videos_count) : '0'
  );
  const [targetSubscribers, setTargetSubscribers] = useState<string>('1000');
  const [postingFrequencyMonthly, setPostingFrequencyMonthly] = useState<string>('4');

  useEffect(() => {
    const nextUnlocked = Math.max(1, Math.min(4, Number(user?.onboarding_step || 1)));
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
    } catch {
      // non-fatal
    }
  }

  useEffect(() => {
    loadSubscriptionPlans();
  }, [step]);

  const quotes: any[] = plansPayload?.quotes || [
    {
      plan: {
        code: 'MONTHLY',
        label: 'Monthly Plan',
        toggleLabel: 'Monthly',
        durationDays: 30,
        regularAmountNgn: 1000,
        amountNgn: 1000,
        savingsNgn: 0,
      },
      planSavingsNgn: 0,
      multiAccountDiscountPct: 0,
      multiAccountDiscountNgn: 0,
      payableAmountNgn: 1000,
      accountSequence: Number(user?.account_sequence || 1),
    },
    {
      plan: {
        code: 'QUARTERLY',
        label: 'Three Months Plan',
        toggleLabel: 'Three Months',
        durationDays: 90,
        regularAmountNgn: 3000,
        amountNgn: 2500,
        savingsNgn: 500,
      },
      planSavingsNgn: 500,
      multiAccountDiscountPct: 0,
      multiAccountDiscountNgn: 0,
      payableAmountNgn: 2500,
      accountSequence: Number(user?.account_sequence || 1),
    },
    {
      plan: {
        code: 'SIX_MONTHS',
        label: 'Six Months Plan',
        toggleLabel: 'Six Months',
        durationDays: 180,
        regularAmountNgn: 6000,
        amountNgn: 5000,
        savingsNgn: 1000,
      },
      planSavingsNgn: 1000,
      multiAccountDiscountPct: 0,
      multiAccountDiscountNgn: 0,
      payableAmountNgn: 5000,
      accountSequence: Number(user?.account_sequence || 1),
    },
    {
      plan: {
        code: 'YEARLY',
        label: 'One Year Plan',
        toggleLabel: 'One Year',
        durationDays: 365,
        regularAmountNgn: 12000,
        amountNgn: 9000,
        savingsNgn: 3000,
      },
      planSavingsNgn: 3000,
      multiAccountDiscountPct: 0,
      multiAccountDiscountNgn: 0,
      payableAmountNgn: 9000,
      accountSequence: Number(user?.account_sequence || 1),
    },
  ];

  const activeQuote =
    quotes.find((q) => q.plan.code === selectedPlanCode) || quotes[0];

  const bankConfig = plansPayload?.bankTransferConfig || {
    accountName: 'GEN V TECHNOLOGIES',
    bankName: 'Example Bank',
    accountNumber: '0123456789',
    instructions:
      'Make payment to the bank account displayed above. After completing your transfer, upload a screenshot of your successful payment for verification.',
  };

  const latestSubmission =
    plansPayload?.latestSubmission || user?.latest_payment_submission || null;

  const isMembershipWaivedOrActive =
    user?.membership_status === 'WAIVED' || user?.membership_status === 'ACTIVE';

  const hasValidReceiptSubmitted =
    isMembershipWaivedOrActive ||
    latestSubmission?.verification_status === 'PENDING_VERIFICATION' ||
    latestSubmission?.verification_status === 'APPROVED';

  const submissionBadgeLabel = isMembershipWaivedOrActive
    ? 'Approved'
    : latestSubmission?.verification_status === 'APPROVED'
    ? 'Approved'
    : latestSubmission?.verification_status === 'PENDING_VERIFICATION'
    ? 'Pending Verification'
    : latestSubmission?.verification_status === 'REJECTED'
    ? 'Rejected'
    : 'Awaiting Receipt Upload';

  async function handleCopyAccountNumber() {
    try {
      await navigator.clipboard.writeText(bankConfig.accountNumber);
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 2200);
    } catch {
      setCopiedAccount(false);
    }
  }

  function handleSelectReceiptFile(e: React.ChangeEvent<HTMLInputElement>) {
    setError('');
    setNotice('');
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_RECEIPT_TYPES.includes(file.type.toLowerCase())) {
      setError('Invalid file format. Please upload a JPG, JPEG, PNG, or WebP payment screenshot.');
      return;
    }

    if (file.size > MAX_RECEIPT_BYTES) {
      setError('Payment screenshot exceeds the 5 MB limit. Please upload an image under 5 MB.');
      return;
    }

    setReceiptFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      setReceiptPreviewUrl(result);
      setReceiptDataUrl(result);
    };
    reader.readAsDataURL(file);
  }

  async function handleUploadReceipt() {
    if (!receiptDataUrl || !receiptFile) {
      setError('Please select a payment screenshot image to upload.');
      return;
    }

    setError('');
    setNotice('');
    setUploadingReceipt(true);
    try {
      const res = await apiFetch('/payments/submit-receipt', {
        method: 'POST',
        body: JSON.stringify({
          planCode: selectedPlanCode,
          fileName: receiptFile.name,
          mimeType: receiptFile.type,
          imageDataUrl: receiptDataUrl,
        }),
      });
      if (res.token) setStoredToken(res.token);
      setNotice(res.message || 'Payment screenshot uploaded and queued for Founder verification.');
      setReceiptFile(null);
      await loadSubscriptionPlans();
      const me = await apiFetch('/auth/me');
      if (me?.user) onUpdatedUser(me.user);
    } catch (err: any) {
      setError(err.message || 'Failed to upload payment receipt.');
    } finally {
      setUploadingReceipt(false);
    }
  }

  async function handleCompleteStep1() {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await apiFetch('/onboarding/step', {
        method: 'POST',
        body: JSON.stringify({ step: 1 }),
      });
      if (res.token) setStoredToken(res.token);
      if (res.user) onUpdatedUser(res.user);
      setStep(2);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleChannelLookup() {
    if (!channelUrl.trim()) {
      setError('Enter your YouTube channel URL or @handle first.');
      return;
    }
    setError('');
    setLookupBusy(true);
    try {
      const res = await apiFetch('/onboarding/youtube/lookup', {
        method: 'POST',
        body: JSON.stringify({ channelInput: channelUrl.trim() }),
      });
      if (res?.channel) {
        if (res.channel.title) setChannelName(res.channel.title);
        if (res.channel.customUrl) setChannelHandle(res.channel.customUrl);
        if (res.channel.canonicalUrl) setChannelUrl(res.channel.canonicalUrl);
        if (typeof res.channel.subscriberCount === 'number') {
          setBaselineSubscribers(String(res.channel.subscriberCount));
        }
        if (typeof res.channel.videoCount === 'number') {
          setBaselineVideosCount(String(res.channel.videoCount));
        }
        setNotice(`Found YouTube channel: ${res.channel.title}`);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLookupBusy(false);
    }
  }

  async function handleCompleteStep2(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await apiFetch('/onboarding/step', {
        method: 'POST',
        body: JSON.stringify({
          step: 2,
          channelUrl: channelUrl.trim(),
          channelName: channelName.trim(),
          channelHandle: channelHandle.trim(),
        }),
      });
      if (res.token) setStoredToken(res.token);
      if (res.user) onUpdatedUser(res.user);
      setStep(3);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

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

  async function handleCompleteStep3(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (selectedNicheIds.length < 1) {
      setError('Please select at least 1 content niche (up to 5).');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch('/onboarding/step', {
        method: 'POST',
        body: JSON.stringify({
          step: 3,
          fullName: fullName.trim(),
          displayName: displayName.trim(),
          country: country.trim(),
          city: city.trim(),
          timezone,
          whatsappPhone: whatsappPhone.trim(),
          altPhone: altPhone.trim(),
          referrerPhone: referrerPhone.trim(),
          bio: bio.trim(),
          selectedNicheIds,
          ndpaConsent,
          termsAccepted,
        }),
      });
      if (res.token) setStoredToken(res.token);
      if (res.user) onUpdatedUser(res.user);
      setStep(4);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleCompleteStep4(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await apiFetch('/onboarding/step', {
        method: 'POST',
        body: JSON.stringify({
          step: 4,
          baselineSubscribers: Number(baselineSubscribers || 0),
          baselineVideosCount: Number(baselineVideosCount || 0),
          targetSubscribers: Number(targetSubscribers || 1000),
          postingFrequencyMonthly: Number(postingFrequencyMonthly || 4),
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
    { num: 1, title: 'Plan & Payment' },
    { num: 2, title: 'YouTube Auth' },
    { num: 3, title: 'Creator Profile' },
    { num: 4, title: 'Goals & Finish' },
  ];

  const linkedAccounts = Array.isArray(user?.linked_accounts) ? user.linked_accounts : [];
  const isGoogleVerified = Boolean(user?.google_id);
  const isYoutubeOAuthVerified = Boolean(user?.google_oauth_verified && user?.youtube_channel_id);

  return (
    <div className="min-h-screen studio-bg bg-[#090A0F] text-slate-100 flex flex-col">
      <header className="border-b border-slate-800/80 bg-[#090A0F]/90 backdrop-blur-xl px-4 sm:px-6 h-16 flex items-center justify-between studio-surface">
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
        {/* Sequential 4-Step Stepper */}
        <div className="grid grid-cols-4 gap-2 mb-6">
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
          <div className="mb-5 p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 leading-relaxed">
            {error}
          </div>
        )}
        {notice && (
          <div className="mb-5 p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300 leading-relaxed">
            {notice}
          </div>
        )}

        {/* STEP 1: Select Subscription Plan, Bank Transfer Instructions & Upload Proof */}
        {step === 1 && (
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold">Step 1: Select Subscription Plan &amp; Bank Transfer</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Choose your GEN V subscription plan, transfer the exact amount, and upload your payment screenshot for verification.
                </p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold border self-start whitespace-nowrap ${
                  submissionBadgeLabel === 'Approved'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                    : submissionBadgeLabel === 'Rejected'
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                }`}
              >
                {submissionBadgeLabel}
              </span>
            </div>

            {/* 4-Plan Duration Toggle (Existing Plans, Prices & Benefits Preserved) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {quotes.map((q: any) => {
                const selected = q.plan.code === selectedPlanCode;
                const lockedByPending =
                  latestSubmission?.verification_status === 'PENDING_VERIFICATION';
                return (
                  <button
                    key={q.plan.code}
                    type="button"
                    disabled={lockedByPending}
                    onClick={() => {
                      if (q.plan.code !== selectedPlanCode) {
                        setSelectedPlanCode(q.plan.code);
                      }
                    }}
                    className={`p-3.5 rounded-xl border text-left transition flex flex-col justify-between ${
                      selected
                        ? 'border-rose-500 bg-rose-500/15 text-white'
                        : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
                    } ${lockedByPending ? 'opacity-80 cursor-not-allowed' : ''}`}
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
                <span className="text-white">Exact Bank Transfer Amount</span>
                <span className="text-rose-400 text-base">
                  ₦{Number(activeQuote.payableAmountNgn).toLocaleString()}
                </span>
              </div>
            </div>

            {/* Manual Bank Transfer Payment Details Card */}
            <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-slate-950 via-[#0E1322] to-slate-950 border border-slate-800 space-y-3.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-400">
                <Building2 className="w-4 h-4" />
                <span>Manual Bank Transfer Payment Details</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Bank Name</div>
                  <div className="text-sm font-bold text-white mt-0.5">{bankConfig.bankName}</div>
                </div>

                <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Account Name</div>
                  <div className="text-sm font-bold text-white mt-0.5">{bankConfig.accountName}</div>
                </div>

                <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] text-slate-400">Account Number</div>
                    <div className="text-base font-black tracking-wider font-mono text-emerald-300 mt-0.5">
                      {bankConfig.accountNumber}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyAccountNumber}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1 transition shrink-0"
                  >
                    {copiedAccount ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed bg-slate-900/50 border border-slate-800/80 rounded-xl p-3">
                {bankConfig.instructions ||
                  'Make payment to the bank account displayed above. After completing your transfer, upload a screenshot of your successful payment for verification.'}
              </p>
            </div>

            {/* Rejected Receipt Alert + Resubmission Notice */}
            {latestSubmission?.verification_status === 'REJECTED' && (
              <div className="p-4 rounded-xl bg-rose-500/12 border border-rose-500/35 text-xs text-rose-200 space-y-1.5">
                <div className="font-bold flex items-center gap-1.5 text-rose-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Previous Payment Screenshot Rejected</span>
                </div>
                <p>
                  Reason:{' '}
                  <span className="font-semibold text-white">
                    {latestSubmission.rejection_reason || 'Unclear transfer receipt'}
                  </span>
                </p>
                <p className="text-rose-300/90">
                  Please upload a clear screenshot of your successful bank transfer below for verification.
                </p>
              </div>
            )}

            {/* Upload Payment Proof / Screenshot */}
            {!hasValidReceiptSubmitted ? (
              <div className="p-4 rounded-2xl bg-slate-950/75 border border-slate-800 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-white mb-1">
                    Upload Payment Screenshot (JPG, JPEG, PNG, or WebP · Max 5 MB) *
                  </label>
                  <p className="text-[11px] text-slate-400 mb-3">
                    Uploading proof does not automatically activate your subscription. You can complete onboarding immediately while our Founder team verifies your transfer.
                  </p>
                  <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-700 hover:border-rose-500/70 rounded-xl p-5 cursor-pointer bg-slate-900/40 transition">
                    <Upload className="w-6 h-6 text-rose-400 mb-2" />
                    <span className="text-xs font-semibold text-slate-200">
                      {receiptFile ? receiptFile.name : 'Click to choose your bank transfer screenshot'}
                    </span>
                    <span className="text-[11px] text-slate-500 mt-1">
                      Supported: JPG, JPEG, PNG, WebP (up to 5 MB)
                    </span>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      onChange={handleSelectReceiptFile}
                      className="hidden"
                    />
                  </label>
                </div>

                {receiptPreviewUrl && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-300">
                      Payment Screenshot Preview:
                    </div>
                    <div className="rounded-xl overflow-hidden border border-slate-800 bg-black/60 max-h-72 flex items-center justify-center p-2">
                      <img
                        src={receiptPreviewUrl}
                        alt="Payment receipt preview"
                        className="max-h-64 w-auto object-contain rounded-lg"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  disabled={!receiptDataUrl || uploadingReceipt}
                  onClick={handleUploadReceipt}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white keep-white text-sm font-bold transition"
                >
                  {uploadingReceipt
                    ? 'Uploading Payment Screenshot…'
                    : `Submit Payment Screenshot (${activeQuote.plan.toggleLabel} · ₦${Number(activeQuote.payableAmountNgn).toLocaleString()})`}
                </button>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-amber-500/12 border border-amber-500/35 text-xs text-amber-200 space-y-1.5">
                <div className="font-bold flex items-center gap-2 text-amber-300">
                  {isMembershipWaivedOrActive ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                  )}
                  <span>
                    {isMembershipWaivedOrActive
                      ? 'Subscription Verified & Active'
                      : `Payment Receipt Uploaded (${latestSubmission?.plan_label || activeQuote.plan.label}) — Pending Verification`}
                  </span>
                </div>
                {!isMembershipWaivedOrActive && (
                  <p className="text-slate-300 leading-relaxed">
                    Your screenshot has been securely received. Proceed through Steps 2–4 to finish your onboarding profile while your payment awaits Founder verification.
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={!hasValidReceiptSubmitted || loading}
              onClick={handleCompleteStep1}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white keep-white text-sm font-bold transition"
            >
              {loading
                ? 'Saving Step 1…'
                : 'Continue to Step 2 (Google & YouTube Verification)'}
            </button>
          </div>
        )}

        {/* STEP 2: Real Google Account & YouTube Channel Ownership Verification */}
        {step === 2 && (
          <form
            onSubmit={handleCompleteStep2}
            className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface"
          >
            <div>
              <h2 className="text-lg font-bold">Step 2: Google Account &amp; YouTube Channel Verification</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Verify your Google identity and link your YouTube channel so GEN V can track authentic subscriber growth.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Authenticated Google Email</span>
                <span className="font-semibold text-white">{user?.email || '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Google OAuth Identity</span>
                <span className={`font-bold ${isGoogleVerified ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {isGoogleVerified ? 'VERIFIED VIA GOOGLE OAUTH 2.0' : 'GOOGLE SIGN-IN REQUIRED'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">YouTube Data API v3 Ownership</span>
                <span
                  className={`font-bold ${
                    isYoutubeOAuthVerified ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {isYoutubeOAuthVerified
                    ? `VERIFIED (${user.youtube_channel_id})`
                    : 'AWAITING YOUTUBE CHANNEL VERIFICATION'}
                </span>
              </div>
            </div>

            {/* Separate YouTube Channel Ownership Verification via Google OAuth (youtube.readonly) */}
            <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
              <div className="flex items-start gap-2.5">
                <Video className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" />
                <div className="text-xs text-slate-300 leading-relaxed">
                  <span className="font-bold text-white block mb-0.5">
                    Mandatory YouTube Channel Ownership Verification
                  </span>
                  Authorize read-only YouTube Data API v3 access (<code className="text-sky-300">youtube.readonly</code>) to verify ownership of your YouTube channel and store your verified Channel ID, handle, and subscriber count.
                </div>
              </div>

              <GoogleAuthButton
                intent="verify_youtube"
                labelOverride={
                  isYoutubeOAuthVerified
                    ? 'Re-verify YouTube Channel with Google'
                    : 'Verify YouTube Channel with Google'
                }
                variant="light"
                onError={(msg) => setError(msg)}
              />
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
            </div>

            {!isGoogleVerified && (
              <div className="p-3.5 rounded-xl bg-rose-500/12 border border-rose-500/35 text-xs text-rose-300">
                Real Google authentication is required to proceed past this step. Please sign in with Google first.
              </div>
            )}

            <button
              type="submit"
              disabled={!isGoogleVerified || !isYoutubeOAuthVerified || loading}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white keep-white text-sm font-bold transition"
            >
              {loading ? 'Saving Step 2…' : 'Save & Continue to Step 3 (Creator Profile)'}
            </button>
          </form>
        )}

        {/* STEP 3: Creator Profile & Content Niches (Max 5 Niches; NO age checkbox) */}
        {step === 3 && (
          <form
            onSubmit={handleCompleteStep3}
            className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface"
          >
            <div>
              <h2 className="text-lg font-bold">Step 3: Complete Your Creator Profile &amp; Niches</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Provide your creator profile details and choose 1 to 5 content niches for optimal Pod placement.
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

            {/* Content Niches — 1 to 5 Niches */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-300">
                  Select Content Niches (1 to 5 max) *
                </label>
                <span className="text-xs font-bold text-rose-400">
                  {selectedNicheIds.length} / 5 selected
                </span>
              </div>
              <div className="max-h-52 overflow-y-auto p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap gap-1.5">
                {niches.map((n: any) => {
                  const active = selectedNicheIds.includes(n.id);
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => toggleNiche(n.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition ${
                        active
                          ? 'bg-rose-600 text-white keep-white border-rose-500'
                          : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      {n.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* NDPA & Community Rules Consents */}
            <div className="space-y-2 pt-2 border-t border-slate-800/80 text-xs text-slate-300">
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
              {loading ? 'Saving Step 3…' : 'Save & Continue to Step 4 (Baseline & Goal)'}
            </button>
          </form>
        )}

        {/* STEP 4: Starting Baseline & 360-Day Growth Goal */}
        {step === 4 && (
          <form
            onSubmit={handleCompleteStep4}
            className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface"
          >
            <div>
              <h2 className="text-lg font-bold">Step 4: Starting Baseline &amp; 360-Day Growth Goal</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Record your starting YouTube metrics and commit to your 360-day creator consistency target.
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

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  360-Day Subscriber Goal (min 1,000) *
                </label>
                <input
                  type="number"
                  min={1000}
                  required
                  value={targetSubscribers}
                  onChange={(e) => setTargetSubscribers(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Monthly Video Upload Commitment *
                </label>
                <select
                  value={postingFrequencyMonthly}
                  onChange={(e) => setPostingFrequencyMonthly(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                >
                  <option value="4">4 videos / month (1 per week)</option>
                  <option value="8">8 videos / month (2 per week)</option>
                  <option value="12">12 videos / month (3 per week)</option>
                  <option value="16">16+ videos / month</option>
                </select>
              </div>
            </div>

            {!isMembershipWaivedOrActive && (
              <div className="p-4 rounded-xl bg-amber-500/12 border border-amber-500/35 text-xs text-amber-200 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Once you finish onboarding, your account will enter <strong>Pending Verification</strong> until a Founder confirms your uploaded bank transfer screenshot.
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-rose-600 to-red-500 hover:brightness-110 text-white keep-white text-sm font-bold transition shadow-lg shadow-rose-600/25"
            >
              {loading
                ? 'Completing Onboarding…'
                : isMembershipWaivedOrActive
                ? 'Complete Onboarding & Enter GEN V Dashboard'
                : 'Complete Onboarding (Await Payment Verification)'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
