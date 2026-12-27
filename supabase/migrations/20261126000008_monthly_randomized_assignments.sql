-- ============================================================================
-- Monthly Randomized Daily Assignment System
-- Adds per-creator, per-monthly-cycle randomized subscriber schedules (exactly
-- 90 assignments/cycle) with derived video-watching days, while preserving the
-- existing assignments / verification / progress architecture.
-- ============================================================================

-- 1. Monthly schedule header: one row per creator per monthly cycle.
CREATE TABLE IF NOT EXISTS monthly_assignment_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cycle_month TEXT NOT NULL,                 -- 'YYYY-MM' (UTC calendar month, matches cycle_date)
  cycle_start DATE NOT NULL,                 -- first day of the month
  cycle_end DATE NOT NULL,                   -- last day of the month
  total_target INTEGER NOT NULL DEFAULT 90 CHECK (total_target = 90),
  fingerprint TEXT NOT NULL,                 -- canonical calendar fingerprint for cross-creator uniqueness
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- A creator gets exactly one schedule per cycle; never regenerated within a cycle.
  UNIQUE (user_id, cycle_month),
  -- No two creators share an identical complete monthly calendar within the same cycle.
  UNIQUE (cycle_month, fingerprint)
);

-- 2. Per-day targets within a schedule.
CREATE TABLE IF NOT EXISTS schedule_day_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL REFERENCES monthly_assignment_schedules(id) ON DELETE CASCADE,
  day_date DATE NOT NULL,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),  -- ISO: 1=Mon .. 7=Sun
  week_number INTEGER NOT NULL,             -- ordinal complete-week index within the cycle
  is_complete_week_day BOOLEAN NOT NULL DEFAULT TRUE,  -- FALSE for partial-week boundary days
  subscriber_target INTEGER NOT NULL CHECK (subscriber_target BETWEEN 0 AND 5),
  is_off_day BOOLEAN NOT NULL DEFAULT FALSE,
  is_video_day BOOLEAN NOT NULL DEFAULT FALSE,
  video_slot INTEGER CHECK (video_slot IN (1, 2)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (schedule_id, day_date),
  -- Integrity: off-day means target 0 and never a video day; active day means 1-5.
  CHECK ((is_off_day AND subscriber_target = 0 AND is_video_day = FALSE)
      OR (NOT is_off_day AND subscriber_target BETWEEN 1 AND 5)),
  -- A video slot only exists on a video day.
  CHECK ((is_video_day AND video_slot IN (1, 2)) OR (NOT is_video_day AND video_slot IS NULL))
);

-- 3. Relax the fixed video-review day constraint so video days can be derived
--    from the subscriber calendar (any of Mon..Sun). Existing rows (1 or 4) remain valid.
ALTER TABLE weekly_video_reviews DROP CONSTRAINT IF EXISTS weekly_video_reviews_scheduled_day_of_week_check;
ALTER TABLE weekly_video_reviews
  ADD CONSTRAINT weekly_video_reviews_scheduled_day_of_week_check
  CHECK (scheduled_day_of_week BETWEEN 1 AND 7);

-- 4. Indexes for schedule lookups.
CREATE INDEX IF NOT EXISTS idx_monthly_schedules_user_cycle
  ON monthly_assignment_schedules(user_id, cycle_month);
CREATE INDEX IF NOT EXISTS idx_schedule_day_targets_schedule
  ON schedule_day_targets(schedule_id, day_date);
CREATE INDEX IF NOT EXISTS idx_schedule_day_targets_schedule_week
  ON schedule_day_targets(schedule_id, week_number);

-- 5. Row Level Security on the new tables.
ALTER TABLE monthly_assignment_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE schedule_day_targets ENABLE ROW LEVEL SECURITY;

-- Creators can read their own schedule + day targets (dashboard display only).
DROP POLICY IF EXISTS monthly_schedule_select_policy ON monthly_assignment_schedules;
CREATE POLICY monthly_schedule_select_policy ON monthly_assignment_schedules
  FOR SELECT
  USING (user_id = app_uid());

DROP POLICY IF EXISTS schedule_day_targets_select_policy ON schedule_day_targets;
CREATE POLICY schedule_day_targets_select_policy ON schedule_day_targets
  FOR SELECT
  USING (
    schedule_id IN (
      SELECT id FROM monthly_assignment_schedules WHERE user_id = app_uid()
    )
  );

-- Founders / admins can read all schedules (Founders Portal monitoring).
DROP POLICY IF EXISTS monthly_schedule_founder_select_policy ON monthly_assignment_schedules;
CREATE POLICY monthly_schedule_founder_select_policy ON monthly_assignment_schedules
  FOR SELECT
  USING (app_is_founder() OR app_is_admin());

DROP POLICY IF EXISTS schedule_day_targets_founder_select_policy ON schedule_day_targets;
CREATE POLICY schedule_day_targets_founder_select_policy ON schedule_day_targets
  FOR SELECT
  USING (app_is_founder() OR app_is_admin());

-- No user-facing insert/update: schedule generation is server-side only.
