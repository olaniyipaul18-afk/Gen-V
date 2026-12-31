import React, { useEffect, useRef, useState } from 'react';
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
  Mail,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import {
  GoogleAuthButton,
  PrimaryAccountBadge,
} from '../components/GoogleOAuthAndPassword';
import { apiFetch, setStoredToken } from '../lib/api';
import { COUNTRY_OPTIONS_UNIQUE, getDialCode } from '../lib/phone';

interface OnboardingProps {
  user: any;
  niches: any[];
  subscriptionPlans?: any[];
  onUpdatedUser: (user: any) => void;
  onSwitchLinkedAccount?: (targetUserId: string) => void;
  onLogout: () => void;
  initialAuthError?: string;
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

const STEPS_META = [
  { num: 1, title: 'Creator Profile' },
  { num: 2, title: 'Plan & Payment' },
  { num: 3, title: 'YouTube Verification' },
  { num: 4, title: 'Starting Baseline' },
  { num: 5, title: 'Growth Goal' },
];

export function OnboardingWizard({
  user,
  niches,
  onUpdatedUser,
  onSwitchLinkedAccount,
  onLogout,
  initialAuthError,
}: OnboardingProps) {
  const serverOnboardingStep = Math.max(1, Math.min(5, Number(user?.onboarding_step || 1)));
  // Session progress tracker: the highest step the user has completed during this
  // browser session. This protects completed steps from being yanked backwards when
  // the `user` prop is stale (async onUpdatedUser race) or after a refresh.
  const [sessionMaxStep, setSessionMaxStep] = useState<number>(serverOnboardingStep);
  // Guard against duplicate submissions of the same step within a session.
  const completingStepRef = useRef<number | null>(null);
  const unlockedStep = Math.max(1, Math.min(5, Math.max(serverOnboardingStep, sessionMaxStep)));
  const [step, setStep] = useState<number>(unlockedStep);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>(initialAuthError || '');
  const [notice, setNotice] = useState('');
  const [awaitingApproval, setAwaitingApproval] = useState<string>('');

  // Step 1 — Creator Profile & Content Niches
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [displayName, setDisplayName] = useState(user?.display_name || '');
  // Email is set from the Google account at registration but can be corrected here
  // (e.g. a typo made during sign-up). Synced from the server user payload.
  const [email, setEmail] = useState(user?.email || '');
  const [country, setCountry] = useState(user?.country || 'Nigeria');
  const [city, setCity] = useState(user?.city || 'Lagos');
  const [timezone, setTimezone] = useState(user?.timezone || 'Africa/Lagos');
  const [whatsappPhone, setWhatsappPhone] = useState(user?.phone || '');
  const [altPhone, setAltPhone] = useState(user?.alt_phone || '');
  const [phoneCountry, setPhoneCountry] = useState('NG');
  const [referrerPhone, setReferrerPhone] = useState(user?.referred_by_phone || '');
  const [bio, setBio] = useState(user?.bio || '');
  // §4 Niche selection: exactly ONE primary (compulsory) + up to FOUR additional (optional).
  const [primaryNicheId, setPrimaryNicheId] = useState<number | null>(() =>
    Number(user?.primary_niche_id) > 0 ? Number(user?.primary_niche_id) : null
  );
  const [additionalNicheIds, setAdditionalNicheIds] = useState<number[]>(() => {
    if (Array.isArray(user?.additional_niche_ids)) return user.additional_niche_ids.slice(0, 4);
    if (Array.isArray(user?.selected_niche_ids) && user.selected_niche_ids.length > 1)
      return user.selected_niche_ids.slice(1, 5);
    return [];
  });
  const [ndpaConsent, setNdpaConsent] = useState(true);
  const [termsAccepted, setTermsAccepted] = useState(true);

  // Step 2 — Subscription Plan & Payment Receipt
  const [plansPayload, setPlansPayload] = useState<any>(null);
  const [selectedPlanCode, setSelectedPlanCode] = useState<string>(
    user?.subscription_plan || 'MONTHLY'
  );
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string>('');
  const [receiptDataUrl, setReceiptDataUrl] = useState<string>('');
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  // Step 3 — Google Account & YouTube Channel Verification
  const [channelUrl, setChannelUrl] = useState(user?.channel_url || '');
  const [channelName, setChannelName] = useState(user?.channel_name || '');
  const [channelHandle, setChannelHandle] = useState(user?.channel_handle || '');
  const [lookupBusy, setLookupBusy] = useState(false);

  // Step 4 — Starting Baseline
  const [baselineSubscribers, setBaselineSubscribers] = useState<string>(
    user?.baseline_subscribers !== undefined
      ? String(user.baseline_subscribers)
      : user?.subscribers_count !== undefined
      ? String(user.subscribers_count)
      : '0'
  );
  const [baselineVideosCount, setBaselineVideosCount] = useState<string>(
    user?.baseline_videos_count !== undefined
      ? String(user.baseline_videos_count)
      : user?.videos_count !== undefined
      ? String(user.videos_count)
      : '0'
  );

  // Step 5 — 365-Day Growth Goal
  // The 1,000-subscriber goal is a fixed GEN V programme milestone, NOT user-configurable.
  const [targetSubscribers, setTargetSubscribers] = useState<string>('1000');
  const [postingFrequencyMonthly, setPostingFrequencyMonthly] = useState<string>('4');

  // Sync the session progress floor forward when the server reports progress —
  // but NEVER touch `step` here. `step` is controlled only by user navigation
  // (stepper clicks, Back/Continue buttons) and the step-completion handlers.
  // A stale `user.onboarding_step` (async prop update race, network retry, or
  // refresh mid-flight) must not yank the user off a step they deliberately
  // navigated back to. `sessionMaxStep` is a forward-only floor that keeps
  // completed steps unlocked; the server can only raise it.
  useEffect(() => {
    const nextServer = Math.max(1, Math.min(5, Number(user?.onboarding_step || 1)));
    setSessionMaxStep((prev) => Math.max(prev, nextServer));
  }, [user?.onboarding_step]);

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

  // Reflect the live Founder-saved bank config (system_settings), not stale hardcoded defaults!
  const bankConfig = plansPayload?.bankTransferConfig || {
    accountName: 'House Of Creations Business Network',
    bankName: 'Moniepoint',
    accountNumber: '6289509752',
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

  async function handleCompleteStep1(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (primaryNicheId === null) {
      setError('Please select a primary content niche (exactly one required).');
      return;
    }
    // Prevent duplicate submissions of the same step.
    if (completingStepRef.current === 1 || loading) return;
    completingStepRef.current = 1;
    setLoading(true);
    try {
      const res = await apiFetch('/onboarding/step', {
        method: 'POST',
        body: JSON.stringify({
          step: 1,
          email: email.trim(),
          fullName: fullName.trim(),
          displayName: displayName.trim(),
          country: country.trim(),
          city: city.trim(),
          timezone,
          whatsappPhone: whatsappPhone.trim(),
          altPhone: altPhone.trim(),
          referrerPhone: referrerPhone.trim(),
          bio: bio.trim(),
          primaryNicheId,
          additionalNicheIds,
          ndpaConsent,
          termsAccepted,
        }),
      });
      if (res.token) setStoredToken(res.token);
      if (res.user) onUpdatedUser(res.user);
      // Record progress locally so a stale `user` prop cannot yank us backwards.
      setSessionMaxStep((prev) => Math.max(prev, 2));
      setStep(2);
    } catch (err: any) {
      setError(err.message);
    } finally {
      completingStepRef.current = null;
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
      if (res?.found) {
        if (res.channelName) setChannelName(res.channelName);
        if (res.channelHandle) setChannelHandle(res.channelHandle);
        if (res.channelUrl) setChannelUrl(res.channelUrl);
        if (typeof res.subscribersCount === 'number') {
          setBaselineSubscribers(String(res.subscribersCount));
        }
        if (typeof res.videosCount === 'number') {
          setBaselineVideosCount(String(res.videosCount));
        }
        setNotice(`Found YouTube channel: ${res.channelName}`);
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
    if (completingStepRef.current === 2 || loading) return;
    completingStepRef.current = 2;
    setLoading(true);
    try {
      const res = await apiFetch('/onboarding/step', {
        method: 'POST',
        body: JSON.stringify({ step: 2 }),
      });
      if (res.token) setStoredToken(res.token);
      if (res.user) onUpdatedUser(res.user);
      setSessionMaxStep((prev) => Math.max(prev, 3));
      setStep(3);
    } catch (err: any) {
      setError(err.message);
    } finally {
      completingStepRef.current = null;
      setLoading(false);
    }
  }

  async function handleCompleteStep3(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (completingStepRef.current === 3 || loading) return;
    completingStepRef.current = 3;
    setLoading(true);
    try {
      const res = await apiFetch('/onboarding/step', {
        method: 'POST',
        body: JSON.stringify({
          step: 3,
          channelUrl: channelUrl.trim(),
          channelName: channelName.trim(),
          channelHandle: channelHandle.trim(),
        }),
      });
      if (res.token) setStoredToken(res.token);
      if (res.user) onUpdatedUser(res.user);
      setSessionMaxStep((prev) => Math.max(prev, 4));
      setStep(4);
    } catch (err: any) {
      setError(err.message);
    } finally {
      completingStepRef.current = null;
      setLoading(false);
    }
  }

  async function handleCompleteStep4(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (completingStepRef.current === 4 || loading) return;
    completingStepRef.current = 4;
    setLoading(true);
    try {
      const res = await apiFetch('/onboarding/step', {
        method: 'POST',
        body: JSON.stringify({
          step: 4,
          baselineSubscribers: Number(baselineSubscribers || 0),
          baselineVideosCount: Number(baselineVideosCount || 0),
        }),
      });
      if (res.token) setStoredToken(res.token);
      if (res.user) onUpdatedUser(res.user);
      setSessionMaxStep((prev) => Math.max(prev, 5));
      setStep(5);
    } catch (err: any) {
      setError(err.message);
    } finally {
      completingStepRef.current = null;
      setLoading(false);
    }
  }

  async function handleCompleteStep5(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (completingStepRef.current === 5 || loading) return;
    completingStepRef.current = 5;
    setLoading(true);
    try {
      const res = await apiFetch('/onboarding/step', {
        method: 'POST',
        body: JSON.stringify({
          step: 5,
          targetSubscribers: 1000,
          postingFrequencyMonthly: Number(postingFrequencyMonthly || 4),
        }),
      });
      if (res.token) setStoredToken(res.token);
      if (res.user) onUpdatedUser(res.user);
      setSessionMaxStep((prev) => Math.max(prev, 5));
      if (res.awaitingPaymentApproval) {
        setAwaitingApproval(res.message || res.email || user?.email || '');
        setNotice(res.message || '');
      } else {
        setNotice(res.message || 'Onboarding completed successfully.');
      }
      if (res.onboardingCompleted && !res.awaitingPaymentApproval) {
        // Access granted (APPROVED/WAIVED): let the app transition to the dashboard.
        onUpdatedUser({
          ...user,
          onboarding_completed: true,
          onboarding_step: 5,
          membership_status: res.user?.membership_status || user?.membership_status,
        });
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      completingStepRef.current = null;
      setLoading(false);
    }
  }

  function setPrimaryNiche(nicheId: number) {
    setError('');
    setPrimaryNicheId(nicheId);
    // Removing a primary from additional if it was there
    setAdditionalNicheIds((prev) => prev.filter((id) => id !== nicheId));
  }

  function toggleAdditionalNiche(nicheId: number) {
    setError('');
    if (nicheId === primaryNicheId) {
      setError('This niche is your primary — choose a different one as an additional niche.');
      return;
    }
    if (additionalNicheIds.includes(nicheId)) {
      setAdditionalNicheIds(additionalNicheIds.filter((id) => id !== nicheId));
      return;
    }
    if (additionalNicheIds.length >= 4) {
      setError('Maximum of 4 additional content niches allowed.');
      return;
    }
    setAdditionalNicheIds([...additionalNicheIds, nicheId]);
  }

  const linkedAccounts = Array.isArray(user?.linked_accounts) ? user?.linked_accounts : [];
  const isGoogleVerified = Boolean(user?.google_id);
  const isYoutubeOAuthVerified = Boolean(user?.google_oauth_verified && user?.youtube_channel_id);

  const stepperButtons = STEPS_META.map((s) => {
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
        <div className="flex items-center justify-between text-sm font-bold uppercase tracking-wider">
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
  });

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
        {/* Sequential 5-Step Stepper */}
        <div className="grid grid-cols-5 gap-2 mb-6">{stepperButtons}</div>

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

        {/* STEP 5 COMPLETED: Awaiting Payment Approval Completion View */}
        {step === 5 && awaitingApproval && (
          <div className="p-6 rounded-2xl border border-amber-500/40 bg-amber-500/10 space-y-5 studio-surface">
            <div className="flex items-start gap-3">
              <div className="p-3 rounded-xl bg-amber-500/20 border border-amber-500/40 shrink-0">
                <Mail className="w-6 h-6 text-amber-400" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-amber-200">
                  Payment Awaiting Approval — Onboarding Complete
                </h2>
                <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                  Your payment is awaiting approval. You can proceed to Step 3 and complete the rest of your setup while
                  your payment awaits verification.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-300 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Onboarding Status</span>
                <span className="font-bold text-emerald-300">COMPLETED (5 / 5 Steps)</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Payment Status</span>
                <span className="font-bold text-amber-300">
                  {latestSubmission?.verification_status === 'PENDING_VERIFICATION'
                    ? 'PENDING VERIFICATION'
                    : 'AWAITING APPROVAL'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Notification Email</span>
                <span className="font-semibold text-white">{user?.email || awaitingApproval}</span>
              </div>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              A welcome email confirming your setup — and the awaiting-approval notice — has been sent to the email address above.
              Once a Founder approves your payment, login access is granted automatically and you will receive a confirmation email.
              You can safely close this page and return to sign in once approved.
            </p>

            <button
              type="button"
              onClick={() => setAwaitingApproval('')}
              className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white keep-white text-sm font-bold transition"
            >
              Back to Step 5 Details
            </button>
          </div>
        )}

        {/* STEP 1: Creator Profile & Content Niches */}
        {step === 1 && !awaitingApproval && (
          <form
            onSubmit={handleCompleteStep1}
            className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface"
          >
            <div>
              <h2 className="text-lg font-bold">Step 1: Creator Profile &amp; Content Niches</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Set up your creator profile and pick 1 to 5 content niches so GEN V can place you in the right Pod.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Email Address *
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              />
              <p className="text-xs text-slate-500 mt-1">
                This is the email tied to your GEN V account. You can correct it here if you made a mistake during sign-up.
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
                  Country / Dialing Code
                </label>
                <select
                  value={phoneCountry}
                  onChange={(e) => setPhoneCountry(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                >
                  {COUNTRY_OPTIONS_UNIQUE.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name} ({c.dialCode})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  WhatsApp Phone Number *
                </label>
                <div className="flex gap-2">
                  <span className="inline-flex items-center px-3.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 text-sm whitespace-nowrap">
                    {getDialCode(phoneCountry)}
                  </span>
                  <input
                    type="tel"
                    required
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    placeholder={`${getDialCode(phoneCountry)} 803 123 4567`}
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Alternative Phone Number <span className="text-slate-500 font-normal">(Optional)</span>
                </label>
                <div className="flex gap-2">
                  <span className="inline-flex items-center px-3.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 text-sm whitespace-nowrap">
                    {getDialCode(phoneCountry)}
                  </span>
                  <input
                    type="tel"
                    value={altPhone}
                    onChange={(e) => setAltPhone(e.target.value)}
                    placeholder={`${getDialCode(phoneCountry)} 809 123 4567`}
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  />
                </div>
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

            {/* SECTION 1: YOUR PRIMARY NICHE (compulsory, exactly one) */}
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
                Choose exactly one niche that best represents your channel. This is used for your
                public-facing identity on the dashboard and profile.
              </p>
              <div className="max-h-40 overflow-y-auto p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap gap-1.5">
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

            {/* SECTION 2: OTHER NICHES (OPTIONAL, up to four) */}
            <div className="mt-5">
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-300">
                  SECTION 2: OTHER NICHES (OPTIONAL)
                </label>
                <span className="text-xs font-bold text-sky-400">
                  {additionalNicheIds.length} / 4 selected
                </span>
              </div>
              <p className="text-xs text-slate-500 mb-2">
                Add up to four additional niches that your channel also touches. Zero is allowed.
              </p>
              <div className="max-h-40 overflow-y-auto p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap gap-1.5">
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
              {loading ? 'Saving Step 1…' : 'Save & Continue to Step 2 (Plan & Payment)'}
            </button>

            <p className="text-center text-sm text-slate-500 leading-relaxed">
              Need help with registration or payment? Contact{' '}
              <a
                href="mailto:hello@joingenv.com"
                className="text-slate-400 hover:text-rose-400 underline underline-offset-2 transition"
              >
                hello@joingenv.com
              </a>
              .
            </p>
          </form>
        )}

        {/* STEP 2: Subscription Plan & Payment Receipt */}
        {step === 2 && !awaitingApproval && (
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold">Step 2: Subscription Plan &amp; Payment Receipt</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Choose your GEN V subscription plan, complete your bank transfer, and upload your payment screenshot for verification.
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
                      <div className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-emerald-400">
                        <Sparkles className="w-3 h-3" /> Save ₦{Number(q.plan.savingsNgn).toLocaleString()}
                      </div>
                    ) : (
                      <div className="mt-2 text-sm text-slate-500">Standard monthly</div>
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
                  <div className="text-sm text-slate-400">Bank Name</div>
                  <div className="text-sm font-bold text-white mt-0.5">{bankConfig.bankName}</div>
                </div>

                <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                  <div className="text-sm text-slate-400">Account Name</div>
                  <div className="text-sm font-bold text-white mt-0.5">{bankConfig.accountName}</div>
                </div>

                <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm text-slate-400">Account Number</div>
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
                  <p className="text-sm text-slate-400 mb-3">
                    Uploading proof does not automatically activate your subscription. You can continue onboarding while our Founder team verifies your transfer.
                  </p>
                  <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-700 hover:border-rose-500/70 rounded-xl p-5 cursor-pointer bg-slate-900/40 transition">
                    <Upload className="w-6 h-6 text-rose-400 mb-2" />
                    <span className="text-xs font-semibold text-slate-200">
                      {receiptFile ? receiptFile.name : 'Click to choose your bank transfer screenshot'}
                    </span>
                    <span className="text-sm text-slate-500 mt-1">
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
                    Your payment is awaiting approval. You can proceed to Step 3 and complete the rest of your setup while your payment awaits verification.
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setStep(1)}
              className="w-full py-2.5 mt-1 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 text-sm font-semibold transition"
            >
              ← Back to Step 1
            </button>

            <button
              type="button"
              disabled={!hasValidReceiptSubmitted || loading}
              onClick={handleCompleteStep2}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white keep-white text-sm font-bold transition"
            >
              {loading
                ? 'Saving Step 2…'
                : hasValidReceiptSubmitted
                ? 'Continue to Step 3 (YouTube Verification)'
                : 'Upload Payment Receipt to Continue to Step 3'}
            </button>

            <p className="text-center text-sm text-slate-500 leading-relaxed">
              Need help with registration or payment? Contact{' '}
              <a
                href="mailto:hello@joingenv.com"
                className="text-slate-400 hover:text-rose-400 underline underline-offset-2 transition"
              >
                hello@joingenv.com
              </a>
              .
            </p>
          </div>
        )}

        {/* STEP 3: Real Google Account & YouTube Channel Ownership Verification */}
        {step === 3 && !awaitingApproval && (
          <form
            onSubmit={handleCompleteStep3}
            className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface"
          >
            <div>
              <h2 className="text-lg font-bold">Step 3: YouTube Channel Verification</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Verify your Google identity and link your YouTube channel so GEN V can track authentic subscriber growth.
              </p>
            </div>

            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-200/90 leading-relaxed">
                You must use the <span className="font-bold text-amber-300">same Google account</span> you used to create your Gen V account in Step 1. Your registered Google account is <span className="font-semibold text-white">{user?.email || '—'}</span>. If you select a different Google account, verification will be rejected.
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
              type="button"
              onClick={() => setStep(2)}
              className="w-full py-2.5 mt-1 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 text-sm font-semibold transition"
            >
              ← Back to Step 2
            </button>

            <button
              type="submit"
              disabled={!isGoogleVerified || !isYoutubeOAuthVerified || loading}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white keep-white text-sm font-bold transition"
            >
              {loading ? 'Saving Step 3…' : 'Save & Continue to Step 4 (Starting Baseline)'}
            </button>
          </form>
        )}

        {/* STEP 4: Starting Baseline */}
        {step === 4 && !awaitingApproval && (
          <form
            onSubmit={handleCompleteStep4}
            className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface"
          >
            <div>
              <h2 className="text-lg font-bold">Step 4: Starting Baseline</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Record your starting YouTube subscriber and video metrics. These become your verified baseline.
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

            {!isMembershipWaivedOrActive && (
              <div className="p-4 rounded-xl bg-amber-500/12 border border-amber-500/35 text-xs text-amber-200 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Your account is currently in <strong>Pending Verification</strong> until a Founder confirms your uploaded bank transfer screenshot. You can still complete the remaining setup steps.
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setStep(3)}
              className="w-full py-2.5 mt-1 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 text-sm font-semibold transition"
            >
              ← Back to Step 3
            </button>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-sm font-bold transition"
            >
              {loading ? 'Saving Step 4…' : 'Save & Continue to Step 5 (Growth Goal)'}
            </button>
          </form>
        )}

        {/* STEP 5: 365-Day Growth Goal & Finish */}
        {step === 5 && !awaitingApproval && (
          <form
            onSubmit={handleCompleteStep5}
            className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface"
          >
            <div>
              <h2 className="text-lg font-bold">Step 5: 365-Day Growth Goal &amp; Finish</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Set your 365-day subscriber goal and monthly upload commitment to complete your GEN V onboarding.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  365-Day Subscriber Goal
                </label>
                <input
                  type="number"
                  value={1000}
                  disabled
                  readOnly
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/60 border border-slate-800 text-sm text-slate-400 cursor-not-allowed"
                />
                <p className="text-sm text-slate-500 mt-1">
                  1,000 is a fixed GEN V programme milestone and cannot be changed.
                </p>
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
                <Mail className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Once you finish, your payment will remain <strong>awaiting approval</strong> until a Founder confirms your bank transfer. Login access will be granted as soon as payment is approved, and you will be notified via the email provided.
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setStep(4)}
              className="w-full py-2.5 mt-1 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 text-sm font-semibold transition"
            >
              ← Back to Step 4
            </button>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-rose-600 to-red-500 hover:brightness-110 text-white keep-white text-sm font-bold transition shadow-lg shadow-rose-600/25"
            >
              {loading
                ? 'Completing Onboarding…'
                : isMembershipWaivedOrActive
                ? 'Complete Onboarding & Enter GEN V Dashboard'
                : 'Complete Onboarding (Await Payment Approval)'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
