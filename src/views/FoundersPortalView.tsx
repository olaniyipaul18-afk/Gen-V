import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Cpu,
  Crown,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Mail,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo, RankBadge, StatusBadge } from '../components/BrandLogo';
import {
  foundersApiFetch,
  getStoredFoundersToken,
  setStoredFoundersToken,
} from '../lib/api';

interface FoundersPortalProps {
  theme: 'dark' | 'light';
  onExitPortal: () => void;
}

export function FoundersPortalView({ onExitPortal }: FoundersPortalProps) {
  const [founder, setFounder] = useState<any | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  // Isolated Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authErr, setAuthErr] = useState<string | null>(null);

  // Dashboard state
  const [tab, setTab] = useState<
    'overview' | 'users' | 'roles' | 'pods' | 'automation' | 'logs'
  >('overview');
  const [data, setData] = useState<any>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // User search & role editor modal
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [editingUser, setEditingUser] = useState<any | null>(null);
  const [editingUserRoles, setEditingUserRoles] = useState<string[]>([]);

  // Create custom administrative role form
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleTier, setNewRoleTier] = useState('admin_moderator');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [newRoleAssignUser, setNewRoleAssignUser] = useState('');

  // Settings & Broadcast
  const [editableSettings, setEditableSettings] = useState<Record<string, number>>({});
  const [bScope, setBScope] = useState('ALL_CREATORS');
  const [bSubject, setBSubject] = useState('');
  const [bBody, setBBody] = useState('');
  const [logSearch, setLogSearch] = useState('');

  async function loadOverview() {
    setLoadingData(true);
    try {
      const res = await foundersApiFetch('/founders/overview');
      setData(res);
      const sMap: Record<string, number> = {};
      for (const s of res.settings || []) {
        if (s.value_json?.value !== undefined) {
          sMap[s.key] = Number(s.value_json.value);
        }
      }
      setEditableSettings(sMap);
    } catch (e: any) {
      setErrorMsg(e.message);
    } finally {
      setLoadingData(false);
    }
  }

  useEffect(() => {
    const existing = getStoredFoundersToken();
    if (!existing) {
      setCheckingAuth(false);
      return;
    }
    foundersApiFetch('/founders/me')
      .then(async (res) => {
        setFounder(res.founder);
        await loadOverview();
      })
      .catch(() => {
        setStoredFoundersToken(null);
        setFounder(null);
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  async function handleFounderLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthBusy(true);
    setAuthErr(null);
    try {
      const res = await foundersApiFetch('/founders/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      setStoredFoundersToken(res.token);
      setFounder(res.founder);
      setPassword('');
      await loadOverview();
    } catch (err: any) {
      setAuthErr(err.message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleFounderLogout() {
    try {
      await foundersApiFetch('/founders/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setStoredFoundersToken(null);
    setFounder(null);
    setData(null);
  }

  async function handleQuickRoleToggle(user: any, targetRole: string) {
    setFeedback(null);
    setErrorMsg(null);
    const current: string[] = Array.isArray(user.roles) ? user.roles : ['creator'];
    const hasRole = current.includes(targetRole);
    let next = hasRole ? current.filter((r) => r !== targetRole) : [...current, targetRole];
    if (next.length === 0) next = ['creator'];

    try {
      const res = await foundersApiFetch(`/founders/users/${user.user_id}/roles`, {
        method: 'POST',
        body: JSON.stringify({
          roles: next,
          reason: hasRole
            ? `Founder removed ${targetRole} from ${user.display_name}`
            : `Founder appointed ${user.display_name} to ${targetRole}`,
        }),
      });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleSaveUserRolesModal(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch(`/founders/users/${editingUser.user_id}/roles`, {
        method: 'POST',
        body: JSON.stringify({
          roles: editingUserRoles.length > 0 ? editingUserRoles : ['creator'],
          reason: `Updated role assignments via Founders Control Center`,
        }),
      });
      setFeedback(res.message);
      setEditingUser(null);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleSetUserStatus(userId: string, newStatus: string) {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch(`/founders/users/${userId}/status`, {
        method: 'POST',
        body: JSON.stringify({
          newStatus,
          reason: `Executive status update to ${newStatus} by Founder`,
        }),
      });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleCreateAdminRole(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch('/founders/roles', {
        method: 'POST',
        body: JSON.stringify({
          name: newRoleName,
          permissionTier: newRoleTier,
          description: newRoleDesc,
          assignToUserId: newRoleAssignUser || undefined,
        }),
      });
      setFeedback(res.message);
      setNewRoleName('');
      setNewRoleDesc('');
      setNewRoleAssignUser('');
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleDeleteAdminRole(roleId: number) {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch(`/founders/roles/${roleId}`, {
        method: 'DELETE',
      });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleAssignPodLeader(podId: string, leaderUserId: string) {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch(`/founders/pods/${podId}`, {
        method: 'PUT',
        body: JSON.stringify({ leaderUserId }),
      });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleUpdateAutomation(patch: Record<string, any>) {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch('/founders/automation', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleIntervention(action: string) {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch('/founders/interventions/run', {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleSavePlatformSettings(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch('/founders/settings', {
        method: 'PUT',
        body: JSON.stringify({ updates: editableSettings }),
      });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleSendExecutiveBroadcast(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch('/founders/broadcast', {
        method: 'POST',
        body: JSON.stringify({ recipientScope: bScope, subject: bSubject, body: bBody }),
      });
      setFeedback(res.message);
      setBSubject('');
      setBBody('');
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#07080D] text-slate-100 flex items-center justify-center">
        <div className="text-xs text-slate-400">Verifying Founders credentials…</div>
      </div>
    );
  }

  // ISOLATED FOUNDERS LOGIN SCREEN
  if (!founder) {
    return (
      <div className="min-h-screen bg-[#07080D] text-slate-100 flex flex-col justify-between p-4">
        <div className="max-w-5xl w-full mx-auto pt-4 flex items-center justify-between">
          <BrandLogo size="sm" />
          <button
            onClick={onExitPortal}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Return to public site
          </button>
        </div>

        <div className="w-full max-w-md mx-auto my-12 rounded-2xl border border-amber-500/30 bg-[#0E1018] p-7 shadow-2xl">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/12 border border-amber-500/30 text-amber-300 text-[11px] font-medium mb-4">
            <Crown className="w-3.5 h-3.5" /> Isolated Founders Authentication
          </div>

          <h1 className="text-xl font-semibold tracking-tight text-white mb-1">
            GEN V Founders Portal
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed mb-6">
            Restricted executive sign-in for authorized GEN V Founders. Regular Creator, Pod Leader, and Admin credentials are not accepted here.
          </p>

          {authErr && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/12 border border-rose-500/35 text-xs text-rose-300">
              {authErr}
            </div>
          )}

          <form onSubmit={handleFounderLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Founder Email *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="founder@genv.africa"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#07080D] border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Password *
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter Founder password"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#07080D] border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              {authBusy ? 'Verifying…' : 'Sign In to Founders Control Center'}
            </button>
          </form>
        </div>

        <div className="text-center text-[11px] text-slate-600 pb-4">
          GEN V Executive Governance · Server-Enforced Founders Session
        </div>
      </div>
    );
  }

  // AUTHENTICATED FOUNDERS EXECUTIVE CONTROL CENTER
  const metrics = data?.metrics || {};
  const allRoles: any[] = data?.roles || [];
  const allUsers: any[] = data?.users || [];
  const allPods: any[] = data?.pods || [];
  const autoCtrl = data?.automationController || {};
  const activityLogs: any[] = data?.activityLogs || [];

  const filteredUsers = allUsers.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      String(u.display_name || '').toLowerCase().includes(q) ||
      String(u.full_name || '').toLowerCase().includes(q) ||
      String(u.email || '').toLowerCase().includes(q) ||
      String(u.channel_name || '').toLowerCase().includes(q);
    const matchesRole =
      roleFilter === 'ALL' || (Array.isArray(u.roles) && u.roles.includes(roleFilter));
    return matchesSearch && matchesRole;
  });

  const filteredLogs = activityLogs.filter((l) => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(l.event_type || '').toLowerCase().includes(q) ||
      String(l.display_name || '').toLowerCase().includes(q) ||
      JSON.stringify(l.metadata || {}).toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-[#07080D] text-slate-100">
      {/* Isolated Top Header */}
      <header className="sticky top-0 z-40 border-b border-amber-500/25 bg-[#0B0D15]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandLogo size="sm" />
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-xs font-medium">
              <Crown className="w-3.5 h-3.5" /> Founders Control Center
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs text-slate-400">
              {founder.displayName} ({founder.email})
            </span>
            <button
              onClick={loadOverview}
              disabled={loadingData}
              className="p-2 rounded-lg border border-slate-800 text-slate-400 hover:text-white"
              title="Refresh data"
            >
              <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={handleFounderLogout}
              className="px-3 py-1.5 rounded-lg border border-slate-800 hover:border-rose-500/40 text-xs font-medium text-slate-300 hover:text-rose-300 inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'overview', label: 'Executive Overview', icon: Crown },
            { id: 'users', label: 'Users & Admin Appointments', icon: Users },
            { id: 'roles', label: 'Administrative Roles', icon: ShieldCheck },
            { id: 'pods', label: '30-Pod Governance', icon: Layers },
            { id: 'automation', label: 'Automation & Settings', icon: Cpu },
            { id: 'logs', label: 'System Activity Logs', icon: Activity },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id as any)}
              className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 border transition ${
                tab === item.id
                  ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                  : 'bg-[#11131C] text-slate-300 border-slate-800 hover:border-slate-700'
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

        {/* TAB 1: EXECUTIVE OVERVIEW & INTERVENTIONS */}
        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
              <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C]">
                <div className="text-xs text-slate-400">Total Users</div>
                <div className="text-2xl font-semibold mt-1">{metrics.total_users || 0}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {metrics.active_creators || 0} active · {metrics.paused_creators || 0} paused
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C]">
                <div className="text-xs text-slate-400">Appointed Admins</div>
                <div className="text-2xl font-semibold text-amber-400 mt-1">
                  {metrics.total_admins || 0}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {metrics.total_pod_leaders || 0} Pod Leaders
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C]">
                <div className="text-xs text-slate-400">Pods Active</div>
                <div className="text-2xl font-semibold text-cyan-400 mt-1">
                  {metrics.active_pods || 0} / {metrics.total_pods || 30}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">40 creators per Pod</div>
              </div>

              <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C]">
                <div className="text-xs text-slate-400">Subscriptions (₦1,000)</div>
                <div className="text-2xl font-semibold text-emerald-400 mt-1">
                  ₦{Number(metrics.total_revenue_ngn || 0).toLocaleString()}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {metrics.paid_subscriptions_count || 0} paid records
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C]">
                <div className="text-xs text-slate-400">Today’s Actions</div>
                <div className="text-2xl font-semibold text-rose-400 mt-1">
                  {metrics.verified_today || 0} / {metrics.assignments_today || 0}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">Centrally verified</div>
              </div>
            </div>

            <div className="grid lg:grid-cols-2 gap-6">
              {/* System Interventions */}
              <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4">
                <div>
                  <h2 className="text-base font-semibold">System Interventions</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Execute immediate platform-wide operations or override automated schedules.
                  </p>
                </div>

                <div className="grid sm:grid-cols-3 gap-2.5">
                  <button
                    onClick={() => handleIntervention('FORCE_DAILY_DISTRIBUTION')}
                    className="p-3 rounded-xl border border-slate-800 hover:border-amber-500/40 bg-slate-950/70 text-left transition"
                  >
                    <div className="text-xs font-medium text-amber-300">Distribute Assignments</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Run cohort assignment pass</div>
                  </button>

                  <button
                    onClick={() => handleIntervention('FORCE_ACCOUNTABILITY_SCAN')}
                    className="p-3 rounded-xl border border-slate-800 hover:border-amber-500/40 bg-slate-950/70 text-left transition"
                  >
                    <div className="text-xs font-medium text-emerald-400">Status & Audit Scan</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Check deadlines & 90d audits</div>
                  </button>

                  <button
                    onClick={() => handleIntervention('RECALCULATE_LEADERBOARDS')}
                    className="p-3 rounded-xl border border-slate-800 hover:border-amber-500/40 bg-slate-950/70 text-left transition"
                  >
                    <div className="text-xs font-medium text-cyan-400">Refresh Rankings</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Recompute Pod & Global ranks</div>
                  </button>
                </div>
              </div>

              {/* Executive Broadcast */}
              <form
                onSubmit={handleSendExecutiveBroadcast}
                className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3"
              >
                <h2 className="text-base font-semibold">Send Founders Directive</h2>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  <select
                    value={bScope}
                    onChange={(e) => setBScope(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                  >
                    <option value="ALL_CREATORS">All Active Creators</option>
                    <option value="POD_LEADERS">All Pod Leaders</option>
                    <option value="ADMINS">All Appointed Admins</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={bSubject}
                    onChange={(e) => setBSubject(e.target.value)}
                    placeholder="Directive subject"
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                  />
                </div>
                <textarea
                  rows={2}
                  required
                  value={bBody}
                  onChange={(e) => setBBody(e.target.value)}
                  placeholder="Message from Founders…"
                  className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs"
                >
                  Dispatch Directive
                </button>
              </form>
            </div>
          </div>
        )}

        {/* TAB 2: USERS, ADMIN APPOINTMENTS & PROMOTIONS/DEMOTIONS */}
        {tab === 'users' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search user, email, or channel…"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
              </div>

              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              >
                <option value="ALL">All Roles ({allUsers.length})</option>
                {allRoles.map((r) => (
                  <option key={r.id} value={r.slug}>
                    {r.name} ({r.slug})
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#11131C] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="p-3.5 font-medium">User</th>
                    <th className="p-3.5 font-medium">Current Roles</th>
                    <th className="p-3.5 font-medium">Pod & Status</th>
                    <th className="p-3.5 text-right font-medium">Founders Authority</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredUsers.map((u) => {
                    const roles: string[] = u.roles || [];
                    const isCommunityAdmin = roles.includes('community_admin');
                    const isPodLeader = roles.includes('pod_leader');

                    return (
                      <tr key={u.user_id}>
                        <td className="p-3.5">
                          <div className="font-medium text-slate-100">{u.display_name || u.full_name}</div>
                          <div className="text-[11px] text-slate-400">{u.email}</div>
                          {u.whatsappPhone && (
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              WhatsApp: {u.whatsappPhone}
                            </div>
                          )}
                        </td>

                        <td className="p-3.5">
                          <div className="flex flex-wrap gap-1">
                            {roles.map((rSlug) => (
                              <span
                                key={rSlug}
                                className={`px-2 py-0.5 rounded-md text-[10px] font-medium border ${
                                  rSlug === 'founder'
                                    ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                                    : rSlug === 'community_admin' || rSlug === 'admin_moderator'
                                      ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                                      : rSlug === 'pod_leader'
                                        ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300'
                                        : 'bg-slate-800/80 border-slate-700 text-slate-300'
                                }`}
                              >
                                {rSlug}
                              </span>
                            ))}
                          </div>
                        </td>

                        <td className="p-3.5">
                          <div className="flex items-center gap-2">
                            <StatusBadge status={u.member_status || 'ACTIVE'} />
                            {u.current_rank && <RankBadge rank={u.current_rank} />}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-1">
                            {u.pod_name ? `Pod #${String(u.pod_number).padStart(2, '0')} · ${u.pod_name}` : 'No Pod'}
                          </div>
                        </td>

                        <td className="p-3.5 text-right space-x-1.5 whitespace-nowrap">
                          {/* Appoint or Remove Admin */}
                          <button
                            onClick={() => handleQuickRoleToggle(u, 'community_admin')}
                            className={`px-2.5 py-1 rounded text-[11px] font-medium border transition ${
                              isCommunityAdmin
                                ? 'border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
                                : 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                            }`}
                          >
                            {isCommunityAdmin ? 'Remove Admin' : 'Appoint Admin'}
                          </button>

                          {/* Promote or Demote Pod Leader */}
                          <button
                            onClick={() => handleQuickRoleToggle(u, 'pod_leader')}
                            className="px-2.5 py-1 rounded border border-slate-700 hover:border-cyan-500/50 text-[11px] text-slate-300 font-medium"
                          >
                            {isPodLeader ? 'Demote Leader' : 'Promote Leader'}
                          </button>

                          {/* Full Role Assignment Modal */}
                          <button
                            onClick={() => {
                              setEditingUser(u);
                              setEditingUserRoles([...(u.roles || ['creator'])]);
                            }}
                            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-medium"
                          >
                            Edit Roles
                          </button>

                          {/* Status Selector */}
                          <select
                            value={u.member_status || 'ACTIVE'}
                            onChange={(e) => handleSetUserStatus(u.user_id, e.target.value)}
                            className="px-2 py-1 rounded bg-slate-950 border border-slate-800 text-[11px]"
                          >
                            <option value="ACTIVE">ACTIVE</option>
                            <option value="WARNING">WARNING</option>
                            <option value="PAUSED">PAUSED</option>
                            <option value="SUSPENDED">SUSPENDED</option>
                            <option value="EVICTED">EVICTED</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: CREATE & REMOVE ADMINISTRATIVE ROLES */}
        {tab === 'roles' && (
          <div className="grid lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleCreateAdminRole}
              className="lg:col-span-5 p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3.5 h-fit"
            >
              <h2 className="text-base font-semibold flex items-center gap-2">
                <Plus className="w-4 h-4 text-amber-400" /> Create Administrative Role
              </h2>
              <p className="text-xs text-slate-400">
                Create custom administrative roles and assign them to team members across GEN V.
              </p>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Role Name *</label>
                <input
                  type="text"
                  required
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  placeholder="e.g. Regional Operations Lead"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Permission Tier *
                </label>
                <select
                  value={newRoleTier}
                  onChange={(e) => setNewRoleTier(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                >
                  <option value="community_admin">Full Admin Tier (community_admin)</option>
                  <option value="admin_moderator">Moderator Tier (admin_moderator)</option>
                  <option value="pod_leader">Pod Leader Tier (pod_leader)</option>
                  <option value="creator">Creator Tier (creator)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
                <input
                  type="text"
                  value={newRoleDesc}
                  onChange={(e) => setNewRoleDesc(e.target.value)}
                  placeholder="Scope of responsibilities"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Assign Immediately (Optional)
                </label>
                <select
                  value={newRoleAssignUser}
                  onChange={(e) => setNewRoleAssignUser(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                >
                  <option value="">Assign later…</option>
                  {allUsers.map((u) => (
                    <option key={u.user_id} value={u.user_id}>
                      {u.display_name} ({u.email})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs"
              >
                Create Role
              </button>
            </form>

            <div className="lg:col-span-7 p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3">
              <h2 className="text-base font-semibold">Platform & Custom Roles</h2>
              <div className="space-y-2.5">
                {allRoles.map((r) => (
                  <div
                    key={r.id}
                    className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-slate-100">{r.name}</span>
                        <span className="font-mono text-[11px] text-amber-400">({r.slug})</span>
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] text-slate-300">
                          Tier: {r.permission_tier}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">{r.description}</p>
                      <div className="text-[11px] text-slate-500 mt-1">
                        Assigned to {r.assigned_count} user(s)
                      </div>
                    </div>

                    {r.is_system_role ? (
                      <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-400 shrink-0">
                        Core Role
                      </span>
                    ) : (
                      <button
                        onClick={() => handleDeleteAdminRole(r.id)}
                        className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-400 hover:bg-rose-500/10 text-xs font-medium inline-flex items-center gap-1 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove Role
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: 30-POD GOVERNANCE */}
        {tab === 'pods' && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {allPods.map((p) => (
              <div
                key={p.id}
                className="p-4 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-cyan-400">
                    Pod #{String(p.pod_number).padStart(2, '0')}
                  </span>
                  <span className="text-xs text-slate-400">
                    {p.member_count} / {p.capacity} members
                  </span>
                </div>
                <div className="font-semibold text-sm">{p.name}</div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Assigned Pod Leader</label>
                  <select
                    value={p.leader_user_id || ''}
                    onChange={(e) => handleAssignPodLeader(p.id, e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs"
                  >
                    <option value="">Unassigned</option>
                    {allUsers.map((u) => (
                      <option key={u.user_id} value={u.user_id}>
                        {u.display_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="text-[11px] text-slate-500">
                  Next Quarterly Audit:{' '}
                  {p.next_policy_audit_due_at
                    ? new Date(p.next_policy_audit_due_at).toLocaleDateString()
                    : 'Scheduled'}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* TAB 5: AUTOMATION & PLATFORM SETTINGS */}
        {tab === 'automation' && (
          <div className="space-y-6">
            <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold">Autonomous Engine Controls</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Control automated daily assignment distribution, status enforcement, and quarterly audit checks.
                  </p>
                </div>
                <button
                  onClick={() =>
                    handleUpdateAutomation({ pausedByAdmin: !autoCtrl.pausedByAdmin })
                  }
                  className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${
                    autoCtrl.pausedByAdmin
                      ? 'bg-emerald-600 text-white'
                      : 'bg-amber-500 text-slate-950'
                  }`}
                >
                  {autoCtrl.pausedByAdmin ? (
                    <>
                      <PlayCircle className="w-4 h-4" /> Resume Automation
                    </>
                  ) : (
                    <>
                      <PauseCircle className="w-4 h-4" /> Pause Automation
                    </>
                  )}
                </button>
              </div>
            </div>

            <form
              onSubmit={handleSavePlatformSettings}
              className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4"
            >
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-amber-400" />
                <h2 className="text-base font-semibold">Platform Settings & Pricing</h2>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {Object.entries(editableSettings).map(([k, v]) => (
                  <div key={k} className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                    <label className="block text-[11px] font-mono text-slate-400 mb-1">{k}</label>
                    <input
                      type="number"
                      value={v}
                      onChange={(e) =>
                        setEditableSettings({ ...editableSettings, [k]: Number(e.target.value) })
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm font-semibold"
                    />
                  </div>
                ))}
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs"
              >
                Save Platform Settings
              </button>
            </form>
          </div>
        )}

        {/* TAB 6: LIVE SYSTEM ACTIVITY LOGS */}
        {tab === 'logs' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl border border-slate-800 bg-[#11131C]">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Filter timestamped system events…"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#11131C] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="p-3.5 font-medium">Timestamp</th>
                    <th className="p-3.5 font-medium">Event</th>
                    <th className="p-3.5 font-medium">Actor</th>
                    <th className="p-3.5 font-medium">Metadata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="p-3.5 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                        {new Date(l.created_at).toISOString().replace('T', ' ').slice(0, 19)} UTC
                      </td>
                      <td className="p-3.5 font-mono text-[11px] text-amber-300">{l.event_type}</td>
                      <td className="p-3.5">{l.display_name || 'System Engine'}</td>
                      <td className="p-3.5 font-mono text-[11px] text-slate-400 max-w-md truncate">
                        {JSON.stringify(l.metadata || {})}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Role Assignment Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#11131C] p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-semibold flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-amber-400" /> Manage User Roles
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {editingUser.display_name} ({editingUser.email})
                </p>
              </div>
              <button
                onClick={() => setEditingUser(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUserRolesModal} className="space-y-3">
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {allRoles.map((r) => {
                  const checked = editingUserRoles.includes(r.slug);
                  return (
                    <label
                      key={r.id}
                      className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setEditingUserRoles([...editingUserRoles, r.slug]);
                          } else {
                            setEditingUserRoles(editingUserRoles.filter((x) => x !== r.slug));
                          }
                        }}
                        className="mt-0.5 accent-amber-500"
                      />
                      <div>
                        <div className="font-medium text-slate-100">
                          {r.name} <span className="text-slate-500 font-mono">({r.slug})</span>
                        </div>
                        <div className="text-[11px] text-slate-400">{r.description}</div>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-xl border border-slate-800 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-semibold text-xs"
                >
                  Save Roles
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
