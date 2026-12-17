import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Eye,
  Layers,
  Megaphone,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sliders,
  Tag,
  Users,
  XCircle,
} from 'lucide-react';
import { RankBadge, StatusBadge } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';

interface AdminProps {
  currentUser: any;
  niches: any[];
  onRefreshPublic: () => Promise<void>;
}

export function AdminDashboardView({ currentUser, niches, onRefreshPublic }: AdminProps) {
  // Admin tabs (NO Admin Actions tab, NO Global Settings tab — Parts 1.3 & 12)
  const [tab, setTab] = useState<
    'overview' | 'pods' | 'reports' | 'broadcast' | 'members' | 'logs' | 'niches'
  >('overview');

  const [overview, setOverview] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [pods, setPods] = useState<any[]>([]);
  const [activityLogs, setActivityLogs] = useState<any[]>([]);
  const [reportsData, setReportsData] = useState<any>({ reports: [], appeals: [] });
  const [broadcastList, setBroadcastList] = useState<any[]>([]);
  const [broadcastRecipients, setBroadcastRecipients] = useState<{
    creators: any[];
    podLeaders: any[];
  }>({ creators: [], podLeaders: [] });

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters & forms
  const [memberSearch, setMemberSearch] = useState('');
  const [memberStatusFilter, setMemberStatusFilter] = useState('ALL');
  const [supervisedOnlyFilter, setSupervisedOnlyFilter] = useState(true);
  const [logSearch, setLogSearch] = useState('');
  const [logEventFilter, setLogEventFilter] = useState('ALL');

  // Report note per report ID
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});
  const [contactWhatsappLinks, setContactWhatsappLinks] = useState<Record<string, string>>({});

  // Pod WhatsApp link editor for supervised 6 Pods
  const [podWhatsappEdits, setPodWhatsappEdits] = useState<Record<string, string>>({});

  // Broadcast composer (Part 11 — Submit for Founder Approval)
  const [bScope, setBScope] = useState<
    'ALL_CREATORS' | 'INDIVIDUAL_CREATOR' | 'INDIVIDUAL_POD_LEADER' | 'ALL_POD_LEADERS'
  >('ALL_CREATORS');
  const [bRecipientUserId, setBRecipientUserId] = useState('');
  const [bSubject, setBSubject] = useState('');
  const [bBody, setBBody] = useState('');
  const [bEmailDelivery, setBEmailDelivery] = useState<'in_app' | 'email' | 'both'>('in_app');
  const [bSubmitting, setBSubmitting] = useState(false);

  // Niches editor
  const [newNicheName, setNewNicheName] = useState('');
  const [newNicheGroup, setNewNicheGroup] = useState('Custom Category');
  const [subNicheParent, setSubNicheParent] = useState<number>(niches?.[0]?.id || 1);
  const [newSubNicheName, setNewSubNicheName] = useState('');

  async function loadTabData() {
    setErrorMsg(null);
    try {
      if (tab === 'overview') {
        const res = await apiFetch('/admin/overview');
        setOverview(res);
      } else if (tab === 'pods') {
        const pRes = await apiFetch('/admin/pods');
        setPods(pRes.pods || []);
        const map: Record<string, string> = {};
        for (const p of pRes.pods || []) {
          map[p.id] = p.whatsapp_link || '';
        }
        setPodWhatsappEdits(map);
      } else if (tab === 'reports') {
        const rRes = await apiFetch('/admin/reports');
        setReportsData(rRes);
      } else if (tab === 'broadcast') {
        const [bRes, recRes] = await Promise.all([
          apiFetch('/admin/broadcasts'),
          apiFetch('/admin/broadcast-recipients'),
        ]);
        setBroadcastList(bRes.broadcasts || []);
        setBroadcastRecipients({
          creators: recRes.creators || [],
          podLeaders: recRes.podLeaders || [],
        });
      } else if (tab === 'members') {
        const mRes = await apiFetch(
          `/admin/members?status=${memberStatusFilter}&supervisedOnly=${supervisedOnlyFilter}&search=${encodeURIComponent(
            memberSearch
          )}`
        );
        setMembers(mRes.members || []);
      } else if (tab === 'logs') {
        const lRes = await apiFetch(
          `/admin/activity-logs?eventType=${encodeURIComponent(
            logEventFilter
          )}&search=${encodeURIComponent(logSearch)}`
        );
        setActivityLogs(lRes.logs || []);
      }
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  useEffect(() => {
    loadTabData();
  }, [tab, memberStatusFilter, supervisedOnlyFilter, logEventFilter]);

  async function handleReportAction(
    reportId: string,
    action: 'DISMISS' | 'RESOLVE' | 'TAG_POD_LEADER' | 'CONTACT_POD_LEADER' | 'ATTEND_LATER'
  ) {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const note = reportNotes[reportId] || '';
      const res = await apiFetch(`/admin/reports/${reportId}/action`, {
        method: 'POST',
        body: JSON.stringify({ action, note }),
      });
      setFeedback(res.message);
      if (action === 'CONTACT_POD_LEADER' && res.whatsappOutreachUrl) {
        setContactWhatsappLinks((prev) => ({ ...prev, [reportId]: res.whatsappOutreachUrl }));
      }
      await loadTabData();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleDecideAppeal(appealId: string, decision: 'APPROVED' | 'DENIED') {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await apiFetch(`/admin/appeals/${appealId}/decide`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          decisionNote:
            decision === 'APPROVED' ? 'Approved by Admin and restored to Active.' : 'Appeal declined.',
        }),
      });
      setFeedback(res.message);
      await loadTabData();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleSaveSupervisedPod(podId: string) {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await apiFetch(`/admin/pods/${podId}`, {
        method: 'PUT',
        body: JSON.stringify({ whatsappLink: podWhatsappEdits[podId] || '' }),
      });
      setFeedback(res.message);
      await loadTabData();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleSetMemberStatus(userId: string, newStatus: string) {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await apiFetch(`/admin/members/${userId}/status`, {
        method: 'POST',
        body: JSON.stringify({ newStatus, reason: `Status updated to ${newStatus} by Admin` }),
      });
      setFeedback(res.message);
      await loadTabData();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleSubmitBroadcastForApproval(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    setBSubmitting(true);
    try {
      const res = await apiFetch('/admin/broadcast', {
        method: 'POST',
        body: JSON.stringify({
          recipientScope: bScope,
          recipientUserId:
            bScope === 'INDIVIDUAL_CREATOR' || bScope === 'INDIVIDUAL_POD_LEADER'
              ? bRecipientUserId
              : null,
          subject: bSubject.trim(),
          body: bBody.trim(),
          emailDelivery: bEmailDelivery,
        }),
      });
      setFeedback(res.message);
      setBSubject('');
      setBBody('');
      setBRecipientUserId('');
      await loadTabData();
    } catch (e: any) {
      setErrorMsg(e.message);
    } finally {
      setBSubmitting(false);
    }
  }

  async function handleCreateNiche(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/admin/niches', {
        method: 'POST',
        body: JSON.stringify({ name: newNicheName, categoryGroup: newNicheGroup }),
      });
      setFeedback(res.message);
      setNewNicheName('');
      await onRefreshPublic();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleCreateSubNiche(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await apiFetch(`/admin/niches/${subNicheParent}/sub-niches`, {
        method: 'POST',
        body: JSON.stringify({ name: newSubNicheName }),
      });
      setFeedback(res.message);
      setNewSubNicheName('');
      await onRefreshPublic();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  const scopeLabelMap: Record<string, string> = {
    ALL_CREATORS: 'All Creators',
    INDIVIDUAL_CREATOR: 'Individual Creator',
    INDIVIDUAL_POD_LEADER: 'Individual Pod Leader',
    ALL_POD_LEADERS: 'All Pod Leaders',
  };

  const selectedRecipientObj =
    bScope === 'INDIVIDUAL_CREATOR'
      ? broadcastRecipients.creators.find((c) => c.user_id === bRecipientUserId)
      : bScope === 'INDIVIDUAL_POD_LEADER'
      ? broadcastRecipients.podLeaders.find((p) => p.user_id === bRecipientUserId)
      : null;

  return (
    <div className="space-y-6">
      {/* Admin Header */}
      <div className="p-5 sm:p-6 rounded-2xl border border-amber-500/30 bg-[#11131C] flex flex-col sm:flex-row sm:items-center justify-between gap-4 studio-surface">
        <div>
          <div className="text-xs font-semibold text-amber-400 inline-flex items-center gap-1.5 mb-1">
            <Sliders className="w-3.5 h-3.5" /> Admin Operations Console
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">
            Welcome, {currentUser?.display_name} (Admin)
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Supervising{' '}
            {(currentUser?.supervised_pod_numbers || []).length > 0
              ? `Pods ${currentUser.supervised_pod_numbers
                  .map((n: number) => String(n).padStart(2, '0'))
                  .join(', ')}`
              : 'assigned Pods'}{' '}
            · Subscriber overrides, Pod rotations, and Broadcast approvals are reserved for Founders.
          </p>
        </div>

        <button
          type="button"
          onClick={loadTabData}
          className="px-3.5 py-2 rounded-xl border border-slate-800 hover:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {/* Navigation Tabs (Admin Actions & Global Settings Excluded — Parts 1.3 & 12) */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'overview', label: 'Overview', icon: Activity },
          { id: 'pods', label: 'My 6 Supervised Pods', icon: Layers },
          { id: 'reports', label: 'Reports & Appeals', icon: ShieldAlert },
          { id: 'broadcast', label: 'Broadcast & Messages', icon: Megaphone },
          { id: 'members', label: 'Creators', icon: Users },
          { id: 'logs', label: 'Activity Stream', icon: Eye },
          { id: 'niches', label: 'Niches', icon: Plus },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as any)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition ${
              tab === t.id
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
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-500/12 border border-rose-500/30 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
              <div className="text-xs text-slate-400">Supervised Pods</div>
              <div className="text-2xl font-bold text-cyan-400 mt-1">
                {overview.cohort?.supervised_pods_count || (overview.supervisedPods || []).length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">6 Pods per Admin standard</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
              <div className="text-xs text-slate-400">Today’s Discovery Rate</div>
              <div className="text-2xl font-bold text-emerald-400 mt-1">
                {overview.dailyActivity?.completionRate ?? 100}%
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {overview.dailyActivity?.verified_today || 0} / {overview.dailyActivity?.total_today || 0} completed
              </div>
            </div>
            <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
              <div className="text-xs text-slate-400">Open / Deferred Reports</div>
              <div className="text-2xl font-bold text-amber-400 mt-1">
                {overview.cohort?.open_reports || 0}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {overview.cohort?.open_appeals || 0} open appeal(s)
              </div>
            </div>
            <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
              <div className="text-xs text-slate-400">Pending Broadcast Approvals</div>
              <div className="text-2xl font-bold text-rose-400 mt-1">
                {overview.cohort?.my_pending_broadcasts || 0}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Awaiting Founder review</div>
            </div>
          </div>

          {/* Admin's 6 Supervised Pods Summary */}
          <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
            <h2 className="text-sm font-semibold mb-3">Your 6 Supervised Pods</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {(overview.supervisedPods || []).map((p: any) => (
                <div
                  key={p.id}
                  className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between"
                >
                  <div>
                    <div className="text-xs font-bold text-cyan-400">
                      Pod {String(p.pod_number).padStart(2, '0')} · {p.name}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Leader: {p.leader_name || 'Assigned'}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-slate-200">
                    {p.member_count}/{p.capacity}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MY 6 SUPERVISED PODS */}
      {tab === 'pods' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {pods.map((p: any) => (
            <div
              key={p.id}
              className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-cyan-400">
                  Pod {String(p.pod_number).padStart(2, '0')}
                </span>
                <span className="text-xs text-slate-400">
                  {p.member_count} / {Math.min(40, Number(p.capacity || 40))} members
                </span>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">{p.name}</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Pod Leader: {p.leader_name || 'Assigned'}
                </p>
              </div>
              <div className="space-y-2 pt-2 border-t border-slate-800/80">
                <label className="block text-[11px] text-slate-400">Pod WhatsApp Invite Link</label>
                <input
                  type="url"
                  value={podWhatsappEdits[p.id] ?? ''}
                  onChange={(e) =>
                    setPodWhatsappEdits((prev) => ({ ...prev, [p.id]: e.target.value }))
                  }
                  placeholder="https://chat.whatsapp.com/..."
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs"
                />
                <button
                  type="button"
                  onClick={() => handleSaveSupervisedPod(p.id)}
                  className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
                >
                  Save Pod Link
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: REPORTS & APPEALS (5 Report Escalation Actions — Part 10) */}
      {tab === 'reports' && (
        <div className="space-y-6">
          <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">Confidential Creator Reports</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Manage reports using Dismiss, Resolve, Tag Pod Leader (targets reported creator’s current Pod Leader), Contact Pod Leader (preserves status), or Attend to This Later.
                </p>
              </div>
            </div>

            {(reportsData.reports || []).length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No reports in queue.</div>
            ) : (
              <div className="space-y-4">
                {(reportsData.reports || []).map((r: any) => (
                  <div
                    key={r.id}
                    className="p-4 rounded-xl border border-slate-800 bg-slate-950/70 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 font-bold">
                          {r.category}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-semibold ${
                            r.status === 'RESOLVED'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : r.status === 'DISMISSED'
                              ? 'bg-slate-700/40 text-slate-300'
                              : r.status === 'DEFERRED'
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-sky-500/15 text-sky-300'
                          }`}
                        >
                          Status: {r.status}
                        </span>
                        <span className="text-slate-400">
                          Reported Creator: <strong className="text-white">{r.target_name}</strong>
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {new Date(r.created_at).toLocaleString()}
                      </span>
                    </div>

                    <div className="text-xs text-slate-300 leading-relaxed">{r.description}</div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                      <span>
                        Current Pod:{' '}
                        <strong className="text-cyan-300">
                          {r.target_pod_name ||
                            (r.target_pod_number
                              ? `Pod ${String(r.target_pod_number).padStart(2, '0')}`
                              : 'Assigned Pod')}
                        </strong>
                      </span>
                      <span>·</span>
                      <span>
                        Current Pod Leader:{' '}
                        <strong className="text-slate-200">
                          {r.current_pod_leader_name || 'Assigned Leader'}
                        </strong>
                      </span>
                      {r.tagged_pod_leader_name && (
                        <>
                          <span>·</span>
                          <span className="text-amber-300">
                            Tagged Pod Leader: {r.tagged_pod_leader_name}
                          </span>
                        </>
                      )}
                      {r.deferred_at && (
                        <>
                          <span>·</span>
                          <span className="text-amber-300">
                            Deferred: {new Date(r.deferred_at).toLocaleString()}
                          </span>
                        </>
                      )}
                    </div>

                    <input
                      type="text"
                      value={reportNotes[r.id] || ''}
                      onChange={(e) =>
                        setReportNotes((prev) => ({ ...prev, [r.id]: e.target.value }))
                      }
                      placeholder="Optional Admin note / context for this report action…"
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs"
                    />

                    {contactWhatsappLinks[r.id] && (
                      <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between text-xs text-emerald-300">
                        <span>Outreach logged. Message Pod Leader directly:</span>
                        <a
                          href={contactWhatsappLinks[r.id]}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1 rounded bg-emerald-600 text-white keep-white font-semibold inline-flex items-center gap-1"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> Open WhatsApp
                        </a>
                      </div>
                    )}

                    {/* All 5 Mandatory Report Action Buttons (Part 10.1) */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleReportAction(r.id, 'RESOLVE')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                      </button>

                      <button
                        type="button"
                        onClick={() => handleReportAction(r.id, 'DISMISS')}
                        className="px-3 py-1.5 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-200 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Dismiss
                      </button>

                      <button
                        type="button"
                        onClick={() => handleReportAction(r.id, 'TAG_POD_LEADER')}
                        className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white keep-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Tag className="w-3.5 h-3.5" /> Tag Pod Leader
                      </button>

                      <button
                        type="button"
                        onClick={() => handleReportAction(r.id, 'CONTACT_POD_LEADER')}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white keep-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> Contact Pod Leader
                      </button>

                      <button
                        type="button"
                        onClick={() => handleReportAction(r.id, 'ATTEND_LATER')}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white keep-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Clock className="w-3.5 h-3.5" /> Attend to This Later
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Status Appeals */}
          <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface">
            <h2 className="text-base font-semibold">Creator Status Appeals</h2>
            {(reportsData.appeals || []).length === 0 ? (
              <div className="text-xs text-slate-500">No open appeals.</div>
            ) : (
              <div className="space-y-3">
                {(reportsData.appeals || []).map((ap: any) => (
                  <div
                    key={ap.id}
                    className="p-4 rounded-xl border border-slate-800 bg-slate-950/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-white">
                        {ap.appellant_name} · Status: {ap.status}
                      </div>
                      <p className="text-slate-400 mt-1">{ap.appeal_reason}</p>
                    </div>
                    {ap.status === 'OPEN' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDecideAppeal(ap.id, 'APPROVED')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white keep-white font-semibold"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDecideAppeal(ap.id, 'DENIED')}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 text-white keep-white font-semibold"
                        >
                          Deny
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: BROADCAST & MESSAGES COMPOSER (Part 11 — Mandatory Founder Approval!) */}
      {tab === 'broadcast' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSubmitBroadcastForApproval}
            className="lg:col-span-7 p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface"
          >
            <div>
              <h2 className="text-base font-semibold">Compose Broadcast / Message</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Messages submitted by Admins require Founder approval before any recipient receives them.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Target Scope *
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['ALL_CREATORS', 'All Creators'],
                    ['INDIVIDUAL_CREATOR', 'Individual Creator'],
                    ['INDIVIDUAL_POD_LEADER', 'Individual Pod Leader'],
                    ['ALL_POD_LEADERS', 'All Pod Leaders'],
                  ] as const
                ).map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setBScope(code);
                      setBRecipientUserId('');
                    }}
                    className={`p-2.5 rounded-xl border text-xs font-semibold text-left transition ${
                      bScope === code
                        ? 'border-rose-500 bg-rose-500/15 text-white'
                        : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {bScope === 'INDIVIDUAL_CREATOR' && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Select Individual Creator *
                </label>
                <select
                  required
                  value={bRecipientUserId}
                  onChange={(e) => setBRecipientUserId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                >
                  <option value="">Choose creator…</option>
                  {broadcastRecipients.creators.map((c: any) => (
                    <option key={c.user_id} value={c.user_id}>
                      {c.display_name} ({c.pod_name || 'Assigned Pod'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {bScope === 'INDIVIDUAL_POD_LEADER' && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Select Individual Pod Leader *
                </label>
                <select
                  required
                  value={bRecipientUserId}
                  onChange={(e) => setBRecipientUserId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                >
                  <option value="">Choose Pod Leader…</option>
                  {broadcastRecipients.podLeaders.map((p: any) => (
                    <option key={p.user_id} value={p.user_id}>
                      {p.display_name} ({p.pod_name || 'Pod Leader'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Message Title *
              </label>
              <input
                type="text"
                required
                value={bSubject}
                onChange={(e) => setBSubject(e.target.value)}
                placeholder="e.g., Weekly Creator Publishing Reminder"
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Message Body *
              </label>
              <textarea
                rows={4}
                required
                value={bBody}
                onChange={(e) => setBBody(e.target.value)}
                placeholder="Write clear, constructive guidance for your selected audience…"
                className="w-full p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Delivery Channel
              </label>
              <select
                value={bEmailDelivery}
                onChange={(e) => setBEmailDelivery(e.target.value as 'in_app' | 'email' | 'both')}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
              >
                <option value="in_app">In-app notification only</option>
                <option value="email">Email only</option>
                <option value="both">Both in-app + email</option>
              </select>
              <p className="mt-1 text-[10px] text-slate-500">
                Email delivery happens when a Founder approves the broadcast. Recipients without a valid email receive the in-app notification only.
              </p>
            </div>

            {/* Live Message Preview (Part 11.1) */}
            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                Message Preview · Audience: {scopeLabelMap[bScope]}
                {selectedRecipientObj ? ` (${selectedRecipientObj.display_name})` : ''}
              </div>
              <div className="text-sm font-semibold text-white">
                {bSubject.trim() || 'Message Title Preview'}
              </div>
              <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                {bBody.trim() || 'Your message body preview will appear here before submission…'}
              </p>
            </div>

            <button
              type="submit"
              disabled={bSubmitting}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-bold inline-flex items-center justify-center gap-2 transition"
            >
              <Send className="w-3.5 h-3.5" />
              {bSubmitting ? 'Submitting…' : 'Submit for approval'}
            </button>
          </form>

          {/* Submitted Broadcasts Status Queue */}
          <div className="lg:col-span-5 p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface">
            <h2 className="text-base font-semibold">My Submitted Broadcasts</h2>
            {broadcastList.length === 0 ? (
              <div className="text-xs text-slate-500">No broadcasts submitted yet.</div>
            ) : (
              <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
                {broadcastList.map((b: any) => (
                  <div
                    key={b.id}
                    className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-300">
                        {scopeLabelMap[b.recipient_scope] || b.recipient_scope}
                        {b.recipient_name ? ` → ${b.recipient_name}` : ''}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          b.approval_status === 'APPROVED'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : b.approval_status === 'REJECTED'
                            ? 'bg-rose-500/15 text-rose-400'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {b.approval_status}
                      </span>
                    </div>
                    <div className="font-semibold text-white">{b.subject}</div>
                    <p className="text-slate-400 line-clamp-2">{b.body}</p>
                    {b.approval_status === 'APPROVED' && (
                      <div className="text-[11px] text-emerald-400">
                        Approved by {b.reviewed_by_founder_name || 'Founder'} · Delivered to{' '}
                        {b.recipient_count} recipient(s)
                      </div>
                    )}
                    {b.approval_status === 'REJECTED' && b.rejection_reason && (
                      <div className="text-[11px] text-rose-400">
                        Reason: {b.rejection_reason}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: CREATORS DIRECTORY (Read Subscriber/Video Info + Permitted Status Support; NO Subscriber Edits or Pod Moves!) */}
      {tab === 'members' && (
        <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadTabData()}
                  placeholder="Search creator or channel…"
                  className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
              </div>

              <select
                value={memberStatusFilter}
                onChange={(e) => setMemberStatusFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="WARNING">WARNING</option>
                <option value="PAUSED">PAUSED</option>
                <option value="SUSPENDED">SUSPENDED</option>
              </select>

              <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={supervisedOnlyFilter}
                  onChange={(e) => setSupervisedOnlyFilter(e.target.checked)}
                />
                <span>Only my 6 supervised Pods</span>
              </label>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 pr-3">Creator</th>
                  <th className="py-2.5 px-3">Pod</th>
                  <th className="py-2.5 px-3">Subscribers &amp; Videos</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 pl-3 text-right">Admin Support</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {members.map((m: any) => (
                  <tr key={m.user_id}>
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-white">{m.display_name}</div>
                      <div className="text-[11px] text-slate-400">
                        {m.channel_name || m.email}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-cyan-300 font-medium">
                      {m.pod_name ||
                        (m.pod_number ? `Pod ${String(m.pod_number).padStart(2, '0')}` : 'Pod 01')}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2">
                        <RankBadge rank={m.current_rank} />
                        <span className="text-slate-200 font-medium">
                          {(m.subscribers_count || 0).toLocaleString()} subs
                        </span>
                        <span className="text-slate-500">· {m.videos_count || 0} vids</span>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <StatusBadge status={m.member_status} />
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <select
                        value={m.member_status}
                        onChange={(e) => handleSetMemberStatus(m.user_id, e.target.value)}
                        className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-xs"
                      >
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="WARNING">WARNING</option>
                        <option value="PAUSED">PAUSED</option>
                        <option value="SUSPENDED">SUSPENDED</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: PERMITTED ACTIVITY STREAM (Excludes Founder-Only Admin Actions & Report Escalation Logs) */}
      {tab === 'logs' && (
        <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadTabData()}
              placeholder="Filter system events…"
              className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            />
            <button
              type="button"
              onClick={loadTabData}
              className="px-3 py-1.5 rounded-xl border border-slate-800 text-xs"
            >
              Filter
            </button>
          </div>

          <div className="space-y-2 max-h-96 overflow-y-auto">
            {activityLogs.map((l: any) => (
              <div
                key={l.id}
                className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 flex items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-mono text-rose-400 font-semibold">{l.event_type}</span>
                  {l.display_name && (
                    <span className="text-slate-300 ml-2">· {l.display_name}</span>
                  )}
                </div>
                <span className="text-[11px] text-slate-500">
                  {new Date(l.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 7: NICHES */}
      {tab === 'niches' && (
        <div className="grid sm:grid-cols-2 gap-5">
          <form
            onSubmit={handleCreateNiche}
            className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface"
          >
            <h3 className="text-sm font-semibold">Add Content Niche</h3>
            <input
              type="text"
              required
              value={newNicheName}
              onChange={(e) => setNewNicheName(e.target.value)}
              placeholder="Niche name"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            />
            <input
              type="text"
              value={newNicheGroup}
              onChange={(e) => setNewNicheGroup(e.target.value)}
              placeholder="Category group"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-rose-600 text-white keep-white text-xs font-semibold"
            >
              Add Niche
            </button>
          </form>

          <form
            onSubmit={handleCreateSubNiche}
            className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface"
          >
            <h3 className="text-sm font-semibold">Add Sub-Niche</h3>
            <select
              value={subNicheParent}
              onChange={(e) => setSubNicheParent(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            >
              {niches.map((n: any) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={newSubNicheName}
              onChange={(e) => setNewSubNicheName(e.target.value)}
              placeholder="Sub-niche name"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-slate-800 text-white keep-white text-xs font-semibold"
            >
              Add Sub-Niche
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
