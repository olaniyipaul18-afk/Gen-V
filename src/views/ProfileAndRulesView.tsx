import React, { useEffect, useState } from 'react';
import {
  Bell,
  User,
  CreditCard,
  BookOpen,
  Shield,
  Download,
  Trash2,
  CheckCheck,
} from 'lucide-react';
import { apiFetch, setStoredToken } from '../lib/api';

interface ProfileProps {
  user: any;
  initialSubTab?: 'notifications' | 'profile' | 'billing' | 'rules';
  onUpdatedUser: (u: any) => void;
  onLoggedOut: () => void;
}

export function ProfileAndRulesView({
  user,
  initialSubTab = 'profile',
  onUpdatedUser,
  onLoggedOut,
}: ProfileProps) {
  const [tab, setTab] = useState<'notifications' | 'profile' | 'billing' | 'rules'>(initialSubTab);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [accountDetails, setAccountDetails] = useState<any>(null);
  const [rulesData, setRulesData] = useState<any>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Profile fields
  const [displayName, setDisplayName] = useState(user?.display_name || '');
  const [city, setCity] = useState(user?.city || '');
  const [country, setCountry] = useState(user?.country || '');
  const [timezone, setTimezone] = useState(user?.timezone || 'Africa/Lagos');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState(user?.bio || '');
  const [postingFreq, setPostingFreq] = useState(user?.posting_frequency_monthly || 4);
  const [openToCollab, setOpenToCollab] = useState(Boolean(user?.open_to_collab));
  const [openToMentor, setOpenToMentor] = useState(Boolean(user?.open_to_mentor));

  useEffect(() => {
    setTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    try {
      const [nRes, accRes, rRes] = await Promise.all([
        apiFetch('/notifications'),
        apiFetch('/profile/account-details'),
        apiFetch('/rules'),
      ]);
      setNotifications(nRes.notifications || []);
      setAccountDetails(accRes);
      setPhone(accRes.phone || '');
      setRulesData(rRes);
    } catch {
      // ignore
    }
  }

  async function handleMarkAllRead() {
    await apiFetch('/notifications/read-all', { method: 'POST' });
    await loadAll();
    const me = await apiFetch('/auth/me');
    onUpdatedUser(me.user);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch('/profile', {
        method: 'PUT',
        body: JSON.stringify({
          displayName,
          city,
          country,
          timezone,
          phone,
          bio,
          postingFrequencyMonthly: postingFreq,
          openToCollab,
          openToMentor,
        }),
      });
      onUpdatedUser(res.user);
      setToast({ kind: 'ok', text: res.message });
    } catch (err: any) {
      setToast({ kind: 'err', text: err.message });
    }
  }

  async function handlePayMembership() {
    try {
      const res = await apiFetch('/profile/membership/pay', { method: 'POST' });
      if (res.mode === 'PAYSTACK_REDIRECT' && res.authorizationUrl) {
        window.open(res.authorizationUrl, '_blank');
      } else {
        setToast({ kind: 'ok', text: res.message });
        await loadAll();
      }
    } catch (err: any) {
      setToast({ kind: 'err', text: err.message });
    }
  }

  async function handleExportData() {
    const data = await apiFetch('/profile/privacy-export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `genv-ndpa-export-${user.email}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setToast({ kind: 'ok', text: 'Personal data exported as JSON per NDPA!' });
  }

  async function handleDeleteAccount() {
    try {
      await apiFetch('/profile/account', { method: 'DELETE' });
      setStoredToken(null);
      onLoggedOut();
    } catch (err: any) {
      setToast({ kind: 'err', text: err.message });
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
          Account, Notifications, Rulebook & Privacy
        </h1>
        <p className="text-xs sm:text-sm text-slate-400 mt-1">
          Manage your creator settings, ₦500/month membership, community rules, and Nigeria Data Protection Act (NDPA) controls.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 p-1.5 rounded-2xl bg-[#11131C] border border-slate-800 studio-surface">
        {[
          { id: 'profile', label: 'Creator Profile', icon: User },
          { id: 'notifications', label: `Notifications (${notifications.filter((n) => !n.is_read).length})`, icon: Bell },
          { id: 'billing', label: '₦500 Membership', icon: CreditCard },
          { id: 'rules', label: 'Rulebook, Handbook & NDPA', icon: BookOpen },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as any)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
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

      {/* PROFILE TAB */}
      {tab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 space-y-4 studio-surface"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Display Name</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                WhatsApp / Phone (AES-256 Encrypted)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Timezone</label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              >
                <option value="Africa/Lagos">Africa/Lagos (WAT)</option>
                <option value="Africa/Accra">Africa/Accra (GMT)</option>
                <option value="Europe/London">Europe/London</option>
                <option value="America/New_York">America/New_York</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Monthly Upload Commitment (Min 4)
              </label>
              <input
                type="number"
                min={4}
                value={postingFreq}
                onChange={(e) => setPostingFreq(Math.max(4, Number(e.target.value)))}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">Creator Bio</label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-6 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={openToCollab}
                onChange={(e) => setOpenToCollab(e.target.checked)}
                className="accent-rose-500"
              />
              <span>Open to Creator Collaborations</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={openToMentor}
                onChange={(e) => setOpenToMentor(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>Available to Mentor Peers</span>
            </label>
          </div>

          <button
            type="submit"
            className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-bold"
          >
            Save Profile Changes
          </button>
        </form>
      )}

      {/* NOTIFICATIONS TAB */}
      {tab === 'notifications' && (
        <div className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 space-y-4 studio-surface">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-base">In-App Notifications</h3>
            <button
              onClick={handleMarkAllRead}
              className="text-xs font-bold text-emerald-400 inline-flex items-center gap-1"
            >
              <CheckCheck className="w-4 h-4" /> Mark all read
            </button>
          </div>

          {notifications.length === 0 ? (
            <p className="text-xs text-slate-400">No notifications yet.</p>
          ) : (
            <div className="space-y-2.5">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 rounded-xl border text-xs ${
                    n.is_read
                      ? 'border-slate-800 bg-slate-950/50 text-slate-400 studio-surface-muted'
                      : 'border-rose-500/35 bg-rose-500/5 text-slate-100'
                  }`}
                >
                  <div className="flex justify-between gap-2 mb-1">
                    <span className="font-bold">{n.title}</span>
                    <span className="text-[11px] text-slate-500">
                      {new Date(n.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p>{n.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* BILLING TAB (₦500/month Social Enterprise Subscription) */}
      {tab === 'billing' && (
        <div className="space-y-5">
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-col sm:flex-row sm:items-center justify-between gap-4 studio-surface">
            <div>
              <div className="text-xs font-bold uppercase text-emerald-400">
                GEN V Social Enterprise Membership
              </div>
              <div className="text-2xl font-black mt-1">₦500 / Month</div>
              <p className="text-xs text-slate-400 mt-1">
                Status: <strong className="text-emerald-400">{user?.membership_status || 'ACTIVE'}</strong> · Supports platform infrastructure, conferences, and pod operations.
              </p>
            </div>
            <button
              onClick={handlePayMembership}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-bold shrink-0"
            >
              Renew ₦500 Monthly Pass
            </button>
          </div>

          <div className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
            <h3 className="font-bold text-sm mb-3">Membership Payment Receipts</h3>
            <div className="space-y-2 text-xs">
              {(accountDetails?.payments || []).map((p: any) => (
                <div
                  key={p.id}
                  className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex justify-between studio-surface-muted"
                >
                  <div>
                    <span className="font-mono font-bold text-slate-200">{p.reference}</span>
                    <span className="ml-2 text-slate-400">({p.provider})</span>
                  </div>
                  <span className="font-bold text-emerald-400">
                    ₦{p.amount_ngn} · {p.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* RULEBOOK, POD LEADER HANDBOOK & NDPA PRIVACY */}
      {tab === 'rules' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 space-y-4 studio-surface">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">GEN V Official Community Rulebook (v1.0)</h3>
              {rulesData?.acceptance && (
                <span className="text-xs text-emerald-400 font-bold">
                  Signed by {rulesData.acceptance.accepted_username}
                </span>
              )}
            </div>
            <div className="grid md:grid-cols-2 gap-3">
              {(rulesData?.rules || []).map((r: any) => (
                <div
                  key={r.id}
                  className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1 studio-surface-muted"
                >
                  <div className="text-[11px] font-mono font-bold text-rose-400">{r.section_code}</div>
                  <div className="font-bold text-sm">{r.title}</div>
                  <p className="text-xs text-slate-400 leading-relaxed">{r.body}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Pod Leader & Creator Operational Handbook (MVP.pdf §21) */}
          <div className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 space-y-2.5 studio-surface">
            <h3 className="font-bold text-base">Pod Leader & Member Operational Handbook</h3>
            <ul className="list-disc pl-5 text-xs text-slate-300 space-y-1.5 leading-relaxed">
              <li>
                <strong>Daily Rhythm:</strong> Assignments open every 24h cycle and close at 11:59 PM in each creator’s local timezone.
              </li>
              <li>
                <strong>Accountability Clock:</strong> 24h overdue → WARNING; 48h overdue → PAUSED (stops inbound subscribers & alerts Pod Leader for WhatsApp check-in); Day 4 → SUSPENDED for Moderator review.
              </li>
              <li>
                <strong>Pod Leader Duties:</strong> Review screenshot proofs promptly, encourage weekly 4+/mo upload discipline on WhatsApp, and execute the bi-monthly channel content audit.
              </li>
            </ul>
          </div>

          {/* NDPA Data Protection Rights */}
          <div className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 studio-surface">
            <div className="flex items-start gap-3">
              <Shield className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-bold text-sm">
                  Nigeria Data Protection Act (NDPA) Privacy Controls
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Download a portable JSON archive of all your GEN V records or exercise your right to erasure.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                onClick={handleExportData}
                className="px-4 py-2 rounded-xl border border-slate-700 hover:border-cyan-500 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-cyan-400" /> Export My Data
              </button>
              <button
                onClick={handleDeleteAccount}
                className="px-4 py-2 rounded-xl border border-rose-500/40 text-rose-400 hover:bg-rose-500/15 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete Account
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
