import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Flame, Lock, TrendingUp, Trophy } from 'lucide-react';
import { DemoBadge, RankBadge } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';

export function MyGrowthView({ userId }: { userId: string }) {
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [boardTab, setBoardTab] = useState<'pod' | 'community'>('pod');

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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="p-5 sm:p-6 rounded-2xl border border-slate-800 bg-[#11131C] flex flex-col sm:flex-row sm:items-center justify-between gap-4 studio-surface">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">My Growth</h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Started at <strong>{meta.baseline_subscribers || 0}</strong> subscribers · Current:{' '}
            <strong className="text-emerald-400">{(meta.subscribers_count || 0).toLocaleString()}</strong> · Goal:{' '}
            <strong>1,000</strong>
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
              achievedSet.has(tier.threshold) || (meta.subscribers_count || 0) >= tier.threshold;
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
              <TrendingUp className="w-4 h-4 text-rose-400" /> Subscriber Progress
            </h2>
            <span className="text-xs text-slate-400">
              {meta.watch_hours || 0} watch hrs · {meta.videos_count || 0} videos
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
                stroke="#F43F5E"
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
            {(data.achievements || []).length === 0 ? (
              <div className="text-xs text-slate-500">
                Complete daily actions and publish videos to unlock achievements.
              </div>
            ) : (
              data.achievements.map((b: any) => (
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

      {/* Consistency Leaderboard & Reciprocity Ledger */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <h2 className="text-sm font-semibold inline-flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-emerald-400" /> Consistency Ranking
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

          <div className="space-y-2 max-h-72 overflow-y-auto">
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
                      <div className="font-medium text-slate-100 flex items-center gap-1.5">
                        <span className="truncate">{row.display_name}</span>
                        {row.is_demo && <DemoBadge />}
                      </div>
                      <div className="text-[11px] text-slate-400">{row.niche_name || 'Creator'}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="inline-flex items-center gap-1 text-amber-400 font-medium">
                      <Flame className="w-3.5 h-3.5" /> {row.current_streak}d
                    </span>
                    <RankBadge rank={row.current_rank} />
                    <span className="font-semibold text-emerald-400">{row.consistency_score} pts</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 p-5 rounded-2xl border border-slate-800 bg-[#11131C] studio-surface">
          <h2 className="text-sm font-semibold mb-3">Reciprocity Credit History</h2>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {(data.ledger || []).map((item: any) => (
              <div
                key={item.id}
                className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80 flex items-center justify-between gap-2 text-xs studio-surface-muted"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-200 truncate">{item.description}</div>
                  <div className="text-[10px] text-slate-500">
                    {new Date(item.created_at).toLocaleDateString()} · Balance: {item.balance_after}
                  </div>
                </div>
                <span
                  className={`font-semibold px-2 py-0.5 rounded shrink-0 ${
                    item.delta > 0
                      ? 'bg-emerald-500/12 text-emerald-400'
                      : 'bg-rose-500/12 text-rose-400'
                  }`}
                >
                  {item.delta > 0 ? `+${item.delta}` : item.delta}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
