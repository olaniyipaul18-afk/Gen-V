-- ============================================================================
-- GEN V — Production PostgreSQL Schema
-- ============================================================================

-- 1. Core Identity & Roles
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  google_id TEXT UNIQUE,
  supabase_auth_id UUID UNIQUE,
  primary_account_id UUID REFERENCES users(id) ON DELETE SET NULL,
  account_sequence INTEGER NOT NULL DEFAULT 1,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  verification_token TEXT,
  reset_token TEXT,
  reset_token_expires TIMESTAMPTZ,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS google_identities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT TRUE,
  full_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  scopes_granted TEXT NOT NULL DEFAULT 'openid email profile',
  last_authenticated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS roles (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  permission_tier TEXT NOT NULL DEFAULT 'creator' CHECK (permission_tier IN ('creator', 'pod_leader', 'admin_moderator', 'community_admin', 'founder')),
  is_system_role BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, role_id)
);

-- 2. Profiles (with encrypted WhatsApp + optional Alternative phone & NDPA compliance)
CREATE TABLE IF NOT EXISTS profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  country TEXT NOT NULL DEFAULT 'Nigeria',
  city TEXT NOT NULL DEFAULT 'Lagos',
  timezone TEXT NOT NULL DEFAULT 'Africa/Lagos',
  bio TEXT DEFAULT '',
  phone_encrypted TEXT,
  phone_hash TEXT,
  alt_phone_encrypted TEXT,
  referred_by_phone TEXT,
  date_of_birth DATE,
  adult_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  ndpa_consent BOOLEAN NOT NULL DEFAULT FALSE,
  ndpa_consent_at TIMESTAMPTZ,
  terms_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  terms_accepted_at TIMESTAMPTZ,
  onboarding_step INTEGER NOT NULL DEFAULT 1,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Tracks, Niches & Sub-Niches
CREATE TABLE IF NOT EXISTS tracks (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  min_uploads_per_month INTEGER NOT NULL DEFAULT 4,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS niches (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  category_group TEXT NOT NULL DEFAULT 'General',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sub_niches (
  id SERIAL PRIMARY KEY,
  niche_id INTEGER NOT NULL REFERENCES niches(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (niche_id, slug)
);

-- 4. Creator Profiles, Niches, Skills, Goals & YouTube Channels
CREATE TABLE IF NOT EXISTS creator_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  track_id INTEGER REFERENCES tracks(id) ON DELETE SET NULL,
  primary_niche_id INTEGER REFERENCES niches(id) ON DELETE SET NULL,
  posting_frequency_monthly INTEGER NOT NULL DEFAULT 4 CHECK (posting_frequency_monthly >= 1),
  member_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (member_status IN ('ACTIVE', 'WARNING', 'PAUSED', 'SUSPENDED', 'EVICTED')),
  warning_started_at TIMESTAMPTZ,
  paused_at TIMESTAMPTZ,
  pause_reason TEXT,
  warnings_90d_count INTEGER NOT NULL DEFAULT 0,
  current_streak INTEGER NOT NULL DEFAULT 0,
  longest_streak INTEGER NOT NULL DEFAULT 0,
  reciprocity_balance INTEGER NOT NULL DEFAULT 0,
  referral_value_earned INTEGER NOT NULL DEFAULT 0,
  current_rank TEXT NOT NULL DEFAULT 'Seed' CHECK (current_rank IN ('Seed', 'Spark', 'Riser', 'Builder', 'Trailblazer', 'Icon')),
  membership_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION' CHECK (membership_status IN ('PENDING', 'PENDING_VERIFICATION', 'REJECTED', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'WAIVED')),
  subscription_plan TEXT NOT NULL DEFAULT 'MONTHLY',
  subscription_expires_at TIMESTAMPTZ,
  membership_approved_at TIMESTAMPTZ,
  target_completion_date DATE DEFAULT (CURRENT_DATE + INTERVAL '360 days'),
  open_to_collab BOOLEAN NOT NULL DEFAULT TRUE,
  open_to_mentor BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS creator_niches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  niche_id INTEGER NOT NULL REFERENCES niches(id) ON DELETE CASCADE,
  sub_niche_id INTEGER REFERENCES sub_niches(id) ON DELETE SET NULL,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (user_id, niche_id)
);

CREATE TABLE IF NOT EXISTS creator_skills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_name TEXT NOT NULL,
  proficiency TEXT NOT NULL DEFAULT 'Intermediate',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS creator_goals (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  baseline_subscribers INTEGER NOT NULL DEFAULT 0,
  target_subscribers INTEGER NOT NULL DEFAULT 1000,
  baseline_watch_hours INTEGER NOT NULL DEFAULT 0,
  target_watch_hours INTEGER NOT NULL DEFAULT 4000,
  baseline_shorts_views INTEGER NOT NULL DEFAULT 0,
  baseline_videos_count INTEGER NOT NULL DEFAULT 0,
  monthly_upload_goal INTEGER NOT NULL DEFAULT 4,
  target_date DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '360 days'),
  personal_why TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS youtube_channels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  channel_id TEXT,
  channel_url TEXT NOT NULL,
  channel_name TEXT NOT NULL,
  channel_handle TEXT,
  description TEXT DEFAULT '',
  category TEXT DEFAULT 'Entertainment',
  thumbnail_url TEXT,
  verification_mode TEXT NOT NULL DEFAULT 'OAUTH_API' CHECK (verification_mode IN ('OAUTH_API', 'PUBLIC_API', 'MANUAL_ADMIN')),
  verification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED')),
  google_oauth_verified BOOLEAN NOT NULL DEFAULT FALSE,
  oauth_token_encrypted TEXT,
  verified_at TIMESTAMPTZ,
  subscribers_count INTEGER NOT NULL DEFAULT 0,
  watch_hours INTEGER NOT NULL DEFAULT 0,
  shorts_views INTEGER NOT NULL DEFAULT 0,
  videos_count INTEGER NOT NULL DEFAULT 0,
  last_synced_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Pods (with Quarterly Policy Audit Scheduling), Pod Members & Weekly Commitments
CREATE TABLE IF NOT EXISTS pods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pod_number INTEGER NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  capacity INTEGER NOT NULL DEFAULT 40,
  leader_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  supervising_admin_id UUID REFERENCES users(id) ON DELETE SET NULL,
  whatsapp_link TEXT DEFAULT '',
  focus_niches JSONB NOT NULL DEFAULT '[]'::jsonb,
  cohort_cycle TEXT NOT NULL DEFAULT 'Cohort 1 — 360-Day Cycle',
  last_policy_audit_at TIMESTAMPTZ,
  next_policy_audit_due_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '90 days'),
  last_policy_audit_notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pod_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pod_id UUID NOT NULL REFERENCES pods(id) ON DELETE CASCADE,
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  role_in_pod TEXT NOT NULL DEFAULT 'MEMBER' CHECK (role_in_pod IN ('MEMBER', 'POD_LEADER')),
  flagged_inactive BOOLEAN NOT NULL DEFAULT FALSE,
  flag_note TEXT,
  flagged_at TIMESTAMPTZ,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS commitments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start DATE NOT NULL,
  daily_actions_target INTEGER NOT NULL DEFAULT 21,
  daily_actions_completed INTEGER NOT NULL DEFAULT 0,
  videos_target INTEGER NOT NULL DEFAULT 1,
  videos_published INTEGER NOT NULL DEFAULT 0,
  completion_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ON_TRACK' CHECK (status IN ('ON_TRACK', 'AT_RISK', 'COMPLETED', 'MISSED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, week_start)
);

-- 6. Daily Action Engine, Central Verification & Reciprocity Ledger
CREATE TABLE IF NOT EXISTS assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_date DATE NOT NULL DEFAULT CURRENT_DATE,
  slot_number INTEGER NOT NULL DEFAULT 1 CHECK (slot_number BETWEEN 1 AND 10),
  subscriber_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_channel_id UUID REFERENCES youtube_channels(id) ON DELETE SET NULL,
  match_reason TEXT NOT NULL DEFAULT 'NICHE_ADJACENT' CHECK (match_reason IN ('NICHE_ADJACENT', 'POD_CROSS_POLLINATION', 'FAIR_ROTATION', 'MANUAL_ADMIN')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUBMITTED_PROOF', 'VERIFIED', 'FAILED', 'EXPIRED', 'CANCELLED')),
  opened_channel BOOLEAN NOT NULL DEFAULT FALSE,
  watched_sample BOOLEAN NOT NULL DEFAULT FALSE,
  left_comment BOOLEAN NOT NULL DEFAULT FALSE,
  deadline_utc TIMESTAMPTZ NOT NULL,
  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (subscriber_user_id <> target_user_id)
);

CREATE TABLE IF NOT EXISTS assignment_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  actor_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS verification_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL UNIQUE REFERENCES assignments(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('YOUTUBE_OAUTH_API', 'YOUTUBE_PUBLIC_API', 'CENTRAL_SYSTEM_VERIFIED', 'SCREENSHOT_PROOF', 'ADMIN_OVERRIDE')),
  proof_reference TEXT DEFAULT '',
  watched_video_title TEXT DEFAULT '',
  comment_excerpt TEXT DEFAULT '',
  screenshot_data_url TEXT,
  status TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED')),
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reciprocity_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assignment_id UUID REFERENCES assignments(id) ON DELETE SET NULL,
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('OUTBOUND_COMPLETED', 'INBOUND_ASSIGNED', 'ADMIN_ADJUSTMENT', 'INITIAL_SEED')),
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Member Status Timeline, Leave of Absence & Appeals
CREATE TABLE IF NOT EXISTS member_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  triggered_by TEXT NOT NULL CHECK (triggered_by IN ('AUTOMATION_ENGINE', 'ADMIN', 'MODERATOR', 'FOUNDER', 'POD_LEADER_FLAG', 'LEAVE_OF_ABSENCE', 'AUTO_RECOVERY')),
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason_category TEXT NOT NULL CHECK (reason_category IN ('ILLNESS', 'TRAVEL', 'EXAMS', 'FAMILY', 'PRODUCTION_BREAK', 'OTHER')),
  reason_detail TEXT NOT NULL,
  days_requested INTEGER NOT NULL CHECK (days_requested BETWEEN 1 AND 3),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('PENDING', 'APPROVED', 'COMPLETED', 'REJECTED')),
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS appeals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status_at_appeal TEXT NOT NULL,
  appeal_reason TEXT NOT NULL,
  supporting_evidence TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'APPROVED', 'DENIED')),
  decided_by UUID REFERENCES users(id) ON DELETE SET NULL,
  decision_note TEXT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Analytics, Snapshots, Milestones, Achievements & Consistency Ranking
CREATE TABLE IF NOT EXISTS analytics (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  current_subscribers INTEGER NOT NULL DEFAULT 0,
  subscribers_gained_30d INTEGER NOT NULL DEFAULT 0,
  subscribers_gained_total INTEGER NOT NULL DEFAULT 0,
  watch_hours_total INTEGER NOT NULL DEFAULT 0,
  watch_hours_30d INTEGER NOT NULL DEFAULT 0,
  shorts_views_total INTEGER NOT NULL DEFAULT 0,
  videos_published_total INTEGER NOT NULL DEFAULT 0,
  videos_published_30d INTEGER NOT NULL DEFAULT 0,
  completion_rate_pct NUMERIC(5,2) NOT NULL DEFAULT 100.0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS analytics_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  snapshot_date DATE NOT NULL,
  subscribers INTEGER NOT NULL DEFAULT 0,
  watch_hours INTEGER NOT NULL DEFAULT 0,
  shorts_views INTEGER NOT NULL DEFAULT 0,
  videos_count INTEGER NOT NULL DEFAULT 0,
  daily_actions_completed INTEGER NOT NULL DEFAULT 0,
  UNIQUE (user_id, snapshot_date)
);

CREATE TABLE IF NOT EXISTS milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  threshold INTEGER NOT NULL CHECK (threshold IN (100, 250, 500, 750, 1000)),
  rank_name TEXT NOT NULL CHECK (rank_name IN ('Spark', 'Riser', 'Builder', 'Trailblazer', 'Icon')),
  achieved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, threshold)
);

CREATE TABLE IF NOT EXISTS achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_slug TEXT NOT NULL,
  badge_name TEXT NOT NULL,
  badge_description TEXT NOT NULL,
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, badge_slug)
);

CREATE TABLE IF NOT EXISTS ranking (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  pod_id UUID REFERENCES pods(id) ON DELETE SET NULL,
  consistency_score NUMERIC(6,2) NOT NULL DEFAULT 0,
  community_rank_pos INTEGER NOT NULL DEFAULT 1,
  pod_rank_pos INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Membership Subscriptions & Manual Bank Transfer Payment Submissions (4 Plans + Multi-Account Discount Support)
CREATE TABLE IF NOT EXISTS subscription_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_code TEXT NOT NULL DEFAULT 'MONTHLY' CHECK (plan_code IN ('MONTHLY', 'QUARTERLY', 'SIX_MONTHS', 'ANNUAL')),
  duration_days INTEGER NOT NULL DEFAULT 30,
  base_amount_ngn INTEGER NOT NULL DEFAULT 1000,
  savings_ngn INTEGER NOT NULL DEFAULT 0,
  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  discount_amount_ngn INTEGER NOT NULL DEFAULT 0,
  amount_ngn INTEGER NOT NULL DEFAULT 1000,
  currency TEXT NOT NULL DEFAULT 'NGN',
  provider TEXT NOT NULL DEFAULT 'MANUAL_BANK_TRANSFER' CHECK (provider IN ('MANUAL_BANK_TRANSFER', 'MANUAL_ADMIN')),
  reference TEXT NOT NULL UNIQUE,
  billing_period_start DATE NOT NULL DEFAULT CURRENT_DATE,
  billing_period_end DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '30 days'),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUCCESSFUL', 'PAID', 'FAILED', 'EXPIRED')),
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL,
  plan_code TEXT NOT NULL CHECK (plan_code IN ('MONTHLY', 'QUARTERLY', 'SIX_MONTHS', 'ANNUAL')),
  plan_label TEXT NOT NULL,
  duration_days INTEGER NOT NULL DEFAULT 30 CHECK (duration_days > 0),
  base_amount_ngn INTEGER NOT NULL DEFAULT 1000,
  savings_ngn INTEGER NOT NULL DEFAULT 0,
  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  discount_amount_ngn INTEGER NOT NULL DEFAULT 0,
  amount_ngn INTEGER NOT NULL CHECK (amount_ngn >= 0),
  currency TEXT NOT NULL DEFAULT 'NGN',
  bank_name_snapshot TEXT NOT NULL,
  bank_account_name_snapshot TEXT NOT NULL,
  bank_account_number_snapshot TEXT NOT NULL,
  receipt_storage_bucket TEXT NOT NULL DEFAULT 'payment-receipts',
  receipt_storage_path TEXT NOT NULL,
  receipt_file_name TEXT NOT NULL,
  receipt_mime_type TEXT NOT NULL CHECK (receipt_mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  receipt_size_bytes INTEGER NOT NULL CHECK (receipt_size_bytes > 0 AND receipt_size_bytes <= 5242880),
  verification_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION' CHECK (verification_status IN ('PENDING_VERIFICATION', 'APPROVED', 'REJECTED')),
  rejection_reason TEXT,
  reviewed_by_founder_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((verification_status <> 'REJECTED') OR (rejection_reason IS NOT NULL AND length(btrim(rejection_reason)) > 0)),
  CHECK ((verification_status = 'PENDING_VERIFICATION') OR (reviewed_by_founder_id IS NOT NULL AND reviewed_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS payment_verification_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_submission_id UUID NOT NULL REFERENCES payment_submissions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('SUBMITTED', 'RESUBMITTED', 'APPROVED', 'REJECTED')),
  previous_status TEXT,
  new_status TEXT NOT NULL CHECK (new_status IN ('PENDING_VERIFICATION', 'APPROVED', 'REJECTED')),
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_receipt_blobs (
  payment_submission_id UUID PRIMARY KEY REFERENCES payment_submissions(id) ON DELETE CASCADE,
  encrypted_base64 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Academy, Events, Collaborations, Challenges & Discussions Tables (Preserved)
CREATE TABLE IF NOT EXISTS training_programs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT 'All Creators',
  duration_minutes INTEGER NOT NULL DEFAULT 45,
  instructor_name TEXT NOT NULL,
  instructor_role TEXT NOT NULL,
  summary TEXT NOT NULL,
  modules_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  enrolled_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS program_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id UUID NOT NULL REFERENCES training_programs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  completed_modules JSONB NOT NULL DEFAULT '[]'::jsonb,
  progress_pct INTEGER NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (program_id, user_id)
);

CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('VIRTUAL_CONFERENCE', 'PHYSICAL_CONFERENCE', 'WORKSHOP', 'MASTERCLASS', 'POD_SYNC')),
  location_or_link TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'Virtual / Pan-African',
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  host_name TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 500,
  rsvp_count INTEGER NOT NULL DEFAULT 0,
  description TEXT NOT NULL,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS event_rsvps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'GOING' CHECK (status IN ('GOING', 'INTERESTED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (event_id, user_id)
);

CREATE TABLE IF NOT EXISTS collaborations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  collab_type TEXT NOT NULL CHECK (collab_type IN ('COLLAB_REQUEST', 'MENTORSHIP_OFFER', 'MENTORSHIP_REQUEST', 'CREW_SWAP')),
  title TEXT NOT NULL,
  niche_id INTEGER REFERENCES niches(id) ON DELETE SET NULL,
  location TEXT NOT NULL DEFAULT 'Remote / Any City',
  description TEXT NOT NULL,
  spots_available INTEGER NOT NULL DEFAULT 2,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'MATCHED', 'CLOSED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS collaboration_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  collaboration_id UUID NOT NULL REFERENCES collaborations(id) ON DELETE CASCADE,
  responder_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pitch_message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (collaboration_id, responder_user_id)
);

CREATE TABLE IF NOT EXISTS challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  challenge_type TEXT NOT NULL,
  description TEXT NOT NULL,
  reward_description TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  entries_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'UPCOMING', 'COMPLETED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS challenge_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id UUID NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  video_or_asset_url TEXT NOT NULL,
  submission_note TEXT NOT NULL,
  votes_count INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (challenge_id, user_id)
);

CREATE TABLE IF NOT EXISTS community_threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'General',
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  likes_count INTEGER NOT NULL DEFAULT 0,
  replies_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS community_replies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL REFERENCES community_threads(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Governance, Rules, Reports, Notifications, Broadcasts, Town Halls, Settings & Logs
CREATE TABLE IF NOT EXISTS community_rules (
  id SERIAL PRIMARY KEY,
  version TEXT NOT NULL DEFAULT 'v1.0',
  section_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rule_acceptances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rule_version TEXT NOT NULL DEFAULT 'v1.0',
  accepted_username TEXT NOT NULL,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, rule_version)
);

CREATE TABLE IF NOT EXISTS reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('SPAM', 'HARASSMENT', 'FAKE_ACTIVITY', 'INAPPROPRIATE_CONTENT', 'IP_VIOLATION', 'RULE_VIOLATION', 'SYSTEM_ABUSE', 'POD_AUDIT_FLAG', 'OTHER')),
  description TEXT NOT NULL,
  evidence_url TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'DEFERRED', 'ESCALATED_TO_POD_LEADER', 'RESOLVED', 'DISMISSED')),
  assigned_moderator_id UUID REFERENCES users(id) ON DELETE SET NULL,
  tagged_pod_leader_id UUID REFERENCES users(id) ON DELETE SET NULL,
  tagged_pod_id UUID REFERENCES pods(id) ON DELETE SET NULL,
  tagged_at TIMESTAMPTZ,
  tagged_by_admin_id UUID REFERENCES users(id) ON DELETE SET NULL,
  contacted_pod_leader_at TIMESTAMPTZ,
  deferred_at TIMESTAMPTZ,
  pod_leader_response TEXT,
  pod_leader_responded_at TIMESTAMPTZ,
  resolution_note TEXT,
  sla_due_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '72 hours'),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS report_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  reporter_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reported_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  admin_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  tagged_pod_leader_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action_type TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  notif_type TEXT NOT NULL CHECK (notif_type IN ('DAILY_ASSIGNMENTS', 'DEADLINE_APPROACHING', 'MILESTONE_REACHED', 'WEEKLY_COMMITMENT', 'ACCOUNT_STATUS', 'ADMIN_MESSAGE', 'POD_ALERT', 'POD_ROTATION', 'REPORT_TAGGED', 'BROADCAST_APPROVAL', 'REFERRAL_REWARD', 'EVENT_REMINDER')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  action_tab TEXT DEFAULT 'dashboard',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_scope TEXT NOT NULL CHECK (recipient_scope IN ('INDIVIDUAL', 'INDIVIDUAL_CREATOR', 'INDIVIDUAL_POD_LEADER', 'POD', 'ALL_CREATORS', 'POD_LEADERS', 'ALL_POD_LEADERS', 'ADMINS')),
  recipient_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  recipient_pod_id UUID REFERENCES pods(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  message_type TEXT NOT NULL DEFAULT 'BROADCAST' CHECK (message_type IN ('QUERY', 'FLAG', 'BROADCAST', 'ENCOURAGEMENT')),
  approval_status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (approval_status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED')),
  approved_by_founder_id UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  rejection_reason TEXT,
  dispatched_at TIMESTAMPTZ,
  recipient_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Video Logs, Weekly Video Reviews, Referrals & Quarterly Pod Rotations
CREATE TABLE IF NOT EXISTS video_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  video_title TEXT NOT NULL,
  video_url TEXT DEFAULT '',
  published_at DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS weekly_video_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start DATE NOT NULL,
  review_slot INTEGER NOT NULL CHECK (review_slot IN (1, 2)),
  scheduled_day_of_week INTEGER NOT NULL CHECK (scheduled_day_of_week IN (1, 4)),
  reviewer_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_channel_id UUID REFERENCES youtube_channels(id) ON DELETE SET NULL,
  target_video_id UUID REFERENCES video_logs(id) ON DELETE SET NULL,
  watched_video_title TEXT DEFAULT '',
  constructive_feedback TEXT DEFAULT '',
  key_takeaway TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'COMPLETED')),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (reviewer_user_id, week_start, review_slot),
  CHECK (reviewer_user_id <> target_user_id)
);

CREATE TABLE IF NOT EXISTS referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referred_user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  referrer_phone_entered TEXT NOT NULL,
  placed_in_referrer_pod BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUCCESSFUL', 'REJECTED')),
  value_awarded INTEGER NOT NULL DEFAULT 0,
  qualified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (referrer_user_id <> referred_user_id)
);

CREATE TABLE IF NOT EXISTS pod_rotations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rotation_cycle_number INTEGER NOT NULL DEFAULT 1,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  next_scheduled_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '90 days'),
  triggered_by TEXT NOT NULL DEFAULT 'AUTOMATION_SCHEDULE',
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  members_rotated_count INTEGER NOT NULL DEFAULT 0,
  pods_used_count INTEGER NOT NULL DEFAULT 0,
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS pod_rotation_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rotation_id UUID NOT NULL REFERENCES pod_rotations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  previous_pod_id UUID REFERENCES pods(id) ON DELETE SET NULL,
  new_pod_id UUID NOT NULL REFERENCES pods(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS town_halls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  scheduled_at TIMESTAMPTZ NOT NULL,
  summary TEXT NOT NULL,
  defaulter_count INTEGER NOT NULL DEFAULT 0,
  defaulters_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  published_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL,
  target_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  target_entity TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value_json JSONB NOT NULL,
  description TEXT NOT NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_assignments_subscriber_date ON assignments(subscriber_user_id, cycle_date);
CREATE INDEX IF NOT EXISTS idx_assignments_target_date ON assignments(target_user_id, cycle_date);
CREATE INDEX IF NOT EXISTS idx_assignments_status ON assignments(status);
CREATE INDEX IF NOT EXISTS idx_pod_members_pod ON pod_members(pod_id);
CREATE INDEX IF NOT EXISTS idx_creator_profiles_status ON creator_profiles(member_status);
CREATE INDEX IF NOT EXISTS idx_creator_profiles_niche ON creator_profiles(primary_niche_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, sla_due_at);
CREATE INDEX IF NOT EXISTS idx_ledger_user ON reciprocity_ledger(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_user ON activity_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_video_logs_user ON video_logs(user_id, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_weekly_reviews_reviewer ON weekly_video_reviews(reviewer_user_id, week_start);
CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_user_id, status);
CREATE INDEX IF NOT EXISTS idx_profiles_phone_hash ON profiles(phone_hash);
CREATE UNIQUE INDEX IF NOT EXISTS idx_youtube_channels_channel_id ON youtube_channels(channel_id) WHERE channel_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_pending_payment_submission_per_user ON payment_submissions(user_id) WHERE verification_status = 'PENDING_VERIFICATION';
CREATE INDEX IF NOT EXISTS idx_payment_submissions_status_submitted ON payment_submissions(verification_status, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_submissions_user ON payment_submissions(user_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_verification_history_submission ON payment_verification_history(payment_submission_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_users_primary_account ON users(primary_account_id);


-- ============================================================================
-- GEN V — Production PostgreSQL & Supabase Row Level Security (RLS) Policies
-- Supports both server-side session context (app.current_user_id / app.current_user_role)
-- and Supabase JWT claims (request.jwt.claim.sub / request.jwt.claims).
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'genv_app') THEN
    CREATE ROLE genv_app NOLOGIN;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO genv_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO genv_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO genv_app;

-- Helper functions for unified server + Supabase Auth RLS predicates
CREATE OR REPLACE FUNCTION app_uid() RETURNS UUID AS $$
DECLARE
  raw_app TEXT;
  raw_sub TEXT;
  claims_json TEXT;
  resolved_auth UUID;
  mapped_uid UUID;
BEGIN
  raw_app := NULLIF(current_setting('app.current_user_id', true), '');
  IF raw_app IS NOT NULL THEN
    RETURN raw_app::UUID;
  END IF;

  raw_sub := NULLIF(current_setting('request.jwt.claim.sub', true), '');
  IF raw_sub IS NULL THEN
    claims_json := NULLIF(current_setting('request.jwt.claims', true), '');
    IF claims_json IS NOT NULL THEN
      raw_sub := NULLIF((claims_json::jsonb ->> 'sub'), '');
    END IF;
  END IF;

  IF raw_sub IS NULL THEN
    RETURN NULL;
  END IF;

  resolved_auth := raw_sub::UUID;
  SELECT id INTO mapped_uid FROM users WHERE id = resolved_auth OR supabase_auth_id = resolved_auth LIMIT 1;
  RETURN COALESCE(mapped_uid, resolved_auth);
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION app_role() RETURNS TEXT AS $$
DECLARE
  explicit_role TEXT;
  uid UUID;
  has_founder BOOLEAN;
  has_admin BOOLEAN;
  has_leader BOOLEAN;
BEGIN
  explicit_role := NULLIF(current_setting('app.current_user_role', true), '');
  IF explicit_role IS NOT NULL THEN
    RETURN explicit_role;
  END IF;

  uid := app_uid();
  IF uid IS NULL THEN
    RETURN 'anonymous';
  END IF;

  SELECT
    BOOL_OR(r.slug = 'founder'),
    BOOL_OR(r.permission_tier IN ('community_admin', 'admin_moderator')),
    BOOL_OR(r.slug = 'pod_leader')
  INTO has_founder, has_admin, has_leader
  FROM user_roles ur
  JOIN roles r ON r.id = ur.role_id
  WHERE ur.user_id = uid;

  IF COALESCE(has_founder, FALSE) THEN RETURN 'founder'; END IF;
  IF COALESCE(has_admin, FALSE) THEN RETURN 'community_admin'; END IF;
  IF COALESCE(has_leader, FALSE) THEN RETURN 'pod_leader'; END IF;
  RETURN 'creator';
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION app_is_founder() RETURNS BOOLEAN AS $$
  SELECT app_role() = 'founder';
$$ LANGUAGE SQL STABLE;

CREATE OR REPLACE FUNCTION app_is_admin() RETURNS BOOLEAN AS $$
  SELECT app_role() IN ('admin_moderator', 'community_admin', 'founder');
$$ LANGUAGE SQL STABLE;

-- Enable RLS on sensitive tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE youtube_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE creator_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_verification_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_receipt_blobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE reciprocity_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE verification_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- 1. Profiles
DROP POLICY IF EXISTS profiles_select_policy ON profiles;
CREATE POLICY profiles_select_policy ON profiles
  FOR SELECT USING (app_uid() IS NOT NULL);

DROP POLICY IF EXISTS profiles_modify_policy ON profiles;
CREATE POLICY profiles_modify_policy ON profiles
  FOR UPDATE USING (user_id = app_uid() OR app_is_admin())
  WITH CHECK (user_id = app_uid() OR app_is_admin());

DROP POLICY IF EXISTS profiles_insert_policy ON profiles;
CREATE POLICY profiles_insert_policy ON profiles
  FOR INSERT WITH CHECK (user_id = app_uid() OR app_is_admin());

-- 2. Google Identities (strictly owner or Founder)
DROP POLICY IF EXISTS google_identities_select_policy ON google_identities;
CREATE POLICY google_identities_select_policy ON google_identities
  FOR SELECT USING (user_id = app_uid() OR app_is_founder());

DROP POLICY IF EXISTS google_identities_write_policy ON google_identities;
CREATE POLICY google_identities_write_policy ON google_identities
  FOR ALL USING (user_id = app_uid() OR app_is_founder())
  WITH CHECK (user_id = app_uid() OR app_is_founder());

-- 3. YouTube Channels
DROP POLICY IF EXISTS youtube_channels_select_policy ON youtube_channels;
CREATE POLICY youtube_channels_select_policy ON youtube_channels
  FOR SELECT USING (app_uid() IS NOT NULL);

DROP POLICY IF EXISTS youtube_channels_write_policy ON youtube_channels;
CREATE POLICY youtube_channels_write_policy ON youtube_channels
  FOR ALL USING (user_id = app_uid() OR app_is_founder())
  WITH CHECK (user_id = app_uid() OR app_is_founder());

-- 4. Creator Profiles & User Roles
DROP POLICY IF EXISTS creator_profiles_select_policy ON creator_profiles;
CREATE POLICY creator_profiles_select_policy ON creator_profiles
  FOR SELECT USING (app_uid() IS NOT NULL);

DROP POLICY IF EXISTS creator_profiles_modify_policy ON creator_profiles;
CREATE POLICY creator_profiles_modify_policy ON creator_profiles
  FOR UPDATE USING (user_id = app_uid() OR app_is_admin())
  WITH CHECK (user_id = app_uid() OR app_is_admin());

DROP POLICY IF EXISTS creator_profiles_insert_policy ON creator_profiles;
CREATE POLICY creator_profiles_insert_policy ON creator_profiles
  FOR INSERT WITH CHECK (user_id = app_uid() OR app_is_admin());

DROP POLICY IF EXISTS user_roles_select_policy ON user_roles;
CREATE POLICY user_roles_select_policy ON user_roles
  FOR SELECT USING (user_id = app_uid() OR app_is_admin());

DROP POLICY IF EXISTS user_roles_founder_write_policy ON user_roles;
CREATE POLICY user_roles_founder_write_policy ON user_roles
  FOR ALL USING (app_is_founder())
  WITH CHECK (app_is_founder());

-- 5. Payment Submissions, Verification History & Receipt Blobs
--    STRICT RULE: Members can upload & view ONLY their own receipts.
--    ONLY Founders can view all payment submissions and approve/reject payments.
--    Admins and Pod Leaders CANNOT view other users' receipts or approve payments.
DROP POLICY IF EXISTS payment_submissions_select_policy ON payment_submissions;
CREATE POLICY payment_submissions_select_policy ON payment_submissions
  FOR SELECT USING (user_id = app_uid() OR app_is_founder());

DROP POLICY IF EXISTS payment_submissions_insert_policy ON payment_submissions;
CREATE POLICY payment_submissions_insert_policy ON payment_submissions
  FOR INSERT WITH CHECK (user_id = app_uid() AND verification_status = 'PENDING_VERIFICATION');

DROP POLICY IF EXISTS payment_submissions_founder_update_policy ON payment_submissions;
CREATE POLICY payment_submissions_founder_update_policy ON payment_submissions
  FOR UPDATE USING (app_is_founder())
  WITH CHECK (app_is_founder());

DROP POLICY IF EXISTS payment_history_select_policy ON payment_verification_history;
CREATE POLICY payment_history_select_policy ON payment_verification_history
  FOR SELECT USING (user_id = app_uid() OR app_is_founder());

DROP POLICY IF EXISTS payment_history_insert_policy ON payment_verification_history;
CREATE POLICY payment_history_insert_policy ON payment_verification_history
  FOR INSERT WITH CHECK (user_id = app_uid() OR app_is_founder());

DROP POLICY IF EXISTS payment_blobs_select_policy ON payment_receipt_blobs;
CREATE POLICY payment_blobs_select_policy ON payment_receipt_blobs
  FOR SELECT USING (
    app_is_founder()
    OR EXISTS (
      SELECT 1 FROM payment_submissions ps
      WHERE ps.id = payment_receipt_blobs.payment_submission_id
        AND ps.user_id = app_uid()
    )
  );

DROP POLICY IF EXISTS payment_blobs_insert_policy ON payment_receipt_blobs;
CREATE POLICY payment_blobs_insert_policy ON payment_receipt_blobs
  FOR INSERT WITH CHECK (
    app_is_founder()
    OR EXISTS (
      SELECT 1 FROM payment_submissions ps
      WHERE ps.id = payment_receipt_blobs.payment_submission_id
        AND ps.user_id = app_uid()
    )
  );

DROP POLICY IF EXISTS subscription_payments_select_policy ON subscription_payments;
CREATE POLICY subscription_payments_select_policy ON subscription_payments
  FOR SELECT USING (user_id = app_uid() OR app_is_founder());

DROP POLICY IF EXISTS subscription_payments_founder_write_policy ON subscription_payments;
CREATE POLICY subscription_payments_founder_write_policy ON subscription_payments
  FOR ALL USING (app_is_founder())
  WITH CHECK (app_is_founder());

-- 6. Reciprocity Ledger
DROP POLICY IF EXISTS ledger_select_policy ON reciprocity_ledger;
CREATE POLICY ledger_select_policy ON reciprocity_ledger
  FOR SELECT USING (user_id = app_uid() OR app_is_admin());

DROP POLICY IF EXISTS ledger_write_policy ON reciprocity_ledger;
CREATE POLICY ledger_write_policy ON reciprocity_ledger
  FOR ALL USING (app_is_admin())
  WITH CHECK (app_is_admin());

-- 7. Assignments
DROP POLICY IF EXISTS assignments_select_policy ON assignments;
CREATE POLICY assignments_select_policy ON assignments
  FOR SELECT USING (
    subscriber_user_id = app_uid()
    OR target_user_id = app_uid()
    OR app_is_admin()
    OR (
      app_role() = 'pod_leader'
      AND EXISTS (
        SELECT 1 FROM pods p
        JOIN pod_members pm ON pm.pod_id = p.id
        WHERE p.leader_user_id = app_uid()
          AND pm.user_id = assignments.subscriber_user_id
      )
    )
  );

-- 8. Verification Records
DROP POLICY IF EXISTS verification_select_policy ON verification_records;
CREATE POLICY verification_select_policy ON verification_records
  FOR SELECT USING (
    app_is_admin()
    OR EXISTS (
      SELECT 1 FROM assignments a
      WHERE a.id = verification_records.assignment_id
        AND (
          a.subscriber_user_id = app_uid()
          OR EXISTS (
            SELECT 1 FROM pods p
            JOIN pod_members pm ON pm.pod_id = p.id
            WHERE p.leader_user_id = app_uid() AND pm.user_id = a.subscriber_user_id
          )
        )
    )
  );

-- 9. Reports
DROP POLICY IF EXISTS reports_select_policy ON reports;
CREATE POLICY reports_select_policy ON reports
  FOR SELECT USING (
    reporter_user_id = app_uid()
    OR tagged_pod_leader_id = app_uid()
    OR app_is_admin()
  );

DROP POLICY IF EXISTS reports_insert_policy ON reports;
CREATE POLICY reports_insert_policy ON reports
  FOR INSERT WITH CHECK (reporter_user_id = app_uid() OR app_is_admin());

-- 10. Admin Actions (ONLY Founders can read audit trail)
DROP POLICY IF EXISTS admin_actions_policy ON admin_actions;
DROP POLICY IF EXISTS admin_actions_insert_policy ON admin_actions;
DROP POLICY IF EXISTS admin_actions_founder_read_policy ON admin_actions;
CREATE POLICY admin_actions_insert_policy ON admin_actions
  FOR INSERT WITH CHECK (app_is_admin());
CREATE POLICY admin_actions_founder_read_policy ON admin_actions
  FOR SELECT USING (app_is_founder());

-- 11. Notifications
DROP POLICY IF EXISTS notifications_policy ON notifications;
CREATE POLICY notifications_policy ON notifications
  FOR ALL USING (user_id = app_uid() OR app_is_admin())
  WITH CHECK (user_id = app_uid() OR app_is_admin());
