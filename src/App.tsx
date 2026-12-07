import React, { useEffect, useState, useCallback } from 'react';
import {
  LayoutDashboard,
  Zap,
  TrendingUp,
  Users,
  Compass,
  GraduationCap,
  Calendar,
  ShieldCheck,
  Sliders,
  UserCircle,
  Bell,
  BookOpen,
  CheckCircle2,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { BrandLogo, DemoBadge, RankBadge, StatusBadge } from './components/BrandLogo';
import { apiFetch, getStoredToken, setStoredToken } from './lib/api';
import { LandingPage } from './views/LandingPage';
import { OnboardingWizard } from './views/OnboardingWizard';
import { CreatorDashboard } from './views/CreatorDashboard';
import { DailyActionsView } from './views/DailyActionsView';
import { MyGrowthView } from './views/MyGrowthView';
import { PodAndDiscoveryView } from './views/PodAndDiscoveryView';
import { AcademyAndCommunityView } from './views/AcademyAndCommunityView';
import { PodLeaderStudioView } from './views/PodLeaderStudioView';
import { AdminDashboardView } from './views/AdminDashboardView';
import { ProfileAndRulesView } from './views/ProfileAndRulesView';
import { FoundersPortalView } from './views/FoundersPortalView';

function isFoundersRoutePath(): boolean {
  const path = window.location.pathname.replace(/\/+$/, '');
  return path === '/founders';
}

export function App() {
  const [isFoundersPortal, setIsFoundersPortal] = useState<boolean>(() => isFoundersRoutePath());
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return (localStorage.getItem('genv_theme') as 'dark' | 'light') || 'dark';
    } catch {
      return 'dark';
    }
  });

  const [publicOverview, setPublicOverview] = useState<any>(null);
  const [user, setUser] = useState<any | null>(null);
  const [dashboard, setDashboard] = useState<any | null>(null);
  const [bootLoading, setBootLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Global Header Modals/Drawers: Rules & Notifications (accessible from any page)
  const [rulesDrawerOpen, setRulesDrawerOpen] = useState(false);
  const [rulesData, setRulesData] = useState<{ rules: any[]; acceptance: any | null }>({
    rules: [],
    acceptance: null,
  });
  const [notifsDrawerOpen, setNotifsDrawerOpen] = useState(false);
  const [notificationsList, setNotificationsList] = useState<any[]>([]);

  useEffect(() => {
    const handlePop = () => setIsFoundersPortal(isFoundersRoutePath());
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.add('light');
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
      root.classList.remove('light');
    }
    try {
      localStorage.setItem('genv_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const loadPublicOverview = useCallback(async () => {
    try {
      const ov = await apiFetch('/public/overview');
      setPublicOverview(ov);
    } catch {
      // ignore
    }
  }, []);

  const refreshDashboard = useCallback(async () => {
    try {
      const [meRes, dashRes] = await Promise.all([apiFetch('/auth/me'), apiFetch('/dashboard')]);
      setUser(meRes.user);
      setDashboard(dashRes);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    (async () => {
      await loadPublicOverview();
      const existingToken = getStoredToken();
      if (existingToken) {
        try {
          const meRes = await apiFetch('/auth/me');
          setUser(meRes.user);
          if (meRes.user?.onboarding_completed) {
            const dashRes = await apiFetch('/dashboard');
            setDashboard(dashRes);
          }
        } catch {
          setStoredToken(null);
          setUser(null);
        }
      }
      setBootLoading(false);
    })();
  }, [loadPublicOverview]);

  async function handleAuthenticated(loggedInUser: any) {
    setUser(loggedInUser);
    if (loggedInUser?.onboarding_completed) {
      const dashRes = await apiFetch('/dashboard');
      setDashboard(dashRes);
      if (loggedInUser.roles?.includes('community_admin')) {
        setActiveTab('dashboard');
      } else {
        setActiveTab('dashboard');
      }
    }
  }

  async function handleQuickRoleSwitch(demoEmail: string) {
    try {
      const res = await apiFetch('/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ email: demoEmail }),
      });
      setStoredToken(res.token);
      setUser(res.user);
      const dashRes = await apiFetch('/dashboard');
      setDashboard(dashRes);
      if (demoEmail.includes('podleader')) setActiveTab('pod-leader');
      else if (demoEmail.includes('admin') || demoEmail.includes('moderator')) setActiveTab('admin');
      else setActiveTab('dashboard');
    } catch {
      // ignore
    }
  }

  async function handleLogout() {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setStoredToken(null);
    setUser(null);
    setDashboard(null);
    setActiveTab('dashboard');
    setRulesDrawerOpen(false);
    setNotifsDrawerOpen(false);
  }

  async function openGlobalRules() {
    setNotifsDrawerOpen(false);
    setRulesDrawerOpen(true);
    try {
      const res = await apiFetch('/rules');
      setRulesData({ rules: res.rules || [], acceptance: res.acceptance || null });
    } catch {
      // ignore
    }
  }

  async function openGlobalNotifications() {
    setRulesDrawerOpen(false);
    setNotifsDrawerOpen(true);
    try {
      const res = await apiFetch('/notifications');
      setNotificationsList(res.notifications || []);
    } catch {
      // ignore
    }
  }

  async function handleMarkAllNotificationsRead() {
    try {
      await apiFetch('/notifications/read-all', { method: 'POST' });
      const res = await apiFetch('/notifications');
      setNotificationsList(res.notifications || []);
      await refreshDashboard();
    } catch {
      // ignore
    }
  }

  // Isolated Founders Portal Route (/founders)
  if (isFoundersPortal) {
    return (
      <FoundersPortalView
        theme={theme}
        onExitPortal={() => {
          window.history.pushState({}, '', '/');
          setIsFoundersPortal(false);
        }}
      />
    );
  }

  if (bootLoading) {
    return (
      <div className="min-h-screen bg-[#090A0F] text-slate-100 flex flex-col items-center justify-center gap-4">
        <BrandLogo size="lg" />
        <div className="text-xs text-slate-400">Loading GEN V…</div>
      </div>
    );
  }

  if (!user) {
    return (
      <LandingPage
        overview={publicOverview}
        onAuthenticated={handleAuthenticated}
        theme={theme}
        onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      />
    );
  }

  if (!user.onboarding_completed) {
    return (
      <OnboardingWizard
        user={user}
        niches={publicOverview?.niches || []}
        tracks={publicOverview?.tracks || []}
        onUpdatedUser={async (updatedUser) => {
          setUser(updatedUser);
          const dash = await apiFetch('/dashboard');
          setDashboard(dash);
          setActiveTab('dashboard');
        }}
        onLogout={handleLogout}
      />
    );
  }

  const roles: string[] = user.roles || ['creator'];
  const isPodLeader =
    roles.includes('pod_leader') || roles.includes('community_admin') || roles.includes('founder');
  const isAdminOrMod =
    roles.includes('admin_moderator') || roles.includes('community_admin') || roles.includes('founder');

  const pendingActionsToday = (dashboard?.assignments || []).filter(
    (a: any) => a.status === 'PENDING'
  ).length;
  const unreadNotifs = Number(user.unread_notifications || 0);

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    {
      id: 'actions',
      label: 'Daily Actions',
      icon: Zap,
      badge: pendingActionsToday > 0 ? pendingActionsToday : undefined,
    },
    { id: 'growth', label: 'My Growth', icon: TrendingUp },
    { id: 'pod', label: 'My Pod', icon: Users },
    { id: 'discovery', label: 'Discovery', icon: Compass },
    { id: 'academy', label: 'Academy', icon: GraduationCap },
    { id: 'events', label: 'Events', icon: Calendar },
    ...(isPodLeader ? [{ id: 'pod-leader', label: 'Pod Leader', icon: ShieldCheck }] : []),
    ...(isAdminOrMod ? [{ id: 'admin', label: 'Admin', icon: Sliders }] : []),
    { id: 'profile', label: 'Account Settings', icon: UserCircle },
  ];

  return (
    <div className="min-h-screen studio-bg bg-[#090A0F] text-slate-100 flex flex-col">
      {/* Global Sticky Header with Rules & Notifications Accessible Everywhere */}
      <header className="sticky top-0 z-40 h-16 border-b border-slate-800/80 bg-[#0D0F17]/90 backdrop-blur-xl px-4 sm:px-6 flex items-center justify-between gap-3 studio-surface">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setMobileNavOpen(!mobileNavOpen)}
            className="lg:hidden p-2 rounded-lg border border-slate-800 text-slate-300"
            aria-label="Toggle navigation"
          >
            {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
          <BrandLogo size="sm" />
          {user.is_demo && <DemoBadge className="hidden sm:inline-flex" />}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Quick Demo Switcher when in Demo Mode */}
          {user.is_demo && (
            <select
              value={user.email}
              onChange={(e) => handleQuickRoleSwitch(e.target.value)}
              className="hidden md:block px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-medium text-amber-300"
              title="Switch Demo Role"
            >
              <option value="creator@genv.africa">Switch: Creator (Tunde)</option>
              <option value="podleader@genv.africa">Switch: Pod Leader (Chidinma)</option>
              <option value="moderator@genv.africa">Switch: Moderator (Ibrahim)</option>
              <option value="admin@genv.africa">Switch: Admin (Korede)</option>
              <option value="paused@genv.africa">Switch: Paused State (Damilola)</option>
            </select>
          )}

          {/* Global Rules Access */}
          <button
            onClick={openGlobalRules}
            title="Community Rules"
            className="px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition"
          >
            <BookOpen className="w-4 h-4 text-rose-400" />
            <span className="hidden sm:inline">Rules</span>
          </button>

          {/* Global Notifications Access */}
          <button
            onClick={openGlobalNotifications}
            title="Notifications"
            className="relative px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition"
          >
            <Bell className="w-4 h-4 text-emerald-400" />
            <span className="hidden sm:inline">Notifications</span>
            {unreadNotifs > 0 && (
              <span className="px-1.5 py-0.2 min-w-[18px] h-[18px] rounded-full bg-rose-600 text-white keep-white text-[10px] font-semibold inline-flex items-center justify-center">
                {unreadNotifs}
              </span>
            )}
          </button>

          <button
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            title="Switch theme"
            className="p-2 rounded-lg border border-slate-800 text-slate-300 hover:text-white transition"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-800">
            <div className="text-right">
              <div className="text-xs font-medium leading-tight">{user.display_name}</div>
              <div className="flex items-center justify-end gap-1 mt-0.5">
                <RankBadge rank={user.current_rank || 'Seed'} />
              </div>
            </div>
          </div>

          <button
            onClick={handleLogout}
            title="Sign out"
            className="p-2 rounded-lg border border-slate-800 text-slate-400 hover:text-rose-400 transition"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="flex-1 max-w-7xl w-full mx-auto flex relative">
        {/* Sidebar Navigation */}
        <aside
          className={`${
            mobileNavOpen ? 'fixed inset-y-16 left-0 z-30 w-64 bg-[#0D0F17]' : 'hidden'
          } lg:block lg:w-60 shrink-0 border-r border-slate-800/80 p-4 space-y-1.5 studio-surface`}
        >
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 mb-4 studio-surface-muted">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-medium text-slate-400">Account</span>
              <StatusBadge status={user.member_status || 'ACTIVE'} />
            </div>
            <div className="text-xs font-medium text-slate-200 truncate">
              {user.pod_name || 'Assigned Pod'}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {(user.subscribers_count || 0).toLocaleString()} / 1,000 subscribers
            </div>
          </div>

          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between transition ${
                  active
                    ? 'bg-rose-600 text-white keep-white'
                    : 'text-slate-300 hover:bg-slate-800/50'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <item.icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${
                      active ? 'bg-white text-rose-600' : 'bg-rose-500/20 text-rose-400'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        {/* Main Workspace Content */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8">
          {activeTab === 'dashboard' && (
            <CreatorDashboard
              dashboard={dashboard}
              onNavigate={(t) => setActiveTab(t)}
              onRefresh={refreshDashboard}
            />
          )}

          {activeTab === 'actions' && (
            <DailyActionsView dashboard={dashboard} onRefresh={refreshDashboard} />
          )}

          {activeTab === 'growth' && <MyGrowthView userId={user.id} />}

          {activeTab === 'pod' && (
            <PodAndDiscoveryView
              mode="pod"
              niches={publicOverview?.niches || []}
              currentUserId={user.id}
            />
          )}

          {activeTab === 'discovery' && (
            <PodAndDiscoveryView
              mode="discovery"
              niches={publicOverview?.niches || []}
              currentUserId={user.id}
            />
          )}

          {activeTab === 'academy' && <AcademyAndCommunityView section="academy" />}

          {activeTab === 'events' && <AcademyAndCommunityView section="events" />}

          {activeTab === 'pod-leader' && isPodLeader && <PodLeaderStudioView />}

          {activeTab === 'admin' && isAdminOrMod && (
            <AdminDashboardView
              currentUser={user}
              niches={publicOverview?.niches || []}
              onRefreshPublic={loadPublicOverview}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileAndRulesView
              user={user}
              onUpdatedUser={(u) => setUser(u)}
              onLoggedOut={handleLogout}
            />
          )}
        </main>
      </div>

      {/* Global Rules Slide-Over Drawer (Accessible from Any Page) */}
      {rulesDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-lg bg-[#11131C] border-l border-slate-800 h-full flex flex-col studio-surface">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-rose-400" />
                <h2 className="text-base font-semibold">GEN V Community Rules</h2>
              </div>
              <button
                onClick={() => setRulesDrawerOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {rulesData.acceptance && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Accepted {rulesData.acceptance.rule_version} as{' '}
                    <strong>{rulesData.acceptance.accepted_username}</strong> on{' '}
                    {new Date(rulesData.acceptance.accepted_at).toLocaleDateString()}
                  </span>
                </div>
              )}

              {rulesData.rules.map((r: any) => (
                <div
                  key={r.id}
                  className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 studio-surface-muted"
                >
                  <div className="text-[11px] font-mono text-rose-400">{r.section_code}</div>
                  <h3 className="text-sm font-semibold mt-0.5">{r.title}</h3>
                  <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{r.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Global Notifications Slide-Over Drawer (Accessible from Any Page) */}
      {notifsDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-md bg-[#11131C] border-l border-slate-800 h-full flex flex-col studio-surface">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-emerald-400" />
                <h2 className="text-base font-semibold">Notifications</h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleMarkAllNotificationsRead}
                  className="text-xs font-medium text-emerald-400 hover:underline"
                >
                  Mark all read
                </button>
                <button
                  onClick={() => setNotifsDrawerOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              {notificationsList.length === 0 ? (
                <div className="text-center text-xs text-slate-500 py-10">
                  No notifications yet.
                </div>
              ) : (
                notificationsList.map((n: any) => (
                  <div
                    key={n.id}
                    onClick={() => {
                      if (n.action_tab) {
                        setActiveTab(n.action_tab);
                        setNotifsDrawerOpen(false);
                      }
                    }}
                    className={`p-3.5 rounded-xl border text-xs cursor-pointer transition ${
                      n.is_read
                        ? 'border-slate-800 bg-slate-950/50 text-slate-400 studio-surface-muted'
                        : 'border-rose-500/35 bg-rose-500/10 text-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-medium text-rose-400">{n.notif_type}</span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(n.created_at).toLocaleString()}
                      </span>
                    </div>
                    <div className="font-semibold text-sm">{n.title}</div>
                    <div className="text-xs mt-0.5 leading-relaxed">{n.body}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
