import React, { useEffect, useState } from 'react';
import {
  Clock,
  AlertTriangle,
  RefreshCw,
  LogOut,
  Building2,
  Copy,
  Check,
  Upload,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { PrimaryAccountBadge } from '../components/GoogleOAuthAndPassword';
import { apiFetch, setStoredToken } from '../lib/api';

interface HoldViewProps {
  user: any;
  onRefreshUser: () => Promise<void>;
  onSwitchLinkedAccount?: (targetUserId: string) => void;
  onLogout: () => void;
}

export function PaymentVerificationHoldView({
  user,
  onRefreshUser,
  onSwitchLinkedAccount,
  onLogout,
}: HoldViewProps) {
  const [plansPayload, setPlansPayload] = useState<any>(null);
  const [selectedPlanCode, setSelectedPlanCode] = useState<string>(
    user?.subscription_plan || 'MONTHLY'
  );
  const [refreshing, setRefreshing] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadPaymentState() {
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
    loadPaymentState();
  }, [user?.id]);

  const latestSubmission =
    plansPayload?.latestSubmission || user?.latest_payment_submission || null;
  const verStatus = latestSubmission?.verification_status || user?.membership_status || 'PENDING_VERIFICATION';
  const isRejected = verStatus === 'REJECTED';
  const isPending = verStatus === 'PENDING_VERIFICATION';

  const quotes: any[] = plansPayload?.quotes || [];
  const activeQuote = quotes.find((q) => q.plan.code === selectedPlanCode) || quotes[0];

  // Reflect the live Founder-saved bank config (system_settings), not stale hardcoded defaults!
  const bankConfig = plansPayload?.bankTransferConfig || {
    accountName: 'House Of Creations Business Network',
    bankName: 'Moniepoint',
    accountNumber: '6289509752',
    instructions:
      'Make payment to the bank account displayed above. After completing your transfer, upload a screenshot of your successful payment for verification.',
  };

  async function handleCheckStatus() {
    setRefreshing(true);
    setError('');
    try {
      await loadPaymentState();
      await onRefreshUser();
    } finally {
      setRefreshing(false);
    }
  }

  function handleSelectReceipt(e: React.ChangeEvent<HTMLInputElement>) {
    setError('');
    setNotice('');
    const f = e.target.files?.[0];
    if (!f) return;
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(f.type.toLowerCase())) {
      setError('Invalid file format. Please select a JPG, JPEG, PNG, or WebP image.');
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      setError('Payment screenshot must be 5 MB or smaller.');
      return;
    }
    setReceiptFile(f);
    const reader = new FileReader();
    reader.onload = () => {
      setReceiptPreview(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsDataURL(f);
  }

  async function handleResubmitReceipt() {
    if (!receiptFile || !receiptPreview) {
      setError('Please select your payment screenshot image first.');
      return;
    }
    setUploading(true);
    setError('');
    setNotice('');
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
      setNotice(
        res.message || 'Your corrected payment screenshot has been uploaded for Founder verification.'
      );
      await loadPaymentState();
      await onRefreshUser();
    } catch (err: any) {
      setError(err.message || 'Failed to upload payment receipt.');
    } finally {
      setUploading(false);
    }
  }

  const linkedAccounts = Array.isArray(user?.linked_accounts) ? user.linked_accounts : [];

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

      <div className="max-w-2xl w-full mx-auto px-4 py-12 flex-1 flex flex-col justify-center">
        <div className="p-6 sm:p-8 rounded-3xl border border-slate-800 bg-[#11131C] shadow-2xl space-y-6 studio-surface">
          {isPending ? (
            <>
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
                  <Clock className="w-6 h-6 text-amber-400" />
                </div>
                <div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 mb-2">
                    Status: Payment Awaiting Approval
                  </span>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-white">
                    Payment Awaiting Approval
                  </h1>
                  <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                    Your payment is awaiting approval. Access to login will be granted as soon as your payment is
                    approved, and you will be notified via the email provided (
                    <strong className="text-white">{user?.email}</strong>).
                  </p>
                </div>
              </div>

              {latestSubmission && (
                <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Account Email</span>
                    <span className="font-semibold text-white">{user?.email}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Selected Plan</span>
                    <span className="font-semibold text-white">{latestSubmission.plan_label}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Transfer Amount</span>
                    <span className="font-bold text-emerald-300">
                      ₦{Number(latestSubmission.amount_ngn || 0).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Submitted At</span>
                    <span className="text-slate-300">
                      {new Date(latestSubmission.submitted_at).toLocaleString()}
                    </span>
                  </div>
                </div>
              )}

              <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800/80 text-xs text-slate-400 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Your onboarding profile and YouTube channel details are saved. As soon as a Founder approves your payment receipt, your Pod placement, daily assignments, and Creator Dashboard unlock automatically — login access will be granted immediately and you will be notified via the email provided ({user?.email}).
                </span>
              </div>

              <button
                type="button"
                disabled={refreshing}
                onClick={handleCheckStatus}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-rose-600 to-red-500 hover:brightness-110 text-white keep-white text-sm font-bold inline-flex items-center justify-center gap-2 transition"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                <span>{refreshing ? 'Checking Status…' : 'Check Verification Status'}</span>
              </button>
            </>
          ) : (
            <>
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-6 h-6 text-rose-400" />
                </div>
                <div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/30 mb-2">
                    Status: {isRejected ? 'Rejected — Action Required' : 'Subscription Renewal Required'}
                  </span>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-white">
                    {isRejected
                      ? 'Payment Receipt Needs Resubmission'
                      : 'Upload Payment Proof to Activate Access'}
                  </h1>
                  {isRejected && latestSubmission?.rejection_reason && (
                    <p className="text-sm text-rose-200 mt-2 leading-relaxed">
                      Founder review note:{' '}
                      <strong className="text-white">{latestSubmission.rejection_reason}</strong>
                    </p>
                  )}
                </div>
              </div>

              {error && (
                <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
                  {error}
                </div>
              )}
              {notice && (
                <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">
                  {notice}
                </div>
              )}

              {quotes.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {quotes.map((q: any) => {
                    const selected = q.plan.code === selectedPlanCode;
                    return (
                      <button
                        key={q.plan.code}
                        type="button"
                        onClick={() => setSelectedPlanCode(q.plan.code)}
                        className={`p-3 rounded-xl border text-left transition ${
                          selected
                            ? 'border-rose-500 bg-rose-500/15 text-white'
                            : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="text-[11px] font-bold">{q.plan.toggleLabel}</div>
                        <div className="text-base font-black mt-0.5">
                          ₦{Number(q.payableAmountNgn).toLocaleString()}
                        </div>
                        {q.plan.savingsNgn > 0 && (
                          <div className="text-[10px] text-emerald-400 font-semibold mt-1 inline-flex items-center gap-0.5">
                            <Sparkles className="w-2.5 h-2.5" /> Save ₦
                            {Number(q.plan.savingsNgn).toLocaleString()}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3 text-xs">
                <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-amber-400">
                  <Building2 className="w-4 h-4" />
                  <span>Bank Transfer Account Details</span>
                </div>
                <div className="grid sm:grid-cols-3 gap-2.5">
                  <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                    <div className="text-[10px] text-slate-400">Bank Name</div>
                    <div className="font-bold text-white mt-0.5">{bankConfig.bankName}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                    <div className="text-[10px] text-slate-400">Account Name</div>
                    <div className="font-bold text-white mt-0.5">{bankConfig.accountName}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] text-slate-400">Account Number</div>
                      <div className="font-black font-mono text-emerald-300 mt-0.5">
                        {bankConfig.accountNumber}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(bankConfig.accountNumber);
                          setCopiedAccount(true);
                          setTimeout(() => setCopiedAccount(false), 2000);
                        } catch {
                          // ignore
                        }
                      }}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-white inline-flex items-center gap-1"
                    >
                      {copiedAccount ? (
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
                <p className="text-slate-300 leading-relaxed">{bankConfig.instructions}</p>
              </div>

              <div className="space-y-3">
                <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-700 hover:border-rose-500/70 rounded-xl p-5 cursor-pointer bg-slate-950/60 transition">
                  <Upload className="w-6 h-6 text-rose-400 mb-2" />
                  <span className="text-xs font-semibold text-slate-200">
                    {receiptFile
                      ? receiptFile.name
                      : 'Click to upload your corrected payment screenshot (JPG, PNG, WebP)'}
                  </span>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    onChange={handleSelectReceipt}
                    className="hidden"
                  />
                </label>

                {receiptPreview && (
                  <div className="rounded-xl border border-slate-800 bg-black/60 p-2 max-h-60 flex justify-center">
                    <img
                      src={receiptPreview}
                      alt="Payment screenshot preview"
                      className="max-h-56 object-contain rounded"
                    />
                  </div>
                )}

                <button
                  type="button"
                  disabled={!receiptFile || uploading}
                  onClick={handleResubmitReceipt}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white keep-white text-sm font-bold transition"
                >
                  {uploading
                    ? 'Uploading Payment Screenshot…'
                    : `Submit Payment Screenshot${
                        activeQuote
                          ? ` (${activeQuote.plan.toggleLabel} · ₦${Number(activeQuote.payableAmountNgn).toLocaleString()})`
                          : ''
                      }`}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
