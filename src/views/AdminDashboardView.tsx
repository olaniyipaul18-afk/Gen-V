import React, { useEffect, useState } from 'react';
import {
  Activity,
  Users,
  Layers,
  ShieldAlert,
  Settings,
  Play,
  Megaphone,
  Tag,
  CheckCircle2,
  Database,
  Plus,
} from 'lucide-react';
import { DemoBadge, RankBadge, StatusPill } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';

export function AdminDashboardView({
  user,
  niches,
  onReloadPublicMeta,
}: {
  user: any;
  niches: any[];
  onReloadPublicMeta: () => Promise<void>;
}) {
  const isFullAdmin = user?.roles?.includes('community_admin');
  const [tab, setTab] = useState<
    'overview' | 'members' | 'pods' | 'assignments' | 'reports' | 'niches' | 'broadcast' | 'settings'
  >('overview');

  const [overview, setOverview] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [pods, setPods] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [moderation, setModeration] = useState<any>({ reports: [], appeals: [] });
  const [settingsData, setSettingsData] = useState<any>(null);

  const [memberSearch, setMemberSearch] = useState('');
  const [memberStatusFilter, setMemberStatusFilter] = useState('ALL');
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Manual assignment state
  const [manualSubId, setManualSubId] = useState('');
  const [manualTargetId, setManualTargetId] = useState('');

  // Custom Niche editor state
  const [newNicheName, setNewNicheName] = useState('');
  const [newNicheGroup, setNewNicheGroup] = useState('Tech & Science');
  const [selectedParentNiche, setSelectedParentNiche] = useState<number>(niches?.[0]?.id || 1);
  const [newSubNicheName, setNewSubNicheName] = useState('');

  // Broadcast & Event forms
  const [bcScope, setBcScope] = useState('ALL_CREATORS');
  const [bcType, setBcType] = useState('BROADCAST');
  const [bcUserId, setBcUserId] = useState('');
  const [bcPodId, setBcPodId] = useState('');
  const [bcSubject, setBcSubject] = useState('');
  const [bcBody, setBcBody] = useState('');

  const [evTitle, setEvTitle] = useState('');
  const [evType, setEvType] = useState('WORKSHOP');
  const [evLoc, setEvLoc] = useState('');
  const [evCity, setEvCity] = useState('Lagos / Virtual');
  const [evDesc, setEvDesc] = useState('');

  // Settings form
  const [editableThresholds, setEditableThresholds] = useState<Record<string, number>>({});
  const [runtimeYtKey, setRuntimeYtKey] = useState('');

  useEffect(() => {
    loadTab(tab);
  }, [tab]);

  async function loadTab(activeTab: string) {
    try {
      if (activeTab === 'overview') {
        const res = await apiFetch('/admin/overview');
        setOverview(res);
      } else if (activeTab === 'members') {
        await loadMembers();
        const pRes = await apiFetch('/admin/pods');
        setPods(pRes.pods || []);
      } else if (activeTab === 'pods') {
        const res = await apiFetch('/admin/pods');
        setPods(res.pods || []);
      } else if (activeTab === 'assignments') {
        const [aRes, mRes] = await Promise.all([
          apiFetch('/admin/assignments'),
          apiFetch('/admin/members'),
        ]);
        setAssignments(aRes.assignments || []);
        setMembers(mRes.members || []);
      } else if (activeTab === 'reports') {
        const res = await apiFetch('/admin/reports');
        setModeration(res);
      } else if (activeTab === 'broadcast') {
        const [mRes, pRes] = await Promise.all([
          apiFetch('/admin/members'),
          apiFetch('/admin/pods'),
        ]);
        setMembers(mRes.members || []);
        setPods(pRes.pods || []);
      } else if (activeTab === 'settings' && isFullAdmin) {
        const res = await apiFetch('/admin/settings');
        setSettingsData(res);
        const map: Record<string, number> = {};
        for (const s of res.settings || []) {
          if (s.value_json?.value !== undefined) {
            map[s.key] = Number(s.value_json.value);
          }
        }
        setEditableThresholds(map);
      }
    } catch (err: any) {
      setToast({ kind: 'err', text: err.message });
    }
  }

  async function loadMembers() {
    const params = new URLSearchParams({
      search: memberSearch,
      status: memberStatusFilter,
    });
    const res = await apiFetch(`/admin/members?${params.toString()}`);
    setMembers(res.members || []);
  }

  async function handleRunAutomation(job: 'DAILY_CYCLE' | 'ACCOUNTABILITY_48H' | 'WEEKLY_LEADERBOARDS') {
    try {
      const res = await apiFetch('/admin/automation/run', {
        method: 'POST',
        body: JSON.stringify({ job }),
      });
      setToast({ kind: 'ok', text: res.message });
      await loadTab('overview');
    } catch (err: any) {
      setToast({ kind: 'err', text: err.message });
    }
  }

  async function handleSetStatus(userId: string, newStatus: string) {
    try {
      const res = await apiFetch(`/admin/members/${userId}/status`, {
        method: 'POST',
        body: JSON.stringify({
          newStatus,
          reason: `Status set to ${newStatus} via Admin Command Center`,
        }),
      });
      setToast({ kind: 'ok', text: res.message });
      await loadMembers();
    } catch (err: any) {
      setToast({ kind: 'err', text: err.message });
    }
  }

  async function handleMovePod(userId: string, podId: string) {
    if (!podId) return;
    try {
      const res = await apiFetch(`/admin/members/${userId}/pod`, {
        method: 'POST',
        body: JSON.stringify({ podId }),
      });
      setToast({ kind: 'ok', text: res.message });
      await loadMembers();
    } catch (err: any) {
      setToast({ kind: 'err', text: err.message });
    }
  }

  async function handlePromotePodLeader(userId: string, currentRoles: string[]) {
    try {
      const hasPl = currentRoles.includes('pod_leader');
      const nextRoles = hasPl
        ? currentRoles.filter((r) => r !== 'pod_leader')
        : [...new Set([...currentRoles, 'creator', 'pod_leader'])];
      const res = await apiFetch(`/admin/members/${userId}/roles`, {
        method: 'POST',
        body: JSON.stringify({ roles: nextRoles }),
      });
      setToast({ kind: 'ok', text: res.message });
      await loadMembers();
    } catch (err: any) {
      setToast({ kind: 'err', text: err.message });
    }
  }

  async function handleAdjustLedger(userId: string, delta: number) {
    try {
      const res = await apiFetch(`/admin/members/${userId}/ledger`, {
        method: 'POST',
        body: JSON.stringify({ delta, reason: 'Admin reciprocity credit adjustment' }),
      });
      setToast({ kind: 'ok', text: res.message });
      await loadMembers();
    } catch (err: any) {
      setToast({ kind: 'err', text: err.message });
    }
  }

  async function handleTogglePodActive(podId: string, currentlyActive: boolean) {
    const res = await apiFetch(`/admin/pods/${podId}`, {
      method: 'PUT',
      body: JSON.stringify({ isActive: !currentlyActive }),
    });
    setToast({ kind: 'ok', text: res.message });
    await loadTab('pods');
  }

  async function handleCreateManualAssignment(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch('/admin/assignments/manual', {
        method: 'POST',
        body: JSON.stringify({ subscriberUserId: manualSubId, targetUserId: manualTargetId }),
      });
      setToast({ kind: 'ok', text: res.message });
      await loadTab('assignments');
    } catch (err: any) {
      setToast({ kind: 'err', text: err.message });
    }
  }

  async function handleForceVerifyAssignment(id: string) {
    const res = await apiFetch(`/admin/assignments/${id}/verify`, { method: 'POST' });
    setToast({ kind: 'ok', text: res.message });
    await loadTab('assignments');
  }

  async function handleCancelAssignment(id: string) {
    const res = await apiFetch(`/admin/assignments/${id}/cancel`, { method: 'POST' });
    setToast({ kind: 'ok', text: res.message });
    await loadTab('assignments');
  }

  async function handleResolveReport(id: string, status: string) {
    const res = await apiFetch(`/admin/reports/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({
        status,
        resolutionNote: `Reviewed & marked ${status} by Moderator within 72h SLA.`,
      }),
    });
    setToast({ kind: 'ok', text: res.message });
    await loadTab('reports');
  }

  async function handleDecideAppeal(id: string, decision: 'APPROVED' | 'DENIED') {
    const res = await apiFetch(`/admin/appeals/${id}/decide`, {
      method: 'POST',
      body: JSON.stringify({
        decision,
        decisionNote:
          decision === 'APPROVED'
            ? 'Appeal granted; member restored to ACTIVE rotation.'
            : 'Appeal denied; complete outbound recovery tasks first.',
      }),
    });
    setToast({ kind: 'ok', text: res.message });
    await loadTab('reports');
  }

  async function handleAddNiche(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch('/admin/niches', {
        method: 'POST',
        body: JSON.stringify({ name: newNicheName, categoryGroup: newNicheGroup }),
      });
      setToast({ kind: 'ok', text: res.message });
      setNewNicheName('');
      await onReloadPublicMeta();
    } catch (err: any) {
      setToast({ kind: 'err', text: err.message });
    }
  }

  async function handleAddSubNiche(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch(`/admin/niches/${selectedParentNiche}/sub-niches`, {
        method: 'POST',
        body: JSON.stringify({ name: newSubNicheName }),
      });
      setToast({ kind: 'ok', text: res.message });
      setNewSubNicheName('');
      await onReloadPublicMeta();
    } catch (err: any) {
      setToast({ kind: 'err', text: err.message });
    }
  }

  async function handleSendBroadcast(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch('/admin/broadcast', {
        method: 'POST',
        body: JSON.stringify({
          recipientScope: bcScope,
          messageType: bcType,
          recipientUserId: bcScope === 'INDIVIDUAL' ? bcUserId : null,
          recipientPodId: bcScope === 'POD' ? bcPodId : null,
          subject: bcSubject,
          body: bcBody,
        }),
      });
      setToast({ kind: 'ok', text: res.message });
      setBcSubject('');
      setBcBody('');
    } catch (err: any) {
      setToast({ kind: 'err', text: err.message });
    }
  }

  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch('/admin/events', {
        method: 'POST',
        body: JSON.stringify({
          title: evTitle,
          eventType: evType,
          locationOrLink: evLoc,
          city: evCity,
          description: evDesc,
        }),
      });
      setToast({ kind: 'ok', text: res.message });
      setEvTitle('');
      setEvLoc('');
      setEvDesc('');
    } catch (err: any) {
      setToast({ kind: 'err', text: err.message });
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          updates: editableThresholds,
          runtimeYoutubeApiKey: runtimeYtKey || undefined,
        }),
      });
      setToast({ kind: 'ok', text: res.message });
      setRuntimeYtKey('');
      await loadTab('settings');
    } catch (err: any) {
      setToast({ kind: 'err', text: err.message });
    }
  }

  const navTabs = [
    { id: 'overview', label: 'Command Overview', icon: Activity },
    { id: 'members', label: 'Members & Freeze', icon: Users },
    { id: 'pods', label: '30-Pod System', icon: Layers },
    { id: 'assignments', label: 'Assignments', icon: CheckCircle2 },
    { id: 'reports', label: 'Reports & Appeals', icon: ShieldAlert },
    ...(isFullAdmin ? [{ id: 'niches', label: 'Niches Editor', icon: Tag }] : []),
    { id: 'broadcast', label: 'Messages & Events', icon: Megaphone },
    ...(isFullAdmin ? [{ id: 'settings', label: 'Settings & API', icon: Settings }] : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs font-bold uppercase tracking-wider text-rose-400 mb-1">
          {isFullAdmin ? 'Role 4 · Community Admin Control Plane' : 'Role 3 · Admin Moderator Console'}
        </div>
        <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
          GEN V Platform Administration
        </h1>
        <p className="text-xs sm:text-sm text-slate-400 mt-1">
          Monitor daily cohort completion, manage 30 Pods & creator statuses, run automation jobs, resolve 72h SLA reports, and configure rules.
        </p>
      </div>

      {/* Admin Sub-Nav */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-[#11131C] border border-slate-800 studio-surface">
        {navTabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as any)}
            className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
              tab === t.id ? 'bg-rose-600 text-white keep-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <t.icon className="w-3.5 h-3.5" /> {t.label}
          </button>
        ))}
      </div>

      {toast && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex justify-between ${
            toast.kind === 'ok'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
          }`}
        >
          <span>{toast.text}</span>
          <button onClick={() => setToast(null)}>✕</button>
        </div>
      )}

      {/* TAB 1: COMMAND OVERVIEW & SYSTEM HEALTH */}
      {tab === 'overview' && overview && (
        <div className="space-y-5">
          {/* 4 Executive Metric Cards */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
              <div className="text-xs text-slate-400">Today’s Completion Rate</div>
              <div className="text-3xl font-black text-emerald-400 mt-1">
                {overview.dailyActivity.completionRate}%
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {overview.dailyActivity.verified_today} verified · {overview.dailyActivity.pending_proof_today} pending proof / {overview.dailyActivity.total_today} total
              </div>
            </div>

            <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
              <div className="text-xs text-slate-400">Enrolled Creators (Tribe)</div>
              <div className="text-3xl font-black mt-1">
                {overview.cohort.total_enrolled}{' '}
                <span className="text-sm font-semibold text-slate-500">/ 1,200 cap</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {overview.cohort.active_members} active · {overview.cohort.warning_members} warning · {overview.cohort.paused_members} paused
              </div>
            </div>

            <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
              <div className="text-xs text-slate-400">Collective YouTube Subscribers</div>
              <div className="text-3xl font-black text-rose-400 mt-1">
                {Number(overview.cohort.total_subscribers || 0).toLocaleString()}
              </div>
              <div className="text-[11px] text-emerald-400 mt-1">
                +{Number(overview.cohort.subscribers_gained_cohort || 0).toLocaleString()} gained inside GEN V
              </div>
            </div>

            <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
              <div className="text-xs text-slate-400">Community Governance Queue</div>
              <div className="text-3xl font-black text-amber-400 mt-1">
                {overview.cohort.open_reports + overview.cohort.open_appeals}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {overview.cohort.open_reports} open report(s) · {overview.cohort.open_appeals} appeal(s) · {overview.cohort.active_pods}/{overview.cohort.total_pods} pods active
              </div>
            </div>
          </div>

          {/* Automation Engine Runner (MVP.pdf §18) + System Health (MVP.pdf §15 & §22) */}
          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 rounded-2xl border border-slate-800 bg-[#11131C] p-6 space-y-4 studio-surface">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Play className="w-4 h-4 text-rose-400" /> Automation Engine Controls (Scheduled & Manual)
              </h3>
              <p className="text-xs text-slate-400">
                Execute GEN V’s scheduled background workflows immediately to generate missing daily slots, apply 24h/48h/Day-4 accountability rules, or recalculate rankings.
              </p>
              <div className="space-y-2.5">
                <button
                  onClick={() => handleRunAutomation('DAILY_CYCLE')}
                  className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 hover:border-rose-500/60 flex items-center justify-between text-xs font-bold transition studio-surface-muted"
                >
                  <span>Daily Job: Generate 3-a-Day Assignments Cycle</span>
                  <span className="px-2.5 py-1 rounded bg-rose-600 text-white keep-white">Run Now</span>
                </button>
                <button
                  onClick={() => handleRunAutomation('ACCOUNTABILITY_48H')}
                  className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 hover:border-amber-500/60 flex items-center justify-between text-xs font-bold transition studio-surface-muted"
                >
                  <span>48h Job: Check Deadlines & Apply Warning/Pause Rules</span>
                  <span className="px-2.5 py-1 rounded bg-amber-600 text-white keep-white">Run Now</span>
                </button>
                <button
                  onClick={() => handleRunAutomation('WEEKLY_LEADERBOARDS')}
                  className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 hover:border-emerald-500/60 flex items-center justify-between text-xs font-bold transition studio-surface-muted"
                >
                  <span>Weekly Job: Recalculate Consistency Leaderboards</span>
                  <span className="px-2.5 py-1 rounded bg-emerald-600 text-white keep-white">Run Now</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-2xl border border-slate-800 bg-[#11131C] p-6 space-y-3 studio-surface">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Database className="w-4 h-4 text-emerald-400" /> System Health & Security Telemetry
              </h3>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-slate-800/70">
                  <span className="text-slate-400">Database Engine</span>
                  <span className="font-semibold text-emerald-400">{overview.systemHealth.databaseEngine}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-800/70">
                  <span className="text-slate-400">Row Level Security (RLS)</span>
                  <span className="font-semibold text-emerald-400">Active (Scoped Transactions)</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-800/70">
                  <span className="text-slate-400">Phone & OAuth Encryption</span>
                  <span className="font-semibold text-emerald-400">{overview.systemHealth.encryptionAtRest}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-800/70">
                  <span className="text-slate-400">YouTube Data API v3</span>
                  <span className="font-semibold text-amber-400">
                    {overview.systemHealth.youtubeDataApiConfigured
                      ? 'Live API Connected'
                      : 'Safe Manual / Proof Fallback Mode'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-slate-400">Automation Scheduler</span>
                  <span className="font-semibold text-emerald-400">{overview.systemHealth.automationStatus}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Recent Activity Logs */}
          <div className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 studio-surface">
            <h3 className="font-bold text-base mb-3">Live System Activity Log (MVP §19)</h3>
            <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
              {(overview.recentActivityLogs || []).map((log: any) => (
                <div
                  key={log.id}
                  className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2 studio-surface-muted"
                >
                  <div>
                    <span className="font-mono font-bold text-cyan-400 mr-2">{log.event_type}</span>
                    <span className="text-slate-300">{log.display_name || 'System'}</span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    {new Date(log.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MEMBERS MANAGEMENT */}
      {tab === 'members' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-wrap gap-3 studio-surface">
            <input
              type="text"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadMembers()}
              placeholder="Search creator, email, or channel…"
              className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            />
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
              onClick={loadMembers}
              className="px-4 py-2 rounded-xl bg-rose-600 text-white keep-white text-xs font-bold"
            >
              Filter
            </button>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#11131C] p-4 overflow-x-auto studio-surface">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-slate-800">
                  <th className="py-2 pr-3">Creator</th>
                  <th className="py-2 pr-3">Status & Roles</th>
                  <th className="py-2 pr-3">Pod</th>
                  <th className="py-2 pr-3">Subs / Balance</th>
                  <th className="py-2 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {members.map((m) => (
                  <tr key={m.user_id}>
                    <td className="py-3 pr-3">
                      <div className="font-bold flex items-center gap-1.5">
                        <span>{m.display_name}</span>
                        <RankBadge rank={m.current_rank} />
                        {m.is_demo && <DemoBadge />}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {m.email} · {m.phone}
                      </div>
                    </td>
                    <td className="py-3 pr-3 space-y-1">
                      <StatusPill status={m.member_status} />
                      <div className="text-[10px] text-slate-400 font-mono">
                        {(m.roles || []).join(', ')}
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      <select
                        value={m.pod_id || ''}
                        onChange={(e) => handleMovePod(m.user_id, e.target.value)}
                        className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px]"
                      >
                        <option value="">Unassigned</option>
                        {pods.slice(0, 10).map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-bold">{Number(m.subscribers_count || 0).toLocaleString()} subs</div>
                      <div className="text-[11px] font-mono text-emerald-400">
                        Balance: {m.reciprocity_balance}
                      </div>
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1">
                        {m.member_status !== 'ACTIVE' ? (
                          <button
                            onClick={() => handleSetStatus(m.user_id, 'ACTIVE')}
                            className="px-2.5 py-1 rounded bg-emerald-600 text-white keep-white text-[11px] font-bold"
                          >
                            Unfreeze
                          </button>
                        ) : (
                          <button
                            onClick={() => handleSetStatus(m.user_id, 'PAUSED')}
                            className="px-2.5 py-1 rounded bg-amber-600 text-white keep-white text-[11px] font-bold"
                          >
                            Freeze
                          </button>
                        )}
                        <button
                          onClick={() => handleSetStatus(m.user_id, 'SUSPENDED')}
                          className="px-2.5 py-1 rounded border border-rose-500/40 text-rose-400 text-[11px] font-bold"
                        >
                          Suspend
                        </button>
                        {isFullAdmin && (
                          <>
                            <button
                              onClick={() => handlePromotePodLeader(m.user_id, m.roles || [])}
                              className="px-2.5 py-1 rounded border border-cyan-500/40 text-cyan-300 text-[11px] font-bold"
                            >
                              {m.roles?.includes('pod_leader') ? '-Leader' : '+Leader'}
                            </button>
                            <button
                              onClick={() => handleAdjustLedger(m.user_id, 3)}
                              className="px-2 py-1 rounded border border-emerald-500/40 text-emerald-300 text-[11px] font-bold"
                            >
                              +3 Cr
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: 30-POD ARCHITECTURE */}
      {tab === 'pods' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl border border-slate-800 bg-[#11131C] text-xs text-slate-300 studio-surface">
            <strong>Tribe Architecture:</strong> 30 Pods × 40 Members = 1,200 Enrolled Capacity (25 Core Target Pods = 1,000 Creators + 200 Consistency Buffer).
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {pods.map((p) => (
              <div
                key={p.id}
                className={`p-5 rounded-2xl border flex flex-col justify-between studio-surface ${
                  p.is_active ? 'border-slate-800 bg-[#11131C]' : 'border-slate-800/50 bg-[#11131C]/60 opacity-75'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-mono font-bold text-cyan-400">
                      POD #{String(p.pod_number).padStart(2, '0')}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        p.is_active
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {p.is_active ? 'ACTIVE' : 'STAGED WAVE'}
                    </span>
                  </div>
                  <h3 className="font-bold text-sm">{p.name}</h3>
                  <div className="text-xs text-slate-400 mt-1">
                    Leader: <strong>{p.leader_name || 'Open Slot'}</strong>
                  </div>
                  <div className="text-xs text-slate-300 mt-1">
                    Members: <strong>{p.member_count} / {p.capacity}</strong>
                    {p.flagged_count > 0 && (
                      <span className="ml-2 text-rose-400 font-bold">({p.flagged_count} flagged)</span>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-800 flex justify-between items-center">
                  <a
                    href={p.whatsapp_link}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-emerald-400 hover:underline"
                  >
                    WhatsApp Link ↗
                  </a>
                  <button
                    onClick={() => handleTogglePodActive(p.id, p.is_active)}
                    className="px-2.5 py-1 rounded-lg border border-slate-700 text-[11px] font-bold"
                  >
                    {p.is_active ? 'Pause Wave' : 'Activate Pod'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: ASSIGNMENTS MANAGEMENT */}
      {tab === 'assignments' && (
        <div className="space-y-5">
          <form
            onSubmit={handleCreateManualAssignment}
            className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] grid sm:grid-cols-3 gap-3 items-end studio-surface"
          >
            <div>
              <label className="block text-xs font-semibold mb-1">Outbound Subscriber</label>
              <select
                required
                value={manualSubId}
                onChange={(e) => setManualSubId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              >
                <option value="">Select creator…</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Target Creator Channel</label>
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
              className="py-2 px-4 rounded-xl bg-rose-600 text-white keep-white text-xs font-bold"
            >
              + Create Manual Assignment
            </button>
          </form>

          <div className="rounded-2xl border border-slate-800 bg-[#11131C] p-4 overflow-x-auto studio-surface">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-slate-800">
                  <th className="py-2 pr-3">Cycle Date</th>
                  <th className="py-2 pr-3">Subscriber → Target</th>
                  <th className="py-2 pr-3">Match Rule</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Admin Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {assignments.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 pr-3 font-mono">{a.cycle_date}</td>
                    <td className="py-2.5 pr-3">
                      <strong>{a.subscriber_name}</strong> → <span className="text-rose-400">{a.target_channel_name}</span>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-400">{a.match_reason}</td>
                    <td className="py-2.5 pr-3 font-bold">{a.status}</td>
                    <td className="py-2.5 text-right space-x-1.5">
                      {a.status !== 'VERIFIED' && a.status !== 'CANCELLED' && (
                        <>
                          <button
                            onClick={() => handleForceVerifyAssignment(a.id)}
                            className="px-2.5 py-1 rounded bg-emerald-600 text-white keep-white text-[11px] font-bold"
                          >
                            Verify
                          </button>
                          <button
                            onClick={() => handleCancelAssignment(a.id)}
                            className="px-2.5 py-1 rounded border border-slate-700 text-slate-300 text-[11px]"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: REPORTS & APPEALS (72h SLA) */}
      {tab === 'reports' && (
        <div className="grid lg:grid-cols-2 gap-5">
          {/* Confidential Reports */}
          <div className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 space-y-3 studio-surface">
            <h3 className="font-bold text-base">Member Reports (Confidential · 72h SLA)</h3>
            {(moderation.reports || []).map((r: any) => (
              <div
                key={r.id}
                className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2 text-xs studio-surface-muted"
              >
                <div className="flex justify-between items-center">
                  <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold">
                    {r.category} · {r.status}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    SLA Due: {new Date(r.sla_due_at).toLocaleDateString()}
                  </span>
                </div>
                <div>
                  Target: <strong>{r.target_name}</strong> · Reporter (Admin-only):{' '}
                  <span className="text-cyan-400">{r.reporter_name}</span>
                </div>
                <p className="text-slate-300">{r.description}</p>
                {r.status !== 'RESOLVED' && r.status !== 'DISMISSED' && (
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={() => handleResolveReport(r.id, 'UNDER_REVIEW')}
                      className="px-3 py-1 rounded bg-amber-600 text-white keep-white font-bold"
                    >
                      Mark Under Review
                    </button>
                    <button
                      onClick={() => handleResolveReport(r.id, 'RESOLVED')}
                      className="px-3 py-1 rounded bg-emerald-600 text-white keep-white font-bold"
                    >
                      Resolve
                    </button>
                    <button
                      onClick={() => handleResolveReport(r.id, 'DISMISSED')}
                      className="px-3 py-1 rounded border border-slate-700"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Status Appeals */}
          <div className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 space-y-3 studio-surface">
            <h3 className="font-bold text-base">Member Freeze / Warning Appeals</h3>
            {(moderation.appeals || []).length === 0 ? (
              <p className="text-xs text-slate-400">No appeals queued.</p>
            ) : (
              (moderation.appeals || []).map((ap: any) => (
                <div
                  key={ap.id}
                  className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2 text-xs studio-surface-muted"
                >
                  <div className="flex justify-between">
                    <strong>{ap.appellant_name}</strong>
                    <span className="font-bold text-amber-400">{ap.status}</span>
                  </div>
                  <p className="text-slate-300">{ap.appeal_reason}</p>
                  {ap.status === 'OPEN' && (
                    <div className="flex gap-2 pt-1">
                      <button
                        onClick={() => handleDecideAppeal(ap.id, 'APPROVED')}
                        className="px-3 py-1 rounded bg-emerald-600 text-white keep-white font-bold"
                      >
                        Approve & Restore ACTIVE
                      </button>
                      <button
                        onClick={() => handleDecideAppeal(ap.id, 'DENIED')}
                        className="px-3 py-1 rounded border border-rose-500/40 text-rose-400 font-bold"
                      >
                        Deny Appeal
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 6: UNLIMITED NICHES & SUB-NICHES EDITOR */}
      {tab === 'niches' && isFullAdmin && (
        <div className="space-y-5">
          <div className="grid md:grid-cols-2 gap-5">
            <form
              onSubmit={handleAddNiche}
              className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface"
            >
              <h3 className="font-bold text-sm flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-rose-400" /> Add Custom Primary Niche
              </h3>
              <input
                type="text"
                required
                value={newNicheName}
                onChange={(e) => setNewNicheName(e.target.value)}
                placeholder="e.g. Renewable Energy & Mobility"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
              <input
                type="text"
                value={newNicheGroup}
                onChange={(e) => setNewNicheGroup(e.target.value)}
                placeholder="Category Group (e.g. Tech & Science)"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-rose-600 text-white keep-white text-xs font-bold"
              >
                Create Niche
              </button>
            </form>

            <form
              onSubmit={handleAddSubNiche}
              className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface"
            >
              <h3 className="font-bold text-sm flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-emerald-400" /> Add Sub-Niche Under Category
              </h3>
              <select
                value={selectedParentNiche}
                onChange={(e) => setSelectedParentNiche(Number(e.target.value))}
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
                placeholder="e.g. AI Agents, Solar Inverters, Documentary Sound…"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white keep-white text-xs font-bold"
              >
                Add Sub-Niche
              </button>
            </form>
          </div>

          <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
            <h3 className="font-bold text-sm mb-3">Active Platform Niches ({niches.length})</h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-96 overflow-y-auto">
              {niches.map((n) => (
                <div
                  key={n.id}
                  className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs studio-surface-muted"
                >
                  <div className="font-bold text-slate-100">{n.name}</div>
                  <div className="text-[10px] text-slate-500 mb-1">{n.category_group}</div>
                  <div className="flex flex-wrap gap-1">
                    {(n.sub_niches || []).map((sn: any) => (
                      <span
                        key={sn.id}
                        className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-slate-300"
                      >
                        {sn.name}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: ADMIN BROADCASTS & EVENT PUBLISHER */}
      {tab === 'broadcast' && (
        <div className="grid md:grid-cols-2 gap-5">
          <form
            onSubmit={handleSendBroadcast}
            className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3.5 studio-surface"
          >
            <h3 className="font-bold text-base">Send Admin Message / Broadcast (MVP §15)</h3>
            <p className="text-xs text-slate-400">
              Deliver queries, flags, or Happy New Month broadcasts straight into creator in-app notifications.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={bcScope}
                onChange={(e) => setBcScope(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              >
                <option value="ALL_CREATORS">All Active Creators</option>
                <option value="POD_LEADERS">All Pod Leaders</option>
                <option value="POD">Specific Pod</option>
                <option value="INDIVIDUAL">Individual Member</option>
              </select>
              <select
                value={bcType}
                onChange={(e) => setBcType(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              >
                <option value="BROADCAST">Broadcast</option>
                <option value="ENCOURAGEMENT">Encouragement / Milestone</option>
                <option value="QUERY">Accountability Query</option>
                <option value="FLAG">Policy Flag</option>
              </select>
            </div>

            {bcScope === 'INDIVIDUAL' && (
              <select
                required
                value={bcUserId}
                onChange={(e) => setBcUserId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              >
                <option value="">Select member…</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            )}

            {bcScope === 'POD' && (
              <select
                required
                value={bcPodId}
                onChange={(e) => setBcPodId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              >
                <option value="">Select Pod…</option>
                {pods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}

            <input
              type="text"
              required
              value={bcSubject}
              onChange={(e) => setBcSubject(e.target.value)}
              placeholder="Message subject…"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            />
            <textarea
              rows={3}
              required
              value={bcBody}
              onChange={(e) => setBcBody(e.target.value)}
              placeholder="Write your message…"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            />
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-rose-600 text-white keep-white text-xs font-bold"
            >
              Dispatch Message
            </button>
          </form>

          <form
            onSubmit={handleCreateEvent}
            className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3.5 studio-surface"
          >
            <h3 className="font-bold text-base">Publish Conference, Workshop or Masterclass</h3>
            <p className="text-xs text-slate-400">
              Appears immediately in the Community Hub for creator RSVPs.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={evType}
                onChange={(e) => setEvType(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              >
                <option value="PHYSICAL_CONFERENCE">Physical Conference</option>
                <option value="VIRTUAL_CONFERENCE">Virtual Conference</option>
                <option value="WORKSHOP">Workshop</option>
                <option value="MASTERCLASS">Masterclass</option>
              </select>
              <input
                type="text"
                value={evCity}
                onChange={(e) => setEvCity(e.target.value)}
                placeholder="City (e.g. Lagos / Ibadan / Virtual)"
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
            </div>
            <input
              type="text"
              required
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              placeholder="Conference or Workshop Title…"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            />
            <input
              type="text"
              required
              value={evLoc}
              onChange={(e) => setEvLoc(e.target.value)}
              placeholder="Venue address or Live Stream URL…"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            />
            <textarea
              rows={3}
              required
              value={evDesc}
              onChange={(e) => setEvDesc(e.target.value)}
              placeholder="Session agenda and takeaways…"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            />
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white keep-white text-xs font-bold"
            >
              Publish Event
            </button>
          </form>
        </div>
      )}

      {/* TAB 8: SYSTEM SETTINGS & YOUTUBE API CONFIG */}
      {tab === 'settings' && isFullAdmin && settingsData && (
        <form
          onSubmit={handleSaveSettings}
          className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 space-y-5 studio-surface"
        >
          <div>
            <h3 className="font-bold text-lg">Configurable Engine Rules & API Credentials</h3>
            <p className="text-xs text-slate-400">
              All daily assignment, cooldown, reciprocity credit floor, status freeze clocks, and YouTube API settings are configurable without code changes (MVP §10 & §22).
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              { key: 'daily_assignments_count', label: 'Daily Assignments Per Creator' },
              { key: 'cooldown_days', label: 'Peer Cooldown Window (Days)' },
              { key: 'credit_floor', label: 'Reciprocity Credit Floor' },
              { key: 'warning_hours', label: 'Warning Trigger (Hours)' },
              { key: 'pause_hours', label: 'Pause Trigger (Hours)' },
              { key: 'suspend_days', label: 'Suspend Escalation (Days)' },
              { key: 'pod_capacity', label: 'Creators Per Pod' },
              { key: 'total_pods_target', label: 'Total Pods in Tribe' },
              { key: 'monthly_fee_ngn', label: 'Monthly Subscription (₦ NGN)' },
            ].map((item) => (
              <div key={item.key}>
                <label className="block text-xs font-semibold text-slate-300 mb-1">{item.label}</label>
                <input
                  type="number"
                  value={editableThresholds[item.key] ?? 0}
                  onChange={(e) =>
                    setEditableThresholds((prev) => ({
                      ...prev,
                      [item.key]: Number(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                />
              </div>
            ))}
          </div>

          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2 studio-surface-muted">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold">YouTube Data API v3 Server Key (Optional Runtime Override)</span>
              <span className="text-emerald-400 font-semibold">
                Mode: {settingsData.integration?.mode}
              </span>
            </div>
            <input
              type="password"
              value={runtimeYtKey}
              onChange={(e) => setRuntimeYtKey(e.target.value)}
              placeholder="Paste AIza... YouTube Data API v3 key (stored strictly server-side, never sent to client)"
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs"
            />
          </div>

          <button
            type="submit"
            className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-bold"
          >
            Save System Configuration
          </button>
        </form>
      )}
    </div>
  );
}
