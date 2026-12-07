import React from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
}

export function BrandLogo({ size = 'md', showTagline = false }: BrandLogoProps) {
  const box =
    size === 'sm' ? 'w-8 h-8 rounded-lg' : size === 'lg' ? 'w-12 h-12 rounded-2xl' : 'w-9 h-9 rounded-xl';
  const text =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        className={`${box} bg-[#12151F] border border-rose-500/50 flex items-center justify-center shadow-sm shrink-0 relative overflow-visible`}
      >
        <svg viewBox="0 0 40 40" className="w-[74%] h-[74%]" fill="none" aria-hidden="true">
          {/* Refined curved-flow 'V' mark with high-contrast pure white strokes against deep obsidian */}
          <path
            d="M7.5 10.5C11.1 10.5 13.1 12.1 14.8 15.6L20 26.8L25.2 15.6C26.9 12.1 28.9 10.5 32.5 10.5H33.6L22.4 31.2C21.4 33.1 18.6 33.1 17.6 31.2L6.4 10.5H7.5Z"
            fill="#FFFFFF"
          />
          {/* High-visibility contrasting emerald dot with dark separator halo */}
          <circle
            cx="32"
            cy="9.5"
            r="4.3"
            fill="#10B981"
            stroke="#12151F"
            strokeWidth="2"
          />
          <circle cx="30.8" cy="8.4" r="1.1" fill="#A7F3D0" />
        </svg>
      </div>
      <div className="leading-tight">
        <div className={`font-semibold tracking-tight ${text} flex items-center gap-0.5`}>
          <span>GEN</span>
          <span className="text-rose-500">V</span>
        </div>
        {showTagline && (
          <div className="text-[10px] font-medium tracking-wide text-slate-400">
            YouTube Creator OS
          </div>
        )}
      </div>
    </div>
  );
}

export function DemoBadge({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium tracking-wide uppercase bg-amber-500/12 text-amber-400 border border-amber-500/25 ${className}`}
    >
      Demo
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    ACTIVE: 'bg-emerald-500/12 text-emerald-400 border-emerald-500/25',
    WARNING: 'bg-amber-500/12 text-amber-400 border-amber-500/25',
    PAUSED: 'bg-rose-500/12 text-rose-400 border-rose-500/25',
    SUSPENDED: 'bg-purple-500/12 text-purple-400 border-purple-500/25',
    EVICTED: 'bg-slate-600/20 text-slate-400 border-slate-600/30',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${
        map[status] || map.ACTIVE
      }`}
    >
      {status}
    </span>
  );
}

export function RankBadge({ rank, size = 'sm' }: { rank: string; size?: 'sm' | 'md' }) {
  const colors: Record<string, string> = {
    Seed: 'bg-slate-500/12 text-slate-300 border-slate-500/25',
    Spark: 'bg-sky-500/12 text-sky-400 border-sky-500/25',
    Riser: 'bg-emerald-500/12 text-emerald-400 border-emerald-500/25',
    Builder: 'bg-violet-500/12 text-violet-400 border-violet-500/25',
    Trailblazer: 'bg-amber-500/12 text-amber-400 border-amber-500/25',
    Icon: 'bg-rose-500/15 text-rose-400 border-rose-500/35',
  };
  const padding = size === 'md' ? 'px-2.5 py-0.5 text-xs' : 'px-2 py-0.5 text-[11px]';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-medium border ${padding} ${
        colors[rank] || colors.Seed
      }`}
    >
      {rank}
    </span>
  );
}
