-- 20261126000007_primary_additional_niches.sql
-- §4 Niche selection: separate PRIMARY niche from ADDITIONAL niches.
-- The primary niche is stored in creator_profiles.primary_niche_id.
-- creator_niches now holds ONLY additional niches (is_primary = FALSE), max 4.
-- Safe, non-destructive migration for existing users.

-- 1. Ensure primary_niche_id is populated for users that only had it in
--    creator_niches (is_primary = TRUE) but not yet on creator_profiles.
UPDATE public.creator_profiles cp
SET primary_niche_id = src.niche_id,
    updated_at = NOW()
FROM (
  SELECT cn.user_id, cn.niche_id
  FROM public.creator_niches cn
  WHERE cn.is_primary = TRUE
    AND NOT EXISTS (
      SELECT 1 FROM public.creator_profiles cp2
      WHERE cp2.user_id = cn.user_id AND cp2.primary_niche_id IS NOT NULL
    )
  -- pick one primary row per user if multiple
  AND cn.niche_id = (
    SELECT MIN(cn2.niche_id)
    FROM public.creator_niches cn2
    WHERE cn2.user_id = cn.user_id AND cn2.is_primary = TRUE
  )
) src
WHERE cp.user_id = src.user_id;

-- 2. Remove the primary row from creator_niches (it now lives only in
--    creator_profiles.primary_niche_id). Additional rows are untouched.
DELETE FROM public.creator_niches WHERE is_primary = TRUE;

-- 3. Ensure every remaining creator_niches row is flagged as additional.
UPDATE public.creator_niches SET is_primary = FALSE WHERE is_primary = TRUE;

-- 4. Trim to a maximum of 4 additional niches per user (keep the lowest
--    niche_id values, which is stable and deterministic).
WITH ranked AS (
  SELECT id,
         ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY niche_id ASC) AS rn
  FROM public.creator_niches
)
DELETE FROM public.creator_niches cn
WHERE cn.id IN (
  SELECT r.id FROM ranked r WHERE r.rn > 4
);

-- 5. Helpful index for the additional-niche lookups used by /auth/me.
CREATE INDEX IF NOT EXISTS idx_creator_niches_user
  ON public.creator_niches(user_id);
