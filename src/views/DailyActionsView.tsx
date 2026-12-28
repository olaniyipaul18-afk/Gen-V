import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Clock,
  PlaySquare,
  Eye,
  X,
  AlertCircle,
  Calendar,
  Video,
  SkipForward,
  BellPlus,
  Lock,
} from 'lucide-react';
import { RankBadge } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';
import { youtubeSubscribeUrl, youtubeWatchUrl } from '../lib/youtubeLinks';

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const SUBSCRIBE_BUTTON =
  'w-full sm:w-auto px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition';
const WATCH_BUTTON =
  'px-3.5 py-2 rounded-xl border border-transparent bg-sky-600 hover:bg-sky-500 text-white keep-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition';
const SECONDARY_BUTTON =
  'px-3.5 py-2 rounded-xl border border-transparent bg-slate-700 hover:bg-slate-600 text-white keep-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition';

// Shown while activities are on hold, so members can see where each action will appear.
function LockedSlot({ title, stacked, buttonClass, action }: {
  title: string;
  stacked?: boolean;
  buttonClass: string;
  action: string;
}) {
  return (
    <div
      className={`rounded-2xl border border-dashed border-slate-700 bg-[#11131C] studio-surface p-5 flex flex-col gap-4 ${
        stacked ? '' : 'sm:flex-row sm:items-center sm:justify-between'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-full border border-slate-500/30 bg-slate-500/10 flex items-center justify-center shrink-0">
          <Lock className="w-4 h-4 text-slate-400 [html.light_&]:text-slate-600" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-semibold">{title}</div>
          <div className="text-xs text-slate-400 [html.light_&]:text-slate-600 mt-0.5">
            Your assigned creator appears here when activities launch.
          </div>
        </div>
      </div>
      <button type="button" disabled className={`${buttonClass} opacity-50 pointer-events-none shrink-0`}>
        <Lock className="w-3.5 h-3.5" /> {action}
      </button>
    </div>
  );
}

interface DailyActionsProps {
  dashboard: any;
  onRefresh: () => Promise<void>;
}

export function DailyActionsView({ dashboard, onRefresh }: DailyActionsProps) {
  const assignments: any[] = [...(dashboard?.assignments || [])].sort(
    (a, b) => Number(a.slot_number || 0) - Number(b.slot_number || 0)
  );
  const creator = dashboard?.creator;
  const weeklyReviewsData = dashboard?.weeklyVideoReviews || {
    currentDayOfWeek: 1,
    reviews: [],
  };
  const weeklyReviews: any[] = weeklyReviewsData.reviews || [];
  const currentDayOfWeek = Number(weeklyReviewsData.currentDayOfWeek || 1);

  // Monthly Randomized Daily Assignment System calendar data.
  const monthlySchedule = dashboard?.monthlySchedule || null;
  const monthlyProgress = dashboard?.monthlyProgress || null;
  const monthlyDays: any[] = monthlySchedule?.days || [];
  const todayStr = new Date().toISOString().slice(0, 10);
  const todaySched = monthlyDays.find((d) => d.day_date === todayStr);
  const todayTarget = todaySched?.subscriber_target ?? null;
  const todayIsOff = Boolean(todaySched?.is_off_day);

  // Launch hold: the server creates no assignments while activities are frozen,
  // so the page shows the Subscribe and Watch actions in a locked state instead.
  const locked = Boolean(dashboard?.activitiesFrozen);
  const timezone = creator?.timezone || 'Africa/Lagos';

  const [discoveryModalAssignment, setDiscoveryModalAssignment] = useState<any | null>(null);
  const [discoveryNote, setDiscoveryNote] = useState('');

  // Watch — Weekly Video Review modal (NO YouTube Comment feature — Part 6.1)
  const [activeWatchReview, setActiveWatchReview] = useState<any | null>(null);
  const [watchedVideoTitle, setWatchedVideoTitle] = useState('');
  const [constructiveFeedback, setConstructiveFeedback] = useState('');
  const [keyTakeaway, setKeyTakeaway] = useState('');

  const [busyId, setBusyId] = useState<string | null>(null);
  const [submittingDaily, setSubmittingDaily] = useState(false);
  const [missingSections, setMissingSections] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // The server only accepts a confirmation after the channel has been opened.
  async function recordChannelOpened(a: any) {
    try {
      await apiFetch(`/assignments/${a.id}/engage`, {
        method: 'POST',
        body: JSON.stringify({ step: 'OPENED_CHANNEL' }),
      });
      await onRefresh();
    } catch {
      // Confirming will ask the member to open the channel again.
    }
  }

  function openConfirmModal(a: any) {
    setFeedback(null);
    setDiscoveryNote('');
    setDiscoveryModalAssignment(a);
  }

  // YouTube opens through the link itself (new tab or YouTube app).
  function handleSubscribeClick(a: any) {
    openConfirmModal(a);
    void recordChannelOpened(a);
  }

  function openReviewModal(rev: any) {
    setFeedback(null);
    setWatchedVideoTitle(rev.suggested_video_title || '');
    setConstructiveFeedback('');
    setKeyTakeaway('');
    setActiveWatchReview(rev);
  }

  async function handleCompleteDiscoveryCheckIn(e: React.FormEvent) {
    e.preventDefault();
    if (!discoveryModalAssignment) return;
    const target = discoveryModalAssignment;
    setBusyId(target.id);
    setFeedback(null);
    try {
      const res = await apiFetch(`/assignments/${target.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ discoveryNote: discoveryNote.trim() }),
      });
      setFeedback({ type: 'ok', text: res.message });
      setDiscoveryModalAssignment(null);
      setDiscoveryNote('');
      setMissingSections([]);
      await onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveWatchReview(e: React.FormEvent) {
    e.preventDefault();
    if (!activeWatchReview) return;
    setBusyId(activeWatchReview.id);
    setFeedback(null);
    try {
      const res = await apiFetch(`/watch-reviews/${activeWatchReview.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({
          watchedVideoTitle: watchedVideoTitle.trim(),
          constructiveFeedback: constructiveFeedback.trim(),
          keyTakeaway: keyTakeaway.trim(),
        }),
      });
      setFeedback({ type: 'ok', text: res.message });
      setActiveWatchReview(null);
      setWatchedVideoTitle('');
      setConstructiveFeedback('');
      setKeyTakeaway('');
      setMissingSections([]);
      await onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setBusyId(null);
    }
  }

  async function handleSubmitDailyActions() {
    setSubmittingDaily(true);
    setFeedback(null);
    setMissingSections([]);
    try {
      const res = await apiFetch('/daily-actions/submit', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setFeedback({ type: 'ok', text: res.message });
      await onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setSubmittingDaily(false);
    }
  }

  const completedDiscoveryCount = assignments.filter((a) => a.status === 'VERIFIED').length;
  const todayGoal = todayTarget ?? Math.max(1, assignments.length);
  const assignedToday = assignments.filter((a) => String(a.cycle_date || '').slice(0, 10) === todayStr).length;
  const dueWatchReviews = weeklyReviews.filter(
    (r) => currentDayOfWeek >= Number(r.scheduled_day_of_week) && r.status !== 'COMPLETED'
  );

  // This week's watch days: taken from the assigned reviews, then the monthly
  // schedule (2 lowest-target active days), then the legacy days 1 & 4.
  const addDays = (dateStr: string, days: number) => {
    const d = new Date(`${dateStr}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const todayDow = new Date(`${todayStr}T00:00:00Z`).getUTCDay(); // 0=Sun..6=Sat
  const currentWeekStart = addDays(todayStr, todayDow === 0 ? -6 : 1 - todayDow);
  const currentWeekEnd = addDays(currentWeekStart, 6);
  const scheduledVideoDays = monthlyDays
    .filter((d) => d.day_date >= currentWeekStart && d.day_date <= currentWeekEnd && d.is_video_day)
    .map((d) => [Number(d.day_of_week), Number(d.video_slot)] as [number, number]);
  const videoDays = new Map<number, number>(
    weeklyReviews.length > 0
      ? weeklyReviews.map((r) => [Number(r.scheduled_day_of_week), Number(r.review_slot)])
      : scheduledVideoDays.length > 0
        ? scheduledVideoDays
        : [[1, 1], [4, 2]]
  );
  const scheduleDays = [1, 2, 3, 4, 5, 6, 7].map((day) => ({
    day,
    label: DAY_LABELS[day - 1],
    slot: videoDays.get(day) ?? null,
  }));

  return (
    <div className="space-y-6">
      {/* Header + Daily Submission Button */}
      <div className="p-5 sm:p-6 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-col lg:flex-row lg:items-center justify-between gap-4 studio-surface">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">
            Daily Actions &amp; Watch
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Subscribe to your assigned creators and complete your Watch video reviews before 11:59 PM ({timezone}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="px-4 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-center studio-surface-muted">
            <div className="text-sm text-slate-400">Subscribed Today</div>
            <div className="text-base font-semibold text-emerald-400">
              {locked ? (
                <span className="text-amber-300 [html.light_&]:text-amber-700">On hold</span>
              ) : todayIsOff ? (
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <SkipForward className="w-3.5 h-3.5" /> OFF DAY
                </span>
              ) : (
                <>
                  {completedDiscoveryCount} / {todayGoal}
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={submittingDaily || locked}
            onClick={handleSubmitDailyActions}
            title={locked ? 'Available when activities launch' : undefined}
            className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-white keep-white text-xs font-bold shadow-lg shadow-rose-600/20 transition"
          >
            {submittingDaily ? 'Validating Sections…' : 'Submit Today’s Daily Actions'}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-start gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/12 border-rose-500/30 text-rose-300'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {missingSections.length > 0 && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 space-y-1">
          <div className="font-semibold">Incomplete Mandatory Section(s):</div>
          {missingSections.map((s) => (
            <div key={s}>• {s}</div>
          ))}
        </div>
      )}

      {/* SECTION 1: DAILY SUBSCRIBE ASSIGNMENTS */}
      <div className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <BellPlus className="w-4 h-4 text-rose-400" />
            Daily Subscribe Assignments
            {!locked && !todayIsOff && (
              <span className="text-slate-400 font-medium">
                ({completedDiscoveryCount}/{todayGoal})
              </span>
            )}
          </h2>
          <span className="text-xs text-slate-400 [html.light_&]:text-slate-600">
            {locked
              ? 'Opens when activities launch.'
              : todayIsOff
                ? 'Off day — no subscribe assignments today.'
                : 'Open the channel on YouTube, subscribe, then confirm.'}
          </span>
        </div>

        {assignments.map((a, idx) => {
          const isVerified = a.status === 'VERIFIED';
          const subscribeUrl = youtubeSubscribeUrl(a.target_channel_url);
          const channelUrl = youtubeWatchUrl(null, a.target_channel_url);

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
                      Subscribe Assignment {idx + 1}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-800/80 text-slate-300 text-sm">
                      {a.target_niche || 'General'}
                    </span>
                    <RankBadge rank={a.target_rank || 'New'} />
                  </div>

                  <h3 className="text-base sm:text-lg font-semibold truncate">
                    {a.target_channel_name || a.target_display_name}
                  </h3>

                  <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                    <span>{a.target_channel_handle}</span>
                    <span>·</span>
                    <span>{(a.target_subscribers || 0).toLocaleString()} subscribers</span>
                    {a.deadline_utc && !isVerified && !locked && (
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

                <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 shrink-0">
                  {isVerified ? (
                    <>
                      {channelUrl && (
                        <a href={channelUrl} target="_blank" rel="noopener noreferrer" className={SECONDARY_BUTTON}>
                          View channel <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <div className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-emerald-400 text-xs font-medium">
                        <CheckCircle2 className="w-4 h-4" /> Completed
                      </div>
                    </>
                  ) : locked ? (
                    <button type="button" disabled className={`${SUBSCRIBE_BUTTON} opacity-50 pointer-events-none`}>
                      <Lock className="w-3.5 h-3.5" /> Subscribe on YouTube
                    </button>
                  ) : subscribeUrl ? (
                    <>
                      {a.opened_channel && (
                        <button type="button" onClick={() => openConfirmModal(a)} className={SECONDARY_BUTTON}>
                          <CheckCircle2 className="w-3.5 h-3.5" /> Confirm
                        </button>
                      )}
                      <a
                        href={subscribeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => handleSubscribeClick(a)}
                        className={SUBSCRIBE_BUTTON}
                      >
                        <BellPlus className="w-3.5 h-3.5" /> Subscribe on YouTube
                      </a>
                    </>
                  ) : (
                    <span className="text-xs text-slate-500">Channel link unavailable</span>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {locked && assignments.length === 0 && (
          <LockedSlot title="Subscribe Assignment" buttonClass={SUBSCRIBE_BUTTON} action="Subscribe on YouTube" />
        )}

        {!locked && assignments.length === 0 && (
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#11131C] text-center text-sm text-slate-400 studio-surface">
            {todayIsOff
              ? 'Today is your OFF day. New subscribe assignments arrive on your next active day.'
              : 'No new creators to assign right now. More appear as verified creators join GEN V.'}
          </div>
        )}

        {!locked && !todayIsOff && todayTarget !== null && assignedToday > 0 && assignedToday < todayTarget && (
          <p className="text-xs text-slate-400">
            {assignedToday} of today’s {todayTarget} creators are available so far. More appear as verified creators join.
          </p>
        )}
      </div>

      {/* SECTION 2: WATCH — 2 Weekly Video Reviews */}
      <div className="p-5 sm:p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-sky-400" />
              <h2 className="text-base font-semibold">Watch — Weekly Video Reviews (2 / Week)</h2>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Watch your assigned creator on YouTube, then save a short review. Your 2 weekly watch days are the two lowest-target active days in the Monthly Assignment Calendar below; the OFF day never has one.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-sm font-semibold text-sky-300 self-start whitespace-nowrap">
            {locked ? 'On hold' : `Today: Cycle Day ${currentDayOfWeek} of 7`}
          </span>
        </div>

        {/* 7-Day Weekly Review Schedule Strip */}
        {!locked && (
          <div className="grid grid-cols-7 gap-1.5">
            {scheduleDays.map((d) => {
              const isToday = d.day === currentDayOfWeek;
              return (
                <div
                  key={d.day}
                  className={`py-2 px-1 rounded-xl border text-center ${
                    isToday
                      ? 'border-sky-500 bg-sky-500/15 text-white'
                      : d.slot
                      ? 'border-slate-700 bg-slate-950/80 text-slate-200'
                      : 'border-slate-800/70 bg-slate-950/40 text-slate-500'
                  }`}
                >
                  <div className="text-sm font-bold">{d.label}</div>
                  <div className="text-sm mt-0.5 leading-tight">
                    {d.slot ? (
                      <>
                        <span className="hidden sm:inline">Watch </span>#{d.slot}
                      </>
                    ) : (
                      '—'
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!locked && dueWatchReviews.length === 0 && weeklyReviews.length > 0 && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
            All scheduled Watch video reviews due through Day {currentDayOfWeek} are complete!
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {weeklyReviews.map((rev: any) => {
            const isCompleted = rev.status === 'COMPLETED';
            const dueDay = Number(rev.scheduled_day_of_week);
            const isDueNow = currentDayOfWeek >= dueDay;
            const watchUrl = youtubeWatchUrl(rev.suggested_video_url, rev.target_channel_url);

            return (
              <div
                key={rev.id}
                className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                  isCompleted
                    ? 'border-emerald-500/35 bg-emerald-500/5'
                    : isDueNow
                    ? 'border-sky-500/40 bg-slate-950/80'
                    : 'border-slate-800 bg-slate-950/50'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <span className="text-sm font-bold text-sky-400 inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      Watch Assignment #{rev.review_slot} · {DAY_LABELS[dueDay - 1]}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-sm font-semibold ${
                        isCompleted
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : isDueNow
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {isCompleted ? 'Completed' : isDueNow ? 'Mandatory Today' : `Due ${DAY_LABELS[dueDay - 1]}`}
                    </span>
                  </div>

                  <div className={`text-sm font-semibold ${isCompleted ? '' : 'text-white'}`}>
                    {rev.target_channel_name || rev.target_display_name}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {rev.target_niche || 'Creator Channel'} · {rev.target_channel_handle || ''}
                  </div>

                  {!isCompleted && rev.suggested_video_title && (
                    <div className="text-xs text-slate-300 mt-2">Latest video: {rev.suggested_video_title}</div>
                  )}

                  {isCompleted && rev.watched_video_title && (
                    <div className="mt-2 pt-2 border-t border-slate-800/80 text-xs text-slate-300">
                      <div className="font-medium text-emerald-300">
                        Reviewed: {rev.watched_video_title}
                      </div>
                      <p className="text-sm text-slate-400 mt-0.5 line-clamp-2">
                        {rev.constructive_feedback}
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 pt-1">
                  {isCompleted ? (
                    <>
                      <span className="sm:mr-auto text-xs font-semibold text-emerald-400 inline-flex items-center justify-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Saved
                      </span>
                      {watchUrl && (
                        <a href={watchUrl} target="_blank" rel="noopener noreferrer" className={SECONDARY_BUTTON}>
                          Watch again <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </>
                  ) : locked ? (
                    <button type="button" disabled className={`${WATCH_BUTTON} opacity-50 pointer-events-none`}>
                      <Lock className="w-3.5 h-3.5" /> Watch on YouTube
                    </button>
                  ) : (
                    <>
                      <button type="button" onClick={() => openReviewModal(rev)} className={SECONDARY_BUTTON}>
                        Write review
                      </button>
                      {watchUrl ? (
                        <a
                          href={watchUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => openReviewModal(rev)}
                          className={WATCH_BUTTON}
                        >
                          <PlaySquare className="w-3.5 h-3.5" /> Watch on YouTube
                        </a>
                      ) : (
                        <span className="text-xs text-slate-500">Channel link unavailable</span>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}

          {locked &&
            weeklyReviews.length === 0 &&
            [1, 2].map((slot) => (
              <LockedSlot
                key={slot}
                stacked
                title={`Watch Assignment #${slot}`}
                buttonClass={WATCH_BUTTON}
                action="Watch on YouTube"
              />
            ))}

          {!locked && weeklyReviews.length === 0 && (
            <div className="md:col-span-2 p-4 rounded-xl border border-slate-500/30 text-center text-sm text-slate-400 [html.light_&]:text-slate-600">
              No creator to watch yet this week. Watch assignments appear as more creators join GEN V.
            </div>
          )}
        </div>
      </div>

      {/* MONTHLY RANDOMIZED ASSIGNMENT CALENDAR */}
      {monthlySchedule && (
        <div className="p-5 sm:p-6 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-emerald-400" />
                <h2 className="text-base font-semibold">
                  Monthly Assignment Calendar · {monthlySchedule.cycle_month}
                </h2>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Randomized subscriber schedule totaling exactly {monthlySchedule.total_target} per cycle. Each complete week has one OFF day; video days are the two lowest-target active days.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-center">
                <div className="text-[10px] text-slate-400">Subscribers</div>
                <div className="text-sm font-semibold text-emerald-400">
                  {monthlyProgress?.subscriber_verified ?? 0} / {monthlyProgress?.subscriber_target ?? monthlySchedule.total_target}
                </div>
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-center">
                <div className="text-[10px] text-slate-400">Videos</div>
                <div className="text-sm font-semibold text-sky-400">
                  {monthlyProgress?.videos_completed ?? 0} / {monthlyProgress?.videos_target ?? 0}
                </div>
              </div>
            </div>
          </div>

          {/* Week strips */}
          <div className="space-y-3">
            {(() => {
              // Group the month's days into Mon-Sun weeks.
              const weeks: any[][] = [];
              let cur: any[] = [];
              for (const d of monthlyDays) {
                if (Number(d.day_of_week) === 1 && cur.length > 0) {
                  weeks.push(cur);
                  cur = [];
                }
                cur.push(d);
              }
              if (cur.length > 0) weeks.push(cur);
              return weeks.map((week, wi) => {
                const total = week.reduce((sum, d) => sum + Number(d.subscriber_target), 0);
                return (
                  <div key={wi} className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        Week {wi + 1} · {week[0]?.day_date} – {week[week.length - 1]?.day_date}
                      </span>
                      <span className="text-slate-400">Subscriber total: {total}</span>
                    </div>
                    <div className="grid grid-cols-7 gap-1.5">
                      {[1, 2, 3, 4, 5, 6, 7].map((dow) => {
                        const d = week.find((x) => Number(x.day_of_week) === dow);
                        const isToday = d?.day_date === todayStr;
                        if (!d) {
                          return (
                            <div
                              key={dow}
                              className="p-2 rounded-xl border border-slate-800/60 bg-slate-950/30 text-center opacity-40"
                            >
                              <div className="text-[10px] font-bold text-slate-500">{DAY_LABELS[dow - 1]}</div>
                            </div>
                          );
                        }
                        const isOff = Boolean(d.is_off_day);
                        const isVideo = Boolean(d.is_video_day);
                        return (
                          <div
                            key={dow}
                            className={`p-2 rounded-xl border text-center transition ${
                              isToday
                                ? 'border-emerald-500 bg-emerald-500/15'
                                : isOff
                                ? 'border-slate-700/60 bg-slate-950/40'
                                : 'border-slate-800 bg-slate-950/60'
                            }`}
                          >
                            <div className={`text-[10px] font-bold ${isToday ? 'text-emerald-300' : 'text-slate-500'}`}>
                              {DAY_LABELS[dow - 1]}
                            </div>
                            <div className="text-[10px] text-slate-600 mt-0.5">
                              {d.day_date.slice(5)}
                            </div>
                            {isOff ? (
                              <div className="mt-1 inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-400">
                                <SkipForward className="w-3 h-3" /> OFF
                              </div>
                            ) : (
                              <div className={`mt-1 text-base font-bold ${isToday ? 'text-white' : 'text-emerald-400'}`}>
                                {d.subscriber_target}
                              </div>
                            )}
                            {isVideo && (
                              <div className="mt-0.5 inline-flex items-center gap-0.5 text-[9px] font-semibold text-sky-300">
                                <Video className="w-3 h-3" /> V{d.video_slot}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              });
            })()}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded bg-emerald-500/40 border border-emerald-500/60" /> Subscriber target
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded bg-slate-700/50 border border-slate-600/60" /> OFF day
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded bg-sky-500/20 border border-sky-500/50" /> Video day
            </span>
          </div>
        </div>
      )}

      {/* Subscribe Assignment Confirmation Modal */}
      {discoveryModalAssignment && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-assignment-title"
            className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#11131C] p-6 shadow-2xl studio-surface"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 id="confirm-assignment-title" className="text-base font-semibold">Confirm Subscribe Assignment</h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setDiscoveryModalAssignment(null)}
                className="p-1 text-slate-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed mb-4">
              Subscribe to{' '}
              <strong className="text-slate-200">
                {discoveryModalAssignment.target_channel_name || discoveryModalAssignment.target_display_name}
              </strong>{' '}
              on YouTube if you’d like to support them, then come back and confirm below to record this assignment.
            </p>

            {feedback?.type === 'err' && (
              <p role="alert" className="text-xs text-rose-300 mb-3">{feedback.text}</p>
            )}

            <form onSubmit={handleCompleteDiscoveryCheckIn} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Note <span className="text-slate-500 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={discoveryNote}
                  onChange={(e) => setDiscoveryNote(e.target.value)}
                  placeholder="What stood out about this channel?"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5 pt-2">
                <a
                  href={youtubeSubscribeUrl(discoveryModalAssignment.target_channel_url) || undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void recordChannelOpened(discoveryModalAssignment)}
                  className={`w-full sm:w-auto ${SECONDARY_BUTTON}`}
                >
                  Re-open Channel <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="submit"
                  disabled={busyId === discoveryModalAssignment.id}
                  className="w-full sm:w-auto px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-semibold transition"
                >
                  {busyId === discoveryModalAssignment.id ? 'Recording…' : 'Confirm Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Watch — Weekly Video Review Modal (NO Comment Feature — Part 6.1) */}
      {activeWatchReview && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="watch-review-title"
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-800 bg-[#11131C] p-6 shadow-2xl studio-surface"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 id="watch-review-title" className="text-base font-semibold">
                Watch — Weekly Video Review #{activeWatchReview.review_slot}
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setActiveWatchReview(null)}
                className="p-1 text-slate-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed mb-3">
              Watch a video from{' '}
              <strong className="text-slate-200">
                {activeWatchReview.target_channel_name || activeWatchReview.target_display_name}
              </strong>{' '}
              and record your constructive internal review below.
            </p>

            {youtubeWatchUrl(activeWatchReview.suggested_video_url, activeWatchReview.target_channel_url) && (
              <div className="mb-4">
                <a
                  href={youtubeWatchUrl(activeWatchReview.suggested_video_url, activeWatchReview.target_channel_url)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 hover:text-rose-300"
                >
                  Open on YouTube <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}

            {feedback?.type === 'err' && (
              <p role="alert" className="text-xs text-rose-300 mb-3">{feedback.text}</p>
            )}

            <form onSubmit={handleSaveWatchReview} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Watched Video Title *
                </label>
                <input
                  type="text"
                  required
                  value={watchedVideoTitle}
                  onChange={(e) => setWatchedVideoTitle(e.target.value)}
                  placeholder="Enter the title of the video you reviewed"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Constructive Review (Hook, Packaging &amp; Pacing) *
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={10}
                  value={constructiveFeedback}
                  onChange={(e) => setConstructiveFeedback(e.target.value)}
                  placeholder="Share constructive notes on their hook, title/thumbnail clarity, or storytelling pacing…"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Key Takeaway for Your Own Channel <span className="text-slate-500 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={keyTakeaway}
                  onChange={(e) => setKeyTakeaway(e.target.value)}
                  placeholder="Optional takeaway you want to apply"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveWatchReview(null)}
                  className="px-3.5 py-2 rounded-xl border border-slate-800 text-xs text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === activeWatchReview.id}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white keep-white text-xs font-semibold"
                >
                  {busyId === activeWatchReview.id ? 'Saving Review…' : 'Save Video Review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
