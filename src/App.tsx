import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  CheckSquare,
  TrendingUp,
  Users,
  GraduationCap,
  ShieldCheck,
  Sliders,
  Bell,
  User,
  LogOut,
  Sun,
  Moon,
  Menu,
  X,
  Globe,
  RefreshCw,
} from 'lucide-react';
import { BrandLogo, DemoBadge, RankBadge } from './components/BrandLogo';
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

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return (localStorage.getItem('genv_theme') as 'dark' | 'light') || 'dark';
    } catch {
      return 'dark';
    }
  });

  const [booting, setBooting] = useState(true);
  const [publicOverview, setPublicOverview] = useState<any>(null);
  const [user, setUser] = useState<any>(null);
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [profileSubTab, setProfileSubTab] = useState<'notifications' | 'profile' | 'billing' | 'rules'>('profile');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showPublicLanding, setShowPublicLanding] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    if (theme === 'light') {
      html.classList.remove('dark');
      html.classList.add('light');
    } else {
      html.classList.remove('light');
      html.classList.add('dark');
    }
    try {
      localStorage.setItem('genv_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  async function loadPublicOverview() {
    try {
      const pub = await apiFetch('/public/overview');
      setPublicOverview(pub);
    } catch (e) {
      console.error('Public overview error:', e);
    }
  }

  async function loadAuthenticatedDashboard() {
    try {
      const dash = await apiFetch('/dashboard');
      setDashboardData(dash);
    } catch (e) {
      console.error('Dashboard load error:', e);
    }
  }

  useEffect(() => {
    (async () => {
      await loadPublicOverview();
      if (getStoredToken()) {
        try {
          const me = await apiFetch('/auth/me');
          if (me?.user) {
            setUser(me.user);
            if (me.user.onboarding_completed) {
              await loadAuthenticatedDashboard();
            }
          }
        } catch {
          setStoredToken(null);
        }
      }
      setBooting(false);
    })();
  }, []);

  async function handleUserAuthenticated(authenticatedUser: any) {
    setUser(authenticatedUser);
    setShowPublicLanding(false);
    setActiveTab('dashboard');
    if (authenticatedUser?.onboarding_completed) {
      await loadAuthenticatedDashboard();
    }
  }

  async function handleQuickRoleSwitch(demoEmail: string) {
    const res = await apiFetch('/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ email: demoEmail }),
    });
    setStoredToken(res.token);
    setUser(res.user);
    setShowPublicLanding(false);

    if (demoEmail === 'podleader@genv.africa') {
      setActiveTab('pod-leader');
    } else if (demoEmail === 'admin@genv.africa' || demoEmail === 'moderator@genv.africa') {
      setActiveTab('admin');
    } else {
      setActiveTab('dashboard');
    }
    await loadAuthenticatedDashboard();
  }

  async function handleLogout() {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setStoredToken(null);
    setUser(null);
    setDashboardData(null);
    setShowPublicLanding(false);
  }

  async function refreshAllUserContext() {
    const [me] = await Promise.all([apiFetch('/auth/me'), loadAuthenticatedDashboard()]);
    if (me?.user) setUser(me.user);
  }

  function toggleTheme() {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }

  if (booting) {
    return (
      <div className="min-h-screen studio-bg bg-[#090A0F] text-slate-100 flex flex-col items-center justify-center gap-3">
        <BrandLogo size="lg" />
        <div className="text-xs text-slate-400 flex items-center gap-2">
          <RefreshCw className="w-3.5 h-3.5 animate-spin text-rose-500" />
          Initializing GEN V Creator Growth OS…
        </div>
      </div>
    );
  }

  // Show Public Landing Page when unauthenticated or explicitly viewing Landing
  if (!user || showPublicLanding) {
    return (
      <LandingPage
        overview={publicOverview}
        onAuthenticated={handleUserAuthenticated}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  // Send newly registered creators into the 5-step Onboarding Wizard (MVP.pdf §4 & §5)
  if (!user.onboarding_completed) {
    return (
      <OnboardingWizard
        user={user}
        niches={publicOverview?.niches || []}
        tracks={publicOverview?.tracks || []}
        onUpdatedUser={async (updated) => {
          setUser(updated);
          if (updated?.onboarding_completed) {
            await loadAuthenticatedDashboard();
          }
        }}
        onLogout={handleLogout}
      />
    );
  }

  const roles: string[] = user.roles || ['creator'];
  const isPodLeader =
    roles.includes('pod_leader') ||
    roles.includes('admin_moderator') ||
    roles.includes('community_admin');
  const isAdminOrMod = roles.includes('admin_moderator') || roles.includes('community_admin');

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'actions', label: 'Daily Actions (3/d)', icon: CheckSquare },
    { id: 'growth', label: 'My Growth (0→1K)', icon: TrendingUp },
    { id: 'pod', label: 'My Pod & Discovery', icon: Users },
    { id: 'academy', label: 'Academy & Events', icon: GraduationCap },
    ...(isPodLeader ? [{ id: 'pod-leader', label: 'Pod Leader Studio', icon: ShieldCheck }] : []),
    ...(isAdminOrMod ? [{ id: 'admin', label: 'Admin & Moderation', icon: Sliders }] : []),
    { id: 'profile', label: 'Profile & Rules', icon: User },
  ];

  return (
    <div className="min-h-screen studio-bg bg-[#090A0F] text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar (MVP.pdf §7) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-800/80 bg-[#0D0F17] z-30 studio-surface">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80">
          <BrandLogo size="md" />
          <button
            onClick={() => setShowPublicLanding(true)}
            title="Preview Public Landing Page"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/60"
          >
            <Globe className="w-4 h-4" />
          </button>
        </div>

        {/* User Mini Card */}
        <div className="p-4 border-b border-slate-800/80">
          <div className="flex items-center justify-between gap-1 mb-1">
            <span className="font-bold text-sm truncate">{user.display_name}</span>
            {user.is_demo && <DemoBadge />}
          </div>
          <div className="flex items-center justify-between gap-2">
            <RankBadge rank={user.current_rank} />
            <span className="text-xs font-mono text-emerald-400 font-bold">
              {Number(user.subscribers_count || 0).toLocaleString()} / 1K
            </span>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id === 'profile') setProfileSubTab('profile');
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition ${
                  active
                    ? 'bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white shadow-md shadow-rose-600/20'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                }`}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Sidebar Footer */}
        <div className="p-3 border-t border-slate-800/80 space-y-2">
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-800 hover:border-rose-500/40 text-xs font-semibold text-slate-400 hover:text-rose-400 transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen pb-20 lg:pb-8">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-6 border-b border-slate-800/80 bg-[#090A0F]/85 backdrop-blur-xl flex items-center justify-between gap-3 studio-surface">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-800 text-slate-300"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="lg:hidden">
              <BrandLogo size="sm" />
            </div>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400">
              <span>{user.pod_name || 'Cohort 1'}</span>
              <span>·</span>
              <span className="text-emerald-400 font-semibold">
                Reciprocity: {user.reciprocity_balance > 0 ? `+${user.reciprocity_balance}` : user.reciprocity_balance}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Quick Demo Role Switcher so reviewers can test all 4 roles effortlessly */}
            <select
              value={user.is_demo ? user.email : ''}
              onChange={(e) => e.target.value && handleQuickRoleSwitch(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-200 max-w-[175px] sm:max-w-none"
              title="Switch Demo Role Instantly"
            >
              {!user.is_demo && <option value="">Signed in: {user.display_name}</option>}
              <option value="creator@genv.africa">Switch: Demo Creator (247 Subs)</option>
              <option value="podleader@genv.africa">Switch: Demo Pod Leader</option>
              <option value="moderator@genv.africa">Switch: Demo Moderator</option>
              <option value="admin@genv.africa">Switch: Demo Admin (Full Control)</option>
              <option value="paused@genv.africa">Switch: Paused Member State</option>
            </select>

            {/* Notifications Bell */}
            <button
              onClick={() => {
                setProfileSubTab('notifications');
                setActiveTab('profile');
              }}
              className="relative p-2 rounded-xl border border-slate-800 hover:border-slate-700 text-slate-300"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {(user.unread_notifications || 0) > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white keep-white text-[10px] font-black flex items-center justify-center">
                  {user.unread_notifications}
                </span>
              )}
            </button>

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-xl border border-slate-800 hover:border-slate-700 text-slate-300"
              title="Toggle Dark / Light Studio Theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Active View Container */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
          {activeTab === 'dashboard' && (
            <CreatorDashboard
              data={dashboardData}
              user={user}
              onNavigate={(t) => setActiveTab(t)}
              onRefresh={refreshAllUserContext}
            />
          )}

          {activeTab === 'actions' && (
            <DailyActionsView
              dashboardData={dashboardData}
              onRefresh={refreshAllUserContext}
            />
          )}

          {activeTab === 'growth' && <MyGrowthView currentUserId={user.id} />}

          {activeTab === 'pod' && (
            <PodAndDiscoveryView
              niches={publicOverview?.niches || []}
              currentUserId={user.id}
            />
          )}

          {activeTab === 'academy' && (
            <AcademyAndCommunityView niches={publicOverview?.niches || []} />
          )}

          {activeTab === 'pod-leader' && isPodLeader && <PodLeaderStudioView />}

          {activeTab === 'admin' && isAdminOrMod && (
            <AdminDashboardView
              user={user}
              niches={publicOverview?.niches || []}
              onReloadPublicMeta={loadPublicOverview}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileAndRulesView
              user={user}
              initialSubTab={profileSubTab}
              onUpdatedUser={setUser}
              onLoggedOut={handleLogout}
            />
          )}
        </main>
      </div>

      {/* Mobile Slide-Out Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-black/75 backdrop-blur-sm flex">
          <div className="w-72 max-w-[85vw] bg-[#11131C] h-full p-5 flex flex-col justify-between border-r border-slate-800 studio-surface">
            <div>
              <div className="flex items-center justify-between mb-6">
                <BrandLogo size="sm" />
                <button onClick={() => setMobileMenuOpen(false)}>
                  <X className="w-5 h-5 text-slate-400" />
                </button>
              </div>
              <div className="space-y-1">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold ${
                      activeTab === item.id
                        ? 'bg-rose-600 text-white keep-white'
                        : 'text-slate-300 hover:bg-slate-800/60'
                    }`}
                  >
                    <item.icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-4 border-t border-slate-800">
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowPublicLanding(true);
                }}
                className="w-full py-2 rounded-xl border border-slate-800 text-xs font-semibold text-slate-300"
              >
                Public Landing Page
              </button>
              <button
                onClick={handleLogout}
                className="w-full py-2 rounded-xl bg-rose-500/15 text-rose-400 text-xs font-bold"
              >
                Sign Out
              </button>
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Deliberate Mobile Bottom Navigation Bar (MVP.pdf §7 & §23) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 border-t border-slate-800 bg-[#0D0F17]/95 backdrop-blur-xl grid grid-cols-5 px-1 studio-surface">
        {[
          { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
          { id: 'actions', label: '3 Actions', icon: CheckSquare },
          { id: 'growth', label: '0→1,000', icon: TrendingUp },
          { id: 'pod', label: 'Pod', icon: Users },
          { id: 'academy', label: 'Academy', icon: GraduationCap },
        ].map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold ${
                active ? 'text-rose-500' : 'text-slate-400'
              }`}
            >
              <item.icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
