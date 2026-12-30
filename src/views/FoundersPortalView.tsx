import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Bell,
  Building2,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Crown,
  Download,
  Eye,
  FileBarChart,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Mail,
  Megaphone,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  RotateCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { BrandLogo, RankBadge, StatusBadge } from '../components/BrandLogo';
import { PasswordInput, PrimaryAccountBadge } from '../components/GoogleOAuthAndPassword';
import {
  foundersApiFetch,
  getStoredFoundersToken,
  setStoredFoundersToken,
} from '../lib/api';

interface FoundersPortalProps {
  theme: 'dark' | 'light';
  onExitPortal: () => void;
}

// Small presentational helpers for the user-profile modal (Modification 2).
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">
        {title}
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">{children}</div>
    </div>
  );
}

function Field({ label, value }: { label: string; value?: string | number | null }) {
  const display =
    value === null || value === undefined || value === '' ? 'Not provided' : String(value);
  const missing = value === null || value === undefined || value === '';
  return (
    <div className="min-w-0">
      <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`text-sm break-words ${missing ? 'text-slate-600 italic' : 'text-slate-200'}`}>
        {display}
      </div>
    </div>
  );
}

export function FoundersPortalView({ onExitPortal }: FoundersPortalProps) {
  const [founder, setFounder] = useState<any | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  // Isolated Login & Secure Two-Founder Initial Setup state (Zero hardcoded credentials!)
  const [authTab, setAuthTab] = useState<'login' | 'setup'>('login');
  const [setupStatus, setSetupStatus] = useState<{
    configuredFoundersCount: number;
    maxFounders: number;
    setupAvailable: boolean;
    setupKeyEnvConfigured: boolean;
  } | null>(null);
  const [setupKey, setSetupKey] = useState('');
  const [setupFullName, setSetupFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authErr, setAuthErr] = useState<string | null>(null);

  // Executive tabs (includes dedicated Payment Verification Dashboard!)
  const [tab, setTab] = useState<
    'payments' | 'overview' | 'broadcasts' | 'users' | 'admins_pods' | 'pricing' | 'logs' | 'settings'
  >('payments');
  const [data, setData] = useState<any>(null);
  // Launch-hold flag from system_settings (founder-controlled activity freeze).
  const activitiesFrozen =
    data?.settings?.find((s: any) => s.key === 'activities_frozen')?.value_json?.value === true;
  const [loadingData, setLoadingData] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Payment Verification Dashboard state
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<
    'ALL' | 'PENDING_VERIFICATION' | 'APPROVED' | 'REJECTED'
  >('ALL');
  const [paymentSearch, setPaymentSearch] = useState('');
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [decidingPaymentId, setDecidingPaymentId] = useState<string | null>(null);
  const [receiptModal, setReceiptModal] = useState<{
    open: boolean;
    loading: boolean;
    blobUrl: string;
    submission: any | null;
    error: string;
  }>({ open: false, loading: false, blobUrl: '', submission: null, error: '' });

  // Bank Transfer Account Config state
  const [bankAccountName, setBankAccountName] = useState('House Of Creations Business Network');
  const [bankName, setBankName] = useState('Moniepoint');
  const [bankAccountNumber, setBankAccountNumber] = useState('6289509752');
  const [bankInstructions, setBankInstructions] = useState(
    'Make payment to the bank account displayed above. After completing your transfer, upload a screenshot of your successful payment for verification.'
  );

  // Founder Email Notification Sender Config state (Gmail App Password / Custom SMTP / Resend API)
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [emailProvider, setEmailProvider] = useState('GMAIL_SMTP');
  const [emailFromName, setEmailFromName] = useState('GEN V');
  const [emailFromEmail, setEmailFromEmail] = useState('');
  const [emailSmtpHost, setEmailSmtpHost] = useState('smtp.gmail.com');
  const [emailSmtpPort, setEmailSmtpPort] = useState(465);
  const [emailSmtpSecure, setEmailSmtpSecure] = useState(true);
  const [emailSmtpUser, setEmailSmtpUser] = useState('');
  const [emailSmtpPassword, setEmailSmtpPassword] = useState('');
  const [emailResendApiKey, setEmailResendApiKey] = useState('');
  const [emailTestTarget, setEmailTestTarget] = useState('');
  const [emailTestBusy, setEmailTestBusy] = useState(false);
  const [emailTestResult, setEmailTestResult] = useState<string>('');

  // Founder/Admin leader-notification recipient config
  const [leaderEventTypes, setLeaderEventTypes] = useState<string[]>([
    'payment_awaiting_verification',
    'payment_verified',
    'payment_rejected',
  ]);
  const [leaderRecipientIds, setLeaderRecipientIds] = useState<string[]>([]);
  const [leaderNotifyBusy, setLeaderNotifyBusy] = useState(false);
  const [leaderNotifyMsg, setLeaderNotifyMsg] = useState<string>('');

  // In-App Leader Alerts (notification bell + drawer) — no leader alert emails
  const [notifsOpen, setNotifsOpen] = useState(false);
  const [notifsList, setNotifsList] = useState<any[]>([]);
  const [notifUnreadCount, setNotifUnreadCount] = useState(0);
  const [notifBusy, setNotifBusy] = useState(false);

  // Account / Credentials settings (Founder self-service email + password update)
  const [curPassword, setCurPassword] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [credBusy, setCredBusy] = useState(false);
  const [credMsg, setCredMsg] = useState<string>('');

  // Create / Appoint New Admin state
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');

  // User search & Founder-exclusive Subscriber Override / Pod Move
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [accountStatusFilter, setAccountStatusFilter] = useState('ALL');

  // Modification 2 — clickable user profile modal
  const [profileUser, setProfileUser] = useState<any | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  // Modification 3 — data export
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Broadcast review notes
  const [broadcastReasons, setBroadcastReasons] = useState<Record<string, string>>({});

  // Direct Executive Broadcast
  const [bScope, setBScope] = useState('ALL_CREATORS');
  const [bSubject, setBSubject] = useState('');
  const [bBody, setBBody] = useState('');

  // Editable Pricing, Multi-Account Discounts, Referral & Rotation configs
  const [plansEdit, setPlansEdit] = useState<any[]>([]);
  const [discountEnabled, setDiscountEnabled] = useState(false);
  const [discountAcct2, setDiscountAcct2] = useState(0);
  const [discountAcct3, setDiscountAcct3] = useState(0);
  const [discountAcct4, setDiscountAcct4] = useState(0);
  const [referralEnabled, setReferralEnabled] = useState(true);
  const [valuePerReferral, setValuePerReferral] = useState(1);
  const [autoRotationEnabled, setAutoRotationEnabled] = useState(true);
  const [rotationIntervalDays, setRotationIntervalDays] = useState(90);

  // Admin 6-Pod assignment text inputs (comma-separated pod numbers)
  const [adminPodInputs, setAdminPodInputs] = useState<Record<string, string>>({});
  // Pod rename / deploy / relocate state (§3)
  const [podNameInputs, setPodNameInputs] = useState<Record<string, string>>({});
  const [deployUserInputs, setDeployUserInputs] = useState<Record<string, string>>({});
  const [relocateFrom, setRelocateFrom] = useState<{ userId: string; podName: string } | null>(null);
  const [relocateTo, setRelocateTo] = useState('');

  async function loadOverview() {
    setLoadingData(true);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch('/founders/overview');
      setData(res);

          const admMap: Record<string, string> = {};
          for (const u of res.users || []) {
            if (Array.isArray(u.supervised_pod_numbers)) {
              admMap[u.user_id] = u.supervised_pod_numbers.join(', ');
            }
          }
          setAdminPodInputs(admMap);

      setPlansEdit(res.subscriptionPlans || []);
      const disc = res.multiAccountDiscounts || { enabled: false, tiers: [] };
      setDiscountEnabled(Boolean(disc.enabled));
      const t2 = (disc.tiers || []).find((t: any) => Number(t.accountNumber) === 2);
      const t3 = (disc.tiers || []).find((t: any) => Number(t.accountNumber) === 3);
      const t4 = (disc.tiers || []).find((t: any) => Number(t.accountNumber) >= 4);
      setDiscountAcct2(Number(t2?.discountPct || 0));
      setDiscountAcct3(Number(t3?.discountPct || 0));
      setDiscountAcct4(Number(t4?.discountPct || 0));

      setReferralEnabled(res.referralConfig?.enabled !== false);
      setValuePerReferral(Number(res.referralConfig?.valuePerReferral ?? 1));

      setAutoRotationEnabled(res.podRotation?.config?.autoRotationEnabled !== false);
      setRotationIntervalDays(Number(res.podRotation?.config?.intervalDays ?? 90));

      if (res.bankTransferConfig) {
        setBankAccountName(
          res.bankTransferConfig.accountName || 'House Of Creations Business Network'
        );
        setBankName(res.bankTransferConfig.bankName || 'Moniepoint');
        setBankAccountNumber(res.bankTransferConfig.accountNumber || '6289509752');
        setBankInstructions(
          res.bankTransferConfig.instructions ||
            'Make payment to the bank account displayed above. After completing your transfer, upload a screenshot of your successful payment for verification.'
        );
      }

      // Populate Founder email notification sender config without reverting saved values
      const ecfg = res.emailNotificationConfig || {};
      setEmailEnabled(ecfg.enabled !== false);
      setEmailProvider(ecfg.provider || 'GMAIL_SMTP');
      setEmailFromName(ecfg.fromName || 'GEN V');
      setEmailFromEmail(ecfg.fromEmail || '');
      setEmailSmtpHost(ecfg.smtpHost || 'smtp.gmail.com');
      setEmailSmtpPort(Number(ecfg.smtpPort || 465));
      setEmailSmtpSecure(ecfg.smtpSecure !== false);
      setEmailSmtpUser(ecfg.smtpUser || '');
      setEmailResendApiKey(ecfg.resendApiKey || '');
      setEmailTestTarget('');
      setEmailTestResult(ecfg.configured ? 'Configured — outbound emails are active.' : '');

      // Populate leader-notification recipient config
      const lcfg = res.leaderNotificationConfig || {};
      if (Array.isArray(lcfg.eventTypes) && lcfg.eventTypes.length > 0) {
        setLeaderEventTypes(lcfg.eventTypes as string[]);
      }
      setLeaderRecipientIds(Array.isArray(lcfg.recipientUserIds) ? (lcfg.recipientUserIds as string[]) : []);
    } catch (e: any) {
      setErrorMsg(e.message);
    } finally {
      setLoadingData(false);
    }
  }

  async function loadNotifications() {
    try {
      const res = await foundersApiFetch('/founders/notifications');
      setNotifsList(res.notifications || []);
      setNotifUnreadCount(Number(res.unreadCount || 0));
    } catch {
      // ignore — notifications are non-critical
    }
  }

  async function handleMarkAllNotificationsRead() {
    setNotifBusy(true);
    try {
      await foundersApiFetch('/founders/notifications/read-all', { method: 'POST' });
      setNotifUnreadCount(0);
      setNotifsList((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch {
      // ignore
    } finally {
      setNotifBusy(false);
    }
  }

  async function refreshSetupStatus() {
    try {
      const st = await foundersApiFetch('/founders/auth/setup-status');
      setSetupStatus(st);
      if (st?.configuredFoundersCount === 0 && st?.setupAvailable) {
        setAuthTab('setup');
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    refreshSetupStatus();
    const existing = getStoredFoundersToken();
    if (!existing) {
      setCheckingAuth(false);
      return;
    }
    foundersApiFetch('/founders/me')
      .then(async (res) => {
        setFounder(res.founder);
        await loadOverview();
        await loadNotifications();
      })
      .catch(() => {
        setStoredFoundersToken(null);
        setFounder(null);
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  async function handleFounderInitialSetup(e: React.FormEvent) {
    e.preventDefault();
    setAuthBusy(true);
    setAuthErr(null);
    try {
      const res = await foundersApiFetch('/founders/auth/setup', {
        method: 'POST',
        body: JSON.stringify({
          setupKey: setupKey.trim(),
          fullName: setupFullName.trim(),
          email: email.trim(),
          password,
        }),
      });
      setStoredFoundersToken(res.token);
      setFounder(res.founder);
      setSetupKey('');
      setPassword('');
      await refreshSetupStatus();
      await loadOverview();
      setFeedback(res.message);
    } catch (err: any) {
      setAuthErr(err.message);
    } finally {
      setAuthBusy(false);
    }
  }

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

  async function handleDecideBroadcast(messageId: string, decision: 'APPROVED' | 'REJECTED') {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch(`/founders/broadcasts/${messageId}/decide`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          reason: broadcastReasons[messageId] || '',
        }),
      });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleMoveUserPod(userId: string, podId: string) {
    if (!podId) return;
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch(`/founders/users/${userId}/pod`, {
        method: 'POST',
        body: JSON.stringify({ podId }),
      });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleToggleUserRole(u: any, slug: string) {
    setFeedback(null);
    setErrorMsg(null);
    const current: string[] = Array.isArray(u.roles) ? u.roles : ['creator'];
    const has = current.includes(slug);
    let next = has ? current.filter((r) => r !== slug) : [...current, slug];
    if (next.length === 0) next = ['creator'];
    try {
      const res = await foundersApiFetch(`/founders/users/${u.user_id}/roles`, {
        method: 'POST',
        body: JSON.stringify({
          roles: next,
          reason: has ? `Removed ${slug} role` : `Appointed ${slug} role`,
        }),
      });
      setFeedback(res.message);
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
        body: JSON.stringify({ newStatus }),
      });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  // Modification 2 — open a user's complete registration profile
  async function handleOpenProfile(userId: string) {
    setProfileLoading(true);
    setProfileUser({ user_id: userId });
    try {
      const res = await foundersApiFetch(`/founders/users/${userId}/profile`);
      setProfileUser(res.user);
    } catch (e: any) {
      setErrorMsg(e.message);
      setProfileUser(null);
    } finally {
      setProfileLoading(false);
    }
  }

  function handleCloseProfile() {
    setProfileUser(null);
  }

  // Modification 3 — download the complete user dataset in the chosen format
  async function handleExport(format: 'xlsx' | 'csv' | 'pdf') {
    setExporting(true);
    setExportMenuOpen(false);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/founders/users/export?format=${format}`, {
        headers: { 'X-Founders-Token': getStoredFoundersToken() || '' },
        credentials: 'include',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || `Export failed (${res.status}).`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `GenV_Users_Export.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setFeedback(`Exported ${format.toUpperCase()} file successfully.`);
    } catch (e: any) {
      setErrorMsg(e.message);
    } finally {
      setExporting(false);
    }
  }

  async function handleSaveAdminPods(adminUserId: string) {
    setFeedback(null);
    setErrorMsg(null);
    const raw = adminPodInputs[adminUserId] || '';
    const podNumbers = raw
      .split(',')
      .map((x) => Number(x.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 30);
    try {
      const res = await foundersApiFetch(`/founders/admins/${adminUserId}/pods`, {
        method: 'POST',
        body: JSON.stringify({ podNumbers }),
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

  async function handleRenamePod(podId: string) {
    setFeedback(null);
    setErrorMsg(null);
    const newName = podNameInputs[podId];
    if (!newName || !newName.trim()) return;
    try {
      const res = await foundersApiFetch(`/founders/pods/${podId}`, {
        method: 'PUT',
        body: JSON.stringify({ name: newName.trim() }),
      });
      setFeedback(res.message);
      setPodNameInputs((prev) => ({ ...prev, [podId]: '' }));
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleDeployCreator(podId: string) {
    setFeedback(null);
    setErrorMsg(null);
    const userId = deployUserInputs[podId];
    if (!userId) return;
    try {
      const res = await foundersApiFetch(`/founders/users/${userId}/pod`, {
        method: 'POST',
        body: JSON.stringify({ podId, makeLeader: false }),
      });
      setFeedback(res.message);
      setDeployUserInputs((prev) => ({ ...prev, [podId]: '' }));
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  function handleRelocateCreator(userId: string, podName: string) {
    setFeedback(null);
    setErrorMsg(null);
    setRelocateFrom({ userId, podName });
    setRelocateTo('');
  }

  async function handleConfirmRelocate() {
    if (!relocateFrom || !relocateTo) return;
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch(`/founders/users/${relocateFrom.userId}/pod`, {
        method: 'POST',
        body: JSON.stringify({ podId: relocateTo, makeLeader: false }),
      });
      setFeedback(res.message);
      setRelocateFrom(null);
      setRelocateTo('');
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleRebalancePods() {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch('/founders/pods/rebalance', { method: 'POST' });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleSaveRotationConfig() {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch('/founders/pods/rotation-config', {
        method: 'PUT',
        body: JSON.stringify({
          autoRotationEnabled,
          intervalDays: rotationIntervalDays,
        }),
      });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleRunRotationNow() {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch('/founders/pods/rotate', { method: 'POST' });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleSavePricingAndDiscounts(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch('/founders/config/subscriptions', {
        method: 'PUT',
        body: JSON.stringify({
          plans: plansEdit,
          multiAccountDiscounts: {
            enabled: discountEnabled,
            tiers: [
              { accountNumber: 2, discountPct: discountAcct2 },
              { accountNumber: 3, discountPct: discountAcct3 },
              { accountNumber: 4, discountPct: discountAcct4 },
            ],
          },
        }),
      });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleSaveReferralConfig(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch('/founders/config/referrals', {
        method: 'PUT',
        body: JSON.stringify({
          enabled: referralEnabled,
          valuePerReferral,
        }),
      });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleExecutiveBroadcast(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch('/founders/broadcast', {
        method: 'POST',
        body: JSON.stringify({
          recipientScope: bScope,
          subject: bSubject.trim(),
          body: bBody.trim(),
        }),
      });
      setFeedback(res.message);
      setBSubject('');
      setBBody('');
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleToggleAutomationPause(pausedByAdmin: boolean) {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch('/founders/automation', {
        method: 'PUT',
        body: JSON.stringify({ pausedByAdmin }),
      });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleToggleActivitiesFrozen(frozen: boolean) {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch('/founders/settings', {
        method: 'PUT',
        body: JSON.stringify({ updates: { activities_frozen: frozen } }),
      });
      setFeedback(res.message || 'Activity freeze setting updated.');
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleOpenReceiptImage(sub: any) {
    if (receiptModal.blobUrl) {
      URL.revokeObjectURL(receiptModal.blobUrl);
    }
    setReceiptModal({
      open: true,
      loading: true,
      blobUrl: '',
      submission: sub,
      error: '',
    });
    try {
      const token = getStoredFoundersToken();
      const resp = await fetch(`/api/founders/payments/${sub.id}/receipt`, {
        method: 'GET',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}));
        throw new Error(errBody.error || `Failed to load receipt (${resp.status})`);
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      setReceiptModal({
        open: true,
        loading: false,
        blobUrl: url,
        submission: sub,
        error: '',
      });
    } catch (err: any) {
      setReceiptModal({
        open: true,
        loading: false,
        blobUrl: '',
        submission: sub,
        error: err.message || 'Could not load receipt image.',
      });
    }
  }

  function handleCloseReceiptModal() {
    if (receiptModal.blobUrl) {
      URL.revokeObjectURL(receiptModal.blobUrl);
    }
    setReceiptModal({
      open: false,
      loading: false,
      blobUrl: '',
      submission: null,
      error: '',
    });
  }

  async function handleApprovePayment(submissionId: string) {
    setFeedback(null);
    setErrorMsg(null);
    setDecidingPaymentId(submissionId);
    try {
      const res = await foundersApiFetch(`/founders/payments/${submissionId}/approve`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setFeedback(res.message);
      if (receiptModal.submission?.id === submissionId) {
        handleCloseReceiptModal();
      }
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
      await loadOverview();
    } finally {
      setDecidingPaymentId(null);
    }
  }

  async function handleRejectPayment(submissionId: string) {
    const reason = (rejectionReasons[submissionId] || '').trim();
    if (!reason) {
      setErrorMsg('Enter a rejection reason before rejecting a payment receipt.');
      return;
    }
    setFeedback(null);
    setErrorMsg(null);
    setDecidingPaymentId(submissionId);
    try {
      const res = await foundersApiFetch(`/founders/payments/${submissionId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ rejectionReason: reason }),
      });
      setFeedback(res.message);
      setRejectionReasons((prev) => ({ ...prev, [submissionId]: '' }));
      if (receiptModal.submission?.id === submissionId) {
        handleCloseReceiptModal();
      }
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
      await loadOverview();
    } finally {
      setDecidingPaymentId(null);
    }
  }

  async function handleSaveBankConfig(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch('/founders/config/bank-account', {
        method: 'PUT',
        body: JSON.stringify({
          accountName: bankAccountName.trim(),
          bankName: bankName.trim(),
          accountNumber: bankAccountNumber.trim(),
          instructions: bankInstructions.trim(),
        }),
      });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleSaveEmailConfig(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    setEmailTestResult('');
    try {
      const res = await foundersApiFetch('/founders/config/email-notifications', {
        method: 'PUT',
        body: JSON.stringify({
          enabled: emailEnabled,
          provider: emailProvider,
          fromName: emailFromName.trim(),
          fromEmail: emailFromEmail.trim(),
          smtpHost: emailSmtpHost.trim(),
          smtpPort: Number(emailSmtpPort || 465),
          smtpSecure: emailSmtpSecure,
          smtpUser: emailSmtpUser.trim(),
          smtpPassword: emailSmtpPassword,
          resendApiKey: emailResendApiKey,
        }),
      });
      setFeedback(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  async function handleSaveLeaderNotifications(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    setLeaderNotifyMsg('');
    setLeaderNotifyBusy(true);
    try {
      const res = await foundersApiFetch('/founders/config/leader-notifications', {
        method: 'PUT',
        body: JSON.stringify({
          eventTypes: leaderEventTypes,
          recipientUserIds: leaderRecipientIds,
        }),
      });
      setFeedback(res.message);
      setLeaderNotifyMsg(res.message);
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
      setLeaderNotifyMsg(e.message);
    } finally {
      setLeaderNotifyBusy(false);
    }
  }

  async function handleUpdateCredentials(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    setCredMsg('');
    setCredBusy(true);
    try {
      const res = await foundersApiFetch('/founders/account/credentials', {
        method: 'PUT',
        body: JSON.stringify({
          currentPassword: curPassword,
          newEmail: newEmail || undefined,
          newPassword: newPassword || undefined,
        }),
      });
      setFeedback(res.message);
      setCredMsg(res.message);
      setCurPassword('');
      setNewEmail('');
      setNewPassword('');
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
      setCredMsg(e.message);
    } finally {
      setCredBusy(false);
    }
  }

  async function handleSendTestEmail() {
    setFeedback(null);
    setErrorMsg(null);
    setEmailTestResult('');
    const target = emailTestTarget.trim() || data?.founderEmail || '';
    setEmailTestBusy(true);
    try {
      const res = await foundersApiFetch('/founders/config/email-notifications/test', {
        method: 'POST',
        body: JSON.stringify({ toEmail: target }),
      });
      setEmailTestResult(res.message || `Test email sent to ${target}!`);
      await loadOverview();
    } catch (e: any) {
      setEmailTestResult(e.message || 'Test email failed.');
    } finally {
      setEmailTestBusy(false);
    }
  }

  async function handleCreateAdminAccount(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await foundersApiFetch('/founders/admins/create', {
        method: 'POST',
        body: JSON.stringify({
          fullName: newAdminName.trim(),
          email: newAdminEmail.trim(),
        }),
      });
      setFeedback(res.message);
      setNewAdminName('');
      setNewAdminEmail('');
      await loadOverview();
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#090A0F] text-slate-100 flex items-center justify-center text-xs text-slate-400">
        Verifying Founders Portal session…
      </div>
    );
  }

  // Isolated Founders Portal Sign-In & Two-Founder Initial Setup (NO hardcoded credentials!)
  if (!founder) {
    const canSetup = Boolean(setupStatus?.setupAvailable);
    const configuredCount = Number(setupStatus?.configuredFoundersCount ?? 0);

    return (
      <div className="min-h-screen studio-bg bg-[#090A0F] text-slate-100 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-amber-500/35 bg-[#11131C] p-6 sm:p-8 shadow-2xl space-y-5 studio-surface">
          <div className="flex items-center justify-between">
            <BrandLogo size="sm" />
            <button
              type="button"
              onClick={onExitPortal}
              className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Return to GEN V
            </button>
          </div>

          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-sm font-bold mb-2">
              <Crown className="w-3.5 h-3.5" /> Founders Executive Access
            </div>
            <h1 className="text-xl font-bold">Founders Control Portal</h1>
            <p className="text-xs text-slate-400 mt-1">
              Restricted exclusively to the 2 authorized GEN V Founders ({configuredCount} of 2 configured).
            </p>
          </div>

          {canSetup && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('login');
                  setAuthErr(null);
                }}
                className={`py-2 rounded-lg transition ${
                  authTab === 'login'
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-400'
                }`}
              >
                Founder Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('setup');
                  setAuthErr(null);
                }}
                className={`py-2 rounded-lg transition ${
                  authTab === 'setup'
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-400'
                }`}
              >
                Initial Setup ({configuredCount}/2)
              </button>
            </div>
          )}

          {authErr && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 leading-relaxed">
              {authErr}
            </div>
          )}

          {authTab === 'setup' && canSetup ? (
            <form onSubmit={handleFounderInitialSetup} className="space-y-3.5">
              <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-300 leading-relaxed">
                Configure independent Founder account #{configuredCount + 1} of 2 using your server&apos;s{' '}
                <code className="text-amber-300">FOUNDER_SETUP_KEY</code>.
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Founder Setup Key *
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3 top-2.5 z-10 pointer-events-none" />
                  <PasswordInput
                    required
                    value={setupKey}
                    onChange={(e) => setSetupKey(e.target.value)}
                    placeholder="Enter FOUNDER_SETUP_KEY"
                    className="w-full pl-9 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Founder Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={setupFullName}
                  onChange={(e) => setSetupFullName(e.target.value)}
                  placeholder="Founder Full Name"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Founder Email *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="founder@yourdomain.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Founder Password (min 10 characters) *
                </label>
                <PasswordInput
                  required
                  minLength={10}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 10 characters"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-amber-500"
                />
              </div>

              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-rose-600 text-white keep-white font-bold text-sm shadow-lg transition"
              >
                {authBusy
                  ? 'Configuring Founder Account…'
                  : `Create Founder Account #${configuredCount + 1}`}
              </button>
            </form>
          ) : (
            <form onSubmit={handleFounderLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Founder Email *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter authorized Founder email"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Founder Password *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-2.5 z-10 pointer-events-none" />
                  <PasswordInput
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-rose-600 text-white keep-white font-bold text-sm shadow-lg transition"
              >
                {authBusy ? 'Authenticating…' : 'Sign In as Founder'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const metrics = data?.metrics || {};
  const users: any[] = data?.users || [];
  const pods: any[] = data?.pods || [];
  const broadcastQueue: any[] = data?.broadcastQueue || [];
  const reportAuditLogs: any[] = data?.reportAuditLogs || [];
  const adminActions: any[] = data?.adminActions || [];

  const adminUsers = users.filter(
    (u) =>
      !u.roles?.includes('founder') &&
      (u.roles?.includes('admin_moderator') || u.roles?.includes('community_admin'))
  );

  const filteredUsers = users.filter((u) => {
    if (roleFilter === 'FOUNDERS' && !u.roles?.includes('founder')) return false;
    if (
      roleFilter === 'ADMINS' &&
      !(u.roles?.includes('admin_moderator') || u.roles?.includes('community_admin'))
    ) {
      return false;
    }
    if (roleFilter === 'POD_LEADERS' && !u.roles?.includes('pod_leader')) return false;
    // §1.6 Status filter: All Users / Primary Accounts / Secondary Accounts / In Progress
    if (accountStatusFilter !== 'ALL') {
      if (accountStatusFilter === 'PRIMARY' && u.account_classification !== 'PRIMARY') return false;
      if (accountStatusFilter === 'SECONARY' && u.account_classification !== 'SECONARY') return false;
      if (accountStatusFilter === 'IN_PROGRESS' && u.account_classification !== 'IN_PROGRESS') return false;
    }
    if (userSearch.trim()) {
      const q = userSearch.trim().toLowerCase();
      return (
        String(u.display_name || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q) ||
        String(u.channel_name || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const pendingBroadcastCount = Number(metrics.pending_broadcasts || 0);
  const paymentSubmissions: any[] = data?.paymentSubmissions || [];
  const paymentVerificationHistory: any[] = data?.paymentVerificationHistory || [];
  const pendingPaymentsCount = paymentSubmissions.filter(
    (p) => p.verification_status === 'PENDING_VERIFICATION'
  ).length;

  const filteredPayments = paymentSubmissions.filter((sub) => {
    if (paymentStatusFilter !== 'ALL' && sub.verification_status !== paymentStatusFilter) {
      return false;
    }
    if (paymentSearch.trim()) {
      const q = paymentSearch.trim().toLowerCase();
      return (
        String(sub.user_full_name || sub.full_name || '').toLowerCase().includes(q) ||
        String(sub.user_email || '').toLowerCase().includes(q) ||
        String(sub.plan_label || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="min-h-screen studio-bg bg-[#090A0F] text-slate-100">
      <header className="sticky top-0 z-40 h-16 border-b border-amber-500/25 bg-[#0D0F17]/95 backdrop-blur-xl px-4 sm:px-6 flex items-center justify-between gap-3 studio-surface">
        <div className="flex items-center gap-3">
          <BrandLogo size="sm" />
          <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-sm font-bold inline-flex items-center gap-1">
            <Crown className="w-3.5 h-3.5" /> Founders
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden sm:inline text-xs font-medium text-slate-300">
            {founder.displayName}
          </span>
          <button
            type="button"
            onClick={() => {
              loadNotifications();
              setNotifsOpen(true);
            }}
            className="p-2 rounded-lg border border-slate-800 text-slate-300 hover:text-white relative"
            title="Notifications"
          >
            <Bell className="w-4 h-4" />
            {notifUnreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-sm font-bold flex items-center justify-center">
                {notifUnreadCount > 9 ? '9+' : notifUnreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              loadOverview();
              loadNotifications();
            }}
            className="p-2 rounded-lg border border-slate-800 text-slate-300 hover:text-white"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onExitPortal}
            className="px-3 py-1.5 rounded-lg border border-slate-800 text-xs text-slate-300 hover:text-white"
          >
            Exit Portal
          </button>
          <button
            type="button"
            onClick={handleFounderLogout}
            className="p-2 rounded-lg border border-slate-800 text-slate-400 hover:text-rose-400"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <div className="flex flex-wrap gap-2">
          {[
            {
              id: 'payments',
              label: `Payment Verification${
                pendingPaymentsCount > 0 ? ` (${pendingPaymentsCount})` : ''
              }`,
              icon: CreditCard,
            },
            { id: 'overview', label: 'Executive Overview', icon: Activity },
            {
              id: 'broadcasts',
              label: `Broadcast Approvals${pendingBroadcastCount > 0 ? ` (${pendingBroadcastCount})` : ''}`,
              icon: Megaphone,
            },
            { id: 'users', label: 'Users & Subscriber Overrides', icon: Users },
            { id: 'admins_pods', label: 'Admins & 90-Day Pods', icon: Layers },
            { id: 'pricing', label: 'Bank Account, Plans & Referrals', icon: Building2 },
            { id: 'logs', label: 'Founder-Only Escalation & Admin Logs', icon: ShieldAlert },
            { id: 'settings', label: 'Settings', icon: KeyRound },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition ${
                tab === t.id
                  ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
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

        {/* TAB 0: FOUNDER PAYMENT VERIFICATION DASHBOARD (SHARED BY BOTH FOUNDERS) */}
        {tab === 'payments' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl border border-amber-500/35 bg-[#11131C] studio-surface">
                <div className="text-xs text-slate-400">Pending Verification</div>
                <div className="text-2xl font-bold text-amber-400 mt-1">
                  {pendingPaymentsCount}
                </div>
                <div className="text-sm text-slate-500 mt-0.5">Awaiting Founder review</div>
              </div>
              <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
                <div className="text-xs text-slate-400">Approved Subscriptions</div>
                <div className="text-2xl font-bold text-emerald-400 mt-1">
                  {metrics.paid_subscriptions_count || 0}
                </div>
                <div className="text-sm text-slate-500 mt-0.5">Active verified receipts</div>
              </div>
              <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
                <div className="text-xs text-slate-400">Rejected Receipts</div>
                <div className="text-2xl font-bold text-rose-400 mt-1">
                  {metrics.rejected_payments_count || 0}
                </div>
                <div className="text-sm text-slate-500 mt-0.5">Awaiting user resubmission</div>
              </div>
              <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
                <div className="text-xs text-slate-400">Verified Transfer Revenue</div>
                <div className="text-2xl font-bold text-cyan-400 mt-1">
                  ₦{Number(metrics.total_revenue_ngn || 0).toLocaleString()}
                </div>
                <div className="text-sm text-slate-500 mt-0.5">Approved bank transfers</div>
              </div>
            </div>

            <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold">
                    Payment Verification Queue (Visible to Both Founders)
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Inspect uploaded bank transfer screenshots, verify amount &amp; plan, and approve or reject with database conflict protection.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={paymentSearch}
                      onChange={(e) => setPaymentSearch(e.target.value)}
                      placeholder="Search name or email…"
                      className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                    />
                  </div>
                  <select
                    value={paymentStatusFilter}
                    onChange={(e) => setPaymentStatusFilter(e.target.value as any)}
                    className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                  >
                    <option value="ALL">All Statuses ({paymentSubmissions.length})</option>
                    <option value="PENDING_VERIFICATION">
                      Pending Verification ({pendingPaymentsCount})
                    </option>
                    <option value="APPROVED">Approved</option>
                    <option value="REJECTED">Rejected</option>
                  </select>
                </div>
              </div>

              {filteredPayments.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No payment receipt submissions match your filter.
                </div>
              ) : (
                <div className="space-y-3.5">
                  {filteredPayments.map((sub: any) => {
                    const isPending = sub.verification_status === 'PENDING_VERIFICATION';
                    const isApproved = sub.verification_status === 'APPROVED';
                    const busy = decidingPaymentId === sub.id;

                    return (
                      <div
                        key={sub.id}
                        className={`p-4 rounded-2xl border space-y-3 text-xs ${
                          isPending
                            ? 'border-amber-500/40 bg-amber-500/5'
                            : isApproved
                            ? 'border-emerald-500/25 bg-slate-950/70'
                            : 'border-rose-500/25 bg-slate-950/70'
                        }`}
                      >
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-white">
                                {sub.user_full_name || sub.full_name || sub.display_name || 'Member'}
                              </span>
                              <span className="text-slate-400">({sub.user_email})</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-sm font-bold border ${
                                  isPending
                                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                    : isApproved
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                    : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                }`}
                              >
                                {isPending
                                  ? 'Pending Verification'
                                  : isApproved
                                  ? 'Approved'
                                  : 'Rejected'}
                              </span>
                            </div>

                            <div className="text-slate-300 flex flex-wrap items-center gap-x-4 gap-y-1">
                              <span>
                                Plan: <strong className="text-white">{sub.plan_label}</strong> ({sub.duration_days} days)
                              </span>
                              <span>
                                Amount:{' '}
                                <strong className="text-emerald-400">
                                  ₦{Number(sub.amount_ngn || 0).toLocaleString()}
                                </strong>
                              </span>
                              <span>
                                Uploaded:{' '}
                                <span className="text-slate-400">
                                  {new Date(sub.submitted_at).toLocaleString()}
                                </span>
                              </span>
                            </div>

                            {!isPending && (
                              <div className="text-sm text-slate-400">
                                Reviewed by{' '}
                                <strong className="text-slate-200">
                                  {sub.reviewed_by_founder_name || sub.reviewed_by_founder_email || 'Founder'}
                                </strong>{' '}
                                {sub.reviewed_at ? `on ${new Date(sub.reviewed_at).toLocaleString()}` : ''}
                                {sub.rejection_reason ? (
                                  <span className="text-rose-300">
                                    {' '}
                                    · Rejection Reason: &ldquo;{sub.rejection_reason}&rdquo;
                                  </span>
                                ) : null}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleOpenReceiptImage(sub)}
                              className="px-3.5 py-2 rounded-xl border border-slate-700 hover:border-amber-400 text-white font-semibold inline-flex items-center gap-1.5 transition"
                            >
                              <Eye className="w-3.5 h-3.5 text-amber-400" />
                              <span>Inspect Screenshot</span>
                            </button>

                            {isPending && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleApprovePayment(sub.id)}
                                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white keep-white font-bold inline-flex items-center gap-1.5 transition"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                <span>{busy ? 'Processing…' : 'APPROVE PAYMENT'}</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {isPending && (
                          <div className="pt-2.5 border-t border-slate-800/80 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <input
                              type="text"
                              value={rejectionReasons[sub.id] || ''}
                              onChange={(e) =>
                                setRejectionReasons((prev) => ({
                                  ...prev,
                                  [sub.id]: e.target.value,
                                }))
                              }
                              placeholder="Enter rejection reason (required to reject — e.g. wrong transfer amount or blurry receipt)…"
                              className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRejectPayment(sub.id)}
                              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white keep-white font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition"
                            >
                              <XCircle className="w-4 h-4" />
                              <span>REJECT PAYMENT</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Payment Verification Audit History */}
            <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface">
              <h3 className="text-sm font-semibold text-white">
                Payment Verification Audit Trail ({paymentVerificationHistory.length})
              </h3>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {paymentVerificationHistory.length === 0 ? (
                  <div className="text-xs text-slate-500 py-4 text-center">
                    No payment verification history entries yet.
                  </div>
                ) : (
                  paymentVerificationHistory.map((h: any) => (
                    <div
                      key={h.id}
                      className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span
                          className={`font-mono font-bold ${
                            h.action === 'APPROVED'
                              ? 'text-emerald-400'
                              : h.action === 'REJECTED'
                              ? 'text-rose-400'
                              : 'text-amber-300'
                          }`}
                        >
                          {h.action}
                        </span>
                        <span className="text-slate-300 ml-2">
                          Member: <strong>{h.member_name || h.member_email || '—'}</strong>
                        </span>
                        {h.actor_name && (
                          <span className="text-slate-400 ml-2">· By {h.actor_name}</span>
                        )}
                        {h.note && <div className="text-sm text-slate-400 mt-0.5">{h.note}</div>}
                      </div>
                      <span className="text-sm text-slate-500 shrink-0">
                        {new Date(h.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 1: OVERVIEW */}
        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
                <div className="text-xs text-slate-400">Active Creators</div>
                <div className="text-2xl font-bold text-emerald-400 mt-1">
                  {metrics.active_creators || 0}
                </div>
                <div className="text-sm text-slate-500 mt-0.5">
                  {metrics.total_pod_leaders || 0} Pod Leaders
                </div>
              </div>
              <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
                <div className="text-xs text-slate-400">Platform Admins</div>
                <div className="text-2xl font-bold text-amber-400 mt-1">
                  {metrics.total_admins || 0}
                </div>
                <div className="text-sm text-slate-500 mt-0.5">5 Admins × 6 Pods</div>
              </div>
              <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
                <div className="text-xs text-slate-400">Active Pods</div>
                <div className="text-2xl font-bold text-cyan-400 mt-1">
                  {metrics.active_pods || 0} / {metrics.total_pods || 30}
                </div>
                <div className="text-sm text-slate-500 mt-0.5">40 creators / Pod · 30 Pod Leaders</div>
              </div>
              <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
                <div className="text-xs text-slate-400">Pending Broadcasts</div>
                <div className="text-2xl font-bold text-rose-400 mt-1">
                  {metrics.pending_broadcasts || 0}
                </div>
                <div className="text-sm text-slate-500 mt-0.5">Require Founder approval</div>
              </div>
              <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
                <div className="text-xs text-slate-400">Successful Referrals</div>
                <div className="text-2xl font-bold text-sky-400 mt-1">
                  {metrics.successful_referrals || 0}
                </div>
                <div className="text-sm text-slate-500 mt-0.5">1 referral = 1 value</div>
              </div>
            </div>

            <div className="grid lg:grid-cols-2 gap-6">
              <form
                onSubmit={handleExecutiveBroadcast}
                className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface"
              >
                <h2 className="text-base font-semibold">Send Direct Founders Directive</h2>
                <select
                  value={bScope}
                  onChange={(e) => setBScope(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                >
                  <option value="ALL_CREATORS">All Creators</option>
                  <option value="ALL_POD_LEADERS">All Pod Leaders</option>
                  <option value="ADMINS">All Admins</option>
                </select>
                <input
                  type="text"
                  required
                  value={bSubject}
                  onChange={(e) => setBSubject(e.target.value)}
                  placeholder="Directive title *"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
                <textarea
                  rows={3}
                  required
                  value={bBody}
                  onChange={(e) => setBBody(e.target.value)}
                  placeholder="Executive message body *"
                  className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
                >
                  Dispatch Founders Directive
                </button>
              </form>

              <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface">
                <h2 className="text-base font-semibold">Autonomous Engine Supervisor</h2>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Founders exclusively govern global automation overrides, daily discovery cycles, accountability scans, and 90-day Pod rotations.
                </p>
                <div className="flex flex-wrap gap-2">
                  {data?.automationController?.pausedByAdmin ? (
                    <button
                      type="button"
                      onClick={() => handleToggleAutomationPause(false)}
                      className="px-4 py-2 rounded-xl bg-emerald-600 text-white keep-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <PlayCircle className="w-4 h-4" /> Resume Autonomous Engine
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleToggleAutomationPause(true)}
                      className="px-4 py-2 rounded-xl bg-rose-600 text-white keep-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <PauseCircle className="w-4 h-4" /> Pause Autonomous Engine
                    </button>
                  )}
                </div>
              </div>

              {/* Activity Freeze (Launch Hold) — freeze all member activities until January */}
              <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface">
                <div>
                  <h2 className="text-base font-semibold">Activity Freeze (Launch Hold)</h2>
                  <p className="text-xs text-slate-400 leading-relaxed mt-1">
                    When enabled, no daily subscriber assignments are generated and no member activity
                    (assignment engagement, video logging) can be submitted. Founders toggle this off to
                    launch activities for January.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-1 rounded-full text-sm font-semibold ${
                      activitiesFrozen
                        ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                        : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    }`}
                  >
                    {activitiesFrozen ? 'FROZEN — Activities On Hold' : 'ACTIVE — Activities Running'}
                  </span>
                  {activitiesFrozen ? (
                    <button
                      type="button"
                      onClick={() => handleToggleActivitiesFrozen(false)}
                      className="px-4 py-2 rounded-xl bg-emerald-600 text-white keep-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <PlayCircle className="w-4 h-4" /> Launch Activities
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleToggleActivitiesFrozen(true)}
                      className="px-4 py-2 rounded-xl bg-rose-600 text-white keep-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <PauseCircle className="w-4 h-4" /> Freeze Activities
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: BROADCAST APPROVAL QUEUE (Part 11.2) */}
        {tab === 'broadcasts' && (
          <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface">
            <div>
              <h2 className="text-base font-semibold">Admin Broadcast Approval Queue</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Every Admin broadcast requires Founder approval before recipients receive it. Decisions are logged with Founder and timestamp.
              </p>
            </div>

            {broadcastQueue.length === 0 ? (
              <div className="text-xs text-slate-500 py-6 text-center">
                No broadcasts submitted yet.
              </div>
            ) : (
              <div className="space-y-3">
                {broadcastQueue.map((m: any) => (
                  <div
                    key={m.id}
                    className={`p-4 rounded-xl border space-y-2.5 text-xs ${
                      m.approval_status === 'PENDING_APPROVAL'
                        ? 'border-amber-500/40 bg-amber-500/5'
                        : 'border-slate-800 bg-slate-950/70'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-amber-300">{m.recipient_scope}</span>
                        {m.recipient_name && (
                          <span className="text-slate-300">→ {m.recipient_name}</span>
                        )}
                        <span className="text-slate-400">
                          · Submitted by {m.sender_name || 'Admin'}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-sm ${
                          m.approval_status === 'APPROVED'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : m.approval_status === 'REJECTED'
                            ? 'bg-rose-500/15 text-rose-400'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {m.approval_status}
                      </span>
                    </div>

                    <div className="text-sm font-semibold text-white">{m.subject}</div>
                    <p className="text-slate-300 whitespace-pre-wrap leading-relaxed">{m.body}</p>

                    {m.approval_status === 'PENDING_APPROVAL' ? (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2">
                        <input
                          type="text"
                          value={broadcastReasons[m.id] || ''}
                          onChange={(e) =>
                            setBroadcastReasons((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          placeholder="Optional note / rejection reason…"
                          className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleDecideBroadcast(m.id, 'APPROVED')}
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white font-bold inline-flex items-center justify-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Deliver
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDecideBroadcast(m.id, 'REJECTED')}
                          className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white keep-white font-bold inline-flex items-center justify-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    ) : (
                      <div className="text-sm text-slate-400">
                        Reviewed by {m.founder_name || 'Founder'} at{' '}
                        {m.approved_at ? new Date(m.approved_at).toLocaleString() : '—'}
                        {m.approval_status === 'APPROVED'
                          ? ` · Delivered to ${m.recipient_count} recipient(s)`
                          : m.rejection_reason
                          ? ` · Reason: ${m.rejection_reason}`
                          : ''}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: USERS, SUBSCRIBER OVERRIDES & POD MOVES */}
        {tab === 'users' && (
          <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search name, email, channel…"
                    className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                  />
                </div>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                >
                  <option value="ALL">All Users ({users.length})</option>
                  <option value="FOUNDERS">Founders (2)</option>
                  <option value="ADMINS">Admins (5)</option>
                  <option value="POD_LEADERS">Pod Leaders</option>
                </select>
                <select
                  value={accountStatusFilter}
                  onChange={(e) => setAccountStatusFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                >
                  <option value="ALL">All Account Types</option>
                  <option value="PRIMARY">Primary Accounts</option>
                  <option value="SECONARY">Secondary Accounts</option>
                  <option value="IN_PROGRESS">
                    In Progress ({Number(metrics.in_progress_users || 0)})
                  </option>
                </select>
                {/* Modification 3 — Comprehensive User Data Export */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setExportMenuOpen((v) => !v)}
                    disabled={exporting}
                    className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 text-sky-300 hover:border-sky-500/50 disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {exporting ? 'Exporting…' : 'Export Data'}
                    <ChevronDown className="w-3 h-3" />
                  </button>
                  {exportMenuOpen && (
                    <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-slate-800 bg-[#11131C] shadow-xl z-30 py-1">
                      <p className="px-3 py-1.5 text-[10px] uppercase tracking-wide text-slate-500">
                        Download all users
                      </p>
                      <button
                        type="button"
                        onClick={() => handleExport('xlsx')}
                        className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800/60"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                        Excel (.xlsx)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExport('csv')}
                        className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800/60"
                      >
                        <FileBarChart className="w-3.5 h-3.5 text-sky-400" />
                        CSV (.csv)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExport('pdf')}
                        className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800/60"
                      >
                        <FileText className="w-3.5 h-3.5 text-rose-400" />
                        PDF (.pdf)
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2.5 pr-3">User &amp; Account</th>
                    <th className="py-2.5 px-3">Roles</th>
                    <th className="py-2.5 px-3">Subscriber Count</th>
                    <th className="py-2.5 px-3">Pod Assignment (40/Pod)</th>
                    <th className="py-2.5 pl-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredUsers.map((u: any) => {
                    const isAdminRole =
                      u.roles?.includes('admin_moderator') || u.roles?.includes('community_admin');
                    const isPodLeaderRole = u.roles?.includes('pod_leader');
                    const isFounderRole = u.roles?.includes('founder');

                    return (
                      <tr key={u.user_id}>
                        <td
                          className="py-3 pr-3 cursor-pointer"
                          onClick={(e) => {
                            const t = e.target as HTMLElement;
                            if (t.closest('button, select, a')) return;
                            handleOpenProfile(u.user_id);
                          }}
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleOpenProfile(u.user_id)}
                              className="font-semibold text-white hover:text-sky-300 inline-flex items-center gap-1"
                            >
                              {u.display_name}
                              <Eye className="w-3 h-3 text-slate-500" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenProfile(u.user_id)}
                              className="cursor-pointer"
                            >
                              <PrimaryAccountBadge
                                isPrimaryAccount={u.is_primary_account}
                                accountSequence={1}
                                accountClassification={u.account_classification}
                              />
                            </button>
                          </div>
                          <div className="text-sm text-slate-400">
                            {u.email} · {u.videos_count || 0} videos
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <div className="flex flex-wrap gap-1.5">
                            {isFounderRole ? (
                              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold text-sm">
                                Founders
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleToggleUserRole(u, 'community_admin')}
                                  className={`px-2 py-0.5 rounded border text-sm font-semibold ${
                                    isAdminRole
                                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                                      : 'border-slate-800 text-slate-400'
                                  }`}
                                >
                                  {isAdminRole ? 'Admin ✓' : '+ Admin'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleUserRole(u, 'pod_leader')}
                                  className={`px-2 py-0.5 rounded border text-sm font-semibold ${
                                    isPodLeaderRole
                                      ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                                      : 'border-slate-800 text-slate-400'
                                  }`}
                                >
                                  {isPodLeaderRole ? 'Pod Leader ✓' : '+ Pod Leader'}
                                </button>
                              </>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-100">
                              {Number(u.subscribers_count || 0).toLocaleString()}
                            </span>
                            <RankBadge rank={u.current_rank || 'New'} />
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          {isFounderRole ? (
                            <span className="text-slate-500">—</span>
                          ) : (
                            <select
                              value={u.pod_id || ''}
                              onChange={(e) => handleMoveUserPod(u.user_id, e.target.value)}
                              className="px-2 py-1 rounded bg-slate-950 border border-slate-800 text-xs text-cyan-300"
                            >
                              <option value="">Assign Pod…</option>
                              {pods.map((p: any) => (
                                <option key={p.id} value={p.id}>
                                  Pod {String(p.pod_number).padStart(2, '0')} ({p.member_count}/40)
                                </option>
                              ))}
                            </select>
                          )}
                        </td>

                        <td className="py-3 pl-3 text-right">
                          {isFounderRole ? (
                            <StatusBadge status="ACTIVE" />
                          ) : u.account_classification === 'IN_PROGRESS' ? (
                            <span className="px-2 py-1 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-semibold">
                              IN PROGRESS
                            </span>
                          ) : (
                            <select
                              value={u.member_status || 'ACTIVE'}
                              onChange={(e) => handleSetUserStatus(u.user_id, e.target.value)}
                              className="px-2 py-1 rounded bg-slate-950 border border-slate-800 text-xs"
                            >
                              <option value="ACTIVE">ACTIVE</option>
                              <option value="WARNING">WARNING</option>
                              <option value="PAUSED">PAUSED</option>
                              <option value="SUSPENDED">SUSPENDED</option>
                              <option value="EVICTED">EVICTED</option>
                            </select>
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

        {/* Modification 2 — User Profile Modal (complete registration details) */}
        {profileUser && (
          <div
            className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 p-4 overflow-y-auto"
            onClick={handleCloseProfile}
          >
            <div
              className="w-full max-w-2xl my-8 rounded-2xl border border-slate-800 bg-[#11131C] shadow-2xl studio-surface overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3 p-5 border-b border-slate-800">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-white truncate">
                    {profileUser.full_name || profileUser.display_name || 'User Profile'}
                  </h2>
                  <p className="text-xs text-slate-400 truncate">{profileUser.email}</p>
                </div>
                <button
                  type="button"
                  onClick={handleCloseProfile}
                  className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {profileLoading ? (
                <div className="p-10 text-center text-sm text-slate-400">Loading profile…</div>
              ) : (
                <div className="p-5 space-y-6 max-h-[70vh] overflow-y-auto">
                  {/* Account status banner */}
                  <div className="flex flex-wrap items-center gap-2">
                    <PrimaryAccountBadge
                      isPrimaryAccount={profileUser.account_classification !== 'SECONARY'}
                      accountClassification={profileUser.account_classification}
                    />
                    <span className="px-2 py-0.5 rounded bg-slate-800/60 text-xs text-slate-300">
                      {profileUser.member_status || 'Not provided'}
                    </span>
                    {profileUser.current_rank && (
                      <RankBadge rank={profileUser.current_rank} />
                    )}
                  </div>

                  {/* Personal information */}
                  <Section title="Personal Information">
                    <Field label="Full Name" value={profileUser.full_name} />
                    <Field label="Display Name" value={profileUser.display_name} />
                    <Field label="Email" value={profileUser.email} />
                    <Field label="Phone Number" value={profileUser.phone} />
                    <Field label="Alternative Phone" value={profileUser.alt_phone} />
                    <Field label="Referred By Phone" value={profileUser.referred_by_phone} />
                    <Field label="Country" value={profileUser.country} />
                    <Field label="City" value={profileUser.city} />
                    <Field label="Timezone" value={profileUser.timezone} />
                    <Field label="Bio" value={profileUser.bio} />
                    <Field label="Date of Birth" value={profileUser.date_of_birth} />
                    <Field label="Adult Confirmed" value={profileUser.adult_confirmed ? 'Yes' : 'No'} />
                    <Field label="NDPA Consent" value={profileUser.ndpa_consent ? 'Yes' : 'No'} />
                    <Field label="Terms Accepted" value={profileUser.terms_accepted ? 'Yes' : 'No'} />
                  </Section>

                  {/* YouTube information */}
                  <Section title="YouTube Information">
                    <Field label="Channel Name" value={profileUser.channel_name} />
                    <Field label="Channel URL" value={profileUser.channel_url} />
                    <Field label="Channel Handle" value={profileUser.channel_handle} />
                    <Field label="Channel ID" value={profileUser.channel_id} />
                    <Field label="Category" value={profileUser.channel_category} />
                    <Field label="Verification Status" value={profileUser.verification_status} />
                    <Field label="Verification Mode" value={profileUser.verification_mode} />
                    <Field label="OAuth Verified" value={profileUser.google_oauth_verified ? 'Yes' : 'No'} />
                    <Field label="Verified At" value={profileUser.verified_at} />
                    <Field label="Subscribers" value={profileUser.subscribers_count ?? 0} />
                    <Field label="Videos" value={profileUser.videos_count ?? 0} />
                  </Section>

                  {/* Registration information */}
                  <Section title="Registration Information">
                    <Field label="Account Created" value={profileUser.account_created_at} />
                    <Field label="Onboarding Completed" value={profileUser.onboarding_completed ? 'Yes' : 'No'} />
                    <Field label="Onboarding Step" value={profileUser.onboarding_step != null ? String(profileUser.onboarding_step) : null} />
                    <Field
                      label="Niches"
                      value={
                        profileUser.niches && profileUser.niches.length
                          ? profileUser.niches.map((n: any) => n.name).join(', ')
                          : null
                      }
                    />
                    <Field
                      label="Skills"
                      value={
                        profileUser.skills && profileUser.skills.length
                          ? profileUser.skills.map((s: any) => s.skill_name).join(', ')
                          : null
                      }
                    />
                    <Field
                      label="Target Subscribers"
                      value={profileUser.goals?.target_subscribers ?? null}
                    />
                    <Field
                      label="Monthly Upload Goal"
                      value={profileUser.goals?.monthly_upload_goal ?? null}
                    />
                    <Field label="Personal Why" value={profileUser.goals?.personal_why} />
                  </Section>

                  {/* Payment information */}
                  <Section title="Payment Information">
                    <Field label="Payment Plan" value={profileUser.payment?.plan_label || profileUser.payment?.plan_code} />
                    <Field label="Amount (NGN)" value={profileUser.payment?.amount_ngn ?? null} />
                    <Field label="Payment Status" value={profileUser.payment?.verification_status} />
                    <Field label="Submitted At" value={profileUser.payment?.submitted_at} />
                    <Field label="Reviewed At" value={profileUser.payment?.reviewed_at} />
                    <Field label="Rejection Reason" value={profileUser.payment?.rejection_reason} />
                    <Field label="Membership Status" value={profileUser.membership_status} />
                    <Field label="Subscription Plan" value={profileUser.subscription_plan} />
                    <Field label="Subscription Expires" value={profileUser.subscription_expires_at} />
                    <Field label="Membership Approved At" value={profileUser.membership_approved_at} />
                  </Section>

                  {/* Gen V account information */}
                  <Section title="Gen V Account Information">
                    <Field label="Account Status" value={profileUser.account_classification} />
                    <Field label="Roles" value={profileUser.roles?.length ? profileUser.roles.join(', ') : null} />
                    <Field label="Subscriber Count" value={profileUser.subscribers_count ?? 0} />
                    <Field
                      label="Pod Assignment"
                      value={
                        profileUser.pod_assignment
                          ? `Pod ${profileUser.pod_assignment.pod_number} (${profileUser.pod_assignment.pod_name})`
                          : null
                      }
                    />
                    <Field label="Reciprocity Balance" value={profileUser.reciprocity_balance ?? 0} />
                    <Field label="Referral Value Earned" value={profileUser.referral_value_earned ?? 0} />
                    <Field label="Primary Account ID" value={profileUser.primary_account_id} />
                  </Section>

                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={handleCloseProfile}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: ADMINS & AUTOMATIC 90-DAY POD ROTATION */}
        {tab === 'admins_pods' && (
          <div className="space-y-6">
            {/* Create / Pre-Authorize New Admin Account */}
            <form
              onSubmit={handleCreateAdminAccount}
              className="p-5 rounded-2xl border border-amber-500/30 bg-[#11131C] space-y-4 studio-surface"
            >
              <div>
                <h2 className="text-base font-semibold inline-flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-amber-400" /> Appoint New Admin Account
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Grant Admin workspace access to a Google email address. Admins manage community oversight, pods, and reports — they can never view or approve payment receipts.
                </p>
              </div>
              <div className="grid sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Admin Full Name *</label>
                  <input
                    type="text"
                    required
                    value={newAdminName}
                    onChange={(e) => setNewAdminName(e.target.value)}
                    placeholder="Admin Full Name"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Admin Google Email *</label>
                  <input
                    type="email"
                    required
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    placeholder="admin@gmail.com"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
                >
                  Appoint Admin
                </button>
              </div>
            </form>

            <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface">
              <div>
                <h2 className="text-base font-semibold">
                  Admin Pod Supervision (5 Admins × 6 Pods = 30 Pods)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Configure which 6 Pods each Admin oversees.
                </p>
              </div>
              <div className="space-y-2.5">
                {adminUsers.map((adm: any) => (
                  <div
                    key={adm.user_id}
                    className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-white">
                        {adm.display_name} ({adm.email})
                      </div>
                      <div className="text-sm text-amber-300">
                        Currently supervising {(adm.supervised_pod_numbers || []).length} Pod(s)
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={adminPodInputs[adm.user_id] ?? ''}
                        onChange={(e) =>
                          setAdminPodInputs((prev) => ({
                            ...prev,
                            [adm.user_id]: e.target.value,
                          }))
                        }
                        placeholder="e.g. 1, 2, 3, 4, 5, 6"
                        className="w-48 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveAdminPods(adm.user_id)}
                        className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs"
                      >
                        Save Pods
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 rounded-2xl border border-cyan-500/35 bg-[#11131C] space-y-4 studio-surface">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold inline-flex items-center gap-2">
                    <RotateCw className="w-4 h-4 text-cyan-400" /> Automatic Quarterly Pod Rotation (Every 90 Days)
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Next scheduled automatic rotation:{' '}
                    <strong className="text-cyan-300">
                      {data?.podRotation?.config?.nextRotationDueAt
                        ? new Date(data.podRotation.config.nextRotationDueAt).toLocaleDateString()
                        : 'Scheduled'}
                    </strong>
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleRebalancePods}
                    className="px-3.5 py-2 rounded-xl border border-slate-700 hover:border-slate-500 text-xs font-semibold"
                  >
                    Rebalance Pods (40/Pod)
                  </button>
                  <button
                    type="button"
                    onClick={handleRunRotationNow}
                    className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white keep-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <RotateCw className="w-3.5 h-3.5" /> Execute Quarterly Rotation Now
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-800 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoRotationEnabled}
                    onChange={(e) => setAutoRotationEnabled(e.target.checked)}
                  />
                  <span>Automatic 90-Day Rotation Enabled</span>
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-slate-400">Interval (days):</span>
                  <input
                    type="number"
                    min={30}
                    max={365}
                    value={rotationIntervalDays}
                    onChange={(e) => setRotationIntervalDays(Number(e.target.value))}
                    className="w-20 px-2 py-1 rounded bg-slate-950 border border-slate-800 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSaveRotationConfig}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold"
                >
                  Save Schedule
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {pods.map((p: any) => (
                <div
                  key={p.id}
                  className="p-4 rounded-xl border border-slate-800 bg-[#11131C] space-y-2 text-xs studio-surface"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-cyan-400">
                      Pod {String(p.pod_number).padStart(2, '0')} · {p.name}
                    </span>
                    <span className="font-semibold text-white">
                      {p.member_count} / {Math.min(40, Number(p.capacity || 40))}
                    </span>
                  </div>
                  <div className="text-sm text-slate-400">
                    Supervising Admin: {p.supervising_admin_name || 'Unassigned'}
                  </div>

                  {/* Pod Rename (§3.1) */}
                  <div className="flex gap-1.5 items-center">
                    <input
                      type="text"
                      value={podNameInputs[p.id] ?? p.name}
                      onChange={(e) =>
                        setPodNameInputs((prev) => ({ ...prev, [p.id]: e.target.value }))
                      }
                      placeholder="Pod name"
                      className="flex-1 px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleRenamePod(p.id)}
                      className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold whitespace-nowrap"
                    >
                      Rename
                    </button>
                  </div>

                  {/* Pod Leader Assignment */}
                  <select
                    value={p.leader_user_id || ''}
                    onChange={(e) => handleAssignPodLeader(p.id, e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs"
                  >
                    <option value="">Select Pod Leader…</option>
                    {users
                      .filter((u) => !u.roles?.includes('founder'))
                      .map((u) => (
                        <option key={u.user_id} value={u.user_id}>
                          {u.display_name}
                        </option>
                      ))}
                  </select>

                  {/* Creator Deploy / Redeploy (§3.2, §3.3) */}
                  <div className="flex gap-1.5 items-center pt-1">
                    <select
                      value={deployUserInputs[p.id] ?? ''}
                      onChange={(e) =>
                        setDeployUserInputs((prev) => ({ ...prev, [p.id]: e.target.value }))
                      }
                      className="flex-1 px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-xs"
                    >
                      <option value="">Select creator…</option>
                      {users
                        .filter((u) => !u.roles?.includes('founder'))
                        .map((u) => (
                          <option key={u.user_id} value={u.user_id}>
                            {u.display_name}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleDeployCreator(p.id)}
                      className="px-2 py-1 rounded-lg bg-cyan-700 hover:bg-cyan-600 text-white font-semibold whitespace-nowrap"
                    >
                      Deploy
                    </button>
                  </div>

                  {/* Creator Relocation (§3.3) — show current members with relocate option */}
                  {(p.members || []).length > 0 && (
                    <div className="pt-1 space-y-1">
                      <div className="text-slate-500">Members: {p.members.length}</div>
                      {p.members.slice(0, 3).map((m: any) => (
                        <div key={m.user_id} className="flex items-center justify-between gap-1.5">
                          <span className="text-xs text-slate-300 truncate">{m.display_name}</span>
                          <button
                            type="button"
                            onClick={() => handleRelocateCreator(m.user_id, p.name)}
                            className="text-[11px] text-amber-300 hover:text-amber-200 font-medium whitespace-nowrap"
                          >
                            Relocate →
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Relocation Confirmation Modal (§3.3) */}
        {relocateFrom && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-[#11131C] p-6 studio-surface">
              <h3 className="text-base font-bold text-amber-300 mb-2">Confirm Creator Relocation</h3>
              <p className="text-sm text-slate-300 mb-4">
                Relocate this creator from <strong className="text-white">{relocateFrom.podName}</strong> to a new Pod?
                This removes their current pod membership, assigns them to the new pod, and preserves their history.
              </p>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Destination Pod</label>
                  <select
                    value={relocateTo}
                    onChange={(e) => setRelocateTo(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                  >
                    <option value="">Select destination Pod…</option>
                    {pods.map((p: any) => (
                      <option key={p.id} value={p.id}>
                        Pod {String(p.pod_number).padStart(2, '0')} — {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => setRelocateFrom(null)}
                    className="px-4 py-2 rounded-lg border border-slate-700 text-slate-300 hover:border-slate-500 text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmRelocate}
                    disabled={!relocateTo}
                    className="px-4 py-2 rounded-lg bg-amber-600 text-white font-semibold text-sm disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Confirm Relocation
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: BANK TRANSFER ACCOUNT, SUBSCRIPTION PLANS, MULTI-ACCOUNT DISCOUNTS & REFERRAL RULES */}
        {tab === 'pricing' && (
          <div className="space-y-6">
            {/* Configurable Bank Transfer Details (Replaceable Anytime Without Code Changes) */}
            <form
              onSubmit={handleSaveBankConfig}
              className="p-6 rounded-2xl border border-amber-500/35 bg-[#11131C] space-y-4 studio-surface"
            >
              <div>
                <h2 className="text-base font-semibold inline-flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-amber-400" /> Manual Bank Transfer Account Details
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Displayed on the member subscription &amp; renewal screens. Replace placeholder details anytime without touching code.
                </p>
              </div>

              <div className="grid sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Bank Name *</label>
                  <input
                    type="text"
                    required
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Account Name *</label>
                  <input
                    type="text"
                    required
                    value={bankAccountName}
                    onChange={(e) => setBankAccountName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Account Number *</label>
                  <input
                    type="text"
                    required
                    value={bankAccountNumber}
                    onChange={(e) => setBankAccountNumber(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono"
                  />
                </div>
              </div>

              <div className="text-xs">
                <label className="block text-slate-300 font-semibold mb-1">
                  Transfer Instructions Shown to Members *
                </label>
                <textarea
                  rows={2}
                  required
                  value={bankInstructions}
                  onChange={(e) => setBankInstructions(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800"
                />
              </div>

              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
              >
                Save Bank Account Details
              </button>
            </form>

            {/* Founder Email Notifications — Outbound transactional emails to creators */}
            <form
              onSubmit={handleSaveEmailConfig}
              className="p-6 rounded-2xl border border-emerald-500/35 bg-[#11131C] space-y-4 studio-surface"
            >
              <div>
                <h2 className="text-base font-semibold inline-flex items-center gap-2">
                  <Mail className="w-4 h-4 text-emerald-400" /> Email Notifications
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Send the payment-awaiting-approval welcome email to creators and payment-approved notifications.
                  Use a Gmail App Password (recommended), a custom SMTP server, or the Resend API.
                </p>
              </div>

              <div className="flex items-center gap-3 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={emailEnabled}
                    onChange={(e) => setEmailEnabled(e.target.checked)}
                    className="rounded border-slate-700"
                  />
                  <span className="text-slate-200 font-semibold">Enable outbound emails</span>
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Provider</label>
                  <select
                    value={emailProvider}
                    onChange={(e) => setEmailProvider(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800"
                  >
                    <option value="GMAIL_SMTP">Gmail App Password (SMTP)</option>
                    <option value="CUSTOM_SMTP">Custom SMTP Server</option>
                    <option value="RESEND_API">Resend API</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">From Name</label>
                  <input
                    type="text"
                    value={emailFromName}
                    onChange={(e) => setEmailFromName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">From Email Address</label>
                  <input
                    type="email"
                    value={emailFromEmail}
                    onChange={(e) => setEmailFromEmail(e.target.value)}
                    placeholder="founder@genv.com"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    {emailProvider === 'RESEND_API' ? 'Resend API Key' : 'SMTP Username'}
                  </label>
                  {emailProvider === 'RESEND_API' ? (
                    <input
                      type="password"
                      value={emailResendApiKey}
                      onChange={(e) => setEmailResendApiKey(e.target.value)}
                      placeholder="re_xxxxxxxxxxxx"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono"
                    />
                  ) : (
                    <input
                      type="text"
                      value={emailSmtpUser}
                      onChange={(e) => setEmailSmtpUser(e.target.value)}
                      placeholder="your.gmail@gmail.com"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800"
                    />
                  )}
                </div>
                {emailProvider !== 'RESEND_API' && (
                  <>
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">SMTP Host</label>
                      <input
                        type="text"
                        value={emailSmtpHost}
                        onChange={(e) => setEmailSmtpHost(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">SMTP Password</label>
                      <input
                        type="password"
                        value={emailSmtpPassword}
                        onChange={(e) => setEmailSmtpPassword(e.target.value)}
                        placeholder="16-character Gmail App Password"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">SMTP Port</label>
                      <input
                        type="number"
                        value={emailSmtpPort}
                        onChange={(e) => setEmailSmtpPort(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={emailSmtpSecure}
                        onChange={(e) => setEmailSmtpSecure(e.target.checked)}
                        className="rounded border-slate-700"
                      />
                      <span className="text-slate-300">Use SSL/TLS secure connection</span>
                    </div>
                  </>
                )}
              </div>

              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs"
              >
                Save Email Notification Settings
              </button>

              {/* 1-click Send Test Email */}
              <div className="pt-2 border-t border-slate-800/80 space-y-2.5">
                <div className="flex items-end justify-between gap-3">
                  <div className="flex-1">
                    <label className="block text-slate-300 font-semibold mb-1">
                      Test Email Recipient
                    </label>
                    <input
                      type="email"
                      value={emailTestTarget}
                      onChange={(e) => setEmailTestTarget(e.target.value)}
                      placeholder="Leave blank to send to your Founder email"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSendTestEmail}
                    disabled={emailTestBusy}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white keep-white font-bold text-xs inline-flex items-center gap-2 transition"
                  >
                    {emailTestBusy ? 'Sending…' : 'Send Test Email'}
                  </button>
                </div>
                {emailTestResult && (
                  <div className="p-3 rounded-xl text-xs border bg-slate-950/80">
                    {emailTestResult}
                  </div>
                )}
              </div>
            </form>

            {/* Founder/Admin Leader Notifications — internal alerts delivered in-app on the Founders Portal */}
            <form
              onSubmit={handleSaveLeaderNotifications}
              className="p-6 rounded-2xl border border-amber-500/35 bg-[#11131C] space-y-4 studio-surface"
            >
              <div>
                <h2 className="text-base font-semibold inline-flex items-center gap-2">
                  <Bell className="w-4 h-4 text-amber-400" /> Leader Notification Recipients
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Choose which platform events notify Founders and Admins in-app on the Founders Portal (bell alert), and which specific leaders receive them.
                  No leader alert emails are sent — alerts appear on the portal notification bell only.
                  By default, Founders and Admin-tier accounts receive notifications for the events below.
                </p>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold text-xs mb-2">Notify on these events</label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'payment_awaiting_verification', label: 'Payment awaiting verification' },
                    { id: 'payment_verified', label: 'Payment verified' },
                    { id: 'payment_rejected', label: 'Payment rejected' },
                  ].map((ev) => (
                    <label key={ev.id} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-800 bg-slate-950 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={leaderEventTypes.includes(ev.id)}
                        onChange={(e) =>
                          setLeaderEventTypes((prev) =>
                            e.target.checked ? [...prev, ev.id] : prev.filter((x) => x !== ev.id)
                          )
                        }
                        className="rounded border-slate-700"
                      />
                      <span className="text-slate-200">{ev.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold text-xs mb-1">
                  Custom recipients <span className="text-slate-500 font-normal">(optional — leave empty for default)</span>
                </label>
                <p className="text-sm text-slate-500 mb-2">
                  Enter specific user IDs to override the default (all Founders + Admins). Leave empty to notify every Founder and Admin-tier account.
                </p>
                <input
                  type="text"
                  value={leaderRecipientIds.join(', ')}
                  onChange={(e) =>
                    setLeaderRecipientIds(
                      e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean)
                    )
                  }
                  placeholder="e.g. user-uuid-1, user-uuid-2 (comma-separated)"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs"
                />
              </div>

              {leaderNotifyMsg && (
                <div className="p-3 rounded-xl text-xs border bg-slate-950/80">
                  {leaderNotifyMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={leaderNotifyBusy}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-bold text-xs"
              >
                {leaderNotifyBusy ? 'Saving…' : 'Save Leader Notification Settings'}
              </button>
            </form>

            <div className="grid lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleSavePricingAndDiscounts}
              className="lg:col-span-7 p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface"
            >
              <h2 className="text-base font-semibold">
                4 Subscription Plans &amp; Multi-Account Discount Rules
              </h2>

              <div className="space-y-3">
                {plansEdit.map((pl: any, idx: number) => (
                  <div
                    key={pl.code}
                    className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 grid grid-cols-3 gap-3 items-center text-xs"
                  >
                    <div>
                      <div className="font-bold text-white">{pl.toggleLabel}</div>
                      <div className="text-sm text-slate-400">{pl.durationDays} days</div>
                    </div>
                    <div>
                      <label className="block text-sm text-slate-400 mb-0.5">Price (₦)</label>
                      <input
                        type="number"
                        min={0}
                        value={pl.amountNgn}
                        onChange={(e) => {
                          const next = [...plansEdit];
                          const amt = Number(e.target.value);
                          const savings = Math.max(0, Number(pl.regularAmountNgn || amt) - amt);
                          next[idx] = {
                            ...pl,
                            amountNgn: amt,
                            savingsNgn: savings,
                            savingsLabel: savings > 0 ? `Save ₦${savings.toLocaleString()}` : null,
                          };
                          setPlansEdit(next);
                        }}
                        className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800"
                      />
                    </div>
                    <div className="text-emerald-400 font-semibold">
                      {pl.savingsNgn > 0 ? `Saves ₦${Number(pl.savingsNgn).toLocaleString()}` : 'Base Monthly'}
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-slate-800 space-y-3 text-xs">
                <label className="flex items-center gap-2 font-semibold text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={discountEnabled}
                    onChange={(e) => setDiscountEnabled(e.target.checked)}
                  />
                  <span>Enable Linked Secondary Account Subscription Discounts</span>
                </label>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-sm text-slate-400 mb-1">
                      Account #2 Discount (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={discountAcct2}
                      onChange={(e) => setDiscountAcct2(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-slate-400 mb-1">
                      Account #3 Discount (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={discountAcct3}
                      onChange={(e) => setDiscountAcct3(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-slate-400 mb-1">
                      Account #4+ Discount (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={discountAcct4}
                      onChange={(e) => setDiscountAcct4(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
              >
                Save Plans &amp; Multi-Account Discounts
              </button>
            </form>

            <form
              onSubmit={handleSaveReferralConfig}
              className="lg:col-span-5 p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface"
            >
              <h2 className="text-base font-semibold">Referral Value Configuration</h2>
              <p className="text-xs text-slate-400">
                Active Rule: Referrals are the sole active source of value earned until Founders expand categories.
              </p>

              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={referralEnabled}
                  onChange={(e) => setReferralEnabled(e.target.checked)}
                />
                <span>Enable Referral Value Qualification</span>
              </label>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Value Awarded per Qualified Referral
                </label>
                <input
                  type="number"
                  min={1}
                  value={valuePerReferral}
                  onChange={(e) => setValuePerReferral(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
              </div>

              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white keep-white font-bold text-xs"
              >
                Save Referral Rules
              </button>
            </form>
            </div>
          </div>
        )}

        {/* TAB 6: FOUNDER-ONLY REPORT ESCALATION AUDIT LOGS & ADMIN ACTIONS */}
        {tab === 'logs' && (
          <div className="space-y-6">
            <div className="p-5 rounded-2xl border border-amber-500/35 bg-[#11131C] space-y-3 studio-surface">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                <h2 className="text-base font-semibold">
                  Founder-Only Report Escalation Audit Logs ({reportAuditLogs.length})
                </h2>
              </div>
              <p className="text-xs text-slate-400">
                Records every report submission, Dismiss, Resolve, Tag Pod Leader, Contact Pod Leader, Attend to This Later, and Pod Leader follow-up note. Hidden from Admins.
              </p>

              <div className="space-y-2 max-h-80 overflow-y-auto">
                {reportAuditLogs.length === 0 ? (
                  <div className="text-xs text-slate-500 py-4 text-center">
                    No report audit records yet.
                  </div>
                ) : (
                  reportAuditLogs.map((r: any) => (
                    <div
                      key={r.id}
                      className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-amber-300">{r.action_type}</span>
                        <span className="text-sm text-slate-500">
                          {new Date(r.created_at).toLocaleString()}
                        </span>
                      </div>
                      <div className="text-slate-200">
                        Report <code className="text-slate-400">{String(r.report_id).slice(0, 8)}</code> ·
                        Reporter: <strong>{r.reporter_name || '—'}</strong> · Reported:{' '}
                        <strong>{r.reported_creator_name || '—'}</strong> · Status:{' '}
                        <span className="text-cyan-300">
                          {r.previous_status || 'NEW'} → {r.new_status || 'OPEN'}
                        </span>
                      </div>
                      <div className="text-sm text-slate-400">
                        {r.acting_admin_name ? `Admin: ${r.acting_admin_name} · ` : ''}
                        {r.target_pod_leader_name
                          ? `Target Pod Leader: ${r.target_pod_leader_name} · `
                          : ''}
                        {r.note || ''}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-3 studio-surface">
              <h2 className="text-base font-semibold">
                Founder-Only Admin Actions Log ({adminActions.length})
              </h2>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {adminActions.map((aa: any) => (
                  <div
                    key={aa.id}
                    className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-bold text-rose-400">{aa.action_type}</span>
                      <span className="text-slate-300 ml-2">by {aa.actor_name || 'System'}</span>
                      <div className="text-sm text-slate-400 mt-0.5">{aa.reason}</div>
                    </div>
                    <span className="text-sm text-slate-500 shrink-0">
                      {new Date(aa.created_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Private Payment Screenshot Inspection Modal (Founders Only) */}
      {receiptModal.open && receiptModal.submission && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-[#11131C] border border-slate-700 p-5 shadow-2xl space-y-4 studio-surface max-h-[92vh] flex flex-col">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Payment Screenshot — {receiptModal.submission.user_full_name || receiptModal.submission.user_email}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {receiptModal.submission.plan_label} · ₦
                  {Number(receiptModal.submission.amount_ngn || 0).toLocaleString()} · Uploaded{' '}
                  {new Date(receiptModal.submission.submitted_at).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseReceiptModal}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-auto rounded-xl border border-slate-800 bg-black/75 p-3 flex items-center justify-center min-h-[260px]">
              {receiptModal.loading ? (
                <div className="text-xs text-slate-400">Loading private receipt image…</div>
              ) : receiptModal.error ? (
                <div className="text-xs text-rose-400">{receiptModal.error}</div>
              ) : (
                <img
                  src={receiptModal.blobUrl}
                  alt="Uploaded bank transfer screenshot"
                  className="max-h-[60vh] w-auto object-contain rounded-lg"
                />
              )}
            </div>

            {receiptModal.submission.verification_status === 'PENDING_VERIFICATION' && (
              <div className="space-y-2.5 pt-2 border-t border-slate-800">
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    disabled={decidingPaymentId === receiptModal.submission.id}
                    onClick={() => handleApprovePayment(receiptModal.submission.id)}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>APPROVE PAYMENT</span>
                  </button>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={rejectionReasons[receiptModal.submission.id] || ''}
                    onChange={(e) =>
                      setRejectionReasons((prev) => ({
                        ...prev,
                        [receiptModal.submission.id]: e.target.value,
                      }))
                    }
                    placeholder="Reason if rejecting…"
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                  />
                  <button
                    type="button"
                    disabled={decidingPaymentId === receiptModal.submission.id}
                    onClick={() => handleRejectPayment(receiptModal.submission.id)}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>REJECT PAYMENT</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

        {/* TAB: SETTINGS — Founder account credentials (email & password) */}
        {tab === 'settings' && (
          <div className="space-y-6">
            <div className="p-6 rounded-2xl border border-amber-500/35 bg-[#11131C] space-y-4 studio-surface">
              <div>
                <h2 className="text-base font-semibold inline-flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-amber-400" /> Update Login Credentials
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Update your Founder Portal login email and/or password. Your current password
                  is required to confirm the change. Leave a field blank to keep it unchanged.
                </p>
              </div>

              <form onSubmit={handleUpdateCredentials} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="block text-xs font-medium text-slate-300 mb-1.5">
                      Current Password <span className="text-rose-400">*required</span>
                    </span>
                    <input
                      type="password"
                      value={curPassword}
                      onChange={(e) => setCurPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-amber-500/60"
                      placeholder="Enter your current Founder password"
                    />
                  </label>

                  <label className="block">
                    <span className="block text-xs font-medium text-slate-300 mb-1.5">
                      New Email <span className="text-slate-500">(optional)</span>
                    </span>
                    <input
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      autoComplete="email"
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-amber-500/60"
                      placeholder={founder?.email || 'new-email@example.com'}
                    />
                  </label>

                  <label className="block">
                    <span className="block text-xs font-medium text-slate-300 mb-1.5">
                      New Password <span className="text-slate-500">(optional, min 10 chars)</span>
                    </span>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      autoComplete="new-password"
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-amber-500/60"
                      placeholder="Leave blank to keep current password"
                    />
                  </label>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="submit"
                    disabled={credBusy}
                    className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-sm font-bold"
                  >
                    {credBusy ? 'Saving…' : 'Update Credentials'}
                  </button>
                  {credMsg && (
                    <span
                      className={`text-xs ${
                        credMsg.startsWith('Founder login')
                          ? 'text-emerald-300'
                          : 'text-rose-400'
                      }`}
                    >
                      {credMsg}
                    </span>
                  )}
                </div>
              </form>
            </div>
          </div>
        )}

      {/* In-App Leader Alerts drawer — leader notifications are delivered here, not via email */}
      {notifsOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-md bg-[#11131C] border-l border-slate-800 h-full flex flex-col studio-surface">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-400" />
                <h2 className="text-base font-semibold">Leader Alerts</h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleMarkAllNotificationsRead}
                  disabled={notifBusy || notifUnreadCount === 0}
                  className="text-xs font-medium text-amber-400 hover:underline disabled:opacity-40"
                >
                  Mark all read
                </button>
                <button
                  onClick={() => setNotifsOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              {notifsList.length === 0 ? (
                <div className="text-center text-xs text-slate-500 py-10">
                  No notifications yet.
                </div>
              ) : (
                notifsList.map((n: any) => (
                  <div
                    key={n.id}
                    onClick={() => {
                      if (n.action_tab && n.action_tab !== 'notifications') {
                        const mappedTab =
                          n.action_tab === 'payments' ? 'payments' : 'overview';
                        setTab(mappedTab);
                        setNotifsOpen(false);
                      }
                    }}
                    className={`p-3.5 rounded-xl border text-xs cursor-pointer transition ${
                      n.is_read
                        ? 'border-slate-800 bg-slate-950/50 text-slate-400 studio-surface-muted'
                        : 'border-amber-500/35 bg-amber-500/10 text-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-medium text-amber-400">{n.notif_type}</span>
                      <span className="text-sm text-slate-500">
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
