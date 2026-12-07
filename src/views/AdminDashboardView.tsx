import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cpu,
  Layers,
  Megaphone,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  Sliders,
  Users,
} from 'lucide-react';
import { DemoBadge, RankBadge, StatusBadge } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';

interface AdminProps {
  currentUser: any;
  niches: any[];
  onRefreshPublic: () => Promise<void>;
}

export function AdminDashboardView({ currentUser, niches, onRefreshPublic }: AdminProps) {
  const isFullAdmin =
    currentUser?.roles?.includes('community_admin') ||
    currentUser?.roles?.includes('founder');

  const [tab, setTab] = useState<
    'overview' | 'members' | 'pods' | 'automation' | 'logs' | 'moderation' | 'niches' | 'broadcast' | 'settings'
  >('overview');

  const [overview, setOverview] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [pods, setPods] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [activityLogs, setActivityLogs] = useState<any[]>([]);
  const [reportsData, setReportsData] = useState<any>({ reports: [], appeals: [] });
  const [settingsData, setSettingsData] = useState<any>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters & forms
  const [memberSearch, setMemberSearch] = useState('');
  const [memberStatusFilter, setMemberStatusFilter] = useState('ALL');
  const [logSearch, setLogSearch] = useState('');
  const [logEventFilter, setLogEventFilter] = useState('ALL');
  const [overrideReason, setOverrideReason] = useState('');

  const [manualSubId, setManualSubId] = useState('');
  const [manualTargetId, setManualTargetId] = useState('');

  const [newNicheName, setNewNicheName] = useState('');
  const [newNicheGroup, setNewNicheGroup] = useState('Custom Category');
  const [subNicheParent, setSubNicheParent] = useState<number>(niches?.[0]?.id || 1);
  const [newSubNicheName, setNewSubNicheName] = useState('');

  const [bScope, setBScope] = useState('ALL_CREATORS');
  const [bSubject, setBSubject] = useState('');
  const [bBody, setBBody] = useState('');

  const [editableSettings, setEditableSettings] = useState<Record<string, number>>({});
  const [ytApiKeyInput, setYtApiKeyInput] = useState('');

  async function loadTabData() {
    setErrorMsg(null);
    if (tab === 'overview') {
      const res = await apiFetch('/admin/overview');
      setOverview(res);
      setOverrideReason(res.automationController?.overrideReason || '');
    } else if (tab === 'members') {
      const [mRes, pRes] = await Promise.all([
        apiFetch(
          `/admin/members?status=${memberStatusFilter}&search=${encodeURIComponent(memberSearch)}`
        ),
        apiFetch('/admin/pods'),
      ]);
      setMembers(mRes.members || []);
      setPods(pRes.pods || []);
    } else if (tab === 'pods') {
      const pRes = await apiFetch('/admin/pods');
      setPods(pRes.pods || []);
    } else if (tab === 'automation') {
      const [ovRes, aRes, mRes] = await Promise.all([
        apiFetch('/admin/overview'),
        apiFetch('/admin/assignments'),
        apiFetch('/admin/members?status=ACTIVE'),
      ]);
      setOverview(ovRes);
      setOverrideReason(ovRes.automationController?.overrideReason || '');
      setAssignments(aRes.assignments || []);
      setMembers(mRes.members || []);
    } else if (tab === 'logs') {
      const lRes = await apiFetch(
        `/admin/activity-logs?eventType=${encodeURIComponent(logEventFilter)}&search=${encodeURIComponent(logSearch)}`
      );
      setActivityLogs(lRes.logs || []);
    } else if (tab === 'moderation') {
      const rRes = await apiFetch('/admin/reports');
      setReportsData(rRes);
    } else if (tab === 'settings' && isFullAdmin) {
      const sRes = await apiFetch('/admin/settings');
      setSettingsData(sRes);
      const map: Record<string, number> = {};
      for (const row of sRes.settings || []) {
        if (row.value_json?.value !== undefined) {
          map[row.key] = Number(row.value_json.value);
        }
      }
      setEditableSettings(map);
    }
  }

  useEffect(() => {
    loadTabData();
  }, [tab, memberStatusFilter, logEventFilter]);

  async function handleSetStatus(userId: string, newStatus: string) {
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

  async function handleTogglePodLeaderRole(member: any) {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const currentRoles: string[] = member.roles || ['creator'];
      const hasPodLeader = currentRoles.includes('pod_leader');
      const nextRoles = hasPodLeader
        ? currentRoles.filter((r) => r !== 'pod_leader')
        : [...currentRoles, 'pod_leader'];
      const res = await apiFetch(`/admin/members/${member.user_id}/roles`, {
        method: 'POST',
        body: JSON.stringify({ roles: nextRoles.length ? nextRoles : ['creator'] }),
      });
      setFeedback(res.message);
      await loadTabData();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleMovePod(userId: string, podId: string, makeLeader = false) {
    if (!podId) return;
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await apiFetch(`/admin/members/${userId}/pod`, {
        method: 'POST',
        body: JSON.stringify({ podId, makeLeader }),
      });
      setFeedback(res.message);
      await loadTabData();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleUpdateAutomationController(patch: Record<string, any>) {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/admin/automation/controller', {
        method: 'PUT',
        body: JSON.stringify({ ...patch, overrideReason }),
      });
      setFeedback(res.message);
      await loadTabData();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleRunSupervisorSync(job: string) {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/admin/automation/run', {
        method: 'POST',
        body: JSON.stringify({ job }),
      });
      setFeedback(res.message);
      await loadTabData();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleManualAssignment(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/admin/assignments/manual', {
        method: 'POST',
        body: JSON.stringify({ subscriberUserId: manualSubId, targetUserId: manualTargetId }),
      });
      setFeedback(res.message);
      await loadTabData();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleForceVerify(assignmentId: string) {
    const res = await apiFetch(`/admin/assignments/${assignmentId}/verify`, { method: 'POST' });
    setFeedback(res.message);
    await loadTabData();
  }

  async function handleResolveReport(reportId: string, status: string) {
    const res = await apiFetch(`/admin/reports/${reportId}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ status, resolutionNote: `Reviewed and marked ${status}` }),
    });
    setFeedback(res.message);
    await loadTabData();
  }

  async function handleDecideAppeal(appealId: string, decision: string) {
    const res = await apiFetch(`/admin/appeals/${appealId}/decide`, {
      method: 'POST',
      body: JSON.stringify({
        decision,
        decisionNote: decision === 'APPROVED' ? 'Approved and restored to Active.' : 'Appeal declined.',
      }),
    });
    setFeedback(res.message);
    await loadTabData();
  }

  async function handleCreateNiche(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiFetch('/admin/niches', {
      method: 'POST',
      body: JSON.stringify({ name: newNicheName, categoryGroup: newNicheGroup }),
    });
    setFeedback(res.message);
    setNewNicheName('');
    await onRefreshPublic();
  }

  async function handleCreateSubNiche(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiFetch(`/admin/niches/${subNicheParent}/sub-niches`, {
      method: 'POST',
      body: JSON.stringify({ name: newSubNicheName }),
    });
    setFeedback(res.message);
    setNewSubNicheName('');
    await onRefreshPublic();
  }

  async function handleSendBroadcast(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiFetch('/admin/broadcast', {
      method: 'POST',
      body: JSON.stringify({ recipientScope: bScope, subject: bSubject, body: bBody }),
    });
    setFeedback(res.message);
    setBSubject('');
    setBBody('');
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiFetch('/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({
        updates: editableSettings,
        runtimeYoutubeApiKey: ytApiKeyInput || undefined,
      }),
    });
    setFeedback(res.message);
    setYtApiKeyInput('');
    await loadTabData();
  }

  const autoCtrl = overview?.automationController || {};

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="p-5 sm:p-6 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-col md:flex-row md:items-center justify-between gap-4 studio-surface">
        <div>
          <div className="text-xs font-medium text-rose-400 mb-1">
            {isFullAdmin ? 'Community Admin Workspace' : 'Moderator Workspace'}
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">
            Platform Administration
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Supervise autonomous scheduling, manage members and Pods, review reports, and inspect live system activity.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border ${
              autoCtrl.pausedByAdmin
                ? 'bg-amber-500/12 border-amber-500/35 text-amber-300'
                : 'bg-emerald-500/12 border-emerald-500/30 text-emerald-400'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            {autoCtrl.pausedByAdmin ? 'Automation Paused' : 'Automation Running'}
          </span>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'overview', label: 'Overview', icon: Activity },
          { id: 'automation', label: 'Automation Supervisor', icon: Cpu },
          { id: 'logs', label: 'Live Activity Log', icon: RefreshCw },
          { id: 'members', label: 'Members', icon: Users },
          { id: 'pods', label: '30 Pods', icon: Layers },
          { id: 'moderation', label: 'Reports & Appeals', icon: ShieldAlert },
          ...(isFullAdmin
            ? [
                { id: 'niches', label: 'Niches', icon: Sliders },
                { id: 'broadcast', label: 'Messaging', icon: Megaphone },
                { id: 'settings', label: 'Settings', icon: Settings },
              ]
            : []),
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id as any)}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 border transition ${
              tab === item.id
                ? 'bg-rose-600 text-white keep-white border-rose-500'
                : 'bg-[#11131C] text-slate-300 border-slate-800 hover:border-slate-700 studio-surface'
            }`}
          >
            <item.icon className="w-3.5 h-3.5" /> {item.label}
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

      {/* TAB 1: OVERVIEW (System Health Security Telemetry section removed per §5C) */}
      {tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
              <div className="text-xs text-slate-400">Daily Completion Rate</div>
              <div className="text-2xl font-semibold text-emerald-400 mt-1">
                {overview.dailyActivity.completionRate}%
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {overview.dailyActivity.verified_today} / {overview.dailyActivity.total_today} verified today
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
              <div className="text-xs text-slate-400">Active Creators</div>
              <div className="text-2xl font-semibold mt-1">
                {overview.cohort.active_members} / {overview.cohort.total_enrolled}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {overview.cohort.warning_members} warning · {overview.cohort.paused_members} paused
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
              <div className="text-xs text-slate-400">Active Pods</div>
              <div className="text-2xl font-semibold text-cyan-400 mt-1">
                {overview.cohort.active_pods} / {overview.cohort.total_pods}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">40 creators per Pod</div>
            </div>

            <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
              <div className="text-xs text-slate-400">Open Moderation Queue</div>
              <div className="text-2xl font-semibold text-amber-400 mt-1">
                {overview.cohort.open_reports + overview.cohort.open_appeals}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {overview.cohort.open_reports} reports · {overview.cohort.open_appeals} appeals
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-5">
            {/* Autonomous Engine Summary */}
            <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Autonomous Engine Status</h3>
                <button
                  onClick={() => setTab('automation')}
                  className="text-xs text-rose-400 hover:underline font-medium"
                >
                  Open Supervisor →
                </button>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Assignments, status rules, quarterly audit reminders, and consistency rankings execute automatically on schedule.
              </p>
              <div className="grid grid-cols-2 gap-2.5 text-xs pt-1">
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 studio-surface-muted">
                  <div className="text-[11px] text-slate-400">Mode</div>
                  <div className="font-medium text-emerald-400 mt-0.5">
                    {autoCtrl.pausedByAdmin ? 'Paused (Override)' : 'Autonomous'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 studio-surface-muted">
                  <div className="text-[11px] text-slate-400">Last Cycle Check</div>
                  <div className="font-medium text-slate-200 mt-0.5">
                    {autoCtrl.lastHeartbeatAt
                      ? new Date(autoCtrl.lastHeartbeatAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Active'}
                  </div>
                </div>
              </div>
            </div>

            {/* Live Activity Preview */}
            <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold">Recent System Activity</h3>
                <button
                  onClick={() => setTab('logs')}
                  className="text-xs text-rose-400 hover:underline font-medium"
                >
                  Full Live Log →
                </button>
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto text-xs">
                {(overview.recentActivityLogs || []).slice(0, 8).map((log: any) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2 studio-surface-muted"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-slate-200">{log.event_type}</span>
                      {log.display_name && (
                        <span className="text-slate-400"> · {log.display_name}</span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500 shrink-0">
                      {new Date(log.created_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: AUTOMATION ENGINE SUPERVISOR */}
      {tab === 'automation' && (
        <div className="space-y-6">
          <div className="p-5 sm:p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold">Autonomous Assignment & Accountability Supervisor</h2>
                <p className="text-xs text-slate-400 mt-1 max-w-2xl">
                  GEN V distributes daily peer assignments and enforces status rules automatically without manual initiation. Use supervisor controls below only when you need to adjust modules, pause execution temporarily, or trigger an immediate sync.
                </p>
              </div>

              {isFullAdmin && (
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateAutomationController({ pausedByAdmin: !autoCtrl.pausedByAdmin })
                  }
                  className={`px-4 py-2.5 rounded-xl text-xs font-medium inline-flex items-center gap-2 shrink-0 transition ${
                    autoCtrl.pausedByAdmin
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white keep-white'
                      : 'bg-amber-600 hover:bg-amber-500 text-white keep-white'
                  }`}
                >
                  {autoCtrl.pausedByAdmin ? (
                    <>
                      <PlayCircle className="w-4 h-4" /> Resume Autonomous Engine
                    </>
                  ) : (
                    <>
                      <PauseCircle className="w-4 h-4" /> Interrupt / Pause Engine
                    </>
                  )}
                </button>
              )}
            </div>

            {isFullAdmin && (
              <>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    {
                      key: 'dailyDistributionEnabled',
                      label: 'Daily Assignment Distribution',
                      desc: 'Auto-assigns 3 peer channels daily per timezone',
                    },
                    {
                      key: 'accountabilityEnforcementEnabled',
                      label: 'Accountability Status Rules',
                      desc: '24h Warning, 48h Pause, Day-4 Suspend',
                    },
                    {
                      key: 'leaderboardSyncEnabled',
                      label: 'Consistency Ranking Sync',
                      desc: 'Updates Pod and Community rankings',
                    },
                    {
                      key: 'quarterlyAuditAlertsEnabled',
                      label: 'Quarterly Audit Reminders',
                      desc: '90-day Pod Leader policy audit alerts',
                    },
                  ].map((mod) => {
                    const enabled = autoCtrl[mod.key] !== false;
                    return (
                      <div
                        key={mod.key}
                        className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-col justify-between gap-3 studio-surface-muted"
                      >
                        <div>
                          <div className="text-xs font-medium text-slate-100">{mod.label}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{mod.desc}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateAutomationController({ [mod.key]: !enabled })
                          }
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-medium border transition ${
                            enabled
                              ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-400'
                              : 'border-slate-700 bg-slate-900 text-slate-400'
                          }`}
                        >
                          {enabled ? 'Enabled (Auto)' : 'Paused'}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-2 border-t border-slate-800/80">
                  <input
                    type="text"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Optional supervisor note for audit log…"
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleRunSupervisorSync('DAILY_CYCLE')}
                    className="px-3.5 py-2 rounded-xl border border-slate-700 hover:border-slate-600 text-xs font-medium"
                  >
                    Sync Assignments Now
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRunSupervisorSync('ACCOUNTABILITY_48H')}
                    className="px-3.5 py-2 rounded-xl border border-slate-700 hover:border-slate-600 text-xs font-medium"
                  >
                    Run Status Check Now
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Manual Override Assignment */}
          <form
            onSubmit={handleManualAssignment}
            className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-wrap items-end gap-3 studio-surface"
          >
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Manual Override: Subscriber
              </label>
              <select
                required
                value={manualSubId}
                onChange={(e) => setManualSubId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              >
                <option value="">Select subscriber…</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Target Creator Channel
              </label>
              <select
                required
                value={manualTargetId}
                onChange={(e) => setManualTargetId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              >
                <option value="">Select target channel…</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.display_name} ({m.channel_name})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-medium"
            >
              Dispatch Manual Pair
            </button>
          </form>

          {/* Recent Assignments Ledger */}
          <div className="rounded-2xl border border-slate-800 bg-[#11131C] overflow-x-auto studio-surface">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="p-3 font-medium">Date</th>
                  <th className="p-3 font-medium">Slot</th>
                  <th className="p-3 font-medium">Subscriber → Target</th>
                  <th className="p-3 font-medium">Status</th>
                  <th className="p-3 font-medium">Verification</th>
                  <th className="p-3 text-right font-medium">Supervisor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {assignments.slice(0, 40).map((a) => (
                  <tr key={a.id}>
                    <td className="p-3 font-mono text-[11px]">{a.cycle_date}</td>
                    <td className="p-3">#{a.slot_number}</td>
                    <td className="p-3">
                      <span className="font-medium text-slate-200">{a.subscriber_name}</span> →{' '}
                      <span className="text-rose-400 font-medium">{a.target_channel_name || a.target_name}</span>
                    </td>
                    <td className="p-3">{a.status}</td>
                    <td className="p-3 text-slate-400">{a.verification_method || '—'}</td>
                    <td className="p-3 text-right">
                      {a.status !== 'VERIFIED' && (
                        <button
                          onClick={() => handleForceVerify(a.id)}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white keep-white text-[11px] font-medium"
                        >
                          Override Verify
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: LIVE SYSTEM ACTIVITY LOG (§5B — Automatic, Timestamped, Traceable) */}
      {tab === 'logs' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-wrap items-center justify-between gap-3 studio-surface">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadTabData()}
                  placeholder="Filter by event, actor, or metadata…"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
              </div>

              <select
                value={logEventFilter}
                onChange={(e) => setLogEventFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              >
                <option value="ALL">All Automated Events</option>
                <option value="AUTOMATION_DAILY_CYCLE">AUTOMATION_DAILY_CYCLE</option>
                <option value="AUTOMATION_STATUS_CHECK">AUTOMATION_STATUS_CHECK</option>
                <option value="ASSIGNMENT_VERIFIED">ASSIGNMENT_VERIFIED</option>
                <option value="USER_REGISTERED">USER_REGISTERED</option>
                <option value="USER_LOGIN">USER_LOGIN</option>
                <option value="ONBOARDING_COMPLETED">ONBOARDING_COMPLETED</option>
                <option value="QUARTERLY_POD_AUDIT_COMPLETED">QUARTERLY_POD_AUDIT_COMPLETED</option>
                <option value="ADMIN_ACTION">ADMIN_ACTION</option>
              </select>
            </div>

            <button
              onClick={loadTabData}
              className="px-3.5 py-2 rounded-xl border border-slate-800 hover:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh Live Stream
            </button>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#11131C] overflow-x-auto studio-surface">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="p-3.5 font-medium">Timestamp</th>
                  <th className="p-3.5 font-medium">Event Type</th>
                  <th className="p-3.5 font-medium">Actor</th>
                  <th className="p-3.5 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {activityLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="p-3.5 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                      {new Date(log.created_at).toISOString().replace('T', ' ').slice(0, 19)} UTC
                    </td>
                    <td className="p-3.5">
                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 font-mono text-[11px] text-emerald-400">
                        {log.event_type}
                      </span>
                    </td>
                    <td className="p-3.5 text-slate-200">
                      {log.display_name || 'System Engine'}
                    </td>
                    <td className="p-3.5 text-slate-400 font-mono text-[11px] max-w-md truncate">
                      {JSON.stringify(log.metadata || {})}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: MEMBERS */}
      {tab === 'members' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-wrap items-center gap-3 studio-surface">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadTabData()}
                placeholder="Search name, email, or channel…"
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
            </div>

            <select
              value={memberStatusFilter}
              onChange={(e) => setMemberStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="WARNING">WARNING</option>
              <option value="PAUSED">PAUSED</option>
              <option value="SUSPENDED">SUSPENDED</option>
              <option value="EVICTED">EVICTED</option>
            </select>

            <button
              onClick={loadTabData}
              className="px-4 py-2 rounded-xl bg-slate-800 text-white keep-white text-xs font-medium"
            >
              Search
            </button>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#11131C] overflow-x-auto studio-surface">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="p-3.5 font-medium">Creator</th>
                  <th className="p-3.5 font-medium">Pod</th>
                  <th className="p-3.5 font-medium">Status & Roles</th>
                  <th className="p-3.5 font-medium">Channel</th>
                  <th className="p-3.5 text-right font-medium">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {members.map((m) => {
                  const isFounderTarget = Array.isArray(m.roles) && m.roles.includes('founder');
                  return (
                    <tr key={m.user_id}>
                      <td className="p-3.5">
                        <div className="font-medium text-slate-100 flex items-center gap-1.5">
                          <span>{m.display_name}</span>
                          {m.is_demo && <DemoBadge />}
                        </div>
                        <div className="text-[11px] text-slate-400">{m.email}</div>
                      </td>

                      <td className="p-3.5">
                        <select
                          defaultValue={m.pod_id || ''}
                          disabled={isFounderTarget}
                          onChange={(e) => handleMovePod(m.user_id, e.target.value, false)}
                          className="px-2 py-1 rounded bg-slate-950 border border-slate-800 text-[11px] max-w-[165px]"
                        >
                          <option value="">Unassigned</option>
                          {pods.map((p) => (
                            <option key={p.id} value={p.id}>
                              #{String(p.pod_number).padStart(2, '0')} {p.name}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="p-3.5">
                        <StatusBadge status={m.member_status} />
                        <div className="text-[10px] text-slate-400 mt-1">
                          {(m.roles || []).join(', ')}
                        </div>
                      </td>

                      <td className="p-3.5">
                        <RankBadge rank={m.current_rank} />
                        <div className="text-[11px] text-slate-400 mt-1">
                          {(m.subscribers_count || 0).toLocaleString()} subs
                        </div>
                      </td>

                      <td className="p-3.5 text-right space-x-1.5 whitespace-nowrap">
                        {isFounderTarget ? (
                          <span className="text-[11px] text-slate-500">Founder Protected</span>
                        ) : (
                          <>
                            {m.member_status !== 'ACTIVE' ? (
                              <button
                                onClick={() => handleSetStatus(m.user_id, 'ACTIVE')}
                                className="px-2.5 py-1 rounded bg-emerald-600 text-white keep-white font-medium text-[11px]"
                              >
                                Activate
                              </button>
                            ) : (
                              <button
                                onClick={() => handleSetStatus(m.user_id, 'PAUSED')}
                                className="px-2.5 py-1 rounded bg-amber-600 text-white keep-white font-medium text-[11px]"
                              >
                                Pause
                              </button>
                            )}

                            {isFullAdmin && (
                              <button
                                onClick={() => handleTogglePodLeaderRole(m)}
                                className="px-2.5 py-1 rounded border border-slate-700 hover:border-slate-500 text-[11px] font-medium"
                              >
                                {m.roles?.includes('pod_leader') ? 'Remove Leader' : 'Make Leader'}
                              </button>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: 30 PODS */}
      {tab === 'pods' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {pods.map((p) => (
            <div
              key={p.id}
              className="p-4 rounded-2xl border border-slate-800 bg-[#11131C] space-y-2 studio-surface"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-cyan-400">
                  Pod #{String(p.pod_number).padStart(2, '0')}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                    p.is_active
                      ? 'bg-emerald-500/12 text-emerald-400'
                      : 'bg-slate-700/40 text-slate-400'
                  }`}
                >
                  {p.is_active ? 'ACTIVE' : 'STANDBY'}
                </span>
              </div>
              <h3 className="font-semibold text-sm">{p.name}</h3>
              <p className="text-[11px] text-slate-400 line-clamp-2">{p.description}</p>
              <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-300">
                <span>Leader: {p.leader_name || 'Unassigned'}</span>
                <span className="font-medium">
                  {p.member_count} / {p.capacity}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 6: MODERATION */}
      {tab === 'moderation' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface">
            <h3 className="font-semibold text-sm flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-400" /> Member Reports (72h SLA)
            </h3>
            {(reportsData.reports || []).map((r: any) => (
              <div
                key={r.id}
                className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2 text-xs studio-surface-muted"
              >
                <div className="flex items-center justify-between">
                  <span className="px-2 py-0.5 rounded bg-rose-500/12 text-rose-400 font-medium">
                    {r.category} · {r.status}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Due: {new Date(r.sla_due_at).toLocaleDateString()}
                  </span>
                </div>
                <div>
                  Target: <strong>{r.target_name}</strong> ({r.target_status})
                </div>
                <p className="text-slate-300">{r.description}</p>
                {r.status !== 'RESOLVED' && r.status !== 'DISMISSED' && (
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={() => handleResolveReport(r.id, 'RESOLVED')}
                      className="px-3 py-1 rounded-lg bg-emerald-600 text-white keep-white font-medium"
                    >
                      Resolve
                    </button>
                    <button
                      onClick={() => handleResolveReport(r.id, 'DISMISSED')}
                      className="px-3 py-1 rounded-lg border border-slate-700 font-medium"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface">
            <h3 className="font-semibold text-sm flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400" /> Status Appeals
            </h3>
            {(reportsData.appeals || []).map((ap: any) => (
              <div
                key={ap.id}
                className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2 text-xs studio-surface-muted"
              >
                <div className="flex items-center justify-between">
                  <strong>{ap.appellant_name}</strong>
                  <span className="px-2 py-0.5 rounded bg-amber-500/12 text-amber-400 font-medium">
                    {ap.status}
                  </span>
                </div>
                <p className="text-slate-300">{ap.appeal_reason}</p>
                {ap.status === 'OPEN' && (
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={() => handleDecideAppeal(ap.id, 'APPROVED')}
                      className="px-3 py-1 rounded-lg bg-emerald-600 text-white keep-white font-medium"
                    >
                      Approve & Restore Active
                    </button>
                    <button
                      onClick={() => handleDecideAppeal(ap.id, 'DENIED')}
                      className="px-3 py-1 rounded-lg bg-rose-600 text-white keep-white font-medium"
                    >
                      Decline
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 7: NICHES */}
      {tab === 'niches' && isFullAdmin && (
        <div className="space-y-6">
          <div className="grid md:grid-cols-2 gap-4">
            <form
              onSubmit={handleCreateNiche}
              className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface"
            >
              <h3 className="font-semibold text-sm flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-rose-400" /> Add Primary Niche
              </h3>
              <input
                type="text"
                required
                value={newNicheName}
                onChange={(e) => setNewNicheName(e.target.value)}
                placeholder="e.g. Drone Cinematography"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
              <input
                type="text"
                value={newNicheGroup}
                onChange={(e) => setNewNicheGroup(e.target.value)}
                placeholder="Category Group"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-rose-600 text-white keep-white text-xs font-medium"
              >
                Create Niche
              </button>
            </form>

            <form
              onSubmit={handleCreateSubNiche}
              className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface"
            >
              <h3 className="font-semibold text-sm flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-emerald-400" /> Add Sub-Niche
              </h3>
              <select
                value={subNicheParent}
                onChange={(e) => setSubNicheParent(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              >
                {niches.map((n) => (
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
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white keep-white text-xs font-medium"
              >
                Add Sub-Niche
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 8: MESSAGING */}
      {tab === 'broadcast' && isFullAdmin && (
        <form
          onSubmit={handleSendBroadcast}
          className="max-w-2xl p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface"
        >
          <h3 className="font-semibold text-base">Community Broadcast</h3>
          <select
            value={bScope}
            onChange={(e) => setBScope(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
          >
            <option value="ALL_CREATORS">All Active Creators</option>
            <option value="POD_LEADERS">All Pod Leaders</option>
          </select>
          <input
            type="text"
            required
            value={bSubject}
            onChange={(e) => setBSubject(e.target.value)}
            placeholder="Subject"
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
          />
          <textarea
            rows={4}
            required
            value={bBody}
            onChange={(e) => setBBody(e.target.value)}
            placeholder="Write your announcement…"
            className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs"
          />
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-medium"
          >
            Send Broadcast
          </button>
        </form>
      )}

      {/* TAB 9: SETTINGS */}
      {tab === 'settings' && isFullAdmin && settingsData && (
        <form
          onSubmit={handleSaveSettings}
          className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-5 studio-surface"
        >
          <div>
            <h3 className="font-semibold text-base">Platform Thresholds & YouTube API</h3>
            <p className="text-xs text-slate-400 mt-1">
              Configure operational rules, ₦1,000 monthly subscription fee, and YouTube Data API integration.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Object.entries(editableSettings).map(([key, val]) => (
              <div
                key={key}
                className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 studio-surface-muted"
              >
                <label className="block text-[11px] font-mono text-slate-400 mb-1">{key}</label>
                <input
                  type="number"
                  value={val}
                  onChange={(e) =>
                    setEditableSettings({ ...editableSettings, [key]: Number(e.target.value) })
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm font-semibold"
                />
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-slate-800">
            <label className="block text-xs font-medium text-slate-300 mb-1">
              YouTube Data API v3 Key (Optional Runtime Update)
            </label>
            <input
              type="password"
              value={ytApiKeyInput}
              onChange={(e) => setYtApiKeyInput(e.target.value)}
              placeholder="Paste YOUTUBE_API_KEY…"
              className="w-full max-w-md px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            />
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-medium"
          >
            Save Settings
          </button>
        </form>
      )}
    </div>
  );
}
