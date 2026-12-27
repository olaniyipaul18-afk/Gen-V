-- 20261126000006_in_progress_account_status.sql
-- Add IN_PROGRESS as a distinct account registration status.
-- Users who started registration (info captured) but did NOT complete
-- payment verification / account creation / sign-in setup are IN PROGRESS.
-- They must NOT be treated as Primary Accounts, active subscribers,
-- registered creators, pod members, or pairing participants.

-- 1. Extend membership_status CHECK to allow IN_PROGRESS
ALTER TABLE public.creator_profiles DROP CONSTRAINT IF EXISTS creator_profiles_membership_status_check;
ALTER TABLE public.creator_profiles ADD CONSTRAINT creator_profiles_membership_status_check
  CHECK (membership_status IN ('PENDING', 'PENDING_VERIFICATION', 'REJECTED', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'WAIVED', 'IN_PROGRESS'));

-- 2. Index to support the Founder dashboard IN PROGRESS filter / count
CREATE INDEX IF NOT EXISTS idx_creator_profiles_membership_status
  ON public.creator_profiles(membership_status);
