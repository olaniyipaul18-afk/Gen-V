import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  Copy,
  ExternalLink,
  FileText,
  Gift,
  MessageCircle,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { RankBadge, StatusBadge } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';

export function PodLeaderStudioView() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [whatsappInput, setWhatsappInput] = useState('');
  const [auditNotes, setAuditNotes] = useState('');
  const [auditTargetId, setAuditTargetId] = useState('');
  const [auditViolation, setAuditViolation] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Tagged Report detail modal (Part 10.1)
  const [openedReport, setOpenedReport] = useState<any | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  async function loadStudio() {
    setLoading(true);
    try {
      const res = await apiFetch('/pod-leader/overview');
      setData(res);
      setWhatsappInput(res.pod?.whatsapp_link || '');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadStudio();
  }, []);

  async function handleSaveWhatsapp(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      const res = await apiFetch('/pod-leader/whatsapp', {
        method: 'PUT',
        body: JSON.stringify({ podId: data?.pod?.id, whatsappLink: whatsappInput }),
      });
      setFeedback(res.message);
      await loadStudio();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handleOpenTaggedReport(reportId: string) {
    setErr(null);
    try {
      const res = await apiFetch(`/pod-leader/reports/${reportId}`);
      setOpenedReport(res.report);
      setReviewNote('');
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handleSubmitReportNote(e: React.FormEvent) {
    e.preventDefault();
    if (!openedReport || !reviewNote.trim()) return;
    setSavingNote(true);
    setErr(null);
    try {
      const res = await apiFetch(`/pod-leader/reports/${openedReport.id}/review-note`, {
        method: 'POST',
        body: JSON.stringify({ note: reviewNote.trim() }),
      });
      setFeedback(res.message);
      setOpenedReport(null);
      setReviewNote('');
      await loadStudio();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSavingNote(false);
    }
  }

  async function handleQuarterlyAudit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      const res = await apiFetch('/pod-leader/audit', {
        method: 'POST',
        body: JSON.stringify({
          podId: data?.pod?.id,
          auditNotes,
          flaggedTargetUserId: auditTargetId || undefined,
          violationDescription: auditViolation || undefined,
        }),
      });
      setFeedback(res.message);
      setAuditNotes('');
      setAuditTargetId('');
      setAuditViolation('');
      await loadStudio();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  if (loading) {
    return <div className="p-10 text-center text-sm text-slate-400">Loading Pod Leader Studio…</div>;
  }

  const pod = data?.pod;
  const members: any[] = data?.members || [];
  const taggedReports: any[] = data?.taggedReports || [];
  const referralSlots = data?.referralSlots || {
    directPodSlotLimit: 20,
    directPodSlotsUsed: 0,
    directPodSlotsRemaining: 20,
    totalSuccessfulReferrals: 0,
    totalValueEarned: 0,
    ownReferralPhone: '',
  };

  if (!pod) {
    return (
      <div className="p-8 rounded-2xl border border-slate-800 bg-[#11131C] text-center text-sm text-slate-400 studio-surface">
        No managed Pod assigned to your account yet.
      </div>
    );
  }

  const pausedCount = members.filter((m) => m.member_status === 'PAUSED').length;
  const activeCount = members.filter((m) => m.member_status === 'ACTIVE').length;
  const podCapacity = Math.min(40, Number(pod.capacity || 40));
  const slotPct = Math.min(
    100,
    Math.round(
      (Number(referralSlots.directPodSlotsUsed || 0) /
        Math.max(1, Number(referralSlots.directPodSlotLimit || 20))) *
        100
    )
  );
  const nextAuditDate = pod.computed_next_audit_due_at || pod.next_policy_audit_due_at;
  const isAuditDue = nextAuditDate ? new Date(nextAuditDate).getTime() <= Date.now() : false;

  function handleCopyReferralPhone() {
    if (!referralSlots.ownReferralPhone) return;
    navigator.clipboard.writeText(referralSlots.ownReferralPhone);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 2000);
  }

  return (
    <div className="space-y-6">
      {/* Pod Leader Header */}
      <div className="p-5 sm:p-6 rounded-2xl border border-cyan-500/35 bg-[#11131C] flex flex-col lg:flex-row lg:items-center justify-between gap-4 studio-surface">
        <div>
          <div className="text-xs font-medium text-cyan-400 inline-flex items-center gap-1.5 mb-1">
            <ShieldCheck className="w-3.5 h-3.5" /> Pod Leader Studio · Pod{' '}
            {String(pod.pod_number).padStart(2, '0')}
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">{pod.name}</h1>
          <p className="text-xs text-slate-400 mt-1">
            {members.length} / {podCapacity} creators · {activeCount} active · {pausedCount} paused · Auto-rotates every 90 days
          </p>
        </div>

        <form onSubmit={handleSaveWhatsapp} className="flex flex-wrap items-center gap-2">
          <input
            type="url"
            value={whatsappInput}
            onChange={(e) => setWhatsappInput(e.target.value)}
            placeholder="https://chat.whatsapp.com/..."
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs w-full sm:w-64"
          />
          <button
            type="submit"
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-medium inline-flex items-center gap-1.5 transition"
          >
            <MessageCircle className="w-3.5 h-3.5" /> Save WhatsApp Link
          </button>
        </form>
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

      {/* Pod Leader 20 Direct-Pod Referral Slots & Uncapped Referral Value */}
      <div className="p-5 rounded-2xl border border-cyan-500/25 bg-[#11131C] space-y-4 studio-surface">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-cyan-400 inline-flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" /> Direct Pod Referral Slots (20-Creator Allocation)
            </div>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              Your first <strong>20 referred creators</strong> join <strong>{pod.name}</strong> directly (up to the {podCapacity}-member Pod capacity). Beyond 20 slots, you can keep referring without limit — your <strong>Referral Value points keep increasing</strong>, while overflow referrals are automatically distributed to available Pods by GEN V.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-center">
              <div className="text-base font-bold text-cyan-400">
                {referralSlots.directPodSlotsUsed} / {referralSlots.directPodSlotLimit}
              </div>
              <div className="text-[10px] text-slate-400">Direct Pod Slots</div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-center">
              <div className="text-base font-bold text-emerald-400 inline-flex items-center gap-1">
                <Gift className="w-3.5 h-3.5 text-rose-400" /> {referralSlots.totalValueEarned}
              </div>
              <div className="text-[10px] text-slate-400">Value Points (Uncapped)</div>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>
              {referralSlots.directPodSlotsRemaining > 0
                ? `${referralSlots.directPodSlotsRemaining} direct-to-Pod referral slot(s) remaining`
                : 'All 20 direct-to-Pod slots filled — new referrals earn full Value & auto-assign to open Pods'}
            </span>
            <span>Total Referrals: {referralSlots.totalSuccessfulReferrals}</span>
          </div>
          <div className="h-2 rounded-full bg-slate-900 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-500 transition-all"
              style={{ width: `${slotPct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-xs">
          <div className="text-slate-400">
            Your Registered Referral Phone:{' '}
            <code className="font-bold text-slate-100 ml-1">
              {referralSlots.ownReferralPhone || 'Set WhatsApp phone in Account Settings'}
            </code>
          </div>
          {referralSlots.ownReferralPhone && (
            <button
              type="button"
              onClick={handleCopyReferralPhone}
              className="px-2.5 py-1 rounded-lg border border-slate-700 hover:border-slate-500 text-[11px] font-medium text-slate-200 inline-flex items-center gap-1"
            >
              <Copy className="w-3 h-3" /> {copiedPhone ? 'Copied!' : 'Copy Referral Phone'}
            </button>
          )}
        </div>
      </div>

      {/* Tagged Reports from Admins (Part 10.1 — Pod Leaders can open & review reports tagged to them) */}
      <div className="p-5 rounded-2xl border border-amber-500/30 bg-[#11131C] space-y-3 studio-surface">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold">
              Reports Tagged to You by Admins ({taggedReports.length})
            </h2>
          </div>
          <span className="text-[11px] text-slate-400">
            Reporter identity remains strictly confidential
          </span>
        </div>

        {taggedReports.length === 0 ? (
          <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs text-slate-400">
            No reports are currently tagged to you. When an Admin clicks &ldquo;Tag Pod Leader&rdquo; on a report involving a creator in your Pod, it appears here and in your Notifications.
          </div>
        ) : (
          <div className="space-y-2.5">
            {taggedReports.map((r: any) => (
              <div
                key={r.id}
                className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-semibold">
                      {r.category}
                    </span>
                    <span className="text-slate-400">Status: {r.status}</span>
                    {r.tagged_by_admin_name && (
                      <span className="text-slate-500">· Tagged by Admin {r.tagged_by_admin_name}</span>
                    )}
                  </div>
                  <div className="text-sm font-semibold text-white mt-1">
                    Reported Creator: {r.target_name} ({r.target_channel_name || 'Channel'})
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">{r.description}</p>
                </div>

                <button
                  type="button"
                  onClick={() => handleOpenTaggedReport(r.id)}
                  className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white keep-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  <FileText className="w-3.5 h-3.5" /> Open Report
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pod Member Roster (40 Capacity per Pod; Pod Assignments Managed Automatically) */}
      <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-semibold">Pod Member Accountability</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Pod assignments and status enforcement are managed automatically by GEN V. Reach out to paused members via WhatsApp.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-3 font-medium">Member</th>
                <th className="py-2.5 px-3 font-medium">Channel &amp; Niche</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-3 font-medium">Weekly Progress</th>
                <th className="py-2.5 pl-3 text-right font-medium">Outreach</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {members.map((m) => (
                <tr key={m.user_id} className={m.member_status === 'PAUSED' ? 'bg-rose-500/5' : ''}>
                  <td className="py-3 pr-3">
                    <div className="font-medium text-slate-100">{m.display_name}</div>
                    <div className="mt-1 flex items-center gap-2">
                      <RankBadge rank={m.current_rank} />
                      <span className="text-[11px] text-slate-400">
                        {m.videos_count || 0} videos
                      </span>
                    </div>
                  </td>

                  <td className="py-3 px-3">
                    <a
                      href={m.channel_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-slate-200 hover:text-rose-400 font-medium inline-flex items-center gap-1"
                    >
                      {m.channel_name || m.channel_handle || 'Open Channel'}{' '}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {m.niche_name || 'General'} · {(m.subscribers_count || 0).toLocaleString()} subs
                    </div>
                  </td>

                  <td className="py-3 px-3">
                    <StatusBadge status={m.member_status} />
                  </td>

                  <td className="py-3 px-3">
                    <div className="font-medium text-slate-200">
                      {m.weekly_actions_done} / {m.weekly_actions_target} actions (
                      {Math.round(m.weekly_completion_pct)}%)
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {m.weekly_videos_published} video(s) this week
                    </div>
                  </td>

                  <td className="py-3 pl-3 text-right">
                    {m.member_status === 'PAUSED' ? (
                      m.whatsappOutreachUrl ? (
                        <a
                          href={m.whatsappOutreachUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-medium inline-flex items-center gap-1.5 transition"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> Message on WhatsApp
                        </a>
                      ) : (
                        <span className="text-[11px] text-slate-500">No WhatsApp on file</span>
                      )
                    ) : (
                      <span className="text-[11px] text-slate-500">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Quarterly Pod Channel Policy Audit */}
      <div className="p-5 sm:p-6 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-violet-400" />
            <h2 className="text-base font-semibold">Quarterly Pod Channel Policy Audit</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-400">
              Last completed:{' '}
              {pod.last_policy_audit_at
                ? new Date(pod.last_policy_audit_at).toLocaleDateString()
                : 'Not recorded'}
            </span>
            {nextAuditDate && (
              <span
                className={`px-2.5 py-0.5 rounded-full border font-medium ${
                  isAuditDue
                    ? 'bg-amber-500/12 border-amber-500/35 text-amber-300'
                    : 'bg-emerald-500/12 border-emerald-500/30 text-emerald-400'
                }`}
              >
                {isAuditDue
                  ? 'Due now'
                  : `Next due: ${new Date(nextAuditDate).toLocaleDateString()}`}
              </span>
            )}
          </div>
        </div>

        <p className="text-xs text-slate-400 mb-4 leading-relaxed">
          Every three months (90 days), review the channels in your Pod to confirm they follow GEN V content guidelines. If a channel needs review by Admins, select it below.
        </p>

        <form onSubmit={handleQuarterlyAudit} className="grid sm:grid-cols-2 gap-3">
          <input
            type="text"
            required
            value={auditNotes}
            onChange={(e) => setAuditNotes(e.target.value)}
            placeholder="Summary note (e.g. All Pod channels reviewed and compliant)"
            className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
          />

          <select
            value={auditTargetId}
            onChange={(e) => setAuditTargetId(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
          >
            <option value="">Optional: Flag a channel for Admin review…</option>
            {members.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.display_name} ({m.channel_name})
              </option>
            ))}
          </select>

          <input
            type="text"
            value={auditViolation}
            onChange={(e) => setAuditViolation(e.target.value)}
            placeholder="Reason for flagging (if a channel is selected)"
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
          />

          <div className="sm:col-span-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white keep-white text-xs font-medium transition"
            >
              Submit Quarterly Audit
            </button>
          </div>
        </form>
      </div>

      {/* Opened Tagged Report Modal */}
      {openedReport && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-[#11131C] p-6 space-y-4 studio-surface">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold text-amber-400">
                  Tagged Report · {openedReport.category}
                </span>
                <h3 className="text-base font-semibold text-white mt-0.5">
                  {openedReport.target_name} ({openedReport.pod_name || 'Your Pod'})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOpenedReport(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-400">
                <span>Report Status: <strong className="text-white">{openedReport.status}</strong></span>
                <span>
                  Tagged:{' '}
                  {openedReport.tagged_at
                    ? new Date(openedReport.tagged_at).toLocaleString()
                    : 'Recently'}
                </span>
              </div>
              <div className="text-slate-200 leading-relaxed">{openedReport.description}</div>
              {openedReport.target_channel_url && (
                <a
                  href={openedReport.target_channel_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-rose-400 hover:underline"
                >
                  Open {openedReport.target_channel_name || 'Creator Channel'}{' '}
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {openedReport.resolution_note && (
                <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-400">
                  Admin / Review Notes: {openedReport.resolution_note}
                </div>
              )}
            </div>

            <form onSubmit={handleSubmitReportNote} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Add Pod Leader Follow-Up Note for Admins
                </label>
                <textarea
                  rows={3}
                  required
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Share findings or guidance provided to this creator in your Pod…"
                  className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOpenedReport(null)}
                  className="px-4 py-2 rounded-xl border border-slate-800 text-xs"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={savingNote}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white keep-white text-xs font-semibold"
                >
                  {savingNote ? 'Saving…' : 'Send Note to Admins'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
