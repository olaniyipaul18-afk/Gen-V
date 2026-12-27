-- ============================================================================
-- GEN V — Rename rank tier "Seed" → "New"
-- Updates existing rows and the CHECK constraint on creator_profiles.
-- Safe, non-destructive data migration.
-- ============================================================================

-- 1. Update existing rows: any creator still at the "Seed" rank moves to "New"
UPDATE creator_profiles
SET current_rank = 'New',
    updated_at = NOW()
WHERE current_rank = 'Seed';

-- 2. Update the CHECK constraint to accept 'New' instead of 'Seed'
ALTER TABLE creator_profiles
DROP CONSTRAINT IF EXISTS creator_profiles_current_rank_check;

ALTER TABLE creator_profiles
ADD CONSTRAINT creator_profiles_current_rank_check
CHECK (current_rank IN ('New', 'Spark', 'Riser', 'Builder', 'Trailblazer', 'Icon'));

-- 3. Update the column DEFAULT
ALTER TABLE creator_profiles
ALTER COLUMN current_rank SET DEFAULT 'New';
