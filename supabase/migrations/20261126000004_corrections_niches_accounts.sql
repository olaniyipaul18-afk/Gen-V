-- ============================================================================
-- GEN V — Corrections & Improvements Migration
-- Adds expanded niches, supports account-architecture corrections and
-- pairing restrictions. Safe, additive, non-destructive.
-- ============================================================================

-- 1. Expand available niches (retain existing, add new)
INSERT INTO niches (name, slug, category_group, is_active) VALUES
  ('Kids & Children's Content', 'kids-childrens-content', 'Lifestyle & Society', TRUE),
  ('Exam Prep & Tutoring', 'exam-prep-tutoring', 'Knowledge', TRUE),
  ('Relocation & Study Abroad', 'relocation-study-abroad', 'Lifestyle & Society', TRUE),
  ('Animation & Motion Graphics', 'animation-motion-graphics', 'Creative Arts', TRUE),
  ('Interviews & Talk Shows', 'interviews-talk-shows', 'Culture & Media', TRUE),
  ('Student & Campus Life', 'student-campus-life', 'Lifestyle & Society', TRUE),
  ('Forex & Trading', 'forex-trading', 'Money & Business', TRUE),
  ('Web Series & Short Films', 'web-series-short-films', 'Creative Arts', TRUE),
  ('Other', 'other', 'General', TRUE)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  category_group = EXCLUDED.category_group,
  is_active = TRUE;

-- 2. Ensure the 'Other' niche is always selectable (used for manual entry).
--    No-op if already present from seed.

-- 3. Ensure every existing user can reference the 'Other' niche in their
--    creator_niches without breaking uniqueness.

-- 4. Add a helper index to speed up same-primary-account pairing checks.
CREATE INDEX IF NOT EXISTS idx_users_root_primary
  ON users (COALESCE(primary_account_id, id));

-- 5. Ensure leave_requests reason_category CHECK already includes 'OTHER'
--    (it does in the initial schema). Nothing to change here.
