import React, { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Copy,
  Gift,
  Lock,
  Phone,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { RankBadge } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';

export function MyGrowthView({ userId }: { userId: string }) {
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [boardTab, setBoardTab] = useState<'pod' | 'community'>('pod');
  const [copiedPhone, setCopiedPhone] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiFetch('/growth')
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, [userId]);

  if (loading || !data) {
    return (
      <div className="p-10 text-center text-sm text-slate-400">
        Loading growth analytics…
      </div>
    );
  }

  const meta = data.meta || {};
  const snapshots: any[] = data.snapshots || [];
  const achievedSet = new Set((data.achievedMilestones || []).map((m: any) => m.threshold));
  const leaderboard = boardTab === 'pod' ? data.podLeaderboard : data.communityLeaderboard;
  const referralSetup = data.referralSetup || {
    ownReferralPhone: '',
    valuePerReferral: 1,
    totalSuccessfulReferrals: 0,
    pendingReferralsCount: 0,
    totalValueEarned: 0,
    history: [],
  };

  // Never display "First Scheduled Upload" (Part 7.2)
  const cleanAchievements = (data.achievements || []).filter(
    (b: any) =>
      b.badge_slug !== 'first_scheduled_upload' &&
      b.badge_slug !== 'first_upload_on_time' &&
      !String(b.badge_name || '').toLowerCase().includes('scheduled upload')
  );

  const chartPoints =
    snapshots.length >= 2
      ? snapshots
      : [
          { snapshot_date: 'Start', subscribers: meta.baseline_subscribers || 0 },
          { snapshot_date: 'Today', subscribers: meta.subscribers_count || 0 },
        ];

  const maxSub = Math.max(1000, ...chartPoints.map((p) => Number(p.subscribers || 0)));
  const svgWidth = 640;
  const svgHeight = 190;
  const padX = 36;
  const padY = 20;

  const polyline = chartPoints
    .map((pt, i) => {
      const x = padX + (i / Math.max(1, chartPoints.length - 1)) * (svgWidth - padX * 2);
      const y =
        svgHeight -
        padY -
        (Number(pt.subscribers || 0) / maxSub) * (svgHeight - padY * 2);
      return `${x},${y}`;
    })
    .join(' ');

  function handleCopyPhone() {
    if (!referralSetup.ownReferralPhone) return;
    navigator.clipboard?.writeText(referralSetup.ownReferralPhone);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 2000);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="p-5 sm:p-6 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-col sm:flex-row sm:items-center justify-between gap-4 studio-surface">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">My Growth</h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            GEN V Progress:{' '}
            <strong className="text-emerald-400">{(meta.genv_subscribers_acquired || 0).toLocaleString()}</strong> /{' '}
            <strong>{(meta.target_subscribers || 1000).toLocaleString()}</strong> · YouTube:{' '}
            <strong>{(meta.subscribers_count || 0).toLocaleString()}</strong> (baseline{' '}
            {(meta.yt_baseline_subscribers || 0).toLocaleString()})
          </p>
        </div>
        <RankBadge rank={meta.current_rank || 'Seed'} size="md" />
      </div>

      {/* Milestone Ladder */}
      <div className="p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
        <div className="text-xs font-medium text-slate-400 mb-3">
          Milestone Ranks (100 to 1,000 Subscribers)
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {(data.milestoneTiers || []).map((tier: any) => {
            const unlocked =
              achievedSet.has(tier.threshold) || (meta.genv_subscribers_acquired || 0) >= tier.threshold;
            return (
              <div
                key={tier.threshold}
                className={`p-3.5 rounded-xl border transition ${
                  unlocked
                    ? 'border-emerald-500/35 bg-emerald-500/10'
                    : 'border-slate-800 bg-slate-950/60 opacity-70 studio-surface-muted'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-medium">{tier.threshold.toLocaleString()} subs</span>
                  {unlocked ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-slate-500" />
                  )}
                </div>
                <RankBadge rank={tier.rank} />
              </div>
            );
          })}
        </div>
      </div>

      {/* Growth Chart & Achievements */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold inline-flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-sky-400" /> YouTube Channel Subscribers
            </h2>
            <span className="text-xs text-slate-400">
              {meta.videos_count || 0} published videos
            </span>
          </div>

          <div className="w-full overflow-x-auto">
            <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full h-44">
              {[0.25, 0.5, 0.75, 1].map((frac) => {
                const y = svgHeight - padY - frac * (svgHeight - padY * 2);
                return (
                  <g key={frac}>
                    <line
                      x1={padX}
                      y1={y}
                      x2={svgWidth - padX}
                      y2={y}
                      stroke="rgba(148,163,184,0.12)"
                      strokeDasharray="4 4"
                    />
                    <text x={4} y={y + 4} fill="#94A3B8" fontSize="10">
                      {Math.round(maxSub * frac)}
                    </text>
                  </g>
                );
              })}
              <polyline
                fill="none"
                stroke="#0EA5E9"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={polyline}
              />
              {chartPoints.map((pt, i) => {
                const x = padX + (i / Math.max(1, chartPoints.length - 1)) * (svgWidth - padX * 2);
                const y =
                  svgHeight -
                  padY -
                  (Number(pt.subscribers || 0) / maxSub) * (svgHeight - padY * 2);
                return (
                  <g key={i}>
                    <circle cx={x} cy={y} r={4} fill="#10B981" />
                    <text x={x - 14} y={svgHeight - 4} fill="#94A3B8" fontSize="9">
                      {String(pt.snapshot_date).slice(5)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        <div className="lg:col-span-4 p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
          <h2 className="text-sm font-semibold inline-flex items-center gap-1.5 mb-3">
            <Award className="w-4 h-4 text-amber-400" /> Achievements
          </h2>
          <div className="space-y-2.5">
            {cleanAchievements.length === 0 ? (
              <div className="text-xs text-slate-500">
                Stay consistent with your daily check-ins, weekly reviews, and publishing schedule to unlock achievements.
              </div>
            ) : (
              cleanAchievements.map((b: any) => (
                <div
                  key={b.badge_slug}
                  className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 studio-surface-muted"
                >
                  <div className="text-xs font-medium text-amber-400">{b.badge_name}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{b.badge_description}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Leaderboard (Renamed from Consistency Ranking — Part 7.1) & Referral Setup (Part 7.3 & Part 8) */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <h2 className="text-sm font-semibold inline-flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-emerald-400" /> Leaderboard
            </h2>

            <div className="inline-flex p-1 rounded-xl bg-slate-950 border border-slate-800 text-xs font-medium studio-surface-muted">
              <button
                onClick={() => setBoardTab('pod')}
                className={`px-3 py-1 rounded-lg ${
                  boardTab === 'pod' ? 'bg-rose-600 text-white keep-white' : 'text-slate-400'
                }`}
              >
                My Pod
              </button>
              <button
                onClick={() => setBoardTab('community')}
                className={`px-3 py-1 rounded-lg ${
                  boardTab === 'community' ? 'bg-rose-600 text-white keep-white' : 'text-slate-400'
                }`}
              >
                Community
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-80 overflow-y-auto">
            {(leaderboard || []).map((row: any, idx: number) => {
              const pos = boardTab === 'pod' ? row.pod_rank_pos : row.community_rank_pos;
              const isMe = row.user_id === userId;
              return (
                <div
                  key={row.user_id || idx}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                    isMe
                      ? 'border-rose-500/40 bg-rose-500/10'
                      : 'border-slate-800/80 bg-slate-950/60 studio-surface-muted'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 text-center font-semibold text-slate-400">#{pos}</span>
                    <div className="truncate">
                      <div className="font-medium text-slate-100 truncate">{row.display_name}</div>
                      <div className="text-[11px] text-slate-400">
                        {row.niche_name || 'Creator'}
                        {row.pod_number
                          ? ` · Pod ${String(row.pod_number).padStart(2, '0')}`
                          : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <RankBadge rank={row.current_rank} />
                    <span className="font-semibold text-emerald-400">{row.consistency_score} pts</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Referral Setup Section (Part 7.3 & Part 8: 1 Successful Referral = 1 Value) */}
        <div className="lg:col-span-5 p-5 rounded-2xl border border-slate-800 bg-[#11131C] space-y-4 studio-surface">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold inline-flex items-center gap-1.5">
              <Gift className="w-4 h-4 text-rose-400" /> Referral Setup
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-500/30 text-[10px] font-semibold text-emerald-300">
              1 Referral = {referralSetup.valuePerReferral} Value
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
            <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-rose-400" />
              Your Registered Referral Phone Number
            </div>
            <div className="flex items-center justify-between gap-2">
              <code className="text-xs sm:text-sm font-bold text-white">
                {referralSetup.ownReferralPhone || 'Add WhatsApp phone in Account Settings'}
              </code>
              {referralSetup.ownReferralPhone && (
                <button
                  type="button"
                  onClick={handleCopyPhone}
                  className="px-2.5 py-1 rounded-lg border border-slate-700 hover:border-slate-500 text-[11px] font-medium text-slate-200 inline-flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" /> {copiedPhone ? 'Copied!' : 'Copy'}
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              New creators enter your registered phone number in &ldquo;Referrer&apos;s Phone Number&rdquo; during registration. Value is credited automatically once their payment and Google OAuth onboarding complete.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
              <div className="text-lg font-bold text-emerald-400">
                {referralSetup.totalSuccessfulReferrals}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">Successful</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
              <div className="text-lg font-bold text-amber-400">
                {referralSetup.pendingReferralsCount}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">Pending</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
              <div className="text-lg font-bold text-rose-400">
                {referralSetup.totalValueEarned}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">Value Earned</div>
            </div>
          </div>

          {referralSetup.isPodLeader && (
            <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/25 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-cyan-300">
                  Pod Leader Direct-Pod Slots
                </span>
                <span className="font-bold text-cyan-400">
                  {referralSetup.podLeaderDirectSlotsUsed || 0} /{' '}
                  {referralSetup.podLeaderDirectSlotLimit || 20}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 leading-relaxed">
                Your first 20 referred creators enter your Pod directly. Beyond 20, your Referral Value points keep growing without limit while new referrals are auto-assigned to open Pods.
              </p>
            </div>
          )}

          <div>
            <div className="text-xs font-semibold text-slate-300 mb-2">Referral Activity</div>
            {(referralSetup.history || []).length === 0 ? (
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs text-slate-500 text-center">
                No referrals recorded yet. Share your registered phone number with fellow creators!
              </div>
            ) : (
              <div className="space-y-2 max-h-44 overflow-y-auto">
                {referralSetup.history.map((r: any) => (
                  <div
                    key={r.id}
                    className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-200 truncate">
                        {r.referred_display_name}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {new Date(r.created_at).toLocaleDateString()} · {r.status}
                        {referralSetup.isPodLeader && r.status === 'SUCCESSFUL'
                          ? r.placed_in_referrer_pod
                            ? ' · Direct into Your Pod'
                            : ' · Auto-Assigned Pod'
                          : ''}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-semibold text-[11px] shrink-0 ${
                        r.status === 'SUCCESSFUL'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-amber-500/15 text-amber-400'
                      }`}
                    >
                      {r.status === 'SUCCESSFUL' ? `+${r.value_awarded} Value` : 'Pending Setup'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
