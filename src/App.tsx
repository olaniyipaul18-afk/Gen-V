import React, { useEffect, useState, useCallback } from 'react';
import {
  LayoutDashboard,
  Zap,
  TrendingUp,
  Users,
  Compass,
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
  PlusCircle,
  Sparkles,
  PauseCircle,
} from 'lucide-react';
import { BrandLogo, RankBadge, StatusBadge } from './components/BrandLogo';
import {
  GoogleAuthButton,
  PrimaryAccountBadge,
} from './components/GoogleOAuthAndPassword';
import { apiFetch, getStoredToken, setStoredToken } from './lib/api';
import { LandingPage } from './views/LandingPage';
import { WaitlistView } from './views/WaitlistView';
import { ResetPasswordView } from './views/ResetPasswordView';
import { OnboardingWizard } from './views/OnboardingWizard';
import { PaymentVerificationHoldView } from './views/PaymentVerificationHoldView';
import { PaymentAwaitingApprovalView } from './views/PaymentAwaitingApprovalView';
import { CreatorDashboard } from './views/CreatorDashboard';
import { DailyActionsView } from './views/DailyActionsView';
import { MyGrowthView } from './views/MyGrowthView';
import { PodAndDiscoveryView } from './views/PodAndDiscoveryView';
import { PodLeaderStudioView } from './views/PodLeaderStudioView';
import { AdminDashboardView } from './views/AdminDashboardView';
import { ProfileAndRulesView } from './views/ProfileAndRulesView';
import { FoundersPortalView } from './views/FoundersPortalView';
import { PrivacyPolicyView } from './views/PrivacyPolicyView';
import { TermsOfServiceView } from './views/TermsOfServiceView';

function isPrivacyPolicyRoutePath(): boolean {
  return window.location.pathname.replace(/\/+$/, '').toLowerCase() === '/privacy-policy';
}

function isTermsRoutePath(): boolean {
  return window.location.pathname.replace(/\/+$/, '').toLowerCase() === '/terms';
}

function isFoundersRoutePath(): boolean {
  const path = window.location.pathname.replace(/\/+$/, '');
  return path === '/founders';
}

function isUserSubscriptionActive(u: any): boolean {
  if (!u) return false;
  const roles: string[] = Array.isArray(u.roles) ? u.roles : [];
  if (
    roles.includes('founder') ||
    roles.includes('community_admin') ||
    roles.includes('admin_moderator')
  ) {
    return true;
  }
  if (u.membership_status === 'WAIVED') return true;
  if (u.membership_status === 'ACTIVE') {
    if (!u.subscription_expires_at) return true;
    return Date.parse(u.subscription_expires_at) > Date.now();
  }
  return false;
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
  // View shown on the public landing (when not signed in): 'home' | 'waitlist'
  const [landingView, setLandingView] = useState<'home' | 'waitlist'>(() =>
    window.location.hash === '#waitlist' ? 'waitlist' : 'home'
  );
  // Standalone password-reset view, activated by the #reset-password=<token> link
  const [passwordResetActive, setPasswordResetActive] = useState<boolean>(() =>
    /[#&?]reset-password=/.test(window.location.hash)
  );
  const [dashboard, setDashboard] = useState<any | null>(null);
  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState('');
  const [awaitingApprovalEmail, setAwaitingApprovalEmail] = useState<string>('');
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Add Account Google OAuth modal state
  const [addAccountModalOpen, setAddAccountModalOpen] = useState(false);
  const [addAccountError, setAddAccountError] = useState<string>('');

  // Global Header Modals/Drawers: Rules & Notifications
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

  // Update the document title for public legal pages (SEO)
  useEffect(() => {
    const setTitle = (title: string) => {
      document.title = title;
    };
    if (isPrivacyPolicyRoutePath()) {
      setTitle('Privacy Policy — Gen V');
      return;
    }
    if (isTermsRoutePath()) {
      setTitle('Terms of Service — Gen V');
      return;
    }
    if (isFoundersRoutePath()) {
      setTitle('Founders Portal — Gen V');
      return;
    }
    setTitle('Gen V — YouTube Creator Community & Growth OS');
  }, []);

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
      const meRes = await apiFetch('/auth/me');
      setUser(meRes.user);
      if (meRes.user?.onboarding_completed && isUserSubscriptionActive(meRes.user)) {
        const dashRes = await apiFetch('/dashboard');
        setDashboard(dashRes);
      } else {
        setDashboard(null);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    (async () => {
      // Check Google OAuth redirect parameters first
      const params = new URLSearchParams(window.location.search);
      const oauthToken = params.get('oauth_token');
      const oauthErr = params.get('oauth_error');
      const paymentAwaitingApproval = params.get('payment_awaiting_approval');
      const pendingEmail = params.get('pending_email') || '';
      if (paymentAwaitingApproval === '1' && pendingEmail) {
        setAwaitingApprovalEmail(decodeURIComponent(pendingEmail));
      }
      if (oauthToken) {
        setStoredToken(oauthToken);
        window.history.replaceState({}, '', window.location.pathname);
      } else if (oauthErr) {
        setBootError(oauthErr);
        window.history.replaceState({}, '', window.location.pathname);
      }

      await loadPublicOverview();
      const existingToken = getStoredToken();
      if (existingToken) {
        try {
          const meRes = await apiFetch('/auth/me');
          setUser(meRes.user);
          if (meRes.user?.onboarding_completed && isUserSubscriptionActive(meRes.user)) {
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
    if (loggedInUser?.onboarding_completed && isUserSubscriptionActive(loggedInUser)) {
      const dashRes = await apiFetch('/dashboard');
      setDashboard(dashRes);
      setActiveTab('dashboard');
    } else {
      setDashboard(null);
    }
  }

  async function handleSwitchLinkedAccount(targetUserId: string) {
    if (!targetUserId || targetUserId === user?.id) return;
    try {
      const res = await apiFetch('/accounts/switch', {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      if (res.token) setStoredToken(res.token);
      setUser(res.user);
      if (res.user?.onboarding_completed && isUserSubscriptionActive(res.user)) {
        const dashRes = await apiFetch('/dashboard');
        setDashboard(dashRes);
        setActiveTab('dashboard');
      } else {
        setDashboard(null);
      }
    } catch {
      // ignore
    }
  }

  function handleStartAddAccount() {
    if (!user) return;
    setAddAccountError('');
    setAddAccountModalOpen(true);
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

  if (passwordResetActive) {
    return (
      <ResetPasswordView
        theme={theme}
        onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        onBack={() => {
          window.history.replaceState({}, '', window.location.pathname + '#reality');
          setPasswordResetActive(false);
        }}
      />
    );
  }

  // Public legal pages — accessible with or without an account.
  if (isPrivacyPolicyRoutePath()) {
    return (
      <PrivacyPolicyView
        theme={theme}
        onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      />
    );
  }
  if (isTermsRoutePath()) {
    return (
      <TermsOfServiceView
        theme={theme}
        onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      />
    );
  }

  if (!user) {
    // Sign-in blocked because payment is awaiting Founder approval
    if (awaitingApprovalEmail) {
      return (
        <PaymentAwaitingApprovalView
          email={awaitingApprovalEmail}
          theme={theme}
          onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          onDismiss={() => {
            setAwaitingApprovalEmail('');
            window.history.replaceState({}, '', window.location.pathname);
          }}
        />
      );
    }
    return (
      landingView === 'waitlist' ? (
        <WaitlistView
          theme={theme}
          onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          onBack={() => {
            window.history.replaceState({}, '', window.location.pathname + '#reality');
            setLandingView('home');
          }}
        />
      ) : (
        <LandingPage
          overview={publicOverview}
          onAuthenticated={handleAuthenticated}
          theme={theme}
          onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          initialAuthError={bootError}
          onJoinWaitlist={() => {
            window.history.replaceState({}, '', window.location.pathname + '#waitlist');
            setLandingView('waitlist');
          }}
        />
      )
    );
  }

  if (!user.onboarding_completed) {
    return (
      <OnboardingWizard
        user={user}
        niches={publicOverview?.niches || []}
        subscriptionPlans={publicOverview?.subscriptionPlans || []}
        onUpdatedUser={async (updatedUser) => {
          setUser(updatedUser);
          if (updatedUser?.onboarding_completed && isUserSubscriptionActive(updatedUser)) {
            const dash = await apiFetch('/dashboard');
            setDashboard(dash);
            setActiveTab('dashboard');
          } else {
            setDashboard(null);
          }
        }}
        onSwitchLinkedAccount={handleSwitchLinkedAccount}
        onLogout={handleLogout}
      />
    );
  }

  // Strictly block dashboard, assignments, pods, and community features until Founder confirms payment
  if (!isUserSubscriptionActive(user)) {
    return (
      <PaymentVerificationHoldView
        user={user}
        onRefreshUser={refreshDashboard}
        onSwitchLinkedAccount={handleSwitchLinkedAccount}
        onLogout={handleLogout}
      />
    );
  }

  const roles: string[] = user.roles || ['creator'];
  const isPodLeader =
    roles.includes('pod_leader') || roles.includes('community_admin') || roles.includes('founder');
  const isAdmin =
    roles.includes('admin_moderator') || roles.includes('community_admin') || roles.includes('founder');

  const pendingActionsToday = (dashboard?.assignments || []).filter(
    (a: any) => a.status === 'PENDING'
  ).length;
  const unreadNotifs = Number(user.unread_notifications || 0);
  const linkedAccounts: any[] = Array.isArray(user.linked_accounts) ? user.linked_accounts : [];

  // Academy and Events removed from Side Navigation (Part 13.3)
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
    ...(isPodLeader ? [{ id: 'pod-leader', label: 'Pod Leader', icon: ShieldCheck }] : []),
    ...(isAdmin ? [{ id: 'admin', label: 'Admin', icon: Sliders }] : []),
    { id: 'profile', label: 'Account Settings', icon: UserCircle },
  ];

  const nextAccountNum = Math.max(2, linkedAccounts.length + 1);
  const discCfg = publicOverview?.multiAccountDiscount;
  let nextDiscountPct = 0;
  if (discCfg?.enabled && Array.isArray(discCfg?.tiers)) {
    const matched = [...discCfg.tiers]
      .sort((a: any, b: any) => b.accountNumber - a.accountNumber)
      .find((t: any) => nextAccountNum >= t.accountNumber);
    if (matched) nextDiscountPct = Number(matched.discountPct || 0);
  }
  const discountNote =
    nextDiscountPct > 0
      ? `Linked Account #${nextAccountNum} under your Primary Account qualifies for a ${nextDiscountPct}% multi-account subscription discount.`
      : `Linked Account #${nextAccountNum} will be connected under your Primary Account (${user.display_name}) so you can switch between your YouTube channels anytime.`;

  return (
    <div className="min-h-screen studio-bg bg-[#090A0F] text-slate-100 flex flex-col">
      {/* Global Sticky Header */}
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
          <PrimaryAccountBadge
            isPrimaryAccount={user.is_primary_account}
            accountSequence={user.account_sequence}
            className="hidden sm:inline-flex"
          />
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Linked Multi-Account Switcher (only between user's own Primary & Linked Secondary accounts) */}
          {linkedAccounts.length > 1 && (
            <select
              value={user.id}
              onChange={(e) => handleSwitchLinkedAccount(e.target.value)}
              className="hidden md:block px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-medium text-sky-300"
              title="Switch between your linked YouTube accounts"
            >
              {linkedAccounts.map((acc: any) => (
                <option key={acc.id} value={acc.id}>
                  {acc.is_primary_account ? 'Primary' : `Account #${acc.account_sequence}`}:{' '}
                  {acc.channel_name || acc.display_name}
                </option>
              ))}
            </select>
          )}

          {/* Add Account Button (replaces old Switch Demo Account UI — Part 4) */}
          <button
            onClick={handleStartAddAccount}
            title="Add another YouTube channel account under your Primary Account"
            className="px-2.5 py-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-medium inline-flex items-center gap-1.5 transition"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Add Account</span>
          </button>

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
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 mb-4 studio-surface-muted space-y-1.5">
            <div className="flex items-center justify-between">
              <PrimaryAccountBadge
                isPrimaryAccount={user.is_primary_account}
                accountSequence={user.account_sequence}
              />
              <StatusBadge status={user.member_status || 'ACTIVE'} />
            </div>
            <div className="text-xs font-medium text-slate-200 truncate">
              {dashboard?.pod?.name ||
                user.pod_name ||
                (user.pod_number ? `Pod ${String(user.pod_number).padStart(2, '0')}` : 'Pod 01')}
            </div>
            <div className="text-[11px] text-slate-400">
              GEN V Progress: {(dashboard?.creator?.genv_subscribers_acquired ?? user.genv_subscribers_acquired ?? 0).toLocaleString()} / 1,000
            </div>

            {linkedAccounts.length > 1 && (
              <div className="pt-1.5 border-t border-slate-800/80">
                <label className="block text-[10px] text-slate-500 mb-1">Switch Linked Account</label>
                <select
                  value={user.id}
                  onChange={(e) => handleSwitchLinkedAccount(e.target.value)}
                  className="w-full px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-sky-300"
                >
                  {linkedAccounts.map((acc: any) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.is_primary_account ? 'Primary' : `#${acc.account_sequence}`}:{' '}
                      {acc.channel_name || acc.display_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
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
          {publicOverview?.config?.activitiesFrozen && (
            <div className="mb-5 flex items-start gap-3 p-4 rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 to-rose-500/10 studio-surface">
              <PauseCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-bold text-amber-200">
                  GEN V Activities Are Currently On Hold
                </div>
                <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                  Daily subscriber assignments and member activity will be fully operational by January. Your
                  account is set up and ready — assignments and activity submissions will begin once activities
                  launch.
                </p>
              </div>
            </div>
          )}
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

          {activeTab === 'pod-leader' && isPodLeader && <PodLeaderStudioView />}

          {activeTab === 'admin' && isAdmin && (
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
              onStartAddAccount={handleStartAddAccount}
              onSwitchLinkedAccount={handleSwitchLinkedAccount}
              onLoggedOut={handleLogout}
            />
          )}
        </main>
      </div>

      {/* Add Secondary Account via Genuine Google OAuth Modal */}
      {addAccountModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#11131C] border border-slate-800 p-6 shadow-2xl space-y-4 studio-surface">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Add Secondary YouTube Account</h3>
              <button
                type="button"
                onClick={() => setAddAccountModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{discountNote}</p>
            {addAccountError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
                {addAccountError}
              </div>
            )}
            <GoogleAuthButton
              intent="add_account"
              variant="brand"
              onError={(msg) => setAddAccountError(msg)}
            />
          </div>
        </div>
      )}

      {/* Global Rules Slide-Over Drawer */}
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

      {/* Global Notifications Slide-Over Drawer */}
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
                      if (n.action_tab && n.action_tab !== 'notifications') {
                        const mappedTab =
                          n.action_tab === 'pod_studio' ? 'pod-leader' : n.action_tab;
                        setActiveTab(mappedTab);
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
