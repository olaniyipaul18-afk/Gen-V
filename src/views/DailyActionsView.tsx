import React, { useState } from 'react';
import {
  ExternalLink,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Upload,
  Sparkles,
  AlertCircle,
  PlaySquare,
  MessageSquare,
  Eye,
} from 'lucide-react';
import { RankBadge } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';

interface DailyActionsProps {
  dashboardData: any;
  onRefresh: () => Promise<void>;
}

export function DailyActionsView({ dashboardData, onRefresh }: DailyActionsProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [watchedTitle, setWatchedTitle] = useState('');
  const [commentExcerpt, setCommentExcerpt] = useState('');
  const [proofRef, setProofRef] = useState('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | null>(null);
  const [forceProofMode, setForceProofMode] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const creator = dashboardData?.creator;
  const assignments: any[] = dashboardData?.assignments || [];
  const hasOAuth = creator?.verification_mode === 'OAUTH_API';

  async function markEngagement(assignmentId: string, step: string) {
    try {
      await apiFetch(`/assignments/${assignmentId}/engage`, {
        method: 'POST',
        body: JSON.stringify({ step }),
      });
    } catch {
      // non-blocking telemetry
    }
  }

  function handleScreenshotFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setScreenshotDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmitVerification(e: React.FormEvent, assignmentId: string) {
    e.preventDefault();
    setLoadingId(assignmentId);
    setBanner(null);
    try {
      const res = await apiFetch(`/assignments/${assignmentId}/complete`, {
        method: 'POST',
        body: JSON.stringify({
          watchedVideoTitle: watchedTitle,
          commentExcerpt,
          proofReference: proofRef,
          screenshotDataUrl,
          forceProofMode,
        }),
      });
      setBanner({ kind: 'ok', text: res.message });
      setActiveId(null);
      setWatchedTitle('');
      setCommentExcerpt('');
      setProofRef('');
      setScreenshotDataUrl(null);
      await onRefresh();
    } catch (err: any) {
      setBanner({ kind: 'err', text: err.message });
    } finally {
      setLoadingId(null);
    }
  }

  const completedCount = assignments.filter(
    (a) => a.status === 'VERIFIED' || a.status === 'SUBMITTED_PROOF'
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
            Daily Peer Action Engine
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Discover 3 fellow creators every 24 hours · 30-day non-repeat cooldown · Niche-adjacent priority matching.
          </p>
        </div>

        <div className="flex items-center gap-3 px-4 py-2.5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
          <Clock className="w-4 h-4 text-rose-400" />
          <div className="text-xs">
            <div className="font-bold text-slate-200">
              {completedCount} / {Math.max(3, assignments.length)} Actions Completed
            </div>
            <div className="text-slate-400">Daily cutoff: 11:59 PM ({creator?.timezone || 'Africa/Lagos'})</div>
          </div>
        </div>
      </div>

      {/* Policy-Safe Genuine Peer Discovery Notice (MVP.pdf §21) */}
      <div className="p-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-300 leading-relaxed">
          <strong className="text-emerald-300">Authentic Creator Discovery Protocol:</strong> GEN V pairs every subscription with real viewing and constructive creator-to-creator feedback so channels grow healthy retention alongside subscriber milestones. Each verified outbound action awards <strong>+1 Reciprocity Credit</strong>.
        </div>
      </div>

      {banner && (
        <div
          className={`p-4 rounded-2xl border text-xs font-semibold flex items-center justify-between ${
            banner.kind === 'ok'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
          }`}
        >
          <span className="flex items-center gap-2">
            {banner.kind === 'ok' ? <Sparkles className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            {banner.text}
          </span>
          <button onClick={() => setBanner(null)}>✕</button>
        </div>
      )}

      {assignments.length === 0 ? (
        <div className="p-10 rounded-2xl border border-slate-800 bg-[#11131C] text-center studio-surface">
          <p className="text-sm font-semibold text-slate-300">
            No daily assignments queued right now.
          </p>
          <p className="text-xs text-slate-500 mt-1">
            New assignments generate automatically every 24-hour cycle.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {assignments.map((a) => {
            const isVerified = a.status === 'VERIFIED';
            const isPendingProof = a.status === 'SUBMITTED_PROOF';
            const isExpanded = activeId === a.id;

            return (
              <div
                key={a.id}
                className={`rounded-2xl border p-5 sm:p-6 transition studio-surface ${
                  isVerified
                    ? 'border-emerald-500/35 bg-emerald-500/5'
                    : isPendingProof
                    ? 'border-amber-500/35 bg-amber-500/5'
                    : 'border-slate-800 bg-[#11131C]'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-md text-[11px] font-extrabold uppercase bg-slate-800 text-slate-200">
                        Assignment #{a.slot_number}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-violet-500/15 text-violet-300 border border-violet-500/25">
                        {a.match_reason.replace(/_/g, ' ')}
                      </span>
                      <RankBadge rank={a.target_rank} />
                      <span className="text-xs text-slate-400">
                        {a.target_niche} · {a.target_city}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-xl font-black">{a.target_channel_name}</h3>
                      <span className="text-xs font-mono text-slate-400">{a.target_channel_handle}</span>
                      <span className="text-xs font-semibold text-emerald-400">
                        ({Number(a.target_subscribers || 0).toLocaleString()} subscribers)
                      </span>
                    </div>

                    {a.target_bio && (
                      <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">{a.target_bio}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <a
                      href={a.target_channel_url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => markEngagement(a.id, 'OPENED_CHANNEL')}
                      className="px-4 py-2.5 rounded-xl border border-slate-700 hover:border-slate-500 text-xs font-bold inline-flex items-center gap-1.5 transition"
                    >
                      <PlaySquare className="w-4 h-4 text-rose-500" /> 1. Open Channel{' '}
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>

                    {isVerified ? (
                      <div className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" /> Verified (+1 Credit)
                      </div>
                    ) : isPendingProof ? (
                      <div className="px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold inline-flex items-center gap-1.5">
                        <Clock className="w-4 h-4" /> Proof Under Pod Review
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveId(isExpanded ? null : a.id);
                          setWatchedTitle('');
                          setCommentExcerpt('');
                          setProofRef('');
                          setScreenshotDataUrl(null);
                        }}
                        className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-500 text-white keep-white text-xs font-bold shadow-lg shadow-rose-600/20 hover:brightness-110 transition"
                      >
                        {isExpanded ? 'Close Form' : '2. Complete & Verify →'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Submitted / Verified Proof Summary */}
                {(isVerified || isPendingProof) && a.watched_video_title && (
                  <div className="mt-4 pt-3 border-t border-slate-800/70 text-xs text-slate-400 flex flex-wrap gap-4">
                    <span>
                      <strong>Watched:</strong> {a.watched_video_title}
                    </span>
                    {a.comment_excerpt && (
                      <span>
                        <strong>Comment:</strong> “{a.comment_excerpt}”
                      </span>
                    )}
                    <span>
                      <strong>Method:</strong> {a.verification_method?.replace(/_/g, ' ')}
                    </span>
                  </div>
                )}

                {a.rejection_reason && (
                  <div className="mt-3 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
                    <strong>Pod Leader Note:</strong> {a.rejection_reason}
                  </div>
                )}

                {/* Expandable Verification Drawer */}
                {isExpanded && !isVerified && (
                  <form
                    onSubmit={(e) => handleSubmitVerification(e, a.id)}
                    className="mt-5 pt-5 border-t border-slate-800 space-y-4"
                  >
                    <div className="grid md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center gap-1.5">
                          <Eye className="w-3.5 h-3.5 text-cyan-400" /> Title / Topic of Video You Watched *
                        </label>
                        <input
                          type="text"
                          required
                          value={watchedTitle}
                          onChange={(e) => setWatchedTitle(e.target.value)}
                          placeholder={`e.g. Latest episode on ${a.target_channel_name}`}
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center gap-1.5">
                          <MessageSquare className="w-3.5 h-3.5 text-amber-400" /> Your Thoughtful Comment (Recommended)
                        </label>
                        <input
                          type="text"
                          value={commentExcerpt}
                          onChange={(e) => setCommentExcerpt(e.target.value)}
                          placeholder="e.g. Clean pacing in the intro — subscribed from GEN V!"
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm"
                        />
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3 studio-surface-muted">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-slate-200">
                          Verification Path:{' '}
                          {hasOAuth && !forceProofMode ? (
                            <span className="text-emerald-400">Connected YouTube OAuth Instant Check</span>
                          ) : (
                            <span className="text-amber-400">Screenshot / Proof Review by Pod Leader</span>
                          )}
                        </div>
                        {hasOAuth && (
                          <label className="text-[11px] text-slate-400 flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={forceProofMode}
                              onChange={(e) => setForceProofMode(e.target.checked)}
                              className="accent-amber-500"
                            />
                            Submit manual screenshot proof instead
                          </label>
                        )}
                      </div>

                      {(!hasOAuth || forceProofMode) && (
                        <div className="grid sm:grid-cols-2 gap-3 pt-1">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                              Your Subscribed Handle / Note
                            </label>
                            <input
                              type="text"
                              value={proofRef}
                              onChange={(e) => setProofRef(e.target.value)}
                              placeholder="Subscribed + notification bell enabled"
                              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                              Attach Subscription Screenshot (Optional)
                            </label>
                            <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-700 hover:border-slate-500 text-xs text-slate-300 cursor-pointer">
                              <Upload className="w-3.5 h-3.5 text-rose-400" />
                              <span className="truncate">
                                {screenshotDataUrl ? 'Screenshot attached ✓' : 'Choose image file…'}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleScreenshotFile}
                                className="hidden"
                              />
                            </label>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveId(null)}
                        className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={loadingId === a.id}
                        className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-bold shadow-lg shadow-emerald-600/20"
                      >
                        {loadingId === a.id
                          ? 'Verifying…'
                          : hasOAuth && !forceProofMode
                          ? 'Verify via YouTube OAuth & Claim +1 Credit'
                          : 'Submit Proof for Pod Leader Approval'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
