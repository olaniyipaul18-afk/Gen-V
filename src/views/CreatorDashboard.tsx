import React, { useState } from 'react';
import {
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Video,
  Users,
  CalendarClock,
  ExternalLink,
  Pencil,
  Trash2,
  Plus,
  CreditCard,
  Sparkles,
  Play,
} from 'lucide-react';
import { RankBadge, StatusBadge } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';

interface CreatorDashboardProps {
  dashboard: any;
  onNavigate: (tab: string) => void;
  onRefresh: () => Promise<void>;
}

export function CreatorDashboard({ dashboard, onNavigate, onRefresh }: CreatorDashboardProps) {
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadUrl, setUploadUrl] = useState('');
  const [uploadDate, setUploadDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [uploadBusy, setUploadBusy] = useState(false);

  const [editingVideoId, setEditingVideoId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editDate, setEditDate] = useState('');

  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveCategory, setLeaveCategory] = useState('PRODUCTION_BREAK');
  const [leaveDays, setLeaveDays] = useState(2);
  const [leaveDetail, setLeaveDetail] = useState('');

  const [appealOpen, setAppealOpen] = useState(false);
  const [appealReason, setAppealReason] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const creator = dashboard?.creator;
  const assignments = [...(dashboard?.assignments || [])].sort(
    (a, b) => Number(a.slot_number || 0) - Number(b.slot_number || 0)
  );
  const videoLogs: any[] = dashboard?.videoLogs || [];
  const commitment = dashboard?.weeklyCommitment || {};
  const pod = dashboard?.pod;
  const analytics = dashboard?.analytics;

  if (!creator) return null;

  // GEN V programme progress — driven ONLY by verified GEN V-attributed acquisitions.
  // Existing / external / organic YouTube subs do NOT contribute. Fixed milestone: 1,000.
  const genvAcquired = Number(creator.genv_subscribers_acquired || 0);
  const genvTarget = Number(creator.target_subscribers || 1000);
  const genvPct = Math.min(100, Math.round((genvAcquired / Math.max(1, genvTarget)) * 100));

  // YouTube channel progress — total subscribers from the connected channel (all sources).
  // Reflects the real API count, net growth since joining, and subscriber losses.
  const ytSubs = Number(creator.subscribers_count || 0);
  const ytBaseline = Number(creator.yt_baseline_subscribers || 0);
  const ytNetGrowth = ytSubs - ytBaseline;
  const completedToday = assignments.filter((a: any) => a.status === 'VERIFIED').length;
  const totalVideoCount = Number(creator.videos_count ?? 0);
  const baselineVideos = Number(creator.baseline_videos_count ?? 0);

  async function handleLogUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadTitle.trim()) return;
    setUploadBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await apiFetch('/videos', {
        method: 'POST',
        body: JSON.stringify({
          videoTitle: uploadTitle.trim(),
          videoUrl: uploadUrl.trim(),
          publishedAt: uploadDate,
        }),
      });
      setMsg(res.message);
      setUploadTitle('');
      setUploadUrl('');
      await onRefresh();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setUploadBusy(false);
    }
  }

  function startEditVideo(v: any) {
    setEditingVideoId(v.id);
    setEditTitle(v.video_title || '');
    setEditUrl(v.video_url || '');
    setEditDate(v.published_at || new Date().toISOString().slice(0, 10));
  }

  async function handleSaveVideoEdit(videoId: string) {
    if (!editTitle.trim()) return;
    setUploadBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await apiFetch(`/videos/${videoId}`, {
        method: 'PUT',
        body: JSON.stringify({
          videoTitle: editTitle.trim(),
          videoUrl: editUrl.trim(),
          publishedAt: editDate,
        }),
      });
      setMsg(res.message);
      setEditingVideoId(null);
      await onRefresh();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setUploadBusy(false);
    }
  }

  async function handleDeleteVideo(videoId: string) {
    setUploadBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await apiFetch(`/videos/${videoId}`, {
        method: 'DELETE',
      });
      setMsg(res.message);
      await onRefresh();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setUploadBusy(false);
    }
  }

  async function handleRequestLeave(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      const res = await apiFetch('/status/leave-request', {
        method: 'POST',
        body: JSON.stringify({
          reasonCategory: leaveCategory,
          daysRequested: leaveDays,
          reasonDetail: leaveDetail,
        }),
      });
      setMsg(res.message);
      setLeaveOpen(false);
      setLeaveDetail('');
      await onRefresh();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handleSubmitAppeal(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      const res = await apiFetch('/status/appeal', {
        method: 'POST',
        body: JSON.stringify({ appealReason }),
      });
      setMsg(res.message);
      setAppealOpen(false);
      setAppealReason('');
    } catch (e: any) {
      setErr(e.message);
    }
  }

  return (
    <div className="space-y-6">
      {/* Account Status Notice */}
      {creator.member_status !== 'ACTIVE' && (
        <div
          className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            creator.member_status === 'WARNING'
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-sm">
                Account Status: {creator.member_status}
              </div>
              <p className="text-xs opacity-90 mt-0.5 leading-relaxed">
                {creator.member_status === 'WARNING'
                  ? 'You missed a daily check-in window. Complete today’s Daily Actions to return to Active status.'
                  : `Your account is currently paused (${creator.pause_reason || 'missed daily check-ins'}). Complete your pending Daily Actions or submit an appeal for Admin review.`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => onNavigate('actions')}
              className="px-3.5 py-2 rounded-xl bg-rose-600 text-white keep-white text-xs font-medium"
            >
              Open Daily Actions
            </button>
            <button
              onClick={() => setAppealOpen(true)}
              className="px-3 py-2 rounded-xl border border-current text-xs font-medium"
            >
              Submit Appeal
            </button>
          </div>
        </div>
      )}

      {msg && (
        <div className="p-3.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs text-emerald-300">
          {msg}
        </div>
      )}
      {err && (
        <div className="p-3.5 rounded-xl bg-rose-500/12 border border-rose-500/30 text-xs text-rose-300">
          {err}
        </div>
      )}

      {/* Channel Header & Subscriber Progress */}
      <div className="p-5 sm:p-6 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <StatusBadge status={creator.member_status} />
              <RankBadge rank={creator.current_rank} />
              {creator.niche_name && (
                <span className="text-xs text-slate-400">· {creator.niche_name}</span>
              )}
              <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-sm font-semibold text-slate-300 inline-flex items-center gap-1">
                <CreditCard className="w-3 h-3 text-emerald-400" />
                {creator.subscription_plan || 'MONTHLY'} · {creator.membership_status || 'ACTIVE'}
                {creator.subscription_expires_at
                  ? ` (Exp. ${new Date(creator.subscription_expires_at).toLocaleDateString()})`
                  : ''}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">
              {creator.display_name}
            </h1>
            <div className="text-xs text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
              <span>{creator.channel_name}</span>
              {creator.channel_url && (
                <a
                  href={creator.channel_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-rose-400 hover:underline"
                >
                  {creator.channel_handle || 'Open channel'} <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>

          <button
            onClick={() => onNavigate('actions')}
            className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition shrink-0"
          >
            Daily Actions ({completedToday}/{Math.max(3, assignments.length)}) <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Two independent progress bars, in order: GEN V Progress FIRST, YouTube Channel Progress SECOND */}
        {/* GEN V Progress — fixed 1,000 milestone; only verified GEN V-attributed acquisitions count */}
        <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 studio-surface-muted mb-3">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-slate-300 font-semibold inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-rose-400" />
              GEN V Progress
            </span>
            <span className="font-semibold text-slate-100">
              {genvAcquired.toLocaleString()} / {genvTarget.toLocaleString()} ({genvPct}%)
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-900 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-rose-500 to-emerald-400 transition-all duration-500"
              style={{ width: `${Math.max(2, genvPct)}%` }}
            />
          </div>
          <div className="text-sm text-slate-500 mt-1.5">
            Daily target: 3 new subscribers · Only verified GEN V-attributed acquisitions count toward this milestone.
          </div>
        </div>

        {/* YouTube Channel Progress — total subscribers from connected channel (all sources) */}
        <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 studio-surface-muted">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-slate-300 font-semibold inline-flex items-center gap-1.5">
              <Play className="w-3.5 h-3.5 text-rose-400" />
              YouTube Channel Progress
            </span>
            <span className="font-semibold text-slate-100">
              {ytSubs.toLocaleString()} total · baseline {ytBaseline.toLocaleString()}
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-900 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 to-blue-400 transition-all duration-500"
              style={{ width: `${Math.max(2, Math.min(100, Math.round((ytSubs / Math.max(1, Math.max(ytSubs, ytBaseline))) * 100)))}%` }}
            />
          </div>
          <div className="text-sm text-slate-500 mt-1.5">
            Net growth since joining GEN V:{' '}
            <span className={ytNetGrowth >= 0 ? 'text-emerald-400' : 'text-amber-400'}>
              {ytNetGrowth >= 0 ? '+' : ''}{ytNetGrowth.toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {/* Essential Metrics Strip (Daily Streak Removed per Part 13.1; Video Count Synced per Part 14) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Video Count</span>
            <Video className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-xl font-semibold">{totalVideoCount.toLocaleString()}</div>
          <div className="text-sm text-slate-500 mt-0.5">
            Baseline {baselineVideos} + {videoLogs.length} logged
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Weekly Actions</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xl font-semibold">
            {commitment.daily_actions_completed || 0} / {commitment.daily_actions_target || 21}
          </div>
          <div className="text-sm text-slate-500 mt-0.5">
            {Math.round(commitment.completion_pct || 0)}% this week
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Uploads (30d)</span>
            <Video className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-xl font-semibold">
            {analytics?.videos_published_30d || 0} / {creator.posting_frequency_monthly || 4}
          </div>
          <div className="text-sm text-slate-500 mt-0.5">Minimum 4 per month</div>
        </div>

        <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Leaderboard</span>
            <TrendingUp className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-xl font-semibold">
            #{creator.community_rank_pos || '—'}
          </div>
          <div className="text-sm text-slate-500 mt-0.5">
            Referral Value: {Number(creator.referral_value_earned || 0)}
          </div>
        </div>
      </div>

      {/* Main Two-Column Content */}
      <div className="grid lg:grid-cols-12 gap-5">
        {/* Left Column: Today's Discovery Check-Ins & Synchronized Video Log */}
        <div className="lg:col-span-7 space-y-5">
          <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold">Today’s Creator Discovery &amp; Watch</h2>
              <button
                onClick={() => onNavigate('actions')}
                className="text-xs font-medium text-rose-400 hover:text-rose-300 inline-flex items-center gap-1"
              >
                Open Daily Actions <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {assignments.map((a: any, idx: number) => (
                <div
                  key={a.id}
                  className="p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/60 flex items-center justify-between gap-3 studio-surface-muted"
                >
                  <div className="min-w-0">
                    <div className="text-sm text-slate-400">
                      Channel Discovery {idx + 1} · {a.target_niche || 'General'}
                    </div>
                    <div className="text-sm font-medium text-slate-100 truncate mt-0.5">
                      {a.target_channel_name || a.target_display_name}
                    </div>
                  </div>
                  {a.status === 'VERIFIED' ? (
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-500/12 text-emerald-400 text-xs font-medium shrink-0">
                      Completed
                    </span>
                  ) : (
                    <button
                      onClick={() => onNavigate('actions')}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-medium shrink-0"
                    >
                      Explore Channel
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Synchronized Video Log List (Add / Edit / Delete -> Updates Video Count Immediately) */}
          <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-sm font-semibold">Published Video Log</h2>
                <p className="text-xs text-slate-400">
                  Interim manual logging — record your uploads here and they sync directly to your Dashboard Video Count ({totalVideoCount}). Auto-sync via YouTube API will be added later without duplicating counts.
                </p>
              </div>
              <span className="text-xs font-semibold text-sky-400">
                {videoLogs.length} logged
              </span>
            </div>

            {videoLogs.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs text-slate-400 text-center">
                No post-onboarding videos logged yet. Add a published video on the right to update your Video Count.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {videoLogs.map((v: any) => (
                  <div
                    key={v.id}
                    className="p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/60 studio-surface-muted"
                  >
                    {editingVideoId === v.id ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs"
                        />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="url"
                            value={editUrl}
                            onChange={(e) => setEditUrl(e.target.value)}
                            placeholder="https://youtube.com/watch?v=..."
                            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs"
                          />
                          <input
                            type="date"
                            value={editDate}
                            onChange={(e) => setEditDate(e.target.value)}
                            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingVideoId(null)}
                            className="px-2.5 py-1 rounded-lg border border-slate-700 text-xs text-slate-300"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={uploadBusy}
                            onClick={() => handleSaveVideoEdit(v.id)}
                            className="px-3 py-1 rounded-lg bg-emerald-600 text-white keep-white text-xs font-medium"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-100 truncate">
                            {v.video_title}
                          </div>
                          <div className="text-sm text-slate-400 flex items-center gap-2 mt-0.5">
                            <span>Published: {v.published_at}</span>
                            {v.video_url && (
                              <a
                                href={v.video_url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-rose-400 hover:underline inline-flex items-center gap-0.5"
                              >
                                Watch <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditVideo(v)}
                            title="Edit video log"
                            className="p-1.5 rounded-lg border border-slate-800 hover:border-slate-700 text-slate-400 hover:text-white"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={uploadBusy}
                            onClick={() => handleDeleteVideo(v.id)}
                            title="Remove video from log"
                            className="p-1.5 rounded-lg border border-slate-800 hover:border-rose-500/40 text-slate-400 hover:text-rose-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Assigned Pod (40 members/Pod) & Add Video to Video Log */}
        <div className="lg:col-span-5 space-y-5">
          <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-slate-400 inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-cyan-400" />
                Pod: {pod ? `Pod ${String(pod.pod_number).padStart(2, '0')}` : 'Pod 01'}
              </span>
              <span className="text-xs text-slate-400">
                {pod?.member_count || 1}/{Math.min(40, Number(pod?.capacity || 40))} members
              </span>
            </div>
            <h3 className="text-sm font-semibold">{pod?.name || 'Pod 01'}</h3>
            <p className="text-xs text-slate-400 mt-1">
              Pod Leader: {pod?.leader_name || 'Assigned Pod Leader'} · Auto-rotates every 90 days
            </p>
            <button
              onClick={() => onNavigate('pod')}
              className="mt-3 w-full py-2 rounded-xl border border-slate-800 hover:border-slate-700 text-xs font-medium transition"
            >
              Open My Pod
            </button>
          </div>

          {/* Add Published Video to Video Log */}
          <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
            <h3 className="text-sm font-semibold mb-1">Add to Video Log</h3>
            <p className="text-xs text-slate-400 mb-3">
              Logging a new YouTube upload immediately updates your channel Video Count.
            </p>
            <form onSubmit={handleLogUpload} className="space-y-2.5">
              <input
                type="text"
                required
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="Published video title *"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
              <input
                type="url"
                value={uploadUrl}
                onChange={(e) => setUploadUrl(e.target.value)}
                placeholder="https://youtube.com/watch?v=... (optional)"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
              <input
                type="date"
                value={uploadDate}
                onChange={(e) => setUploadDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
              <button
                type="submit"
                disabled={uploadBusy}
                className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                {uploadBusy ? 'Syncing Video Count…' : 'Add Video & Sync Count'}
              </button>
            </form>

            <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
              <span className="text-slate-400 inline-flex items-center gap-1.5">
                <CalendarClock className="w-3.5 h-3.5" /> Need a short break?
              </span>
              <button
                type="button"
                onClick={() => setLeaveOpen(!leaveOpen)}
                className="text-slate-300 hover:text-white font-medium"
              >
                {leaveOpen ? 'Close' : 'Request Leave (1–3d)'}
              </button>
            </div>

            {leaveOpen && (
              <form onSubmit={handleRequestLeave} className="mt-3 space-y-2 pt-2">
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={leaveCategory}
                    onChange={(e) => setLeaveCategory(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs"
                  >
                    <option value="PRODUCTION_BREAK">Production Break</option>
                    <option value="ILLNESS">Health / Illness</option>
                    <option value="EXAMS">Academic Exams</option>
                    <option value="TRAVEL">Travel</option>
                    <option value="FAMILY">Family</option>
                    <option value="OTHER">Others</option>
                  </select>
                  <select
                    value={leaveDays}
                    onChange={(e) => setLeaveDays(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs"
                  >
                    <option value={1}>1 Day</option>
                    <option value={2}>2 Days</option>
                    <option value={3}>3 Days</option>
                  </select>
                </div>
                <input
                  type="text"
                  required
                  value={leaveDetail}
                  onChange={(e) => setLeaveDetail(e.target.value)}
                  placeholder={leaveCategory === 'OTHER' ? 'Please describe your reason in detail' : 'Reason for short break'}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs"
                />
                <button
                  type="submit"
                  className="w-full py-1.5 rounded-lg bg-amber-600 text-white keep-white text-xs font-medium"
                >
                  Submit Leave Request
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Appeal Modal */}
      {appealOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#11131C] p-6 studio-surface">
            <h3 className="text-base font-semibold mb-1">Submit Status Appeal</h3>
            <p className="text-xs text-slate-400 mb-4">
              Appeals are reviewed by GEN V Admins within 72 hours.
            </p>
            <form onSubmit={handleSubmitAppeal} className="space-y-3">
              <textarea
                rows={4}
                required
                value={appealReason}
                onChange={(e) => setAppealReason(e.target.value)}
                placeholder="Explain what happened and confirm you are ready to resume daily actions."
                className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAppealOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-800 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-rose-600 text-white keep-white text-xs font-medium"
                >
                  Submit Appeal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
