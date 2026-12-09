import React, { useEffect, useRef, useState } from 'react';
import {
  UserPlus,
  Eye,
  ThumbsUp,
  BadgeDollarSign,
  MessageCircle,
  Heart,
} from 'lucide-react';

type ReactionKind = 'subscriber' | 'view' | 'like' | 'monetized' | 'comment' | 'love';

interface FloatingReaction {
  id: number;
  creatorIdx: number;
  kind: ReactionKind;
  xPct: number;
  startYPct: number;
  endYPct: number;
  swayA: number;
  swayB: number;
  durationMs: number;
  createdAt: number;
}

const ALL_KINDS: ReactionKind[] = [
  'subscriber',
  'view',
  'like',
  'monetized',
  'comment',
  'love',
];

// Measured crown coordinates on the 1024x616 hero studio image so each icon
// starts tucked behind the creator's hair/hat and floats cleanly upward.
const CREATOR_EMITTERS = [
  { x: 23.2, startY: 22.8, endY: 3.2 },  // 1. Basketball creator (crown ~18.0%)
  { x: 38.0, startY: 31.2, endY: 13.0 }, // 2. Nurse creator (crown ~26.5%)
  { x: 53.2, startY: 37.5, endY: 16.5 }, // 3. Ankara creator (crown ~32.8%)
  { x: 68.0, startY: 22.4, endY: 3.0 },  // 4. Chef creator (hat top ~17.4%)
  { x: 83.5, startY: 25.8, endY: 5.2 },  // 5. Business creator (crown ~20.9%)
];

const REACTION_STYLES: Record<
  ReactionKind,
  { bg: string; ring: string; renderIcon: () => React.ReactNode }
> = {
  subscriber: {
    bg: 'bg-gradient-to-br from-rose-500 to-red-600 shadow-lg shadow-rose-600/35',
    ring: 'ring-1 ring-white/25',
    renderIcon: () => <UserPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-[18px] md:h-[18px] text-white keep-white stroke-[2.3]" />,
  },
  view: {
    bg: 'bg-gradient-to-br from-sky-400 to-blue-600 shadow-lg shadow-sky-500/35',
    ring: 'ring-1 ring-white/25',
    renderIcon: () => <Eye className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-[18px] md:h-[18px] text-white keep-white stroke-[2.3]" />,
  },
  like: {
    bg: 'bg-gradient-to-br from-blue-500 to-indigo-600 shadow-lg shadow-blue-500/35',
    ring: 'ring-1 ring-white/25',
    renderIcon: () => <ThumbsUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-[18px] md:h-[18px] text-white keep-white stroke-[2.3]" />,
  },
  monetized: {
    bg: 'bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg shadow-emerald-500/35',
    ring: 'ring-1 ring-amber-300/60',
    renderIcon: () => <BadgeDollarSign className="w-4 h-4 sm:w-[18px] sm:h-[18px] md:w-5 md:h-5 text-amber-100 keep-white stroke-[2.3]" />,
  },
  comment: {
    bg: 'bg-gradient-to-br from-amber-400 to-orange-500 shadow-lg shadow-amber-500/35',
    ring: 'ring-1 ring-white/25',
    renderIcon: () => <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-[18px] md:h-[18px] text-white keep-white stroke-[2.3]" />,
  },
  love: {
    bg: 'bg-gradient-to-br from-pink-500 to-rose-600 shadow-lg shadow-pink-500/35',
    ring: 'ring-1 ring-white/25',
    renderIcon: () => <Heart className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-[18px] md:h-[18px] text-white keep-white fill-current stroke-[2]" />,
  },
};

function shuffledIndices(count: number, avoidFirst?: number): number[] {
  const arr = Array.from({ length: count }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (avoidFirst !== undefined && arr[0] === avoidFirst && arr.length > 1) {
    [arr[0], arr[1]] = [arr[1], arr[0]];
  }
  return arr;
}

export function HeroLiveReactions() {
  const [items, setItems] = useState<FloatingReaction[]>([]);
  const nextIdRef = useRef(1);
  const deckRef = useRef<number[]>([]);
  const lastCreatorRef = useRef<number | undefined>(undefined);
  const lastKindByCreatorRef = useRef<Partial<Record<number, ReactionKind>>>({});

  useEffect(() => {
    const RISE_MS = 3600;
    const SPAWN_EVERY_MS = 1180;

    const spawnOne = () => {
      setItems((prev) => {
        const now = Date.now();
        const active = prev.filter((p) => now - p.createdAt < p.durationMs);

        // Cap simultaneous icons to at most 3-4 across all 5 creators so it stays airy & uncluttered
        if (active.length >= 4) {
          return active;
        }

        if (deckRef.current.length === 0) {
          deckRef.current = shuffledIndices(CREATOR_EMITTERS.length, lastCreatorRef.current);
        }

        // Pick a creator who doesn't currently have a freshly spawned icon still emerging
        let creatorIdx = deckRef.current.shift()!;
        const busyCreators = new Set(
          active.filter((p) => now - p.createdAt < 2200).map((p) => p.creatorIdx)
        );
        if (busyCreators.has(creatorIdx)) {
          const alt = CREATOR_EMITTERS.findIndex((_, idx) => !busyCreators.has(idx));
          if (alt !== -1) creatorIdx = alt;
        }
        lastCreatorRef.current = creatorIdx;

        // Guarantee distinct icons on screen simultaneously + vary per creator
        const activeKinds = new Set(active.map((p) => p.kind));
        const prevForCreator = lastKindByCreatorRef.current[creatorIdx];

        let pool = ALL_KINDS.filter((k) => !activeKinds.has(k) && k !== prevForCreator);
        if (pool.length === 0) {
          pool = ALL_KINDS.filter((k) => !activeKinds.has(k));
        }
        if (pool.length === 0) {
          pool = ALL_KINDS;
        }

        const kind = pool[Math.floor(Math.random() * pool.length)];
        lastKindByCreatorRef.current[creatorIdx] = kind;

        const emitter = CREATOR_EMITTERS[creatorIdx];
        const jitterX = (Math.random() - 0.5) * 2.2; // subtle ±1.1% horizontal variation
        const dir = Math.random() < 0.5 ? -1 : 1;
        const swayMag = 4 + Math.random() * 4;

        const nextItem: FloatingReaction = {
          id: nextIdRef.current++,
          creatorIdx,
          kind,
          xPct: emitter.x + jitterX,
          startYPct: emitter.startY,
          endYPct: emitter.endY,
          swayA: dir * swayMag,
          swayB: -dir * (swayMag * 0.9),
          durationMs: RISE_MS,
          createdAt: now,
        };

        return [...active, nextItem];
      });
    };

    // Gentle staggered initial reactions so the hero feels alive immediately without a burst
    const t1 = window.setTimeout(spawnOne, 180);
    const t2 = window.setTimeout(spawnOne, 720);
    const interval = window.setInterval(spawnOne, SPAWN_EVERY_MS);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearInterval(interval);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none select-none overflow-hidden"
      style={{
        WebkitMaskImage: 'url(/images/hero-creators-icon-mask.webp)',
        maskImage: 'url(/images/hero-creators-icon-mask.webp)',
        WebkitMaskSize: '100% 100%',
        maskSize: '100% 100%',
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
      }}
    >
      {items.map((item) => {
        const cfg = REACTION_STYLES[item.kind];
        const trackHeightPct = item.startYPct - item.endYPct;

        return (
          <div
            key={item.id}
            className="absolute w-0"
            style={{
              left: `${item.xPct}%`,
              top: `${item.endYPct}%`,
              height: `${trackHeightPct}%`,
            }}
          >
            <div
              className="hero-stream-carrier relative w-0 h-full"
              style={
                {
                  '--sway-a': `${item.swayA.toFixed(1)}px`,
                  '--sway-b': `${item.swayB.toFixed(1)}px`,
                  '--rise-ms': `${item.durationMs}ms`,
                } as React.CSSProperties
              }
            >
              <div
                className={`hero-stream-badge absolute bottom-0 left-0 w-7 h-7 sm:w-8 sm:h-8 md:w-9 md:h-9 rounded-full flex items-center justify-center ${cfg.bg} ${cfg.ring}`}
                style={{ '--rise-ms': `${item.durationMs}ms` } as React.CSSProperties}
              >
                {cfg.renderIcon()}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
