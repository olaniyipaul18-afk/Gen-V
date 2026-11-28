import React from 'react';
import { Award, CheckCircle2, AlertTriangle, PauseCircle, ShieldAlert, Sparkles } from 'lucide-react';

export function BrandLogo({ size = 'md', showTagline = false }: { size?: 'sm' | 'md' | 'lg'; showTagline?: boolean }) {
  const boxSize = size === 'lg' ? 'w-11 h-11 rounded-xl' : size === 'sm' ? 'w-8 h-8 rounded-lg' : 'w-9 h-9 rounded-xl';
  const textSize = size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-base' : 'text-xl';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${boxSize} bg-gradient-to-br from-rose-600 via-red-600 to-amber-500 flex items-center justify-center shadow-lg shadow-rose-600/25 relative overflow-hidden shrink-0`}
      >
        <svg viewBox="0 0 40 40" className="w-6 h-6" fill="none">
          <path d="M9 10L20 31L31 10H24.8L20 20.2L15.2 10H9Z" fill="#FFFFFF" />
          <circle cx="31" cy="29" r="3.5" fill="#34D399" />
        </svg>
      </div>
      <div className="leading-tight">
        <div className={`font-black tracking-tight ${textSize} flex items-center gap-1`}>
          <span>GEN</span>
          <span className="text-rose-500">V</span>
        </div>
        {showTagline && (
          <div className="text-[11px] font-medium text-slate-400 tracking-wide uppercase">
            Generation Value
          </div>
        )}
      </div>
    </div>
  );
}

export function RankBadge({ rank, size = 'sm' }: { rank?: string; size?: 'sm' | 'md' }) {
  const r = rank || 'Seed';
  const colorMap: Record<string, string> = {
    Seed: 'bg-slate-800/80 text-slate-300 border-slate-700',
    Spark: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    Riser: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',
    Builder: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    Trailblazer: 'bg-violet-500/15 text-violet-400 border-violet-500/30',
    Icon: 'bg-rose-500/20 text-rose-400 border-rose-500/40',
  };
  const cls = colorMap[r] || colorMap.Seed;
  const pad = size === 'md' ? 'px-3 py-1 text-xs' : 'px-2 py-0.5 text-[11px]';

  return (
    <span className={`inline-flex items-center gap-1 font-semibold rounded-full border ${cls} ${pad}`}>
      {r === 'Icon' ? <Sparkles className="w-3 h-3" /> : <Award className="w-3 h-3" />}
      {r}
    </span>
  );
}

export function StatusPill({ status }: { status?: string }) {
  const s = status || 'ACTIVE';
  if (s === 'ACTIVE') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
        <CheckCircle2 className="w-3 h-3" /> ACTIVE
      </span>
    );
  }
  if (s === 'WARNING') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40">
        <AlertTriangle className="w-3 h-3" /> WARNING (24h)
      </span>
    );
  }
  if (s === 'PAUSED') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/20 text-rose-400 border border-rose-500/40">
        <PauseCircle className="w-3 h-3" /> PAUSED (48h)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-red-600/25 text-red-300 border border-red-500/50">
      <ShieldAlert className="w-3 h-3" /> {s}
    </span>
  );
}

export function DemoBadge() {
  return (
    <span
      title="Seeded Demo Account (MVP §23)"
      className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase bg-indigo-500/20 text-indigo-300 border border-indigo-500/30"
    >
      DEMO
    </span>
  );
}
