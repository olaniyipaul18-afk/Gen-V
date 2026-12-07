import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Clock,
  MessageSquare,
  PlaySquare,
  X,
} from 'lucide-react';
import { DemoBadge, RankBadge } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';

interface DailyActionsProps {
  dashboard: any;
  onRefresh: () => Promise<void>;
}

export function DailyActionsView({ dashboard, onRefresh }: DailyActionsProps) {
  const assignments: any[] = [...(dashboard?.assignments || [])].sort(
    (a, b) => Number(a.slot_number || 0) - Number(b.slot_number || 0)
  );
  const creator = dashboard?.creator;

  const [subscribeModalAssignment, setSubscribeModalAssignment] = useState<any | null>(null);
  const [engagementModalAssignment, setEngagementModalAssignment] = useState<any | null>(null);
  const [watchedTitle, setWatchedTitle] = useState('');
  const [commentExcerpt, setCommentExcerpt] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  async function handleSubscribeClick(a: any) {
    setFeedback(null);
    const subUrl = a.target_channel_url
      ? `${a.target_channel_url}${a.target_channel_url.includes('?') ? '&' : '?'}sub_confirmation=1`
      : 'https://www.youtube.com';

    window.open(subUrl, '_blank', 'noopener,noreferrer');

    try {
      await apiFetch(`/assignments/${a.id}/engage`, {
        method: 'POST',
        body: JSON.stringify({ step: 'OPENED_CHANNEL' }),
      });
      await onRefresh();
    } catch {
      // ignore background telemetry error
    }

    setSubscribeModalAssignment({ ...a, opened_channel: true });
  }

  async function handleConfirmCentralVerification() {
    if (!subscribeModalAssignment) return;
    const target = subscribeModalAssignment;
    setBusyId(target.id);
    setFeedback(null);
    try {
      const res = await apiFetch(`/assignments/${target.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setFeedback({ type: 'ok', text: res.message });
      setSubscribeModalAssignment(null);
      await onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveEngagement(e: React.FormEvent) {
    e.preventDefault();
    if (!engagementModalAssignment) return;
    if (!watchedTitle.trim() || watchedTitle.trim().length < 3) {
      setFeedback({ type: 'err', text: 'Enter the title of the video you watched.' });
      return;
    }

    setBusyId(engagementModalAssignment.id);
    setFeedback(null);
    try {
      await apiFetch(`/assignments/${engagementModalAssignment.id}/engage`, {
        method: 'POST',
        body: JSON.stringify({
          actionType: 'ENGAGED',
          metadata: {
            watchedVideoTitle: watchedTitle.trim(),
            commentExcerpt: commentExcerpt.trim(),
          },
        }),
      });
      setFeedback({ type: 'ok', text: 'Engagement recorded for your first assignment.' });
      setEngagementModalAssignment(null);
      setWatchedTitle('');
      setCommentExcerpt('');
      await onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setBusyId(null);
    }
  }

  const completedCount = assignments.filter((a) => a.status === 'VERIFIED').length;

  return (
    <div className="space-y-6">
      {/* Clean Header */}
      <div className="p-5 sm:p-6 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-col sm:flex-row sm:items-center justify-between gap-4 studio-surface">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Daily Assignments</h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Complete your three daily subscriptions before 11:59 PM ({creator?.timezone || 'Africa/Lagos'}).
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="px-4 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-center studio-surface-muted">
            <div className="text-[11px] text-slate-400">Completed today</div>
            <div className="text-lg font-semibold text-emerald-400">
              {completedCount} / {Math.max(3, assignments.length)}
            </div>
          </div>
          <div className="px-4 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-center studio-surface-muted">
            <div className="text-[11px] text-slate-400">Credits</div>
            <div className="text-lg font-semibold text-slate-100">
              {(creator?.reciprocity_balance ?? 0) >= 0
                ? `+${creator?.reciprocity_balance ?? 0}`
                : creator?.reciprocity_balance}
            </div>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/12 border-rose-500/30 text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Assignments List */}
      <div className="space-y-4">
        {assignments.map((a, idx) => {
          const isFirstAssignment = idx === 0 || Number(a.slot_number) === 1;
          const isVerified = a.status === 'VERIFIED';
          const isEngaged = Boolean(a.watched_sample && a.left_comment);

          return (
            <div
              key={a.id}
              className={`rounded-2xl border p-5 transition studio-surface ${
                isVerified
                  ? 'border-emerald-500/30 bg-emerald-500/5'
                  : 'border-slate-800 bg-[#11131C]'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-slate-400">
                      Assignment {idx + 1}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-800/80 text-slate-300 text-[11px]">
                      {a.target_niche || 'General'}
                    </span>
                    <RankBadge rank={a.target_rank || 'Seed'} />
                    {a.target_is_demo && <DemoBadge />}
                  </div>

                  <h2 className="text-base sm:text-lg font-semibold text-slate-100 truncate">
                    {a.target_channel_name || a.target_display_name}
                  </h2>

                  <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                    <span>{a.target_channel_handle}</span>
                    <span>·</span>
                    <span>{(a.target_subscribers || 0).toLocaleString()} subscribers</span>
                    {a.deadline_utc && !isVerified && (
                      <>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 text-slate-400">
                          <Clock className="w-3 h-3" /> Due 11:59 PM
                        </span>
                      </>
                    )}
                  </div>

                  {a.target_bio && (
                    <p className="text-xs text-slate-400 line-clamp-2 pt-0.5 max-w-2xl">
                      {a.target_bio}
                    </p>
                  )}
                </div>

                {/* Action Buttons:
                    - 1st Assignment: Subscribe + Engagement
                    - 2nd Assignment: Subscribe only
                    - 3rd Assignment: Subscribe only */}
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {isVerified ? (
                    <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-emerald-400 text-xs font-medium">
                      <CheckCircle2 className="w-4 h-4" /> Subscribed & Verified
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === a.id}
                      onClick={() => handleSubscribeClick(a)}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-medium inline-flex items-center gap-1.5 transition"
                    >
                      <PlaySquare className="w-3.5 h-3.5" />
                      Subscribe
                    </button>
                  )}

                  {isFirstAssignment && (
                    <button
                      type="button"
                      disabled={busyId === a.id}
                      onClick={() => {
                        setFeedback(null);
                        setEngagementModalAssignment(a);
                      }}
                      className={`px-4 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition ${
                        isEngaged
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-400'
                          : 'border-slate-700 hover:border-slate-600 bg-slate-900/70 text-slate-200 studio-surface-muted'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {isEngaged ? 'Engagement Logged' : 'Engagement'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {assignments.length === 0 && (
          <div className="p-8 rounded-2xl border border-slate-800 bg-[#11131C] text-center text-sm text-slate-400 studio-surface">
            Your daily assignments are being prepared automatically. Check back shortly.
          </div>
        )}
      </div>

      {/* Central Verification Confirmation Modal */}
      {subscribeModalAssignment && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#11131C] p-6 shadow-2xl studio-surface">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold">Confirm Subscription</h3>
              <button
                type="button"
                onClick={() => setSubscribeModalAssignment(null)}
                className="p-1 text-slate-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed mb-4">
              Subscribe to{' '}
              <strong className="text-slate-200">
                {subscribeModalAssignment.target_channel_name || subscribeModalAssignment.target_display_name}
              </strong>{' '}
              in the YouTube tab that opened, then confirm below to run central verification.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5">
              <a
                href={`${subscribeModalAssignment.target_channel_url}${
                  String(subscribeModalAssignment.target_channel_url || '').includes('?') ? '&' : '?'
                }sub_confirmation=1`}
                target="_blank"
                rel="noreferrer"
                className="w-full sm:w-auto px-3.5 py-2 rounded-xl border border-slate-800 text-xs font-medium text-slate-300 hover:text-white inline-flex items-center justify-center gap-1.5"
              >
                Open YouTube again <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                disabled={busyId === subscribeModalAssignment.id}
                onClick={handleConfirmCentralVerification}
                className="w-full sm:w-auto px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-medium transition"
              >
                {busyId === subscribeModalAssignment.id ? 'Verifying…' : 'Verify Subscription'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* First Assignment Engagement Modal */}
      {engagementModalAssignment && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#11131C] p-6 shadow-2xl studio-surface">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold">Channel Engagement</h3>
              <button
                type="button"
                onClick={() => setEngagementModalAssignment(null)}
                className="p-1 text-slate-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed mb-4">
              Watch a video and leave a relevant comment on{' '}
              <strong className="text-slate-200">
                {engagementModalAssignment.target_channel_name || engagementModalAssignment.target_display_name}
              </strong>
              .
            </p>

            <div className="mb-4">
              <a
                href={engagementModalAssignment.target_channel_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 hover:text-rose-300"
              >
                Open channel videos on YouTube <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <form onSubmit={handleSaveEngagement} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Video Watched *
                </label>
                <input
                  type="text"
                  required
                  value={watchedTitle}
                  onChange={(e) => setWatchedTitle(e.target.value)}
                  placeholder="Enter the title of the video you watched"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Your Comment <span className="text-slate-500 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={commentExcerpt}
                  onChange={(e) => setCommentExcerpt(e.target.value)}
                  placeholder="Summary of the comment you left"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEngagementModalAssignment(null)}
                  className="px-3.5 py-2 rounded-xl border border-slate-800 text-xs text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === engagementModalAssignment.id}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-medium"
                >
                  {busyId === engagementModalAssignment.id ? 'Saving…' : 'Save Engagement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
