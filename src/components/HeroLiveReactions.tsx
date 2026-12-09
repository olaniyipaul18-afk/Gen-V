import React, { useEffect, useRef, useState } from 'react';
import {
  UserPlus,
  Eye,
  ThumbsUp,
  BadgeDollarSign,
  MessageCircle,
  Heart,
  Play,
} from 'lucide-react';

type ReactionKind =
  | 'subscriber'
  | 'view'
  | 'like'
  | 'monetized'
  | 'comment'
  | 'love'
  | 'share'
  | 'play'
  | 'record';

interface FloatingReaction {
  id: number;
  creatorIdx: number;
  kind: ReactionKind;
  xPct: number;
  startYPct: number;
  riseAboveImgPx: number;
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
  'share',
  'play',
  'record',
];

// Measured crown coordinates on the 1024x616 hero studio image so each icon
// starts tucked behind the creator's hair/hat and floats all the way up near
// the top tagline ("3 New YouTube Subscribers Every Day.") before vanishing.
const CREATOR_EMITTERS = [
  { x: 23.2, startY: 22.8 }, // 1. Basketball creator (crown ~18.0%)
  { x: 38.0, startY: 31.2 }, // 2. Nurse creator (crown ~26.5%)
  { x: 53.2, startY: 37.5 }, // 3. Ankara creator (crown ~32.8%)
  { x: 68.0, startY: 22.4 }, // 4. Chef creator (hat top ~17.4%)
  { x: 83.5, startY: 25.8 }, // 5. Business creator (crown ~20.9%)
];

// Overlay extends 408/616 above the 1024x616 image (total 1024x1024 mask space)
// so y = 0% of the image corresponds to 408 / 1024 = 39.84375% from overlay top,
// and 1% of image height corresponds to 616 / 1024 = 0.6015625% of overlay height.
const OVERLAY_HEIGHT_PCT = (1024 / 616) * 100; // 166.233766%
const IMG_TOP_IN_OVERLAY_PCT = (408 / 1024) * 100; // 39.84375%
const IMG_PCT_TO_OVERLAY_PCT = 616 / 1024; // 0.6015625

const REACTION_STYLES: Record<
  ReactionKind,
  { bg: string; ring: string; renderIcon: () => React.ReactNode }
> = {
  subscriber: {
    bg: 'bg-gradient-to-br from-rose-500 to-red-600 shadow-lg shadow-rose-600/35',
    ring: 'ring-1 ring-white/25',
    renderIcon: () => (
      <UserPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-[18px] md:h-[18px] text-white keep-white stroke-[2.3]" />
    ),
  },
  view: {
    bg: 'bg-gradient-to-br from-sky-400 to-blue-600 shadow-lg shadow-sky-500/35',
    ring: 'ring-1 ring-white/25',
    renderIcon: () => (
      <Eye className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-[18px] md:h-[18px] text-white keep-white stroke-[2.3]" />
    ),
  },
  like: {
    bg: 'bg-gradient-to-br from-blue-500 to-indigo-600 shadow-lg shadow-blue-500/35',
    ring: 'ring-1 ring-white/25',
    renderIcon: () => (
      <ThumbsUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-[18px] md:h-[18px] text-white keep-white stroke-[2.3]" />
    ),
  },
  monetized: {
    bg: 'bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg shadow-emerald-500/35',
    ring: 'ring-1 ring-amber-300/60',
    renderIcon: () => (
      <BadgeDollarSign className="w-4 h-4 sm:w-[18px] sm:h-[18px] md:w-5 md:h-5 text-amber-100 keep-white stroke-[2.3]" />
    ),
  },
  comment: {
    bg: 'bg-gradient-to-br from-amber-400 to-orange-500 shadow-lg shadow-amber-500/35',
    ring: 'ring-1 ring-white/25',
    renderIcon: () => (
      <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-[18px] md:h-[18px] text-white keep-white stroke-[2.3]" />
    ),
  },
  love: {
    bg: 'bg-gradient-to-br from-pink-500 to-rose-600 shadow-lg shadow-pink-500/35',
    ring: 'ring-1 ring-white/25',
    renderIcon: () => (
      <Heart className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-[18px] md:h-[18px] text-white keep-white fill-current stroke-[2]" />
    ),
  },
  share: {
    bg: 'bg-gradient-to-br from-violet-500 to-purple-600 shadow-lg shadow-violet-500/35',
    ring: 'ring-1 ring-white/25',
    renderIcon: () => (
      <svg
        viewBox="0 0 24 24"
        className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-[18px] md:h-[18px] text-white keep-white fill-current"
      >
        <path d="M14 5v4C7.5 9 4.5 12.2 3 18c2.4-3.2 5.6-4.7 11-4.7v4.2l7-6.3L14 5z" />
      </svg>
    ),
  },
  play: {
    bg: 'bg-gradient-to-br from-red-600 to-rose-600 shadow-lg shadow-red-600/40',
    ring: 'ring-1 ring-white/30',
    renderIcon: () => (
      <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-[17px] md:h-[17px] text-white keep-white fill-current stroke-[2] translate-x-[1px]" />
    ),
  },
  record: {
    bg: 'bg-zinc-900/95 shadow-lg shadow-red-600/30',
    ring: 'ring-2 ring-white/90',
    renderIcon: () => (
      <span className="block w-3 h-3 sm:w-3.5 sm:h-3.5 md:w-4 md:h-4 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.95)]" />
    ),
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
    const RISE_MS = 4800;
    const SPAWN_EVERY_MS = 1260;

    const spawnOne = () => {
      setItems((prev) => {
        const now = Date.now();
        const active = prev.filter((p) => now - p.createdAt < p.durationMs);

        // Keep at most 4 icons in flight across the entire hero so it never feels cluttered
        if (active.length >= 4) {
          return active;
        }

        if (deckRef.current.length === 0) {
          deckRef.current = shuffledIndices(CREATOR_EMITTERS.length, lastCreatorRef.current);
        }

        let creatorIdx = deckRef.current.shift()!;
        const busyCreators = new Set(
          active.filter((p) => now - p.createdAt < 2600).map((p) => p.creatorIdx)
        );
        if (busyCreators.has(creatorIdx)) {
          const alt = CREATOR_EMITTERS.findIndex((_, idx) => !busyCreators.has(idx));
          if (alt !== -1) creatorIdx = alt;
        }
        lastCreatorRef.current = creatorIdx;

        // Guarantee every simultaneously rising icon on screen is distinct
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
        const jitterX = (Math.random() - 0.5) * 2.4;
        const dir = Math.random() < 0.5 ? -1 : 1;
        const swayMag = 5 + Math.random() * 4.5;
        // Rises 136px-158px above the image top edge — right up to the "3 New YouTube Subscribers Every Day." tagline!
        const riseAboveImgPx = 136 + Math.round(Math.random() * 22);

        const nextItem: FloatingReaction = {
          id: nextIdRef.current++,
          creatorIdx,
          kind,
          xPct: emitter.x + jitterX,
          startYPct: emitter.startY,
          riseAboveImgPx,
          swayA: dir * swayMag,
          swayB: -dir * (swayMag * 0.9),
          durationMs: RISE_MS,
          createdAt: now,
        };

        return [...active, nextItem];
      });
    };

    const t1 = window.setTimeout(spawnOne, 150);
    const t2 = window.setTimeout(spawnOne, 750);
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
      className="absolute left-0 right-0 bottom-0 pointer-events-none select-none overflow-hidden"
      style={{
        height: `${OVERLAY_HEIGHT_PCT.toFixed(4)}%`,
        WebkitMaskImage: 'url(/images/hero-creators-icon-mask.webp?v=2)',
        maskImage: 'url(/images/hero-creators-icon-mask.webp?v=2)',
        WebkitMaskSize: '100% 100%',
        maskSize: '100% 100%',
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
      }}
    >
      {items.map((item) => {
        const cfg = REACTION_STYLES[item.kind];
        const startInOverlayPct = item.startYPct * IMG_PCT_TO_OVERLAY_PCT;

        return (
          <div
            key={item.id}
            className="absolute w-0"
            style={{
              left: `${item.xPct}%`,
              top: `max(12px, calc(${IMG_TOP_IN_OVERLAY_PCT.toFixed(4)}% - ${item.riseAboveImgPx}px))`,
              bottom: `${(100 - (IMG_TOP_IN_OVERLAY_PCT + startInOverlayPct)).toFixed(4)}%`,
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
