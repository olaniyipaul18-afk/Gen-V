import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Flag,
  MessageCircle,
  ExternalLink,
  ClipboardCheck,
  Phone,
} from 'lucide-react';
import { DemoBadge, RankBadge, StatusPill } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';

export function PodLeaderStudioView() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [whatsappInput, setWhatsappInput] = useState('');
  const [auditNotes, setAuditNotes] = useState('');
  const [auditFlagUser, setAuditFlagUser] = useState('');
  const [auditViolationDesc, setAuditViolationDesc] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  async function loadOverview() {
    setLoading(true);
    try {
      const res = await apiFetch('/pod-leader/overview');
      setData(res);
      setWhatsappInput(res?.pod?.whatsapp_link || '');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOverview();
  }, []);

  async function handleReviewProof(verificationId: string, decision: 'APPROVE' | 'REJECT') {
    const reason =
      decision === 'REJECT' ? 'Screenshot unclear — please re-upload showing subscribed state.' : '';
    const res = await apiFetch(`/pod-leader/verifications/${verificationId}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, rejectionReason: reason }),
    });
    setToast(res.message);
    await loadOverview();
  }

  async function handleToggleFlag(userId: string, currentlyFlagged: boolean) {
    const res = await apiFetch(`/pod-leader/members/${userId}/flag`, {
      method: 'POST',
      body: JSON.stringify({
        flagged: !currentlyFlagged,
        note: !currentlyFlagged ? 'Flagged for missed weekly commitment check-in' : '',
      }),
    });
    setToast(res.message);
    await loadOverview();
  }

  async function handleSaveWhatsapp(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiFetch('/pod-leader/whatsapp', {
      method: 'PUT',
      body: JSON.stringify({ podId: data?.pod?.id, whatsappLink: whatsappInput }),
    });
    setToast(res.message);
    await loadOverview();
  }

  async function handleSubmitBiMonthlyAudit(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiFetch('/pod-leader/audit', {
      method: 'POST',
      body: JSON.stringify({
        podId: data?.pod?.id,
        auditNotes,
        flaggedTargetUserId: auditFlagUser || undefined,
        violationDescription: auditViolationDesc || undefined,
      }),
    });
    setToast(res.message);
    setAuditNotes('');
    setAuditFlagUser('');
    setAuditViolationDesc('');
    await loadOverview();
  }

  if (loading) {
    return (
      <div className="p-10 rounded-2xl border border-slate-800 bg-[#11131C] text-center text-xs text-slate-400 studio-surface">
        Loading Pod Leader Studio…
      </div>
    );
  }

  if (!data?.pod) {
    return (
      <div className="p-10 rounded-2xl border border-slate-800 bg-[#11131C] text-center text-xs text-slate-400 studio-surface">
        No assigned Pod found for your Pod Leader role yet.
      </div>
    );
  }

  const pod = data.pod;
  const members: any[] = data.members || [];
  const pendingVerifications: any[] = data.pendingVerifications || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-cyan-400 mb-1">
            Role 2 · Pod Leader Coordination Studio
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">{pod.name}</h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Verify member proofs, monitor weekly 21-action commitments, coordinate on WhatsApp, and log bi-monthly channel policy audits.
          </p>
        </div>

        <div className="px-4 py-2.5 rounded-2xl border border-slate-800 bg-[#11131C] text-xs studio-surface">
          <div className="font-bold text-slate-200">
            Roster: {members.length} / {pod.capacity} Creators
          </div>
          <div className="text-amber-400 font-semibold">
            {pendingVerifications.length} Proof(s) Pending Review
          </div>
        </div>
      </div>

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300 flex justify-between">
          <span>{toast}</span>
          <button onClick={() => setToast(null)}>✕</button>
        </div>
      )}

      {/* 1. Pending Screenshot Verification Proofs */}
      <div className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 studio-surface">
        <h2 className="font-bold text-base flex items-center gap-2 mb-3">
          <ShieldCheck className="w-4 h-4 text-amber-400" /> Pending Member Verification Proofs ({pendingVerifications.length})
        </h2>

        {pendingVerifications.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-950/60 border border-slate-800 text-center text-xs text-slate-400">
            All pod member proofs are caught up!
          </div>
        ) : (
          <div className="space-y-3">
            {pendingVerifications.map((v) => (
              <div
                key={v.verification_id}
                className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4 studio-surface-muted"
              >
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-sm text-slate-100">
                    {v.subscriber_name} ({v.subscriber_handle}) → subscribed to{' '}
                    <a
                      href={v.target_channel_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-rose-400 hover:underline inline-flex items-center gap-1"
                    >
                      {v.target_channel_name} <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <div className="text-slate-300">
                    <strong>Watched Video:</strong> {v.watched_video_title || 'Specified'}
                  </div>
                  {v.comment_excerpt && (
                    <div className="text-slate-400">
                      <strong>Comment:</strong> “{v.comment_excerpt}”
                    </div>
                  )}
                  <div className="text-slate-500">
                    <strong>Proof Note:</strong> {v.proof_reference}
                  </div>
                  {v.screenshot_data_url && (
                    <img
                      src={v.screenshot_data_url}
                      alt="Submitted proof"
                      className="mt-2 max-h-28 rounded-lg border border-slate-700"
                    />
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleReviewProof(v.verification_id, 'APPROVE')}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Approve (+1 Credit)
                  </button>
                  <button
                    onClick={() => handleReviewProof(v.verification_id, 'REJECT')}
                    className="px-3.5 py-2 rounded-xl border border-rose-500/40 text-rose-400 hover:bg-rose-500/15 text-xs font-bold inline-flex items-center gap-1"
                  >
                    <XCircle className="w-4 h-4" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Pod Member Weekly Commitments & WhatsApp Outreach Roster */}
      <div className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 studio-surface">
        <h2 className="font-bold text-base mb-3">
          Pod Member Commitments & Outreach Roster (Decrypted Leader Contacts)
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-slate-400 border-b border-slate-800">
                <th className="py-2 pr-3">Member</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">WhatsApp / Phone</th>
                <th className="py-2 pr-3">Weekly Actions</th>
                <th className="py-2 pr-3">Balance</th>
                <th className="py-2 text-right">Leader Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {members.map((m) => (
                <tr key={m.user_id} className={m.flagged_inactive ? 'bg-rose-500/5' : ''}>
                  <td className="py-3 pr-3">
                    <div className="font-bold flex items-center gap-1.5">
                      <span>{m.display_name}</span>
                      <RankBadge rank={m.current_rank} />
                      {m.is_demo && <DemoBadge />}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {m.niche_name} · {m.subscribers_count} subs
                    </div>
                  </td>
                  <td className="py-3 pr-3">
                    <StatusPill status={m.member_status} />
                  </td>
                  <td className="py-3 pr-3 font-mono text-cyan-400">
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3 h-3" /> {m.phone}
                    </span>
                  </td>
                  <td className="py-3 pr-3">
                    <span className="font-bold">{m.weekly_actions_done} / 21</span>{' '}
                    <span className="text-slate-400">({m.weekly_completion_pct}%)</span>
                  </td>
                  <td className="py-3 pr-3 font-mono font-bold">
                    <span className={m.reciprocity_balance >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                      {m.reciprocity_balance > 0 ? `+${m.reciprocity_balance}` : m.reciprocity_balance}
                    </span>
                  </td>
                  <td className="py-3 text-right">
                    <button
                      onClick={() => handleToggleFlag(m.user_id, m.flagged_inactive)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 ${
                        m.flagged_inactive
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'border border-slate-700 text-slate-300 hover:border-rose-500'
                      }`}
                    >
                      <Flag className="w-3 h-3" />
                      {m.flagged_inactive ? 'Flagged (Clear)' : 'Flag Inactive'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Bi-Monthly Channel Policy Audit & Pod WhatsApp Link */}
      <div className="grid md:grid-cols-2 gap-5">
        {/* Bi-Monthly Policy Audit (MVP.pdf §3 Extra Duty) */}
        <form
          onSubmit={handleSubmitBiMonthlyAudit}
          className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 space-y-3.5 studio-surface"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-base flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-violet-400" /> Bi-Monthly Pod Channel Policy Audit
            </h3>
            {pod.last_policy_audit_at && (
              <span className="text-[11px] text-emerald-400">
                Last: {new Date(pod.last_policy_audit_at).toLocaleDateString()}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Every 2 months, Pod Leaders comb all pod channels for explicit content, hate speech, violence incitement, or religious/political incitement.
          </p>
          <textarea
            rows={2}
            required
            value={auditNotes}
            onChange={(e) => setAuditNotes(e.target.value)}
            placeholder="Summary of bi-monthly pod channel review…"
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
          />
          <div className="grid sm:grid-cols-2 gap-2">
            <select
              value={auditFlagUser}
              onChange={(e) => setAuditFlagUser(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            >
              <option value="">Optional: Escalate violating channel…</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.display_name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={auditViolationDesc}
              onChange={(e) => setAuditViolationDesc(e.target.value)}
              placeholder="Violation note (if escalating)"
              className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white keep-white text-xs font-bold"
          >
            Log Bi-Monthly Audit Report
          </button>
        </form>

        {/* Pod WhatsApp Group Link */}
        <form
          onSubmit={handleSaveWhatsapp}
          className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 space-y-3.5 flex flex-col justify-between studio-surface"
        >
          <div className="space-y-2">
            <h3 className="font-bold text-base flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-emerald-400" /> Pod WhatsApp Coordination Link
            </h3>
            <p className="text-xs text-slate-400">
              Stored per Pod so newly matched creators can join your accountability WhatsApp group immediately.
            </p>
            <input
              type="url"
              required
              value={whatsappInput}
              onChange={(e) => setWhatsappInput(e.target.value)}
              placeholder="https://chat.whatsapp.com/..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-bold self-start"
          >
            Update Pod WhatsApp Link
          </button>
        </form>
      </div>
    </div>
  );
}
