-- ============================================================================
-- GEN V — Production Supabase Migration 003:
-- GEN V Programme Progress Corrections
--
-- Corrects the subscriber model so that:
--   (A) GEN V-programme-acquired subscribers are tracked separately from
--   (B) total connected-YouTube-channel subscribers.
--
-- The 1,000-subscriber goal is a system-defined GEN V programme milestone,
-- NOT user-configurable. Existing YouTube subscriber counts must NOT be
-- credited towards GEN V progress.
-- ============================================================================

-- 1. GEN V programme progress column on creator_goals
--    genv_subscribers_acquired counts ONLY verified GEN V-attributed
--    acquisitions. It starts at 0 for every creator and is independent of
--    the YouTube channel subscriber count.
ALTER TABLE public.creator_goals ADD COLUMN IF NOT EXISTS genv_subscribers_acquired INTEGER NOT NULL DEFAULT 0;

-- 2. YouTube channel initial baseline columns
--    baseline_subscribers captures the subscriber count at the moment the
--    channel was connected (via OAuth or admin). It is never overwritten on
--    later refreshes. net growth since joining = subscribers_count - baseline_subscribers.
ALTER TABLE public.youtube_channels ADD COLUMN IF NOT EXISTS baseline_subscribers INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.youtube_channels ADD COLUMN IF NOT EXISTS baseline_at TIMESTAMPTZ;

-- 3. Enforce the fixed 1,000-subscriber GEN V programme milestone.
--    Migrate ALL existing accounts (including Korede's 2,000 goal) to 1,000.
--    This corrects previously user-configurable goals. No account is deleted.
UPDATE public.creator_goals SET target_subscribers = 1000 WHERE target_subscribers <> 1000;

-- 4. GEN V progress starts at 0 for every creator.
--    Existing / external / organic YouTube subscribers are NOT credited.
UPDATE public.creator_goals SET genv_subscribers_acquired = 0;

-- 5. Capture the initial YouTube subscriber baseline for already-connected
--    channels. Use the current stored count as the baseline so existing
--    channels have a starting point for "net growth since joining GEN V".
--    This runs only where no baseline was ever captured (baseline_subscribers = 0).
UPDATE public.youtube_channels
SET baseline_subscribers = subscribers_count,
    baseline_at = COALESCE(baseline_at, verified_at, created_at, NOW())
WHERE baseline_subscribers = 0;
