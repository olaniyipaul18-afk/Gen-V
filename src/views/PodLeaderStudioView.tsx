import React, { useEffect, useState } from 'react';
import {
  ClipboardCheck,
  ExternalLink,
  Flame,
  MessageCircle,
  ShieldCheck,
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
    const res = await apiFetch('/pod-leader/whatsapp', {
      method: 'PUT',
      body: JSON.stringify({ podId: data?.pod?.id, whatsappLink: whatsappInput }),
    });
    setFeedback(res.message);
    await loadStudio();
  }

  async function handleQuarterlyAudit(e: React.FormEvent) {
    e.preventDefault();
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
  }

  if (loading) {
    return <div className="p-10 text-center text-sm text-slate-400">Loading Pod Leader Studio…</div>;
  }

  const pod = data?.pod;
  const members: any[] = data?.members || [];

  if (!pod) {
    return (
      <div className="p-8 rounded-2xl border border-slate-800 bg-[#11131C] text-center text-sm text-slate-400 studio-surface">
        No managed Pod assigned to your account yet.
      </div>
    );
  }

  const pausedCount = members.filter((m) => m.member_status === 'PAUSED').length;
  const activeCount = members.filter((m) => m.member_status === 'ACTIVE').length;
  const nextAuditDate = pod.computed_next_audit_due_at || pod.next_policy_audit_due_at;
  const isAuditDue = nextAuditDate ? new Date(nextAuditDate).getTime() <= Date.now() : false;

  return (
    <div className="space-y-6">
      {/* Pod Leader Header */}
      <div className="p-5 sm:p-6 rounded-2xl border border-cyan-500/35 bg-[#11131C] flex flex-col lg:flex-row lg:items-center justify-between gap-4 studio-surface">
        <div>
          <div className="text-xs font-medium text-cyan-400 inline-flex items-center gap-1.5 mb-1">
            <ShieldCheck className="w-3.5 h-3.5" /> Pod Leader Studio · Pod #{String(pod.pod_number).padStart(2, '0')}
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">{pod.name}</h1>
          <p className="text-xs text-slate-400 mt-1">
            {members.length} / {pod.capacity} creators · {activeCount} active · {pausedCount} paused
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

      {/* Clean Pod Member Roster (Removed Balance column & Leader Action column; WhatsApp Outreach button shown for Paused accounts) */}
      <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-semibold">Pod Member Accountability</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Account status and verification are managed automatically by GEN V. Reach out to paused members via WhatsApp.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-3 font-medium">Member</th>
                <th className="py-2.5 px-3 font-medium">Channel & Niche</th>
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
                      <span className="text-[11px] text-amber-400 inline-flex items-center gap-0.5">
                        <Flame className="w-3 h-3" /> {m.current_streak}d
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
                      {m.weekly_actions_done} / {m.weekly_actions_target} actions ({Math.round(m.weekly_completion_pct)}%)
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
          Every three months (90 days), review the channels in your Pod to confirm they follow GEN V content guidelines. If a channel needs review by Moderators, select it below.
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
            <option value="">Optional: Flag a channel for Moderator review…</option>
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
    </div>
  );
}
