import React, { useState } from 'react';
import {
  Flame,
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Video,
  Users,
  CalendarClock,
  ExternalLink,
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
  const [uploadBusy, setUploadBusy] = useState(false);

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
  const commitment = dashboard?.weeklyCommitment || {};
  const pod = dashboard?.pod;
  const analytics = dashboard?.analytics;

  if (!creator) return null;

  const subs = creator.subscribers_count || 0;
  const targetSubs = 1000;
  const pctTo1000 = Math.min(100, Math.round((subs / targetSubs) * 100));
  const completedToday = assignments.filter((a: any) => a.status === 'VERIFIED').length;

  async function handleLogUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadTitle.trim()) return;
    setUploadBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await apiFetch('/uploads/log', {
        method: 'POST',
        body: JSON.stringify({ videoTitle: uploadTitle, videoUrl: uploadUrl }),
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
                  ? 'You missed a daily deadline. Complete today’s assignments to return to Active status.'
                  : `Your inbound subscriber slots are paused (${creator.pause_reason || 'missed daily actions'}). Complete your pending assignments to restore Active status or submit an appeal.`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => onNavigate('actions')}
              className="px-3.5 py-2 rounded-xl bg-rose-600 text-white keep-white text-xs font-medium"
            >
              Open Assignments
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

      {/* Channel Header & 1,000 Subscriber Progress */}
      <div className="p-5 sm:p-6 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <StatusBadge status={creator.member_status} />
              <RankBadge rank={creator.current_rank} />
              {creator.niche_name && (
                <span className="text-xs text-slate-400">· {creator.niche_name}</span>
              )}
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
            Daily Assignments ({completedToday}/{Math.max(3, assignments.length)}) <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Clean Progress Bar */}
        <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 studio-surface-muted">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-slate-400">Progress to 1,000 Subscribers</span>
            <span className="font-semibold text-slate-100">
              {subs.toLocaleString()} / 1,000 ({pctTo1000}%)
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-900 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-rose-500 to-emerald-400 transition-all duration-500"
              style={{ width: `${Math.max(2, pctTo1000)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Essential Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Daily Streak</span>
            <Flame className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-xl font-semibold">{creator.current_streak} days</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Best: {creator.longest_streak} days</div>
        </div>

        <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Weekly Actions</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xl font-semibold">
            {commitment.daily_actions_completed || 0} / {commitment.daily_actions_target || 21}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {Math.round(commitment.completion_pct || 0)}% this week
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Videos (30d)</span>
            <Video className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-xl font-semibold">
            {analytics?.videos_published_30d || 0} / {creator.posting_frequency_monthly || 4}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Minimum 4 per month</div>
        </div>

        <div className="p-4 rounded-xl border border-slate-800 bg-[#11131C] studio-surface">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Reciprocity Credits</span>
            <TrendingUp className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-xl font-semibold">
            {creator.reciprocity_balance >= 0
              ? `+${creator.reciprocity_balance}`
              : creator.reciprocity_balance}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Rank #{creator.community_rank_pos || '—'} overall
          </div>
        </div>
      </div>

      {/* Main Two-Column Content */}
      <div className="grid lg:grid-cols-12 gap-5">
        {/* Today's Assignments Summary */}
        <div className="lg:col-span-7 p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold">Today’s Assigned Channels</h2>
            <button
              onClick={() => onNavigate('actions')}
              className="text-xs font-medium text-rose-400 hover:text-rose-300 inline-flex items-center gap-1"
            >
              Manage all <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2.5">
            {assignments.map((a: any, idx: number) => (
              <div
                key={a.id}
                className="p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/60 flex items-center justify-between gap-3 studio-surface-muted"
              >
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400">
                    Assignment {idx + 1} · {a.target_niche || 'General'}
                  </div>
                  <div className="text-sm font-medium text-slate-100 truncate mt-0.5">
                    {a.target_channel_name || a.target_display_name}
                  </div>
                </div>
                {a.status === 'VERIFIED' ? (
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-500/12 text-emerald-400 text-xs font-medium shrink-0">
                    Verified
                  </span>
                ) : (
                  <button
                    onClick={() => onNavigate('actions')}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-medium shrink-0"
                  >
                    Subscribe
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Right Column: Pod & Publishing */}
        <div className="lg:col-span-5 space-y-5">
          {pod && (
            <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-slate-400 inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-cyan-400" /> Pod #{String(pod.pod_number).padStart(2, '0')}
                </span>
                <span className="text-xs text-slate-400">
                  {pod.member_count}/{pod.capacity} members
                </span>
              </div>
              <h3 className="text-sm font-semibold">{pod.name}</h3>
              <p className="text-xs text-slate-400 mt-1">Pod Leader: {pod.leader_name || 'Assigned'}</p>
              <button
                onClick={() => onNavigate('pod')}
                className="mt-3 w-full py-2 rounded-xl border border-slate-800 hover:border-slate-700 text-xs font-medium transition"
              >
                Open My Pod
              </button>
            </div>
          )}

          {/* Log Published Video */}
          <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
            <h3 className="text-sm font-semibold mb-1">Log New Video Upload</h3>
            <p className="text-xs text-slate-400 mb-3">
              Record published videos toward your monthly 4-video target.
            </p>
            <form onSubmit={handleLogUpload} className="space-y-2.5">
              <input
                type="text"
                required
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="Published video title"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
              <input
                type="url"
                value={uploadUrl}
                onChange={(e) => setUploadUrl(e.target.value)}
                placeholder="https://youtube.com/watch?v=... (optional)"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
              <button
                type="submit"
                disabled={uploadBusy}
                className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white keep-white text-xs font-medium transition"
              >
                {uploadBusy ? 'Saving…' : 'Record Upload'}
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
                  placeholder="Reason for short break"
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
              Appeals are reviewed within 72 hours.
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
