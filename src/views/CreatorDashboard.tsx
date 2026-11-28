import React, { useState } from 'react';
import {
  Flame,
  ExternalLink,
  CheckCircle2,
  Clock,
  TrendingUp,
  Users,
  Video,
  PlusCircle,
  AlertTriangle,
  PauseCircle,
  ShieldCheck,
  ArrowRight,
  Scale,
  CalendarOff,
  FileCheck,
} from 'lucide-react';
import { DemoBadge, RankBadge, StatusPill } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';

interface DashboardProps {
  data: any;
  user: any;
  onNavigate: (tab: string) => void;
  onRefresh: () => Promise<void>;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getNextMilestone(subs: number): { target: number; rank: string } {
  if (subs < 100) return { target: 100, rank: 'Spark' };
  if (subs < 250) return { target: 250, rank: 'Riser' };
  if (subs < 500) return { target: 500, rank: 'Builder' };
  if (subs < 750) return { target: 750, rank: 'Trailblazer' };
  return { target: 1000, rank: 'Icon' };
}

export function CreatorDashboard({ data, user, onNavigate, onRefresh }: DashboardProps) {
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [videoTitle, setVideoTitle] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveCategory, setLeaveCategory] = useState('EXAMS');
  const [leaveDays, setLeaveDays] = useState(2);
  const [leaveReason, setLeaveReason] = useState('');
  const [appealModalOpen, setAppealModalOpen] = useState(false);
  const [appealReason, setAppealReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!data?.creator) {
    return (
      <div className="p-8 rounded-2xl border border-slate-800 bg-[#11131C] text-center studio-surface">
        <p className="text-sm text-slate-400">
          Complete your onboarding to start receiving daily assignments.
        </p>
      </div>
    );
  }

  const c = data.creator;
  const assignments: any[] = data.assignments || [];
  const wk = data.weeklyCommitment || {};
  const pod = data.pod;
  const rulesRecord = data.rulesRecord;
  const subs = Number(c.subscribers_count || 0);
  const goalSubs = Number(c.target_subscribers || 1000);
  const pct1000 = Math.min(100, Math.round((subs / goalSubs) * 100));
  const nextMilestone = getNextMilestone(subs);
  const subsToNext = Math.max(0, nextMilestone.target - subs);

  const todayAssignments = assignments.slice(0, 3);
  const completedCount = todayAssignments.filter(
    (a) => a.status === 'VERIFIED' || a.status === 'SUBMITTED_PROOF'
  ).length;

  async function handleLogUpload(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiFetch('/uploads/log', {
        method: 'POST',
        body: JSON.stringify({ videoTitle, videoUrl }),
      });
      setFeedback({ type: 'ok', text: res.message });
      setVideoTitle('');
      setVideoUrl('');
      setUploadModalOpen(false);
      await onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLeaveSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiFetch('/status/leave-request', {
        method: 'POST',
        body: JSON.stringify({
          reasonCategory: leaveCategory,
          daysRequested: leaveDays,
          reasonDetail: leaveReason,
        }),
      });
      setFeedback({ type: 'ok', text: res.message });
      setLeaveModalOpen(false);
      setLeaveReason('');
      await onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAppealSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiFetch('/status/appeal', {
        method: 'POST',
        body: JSON.stringify({ appealReason }),
      });
      setFeedback({ type: 'ok', text: res.message });
      setAppealModalOpen(false);
      setAppealReason('');
      await onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Status & Freeze Banner (MVP.pdf §10 WARNING / PAUSED / SUSPENDED) */}
      {c.member_status !== 'ACTIVE' && (
        <div
          className={`p-5 rounded-2xl border ${
            c.member_status === 'WARNING'
              ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
              : 'bg-rose-500/15 border-rose-500/50 text-rose-200'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              {c.member_status === 'WARNING' ? (
                <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <PauseCircle className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-black text-base flex items-center gap-2">
                  Account Status: {c.member_status}
                  <span className="text-xs font-normal opacity-85">
                    ({c.warnings_90d_count || 0} warning(s) in 90 days)
                  </span>
                </div>
                <p className="text-xs mt-1 leading-relaxed opacity-90">
                  {c.pause_reason ||
                    'You have unfulfilled outbound daily actions past the 24-hour window. Complete your pending outbound assignments today to restore ACTIVE status and resume receiving inbound subscribers.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                onClick={() => onNavigate('actions')}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-bold"
              >
                Complete Recovery Actions →
              </button>
              <button
                onClick={() => setAppealModalOpen(true)}
                className="px-3.5 py-2 rounded-xl border border-rose-400/40 hover:bg-rose-500/20 text-xs font-bold"
              >
                Submit Appeal
              </button>
            </div>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">✕</button>
        </div>
      )}

      {/* Header Greeting + Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              {getGreeting()}, {c.display_name || user?.display_name}.
            </h1>
            {user?.is_demo && <DemoBadge />}
            <StatusPill status={c.member_status} />
          </div>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            {c.channel_name || 'Your Channel'} ({c.channel_handle || '@creator'}) · {c.niche_name || 'Creator'} · Deadline 11:59 PM ({c.timezone})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setUploadModalOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white keep-white text-xs font-bold flex items-center gap-1.5 transition"
          >
            <PlusCircle className="w-3.5 h-3.5 text-emerald-400" /> Log New Upload
          </button>
          <button
            onClick={() => setLeaveModalOpen(true)}
            className="px-3.5 py-2 rounded-xl border border-slate-800 hover:border-slate-700 text-xs font-semibold text-slate-300 flex items-center gap-1.5 studio-surface"
          >
            <CalendarOff className="w-3.5 h-3.5 text-amber-400" /> Leave of Absence
          </button>
        </div>
      </div>

      {/* Hero Grid: 0 -> 1,000 Journey + Today's 3/3 Commitment */}
      <div className="grid lg:grid-cols-12 gap-5">
        {/* 0 -> 1,000 Subscriber Progress Card */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#11131C] p-6 flex flex-col justify-between studio-surface">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-rose-400">
                Your GEN V 360-Day Journey
              </span>
              <RankBadge rank={c.current_rank} size="md" />
            </div>

            <div className="flex items-baseline gap-2 mb-3">
              <span className="text-4xl sm:text-5xl font-black tracking-tight">
                {subs.toLocaleString()}
              </span>
              <span className="text-lg font-bold text-slate-400">/ {goalSubs.toLocaleString()} subscribers</span>
              <span className="ml-auto text-sm font-extrabold text-emerald-400">{pct1000}%</span>
            </div>

            {/* Large Progress Bar */}
            <div className="w-full h-4 rounded-full bg-slate-950 border border-slate-800 overflow-hidden p-0.5 mb-3">
              <div
                className="h-full rounded-full bg-gradient-to-r from-rose-600 via-amber-500 to-emerald-400 transition-all duration-700"
                style={{ width: `${Math.max(3, pct1000)}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span>
                Started at <strong className="text-slate-200">{c.baseline_subscribers || 0}</strong> subs
              </span>
              {subs < 1000 ? (
                <span>
                  Only <strong className="text-amber-400">{subsToNext} more subscribers</strong> to unlock{' '}
                  <strong className="text-white">{nextMilestone.rank} ({nextMilestone.target})</strong>!
                </span>
              ) : (
                <span className="text-emerald-400 font-bold">
                  1,000-Subscriber Monetization Milestone Reached (ICON)!
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 mt-5 pt-4 border-t border-slate-800/80">
            <div>
              <div className="text-[11px] text-slate-400">Current Streak</div>
              <div className="text-lg font-black text-amber-400 flex items-center gap-1">
                <Flame className="w-4 h-4 fill-amber-400" /> {c.current_streak || 0} days
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Reciprocity Balance</div>
              <div
                className={`text-lg font-black ${
                  (c.reciprocity_balance ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {(c.reciprocity_balance ?? 0) > 0
                  ? `+${c.reciprocity_balance}`
                  : c.reciprocity_balance ?? 0}{' '}
                credits
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Consistency Rank</div>
              <div className="text-lg font-black text-cyan-400">
                #{c.community_rank_pos || '—'}{' '}
                <span className="text-xs font-normal text-slate-400">in Tribe</span>
              </div>
            </div>
          </div>
        </div>

        {/* Today's Actions & Weekly Commitment Card */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#11131C] p-6 flex flex-col justify-between studio-surface">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                Today’s Commitment
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                <Clock className="w-3.5 h-3.5 text-rose-400" /> Due 11:59 PM ({c.timezone})
              </span>
            </div>

            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="text-3xl font-black">
                  {completedCount} / {Math.max(3, todayAssignments.length)}{' '}
                  <span className="text-base font-bold text-slate-400">Completed</span>
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {completedCount >= 3
                    ? 'All daily peer actions completed for today!'
                    : `${Math.max(0, 3 - completedCount)} peer channel(s) awaiting your discovery today`}
                </div>
              </div>
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center font-black text-emerald-400 text-lg">
                {Math.round((completedCount / 3) * 100)}%
              </div>
            </div>

            {/* Weekly Commitment */}
            <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 mt-4 studio-surface-muted">
              <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                <span className="text-slate-300">Weekly Commitment ({wk.daily_actions_completed || 0} / {wk.daily_actions_target || 21} actions)</span>
                <span className="text-emerald-400 font-bold">{wk.completion_pct || 0}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full"
                  style={{ width: `${Math.min(100, Number(wk.completion_pct || 0))}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-400 mt-2 flex justify-between">
                <span>Videos published this week: <strong>{wk.videos_published || 0}</strong></span>
                <span>Goal: <strong>{c.posting_frequency_monthly || 4}+ / month</strong></span>
              </div>
            </div>
          </div>

          <button
            onClick={() => onNavigate('actions')}
            className="mt-5 w-full py-3 rounded-xl bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg shadow-rose-600/20 hover:brightness-110 transition"
          >
            Open Daily Action Studio ({completedCount}/3 Done) <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Today's 3 Assigned Creators Preview */}
      <div className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 studio-surface">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-lg font-bold">Today’s Assigned Creators (3-a-Day Engine)</h2>
            <p className="text-xs text-slate-400">
              Watch 2–3 mins, leave a genuine creator comment, subscribe, and confirm verification before 11:59 PM.
            </p>
          </div>
          <button
            onClick={() => onNavigate('actions')}
            className="text-xs font-bold text-rose-400 hover:text-rose-300 flex items-center gap-1"
          >
            Full Verification View <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {todayAssignments.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-950/60 border border-slate-800 text-center text-xs text-slate-400">
            No pending assignments right now. Check Daily Actions to refresh your cycle.
          </div>
        ) : (
          <div className="grid md:grid-cols-3 gap-4">
            {todayAssignments.map((a: any) => {
              const isDone = a.status === 'VERIFIED' || a.status === 'SUBMITTED_PROOF';
              return (
                <div
                  key={a.id}
                  className={`p-4 rounded-xl border flex flex-col justify-between transition ${
                    isDone
                      ? 'border-emerald-500/35 bg-emerald-500/5'
                      : 'border-slate-800 bg-slate-950/70 hover:border-rose-500/50 studio-surface-muted'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                        Slot #{a.slot_number} · {a.match_reason.replace(/_/g, ' ')}
                      </span>
                      {a.status === 'VERIFIED' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                        </span>
                      ) : a.status === 'SUBMITTED_PROOF' ? (
                        <span className="text-[11px] font-bold text-amber-400">Proof Pending</span>
                      ) : (
                        <span className="text-[11px] font-bold text-rose-400">{a.status}</span>
                      )}
                    </div>

                    <div className="font-bold text-base text-slate-100">{a.target_channel_name}</div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      by {a.target_display_name} · {a.target_niche || 'Creator'}
                    </div>
                    <div className="flex items-center gap-2 mt-2">
                      <RankBadge rank={a.target_rank} />
                      <span className="text-xs text-slate-400">
                        {Number(a.target_subscribers || 0).toLocaleString()} subs
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2">
                    <a
                      href={a.target_channel_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1"
                    >
                      Visit Channel <ExternalLink className="w-3 h-3" />
                    </a>
                    <button
                      onClick={() => onNavigate('actions')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                        isDone
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-rose-600 hover:bg-rose-500 text-white keep-white'
                      }`}
                    >
                      {isDone ? 'View Proof' : 'Verify Action'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recent Growth Stats + Pod & Rules Summary */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>30-Day Subscribers Gained</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-emerald-400">
            +{data.analytics?.subscribers_gained_30d || 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Total gained in GEN V: +{data.analytics?.subscribers_gained_total || 0}
          </div>
        </div>

        <div className="p-4 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Watch Hours</span>
            <Clock className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-black">{Number(c.watch_hours || 0).toLocaleString()} hrs</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Target: 4,000 YPP Watch Hours</div>
        </div>

        <div className="p-4 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Shorts Views</span>
            <Flame className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-black">{Number(c.shorts_views || 0).toLocaleString()}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Discovery funnel velocity</div>
        </div>

        <div className="p-4 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Published Videos</span>
            <Video className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-black">{c.videos_count || 0}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            30d uploads: {data.analytics?.videos_published_30d || 0} (Min 4/mo)
          </div>
        </div>
      </div>

      {/* Bottom Row: Pod Card + Reciprocity Ledger + Rules Acceptance Record */}
      <div className="grid lg:grid-cols-3 gap-5">
        {/* My Pod Snapshot */}
        <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-col justify-between studio-surface">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-cyan-400">My Creator Pod</span>
              <Users className="w-4 h-4 text-cyan-400" />
            </div>
            {pod ? (
              <>
                <h3 className="font-bold text-base">{pod.name}</h3>
                <p className="text-xs text-slate-400 mt-1 line-clamp-2">{pod.description}</p>
                <div className="mt-3 text-xs text-slate-300 space-y-1">
                  <div>Pod Leader: <strong>{pod.leader_name || 'Assigned'}</strong></div>
                  <div>Active Roster: <strong>{pod.member_count} / {pod.capacity} creators</strong></div>
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-400 mt-2">Your pod is being prepared.</p>
            )}
          </div>
          <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between gap-2">
            <button
              onClick={() => onNavigate('pod')}
              className="text-xs font-bold text-cyan-400 hover:text-cyan-300"
            >
              Open Pod Dashboard →
            </button>
            {pod?.whatsapp_link && (
              <a
                href={pod.whatsapp_link}
                target="_blank"
                rel="noreferrer"
                className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 text-[11px] font-bold"
              >
                WhatsApp Pod ↗
              </a>
            )}
          </div>
        </div>

        {/* Recent Reciprocity Ledger */}
        <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
              Reciprocity Ledger
            </span>
            <Scale className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
            {(data.recentLedger || []).map((entry: any) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-slate-800/60 last:border-0"
              >
                <span className="text-slate-300 truncate">{entry.description}</span>
                <span
                  className={`font-mono font-bold shrink-0 ${
                    entry.delta > 0 ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Rules Acceptance Record & Governance */}
        <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-col justify-between studio-surface">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-violet-400">
                Rules & Policy Record
              </span>
              <FileCheck className="w-4 h-4 text-violet-400" />
            </div>
            {rulesRecord ? (
              <div className="space-y-1.5 text-xs text-slate-300 mt-2">
                <div className="flex items-center gap-1.5 text-emerald-400 font-bold">
                  <ShieldCheck className="w-4 h-4" /> Rulebook {rulesRecord.rule_version} Signed
                </div>
                <div>Accepted as: <strong>{rulesRecord.accepted_username}</strong></div>
                <div className="text-slate-400">
                  Date: {new Date(rulesRecord.accepted_at).toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400 mt-2">Pending rulebook signature.</p>
            )}
          </div>
          <button
            onClick={() => onNavigate('profile')}
            className="mt-4 pt-3 border-t border-slate-800 text-left text-xs font-bold text-violet-400 hover:text-violet-300"
          >
            View Rulebook, Privacy & NDPA Controls →
          </button>
        </div>
      </div>

      {/* Modal: Log New Video Upload */}
      {uploadModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleLogUpload}
            className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#11131C] p-6 space-y-4 studio-surface"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">Log Newly Published YouTube Video</h3>
              <button type="button" onClick={() => setUploadModalOpen(false)} className="text-xs text-slate-400">✕</button>
            </div>
            <p className="text-xs text-slate-400">
              Logging your uploads updates your 4+/month publishing commitment and boosts your Consistency Leaderboard score.
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">Video Title *</label>
              <input
                type="text"
                required
                value={videoTitle}
                onChange={(e) => setVideoTitle(e.target.value)}
                placeholder="e.g. How I Built a Battery-Powered Home Studio"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">YouTube Video Link (Optional)</label>
              <input
                type="url"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-bold"
            >
              {submitting ? 'Logging…' : 'Record Published Upload'}
            </button>
          </form>
        </div>
      )}

      {/* Modal: Request Leave of Absence (MVP.pdf §10) */}
      {leaveModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleLeaveSubmit}
            className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#11131C] p-6 space-y-4 studio-surface"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">Request Leave of Absence</h3>
              <button type="button" onClick={() => setLeaveModalOpen(false)} className="text-xs text-slate-400">✕</button>
            </div>
            <p className="text-xs text-slate-400">
              Policy: Max 3 days per request, allowed once in 6 months and at most twice in a 12-month cycle.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Category</label>
                <select
                  value={leaveCategory}
                  onChange={(e) => setLeaveCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                >
                  <option value="ILLNESS">Illness / Health</option>
                  <option value="EXAMS">Exams / Academic</option>
                  <option value="TRAVEL">Travel</option>
                  <option value="FAMILY">Family Emergency</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Duration (1–3 Days)</label>
                <select
                  value={leaveDays}
                  onChange={(e) => setLeaveDays(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                >
                  <option value={1}>1 Day</option>
                  <option value={2}>2 Days</option>
                  <option value={3}>3 Days (Max)</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Reason Details *</label>
              <textarea
                rows={3}
                required
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder="Briefly state your situation for your Pod Leader & records..."
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white keep-white text-xs font-bold"
            >
              {submitting ? 'Submitting…' : 'Submit Leave Request'}
            </button>
          </form>
        </div>
      )}

      {/* Modal: Status Appeal */}
      {appealModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleAppealSubmit}
            className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#11131C] p-6 space-y-4 studio-surface"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">Submit Status Appeal</h3>
              <button type="button" onClick={() => setAppealModalOpen(false)} className="text-xs text-slate-400">✕</button>
            </div>
            <p className="text-xs text-slate-400">
              Appeals are reviewed by GEN V Moderators with outcomes logged transparently.
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">Explanation & Recovery Plan *</label>
              <textarea
                rows={4}
                required
                value={appealReason}
                onChange={(e) => setAppealReason(e.target.value)}
                placeholder="Explain what caused the missed window and confirm your outbound catch-up..."
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-bold"
            >
              {submitting ? 'Submitting…' : 'Send Appeal to Moderators'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
