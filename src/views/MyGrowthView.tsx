import React, { useEffect, useState } from 'react';
import {
  Award,
  Flame,
  TrendingUp,
  Trophy,
  CheckCircle2,
  Lock,
  Scale,
} from 'lucide-react';
import { DemoBadge, RankBadge } from '../components/BrandLogo';
import { apiFetch } from '../lib/api';

export function MyGrowthView({ currentUserId }: { currentUserId: string }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [leaderboardTab, setLeaderboardTab] = useState<'pod' | 'community'>('pod');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch('/growth');
        if (active) setData(res);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="p-12 rounded-2xl border border-slate-800 bg-[#11131C] text-center text-sm text-slate-400 studio-surface">
        Loading your 0 → 1,000 growth telemetry…
      </div>
    );
  }

  if (!data?.meta) {
    return (
      <div className="p-10 rounded-2xl border border-slate-800 bg-[#11131C] text-center text-sm text-slate-400 studio-surface">
        No analytics imported yet.
      </div>
    );
  }

  const meta = data.meta;
  const subs = Number(meta.subscribers_count || 0);
  const snapshots: any[] = data.snapshots || [];
  const achievedThresholds = new Set((data.achievedMilestones || []).map((m: any) => Number(m.threshold)));

  // Build SVG polyline from historical snapshots
  const chartPoints = snapshots.length > 0 ? snapshots : [{ snapshot_date: 'Today', subscribers: subs }];
  const maxVal = Math.max(250, ...chartPoints.map((s) => Number(s.subscribers || 0))) * 1.08;
  const minVal = Math.max(0, Math.min(...chartPoints.map((s) => Number(s.subscribers || 0))) * 0.85);
  const svgW = 640;
  const svgH = 190;

  const coords = chartPoints.map((pt, idx) => {
    const x = chartPoints.length === 1 ? svgW / 2 : (idx / (chartPoints.length - 1)) * (svgW - 40) + 20;
    const norm = (Number(pt.subscribers) - minVal) / Math.max(1, maxVal - minVal);
    const y = svgH - 25 - norm * (svgH - 45);
    return { x, y, subs: pt.subscribers, date: pt.snapshot_date };
  });

  const polylineStr = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const areaStr =
    coords.length > 1
      ? `${coords[0].x},${svgH - 20} ${polylineStr} ${coords[coords.length - 1].x},${svgH - 20}`
      : '';

  const allBadgesCatalog = [
    { slug: 'streak_7', name: '7-Day Consistency Flame', desc: '7 consecutive days completing all 3 peer actions.' },
    { slug: 'streak_30', name: '30-Day Iron Builder', desc: 'Unbroken 30-day peer discovery & growth habit.' },
    { slug: 'first_upload_on_time', name: 'Consistent Publisher', desc: 'Published monthly video commitment on schedule.' },
    { slug: 'zero_warnings_90d', name: 'Zero Warnings Quarter', desc: '3 months with spotless community accountability.' },
    { slug: 'academy_grad', name: 'Academy Masterclass Finisher', desc: 'Completed 100% of a GEN V Training Programme.' },
    { slug: 'collab_pioneer', name: 'Collaborative Builder', desc: 'Connected on a creator collaboration or mentorship.' },
  ];
  const earnedSlugs = new Set((data.achievements || []).map((a: any) => a.badge_slug));

  const activeLeaderboard =
    leaderboardTab === 'pod' ? data.podLeaderboard || [] : data.communityLeaderboard || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
          My Growth Roadmap (0 → 1,000)
        </h1>
        <p className="text-xs sm:text-sm text-slate-400 mt-1">
          Track subscriber velocity, rank milestones (Spark → Icon), consistency leaderboards, and your Reciprocity Ledger.
        </p>
      </div>

      {/* Milestone Rank Ladder (MVP.pdf §12: 100 Spark · 250 Riser · 500 Builder · 750 Trailblazer · 1,000 Icon) */}
      <div className="rounded-2xl border border-slate-800 bg-[#11131C] p-6 studio-surface">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-400" /> GEN V Milestone Ranks
          </h2>
          <span className="text-xs text-slate-400">
            Current Subscribers: <strong className="text-white">{subs.toLocaleString()}</strong>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { threshold: 100, rank: 'Spark', desc: 'First 100 Momentum' },
            { threshold: 250, rank: 'Riser', desc: 'Quarter-Way Builder' },
            { threshold: 500, rank: 'Builder', desc: 'Halfway Authority' },
            { threshold: 750, rank: 'Trailblazer', desc: 'Final Sprint Leader' },
            { threshold: 1000, rank: 'Icon', desc: 'YPP Monetization Ready' },
          ].map((m) => {
            const unlocked = achievedThresholds.has(m.threshold) || subs >= m.threshold;
            const pct = Math.min(100, Math.round((subs / m.threshold) * 100));
            return (
              <div
                key={m.threshold}
                className={`p-4 rounded-xl border transition ${
                  unlocked
                    ? 'border-emerald-500/40 bg-emerald-500/10'
                    : 'border-slate-800 bg-slate-950/70 studio-surface-muted'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <RankBadge rank={m.rank} />
                  {unlocked ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-slate-500" />
                  )}
                </div>
                <div className="text-lg font-black">{m.threshold.toLocaleString()}</div>
                <div className="text-[11px] text-slate-400">{m.desc}</div>
                <div className="w-full h-1.5 rounded-full bg-slate-900 mt-2.5 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${unlocked ? 'bg-emerald-400' : 'bg-rose-500'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Growth Curve + Achievements */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#11131C] p-6 studio-surface">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-bold text-base flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" /> 36-Day Subscriber Growth Curve
              </h3>
              <p className="text-xs text-slate-400">
                Historical snapshots synced from verified peer actions & channel updates
              </p>
            </div>
            <span className="text-xs font-mono text-emerald-400 font-bold">
              {subs} / 1,000
            </span>
          </div>

          <div className="w-full overflow-x-auto">
            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-48">
              <defs>
                <linearGradient id="genvArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              {areaStr && <polygon points={areaStr} fill="url(#genvArea)" />}
              <polyline
                fill="none"
                stroke="#10B981"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={polylineStr}
              />
              {coords.map((pt, i) => (
                <g key={i}>
                  <circle cx={pt.x} cy={pt.y} r="4" fill="#10B981" />
                  {(i === 0 || i === coords.length - 1 || i % 3 === 0) && (
                    <text
                      x={pt.x}
                      y={pt.y - 9}
                      textAnchor="middle"
                      fill="#94A3B8"
                      fontSize="10"
                      fontWeight="bold"
                    >
                      {pt.subs}
                    </text>
                  )}
                </g>
              ))}
            </svg>
          </div>
        </div>

        {/* Achievements Showcase */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#11131C] p-6 studio-surface">
          <h3 className="font-bold text-base flex items-center gap-2 mb-3">
            <Award className="w-4 h-4 text-rose-400" /> Creator Achievements ({earnedSlugs.size}/{allBadgesCatalog.length})
          </h3>
          <div className="space-y-2.5">
            {allBadgesCatalog.map((b) => {
              const earned = earnedSlugs.has(b.slug);
              return (
                <div
                  key={b.slug}
                  className={`p-3 rounded-xl border flex items-start gap-3 ${
                    earned
                      ? 'border-amber-500/35 bg-amber-500/10'
                      : 'border-slate-800 bg-slate-950/60 opacity-60 studio-surface-muted'
                  }`}
                >
                  <Award className={`w-4 h-4 mt-0.5 shrink-0 ${earned ? 'text-amber-400' : 'text-slate-500'}`} />
                  <div>
                    <div className="text-xs font-bold">{b.name}</div>
                    <div className="text-[11px] text-slate-400">{b.desc}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Consistency Leaderboards + Full Reciprocity Ledger */}
      <div className="grid lg:grid-cols-12 gap-5">
        {/* Consistency Leaderboard (MVP.pdf §12: Ranked by consistency, NOT raw subs!) */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#11131C] p-6 studio-surface">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="font-bold text-base">Consistency Leaderboard</h3>
              <p className="text-xs text-slate-400">
                Ranked by streak, task completion %, and upload discipline — empowering small channels.
              </p>
            </div>
            <div className="inline-flex p-1 rounded-xl bg-slate-950 border border-slate-800 text-xs font-bold studio-surface-muted">
              <button
                onClick={() => setLeaderboardTab('pod')}
                className={`px-3 py-1.5 rounded-lg ${
                  leaderboardTab === 'pod' ? 'bg-rose-600 text-white keep-white' : 'text-slate-400'
                }`}
              >
                My Pod
              </button>
              <button
                onClick={() => setLeaderboardTab('community')}
                className={`px-3 py-1.5 rounded-lg ${
                  leaderboardTab === 'community' ? 'bg-rose-600 text-white keep-white' : 'text-slate-400'
                }`}
              >
                Full Tribe
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-slate-800">
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2 pr-2">Creator</th>
                  <th className="py-2 pr-2">Rank</th>
                  <th className="py-2 pr-2">Streak</th>
                  <th className="py-2 pr-2">Subs</th>
                  <th className="py-2 text-right">Consistency Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {activeLeaderboard.map((row: any, idx: number) => {
                  const isMe = row.user_id === currentUserId;
                  return (
                    <tr key={row.user_id} className={isMe ? 'bg-rose-500/10' : ''}>
                      <td className="py-2.5 pr-2 font-black text-slate-300">
                        {leaderboardTab === 'pod' ? row.pod_rank_pos || idx + 1 : row.community_rank_pos || idx + 1}
                      </td>
                      <td className="py-2.5 pr-2">
                        <div className="font-bold flex items-center gap-1.5">
                          <span>{row.display_name}</span>
                          {isMe && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-rose-600 text-white keep-white">
                              YOU
                            </span>
                          )}
                          {row.is_demo && <DemoBadge />}
                        </div>
                        <div className="text-[11px] text-slate-400">{row.niche_name}</div>
                      </td>
                      <td className="py-2.5 pr-2">
                        <RankBadge rank={row.current_rank} />
                      </td>
                      <td className="py-2.5 pr-2 font-semibold text-amber-400">
                        <span className="inline-flex items-center gap-1">
                          <Flame className="w-3.5 h-3.5" /> {row.current_streak}d
                        </span>
                      </td>
                      <td className="py-2.5 pr-2 text-slate-300">
                        {Number(row.subscribers_count || 0).toLocaleString()}
                      </td>
                      <td className="py-2.5 text-right font-mono font-bold text-emerald-400">
                        {row.consistency_score} pts
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Full Reciprocity Ledger */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#11131C] p-6 studio-surface">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-base flex items-center gap-2">
              <Scale className="w-4 h-4 text-emerald-400" /> Reciprocity Credit Statement
            </h3>
            <span className="text-xs font-mono font-bold text-emerald-400">
              Balance: {meta.reciprocity_balance > 0 ? `+${meta.reciprocity_balance}` : meta.reciprocity_balance}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 mb-3">
            +1 credit per verified outbound subscription · -1 credit per inbound peer assignment.
          </p>
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {(data.ledger || []).map((l: any) => (
              <div
                key={l.id}
                className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2 text-xs studio-surface-muted"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-200 truncate">{l.description}</div>
                  <div className="text-[10px] text-slate-500">
                    {new Date(l.created_at).toLocaleString()} · Balance after: {l.balance_after}
                  </div>
                </div>
                <span
                  className={`font-mono font-black shrink-0 px-2 py-0.5 rounded ${
                    l.delta > 0 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'
                  }`}
                >
                  {l.delta > 0 ? `+${l.delta}` : l.delta}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
