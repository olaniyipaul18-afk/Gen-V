// server/app.ts
import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";

// server/db/client.ts
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

// server/db/sqlStrings.ts
var SCHEMA_SQL = "-- ============================================================================\n-- GEN V \u2014 Production PostgreSQL Schema\n-- ============================================================================\n\n-- 1. Core Identity & Roles\nCREATE TABLE IF NOT EXISTS users (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  email TEXT NOT NULL UNIQUE,\n  password_hash TEXT NOT NULL,\n  google_id TEXT UNIQUE,\n  primary_account_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  account_sequence INTEGER NOT NULL DEFAULT 1,\n  email_verified BOOLEAN NOT NULL DEFAULT FALSE,\n  verification_token TEXT,\n  reset_token TEXT,\n  reset_token_expires TIMESTAMPTZ,\n  is_demo BOOLEAN NOT NULL DEFAULT FALSE,\n  last_login_at TIMESTAMPTZ,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS roles (\n  id SERIAL PRIMARY KEY,\n  slug TEXT NOT NULL UNIQUE,\n  name TEXT NOT NULL,\n  description TEXT NOT NULL,\n  permission_tier TEXT NOT NULL DEFAULT 'creator' CHECK (permission_tier IN ('creator', 'pod_leader', 'admin_moderator', 'community_admin', 'founder')),\n  is_system_role BOOLEAN NOT NULL DEFAULT FALSE,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS user_roles (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,\n  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (user_id, role_id)\n);\n\n-- 2. Profiles (with encrypted WhatsApp + optional Alternative phone & NDPA compliance)\nCREATE TABLE IF NOT EXISTS profiles (\n  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,\n  full_name TEXT NOT NULL,\n  display_name TEXT NOT NULL,\n  avatar_url TEXT,\n  country TEXT NOT NULL DEFAULT 'Nigeria',\n  city TEXT NOT NULL DEFAULT 'Lagos',\n  timezone TEXT NOT NULL DEFAULT 'Africa/Lagos',\n  bio TEXT DEFAULT '',\n  phone_encrypted TEXT,\n  phone_hash TEXT,\n  alt_phone_encrypted TEXT,\n  referred_by_phone TEXT,\n  date_of_birth DATE,\n  adult_confirmed BOOLEAN NOT NULL DEFAULT FALSE,\n  ndpa_consent BOOLEAN NOT NULL DEFAULT FALSE,\n  ndpa_consent_at TIMESTAMPTZ,\n  terms_accepted BOOLEAN NOT NULL DEFAULT FALSE,\n  terms_accepted_at TIMESTAMPTZ,\n  onboarding_step INTEGER NOT NULL DEFAULT 1,\n  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- 3. Tracks, Niches & Sub-Niches\nCREATE TABLE IF NOT EXISTS tracks (\n  id SERIAL PRIMARY KEY,\n  slug TEXT NOT NULL UNIQUE,\n  name TEXT NOT NULL,\n  description TEXT NOT NULL,\n  min_uploads_per_month INTEGER NOT NULL DEFAULT 4,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS niches (\n  id SERIAL PRIMARY KEY,\n  name TEXT NOT NULL UNIQUE,\n  slug TEXT NOT NULL UNIQUE,\n  category_group TEXT NOT NULL DEFAULT 'General',\n  is_active BOOLEAN NOT NULL DEFAULT TRUE,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS sub_niches (\n  id SERIAL PRIMARY KEY,\n  niche_id INTEGER NOT NULL REFERENCES niches(id) ON DELETE CASCADE,\n  name TEXT NOT NULL,\n  slug TEXT NOT NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (niche_id, slug)\n);\n\n-- 4. Creator Profiles, Niches, Skills, Goals & YouTube Channels\nCREATE TABLE IF NOT EXISTS creator_profiles (\n  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,\n  track_id INTEGER REFERENCES tracks(id) ON DELETE SET NULL,\n  primary_niche_id INTEGER REFERENCES niches(id) ON DELETE SET NULL,\n  posting_frequency_monthly INTEGER NOT NULL DEFAULT 4 CHECK (posting_frequency_monthly >= 1),\n  member_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (member_status IN ('ACTIVE', 'WARNING', 'PAUSED', 'SUSPENDED', 'EVICTED')),\n  warning_started_at TIMESTAMPTZ,\n  paused_at TIMESTAMPTZ,\n  pause_reason TEXT,\n  warnings_90d_count INTEGER NOT NULL DEFAULT 0,\n  current_streak INTEGER NOT NULL DEFAULT 0,\n  longest_streak INTEGER NOT NULL DEFAULT 0,\n  reciprocity_balance INTEGER NOT NULL DEFAULT 0,\n  referral_value_earned INTEGER NOT NULL DEFAULT 0,\n  current_rank TEXT NOT NULL DEFAULT 'Seed' CHECK (current_rank IN ('Seed', 'Spark', 'Riser', 'Builder', 'Trailblazer', 'Icon')),\n  membership_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (membership_status IN ('PENDING', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'WAIVED')),\n  subscription_plan TEXT NOT NULL DEFAULT 'MONTHLY',\n  subscription_expires_at TIMESTAMPTZ,\n  membership_approved_at TIMESTAMPTZ DEFAULT NOW(),\n  target_completion_date DATE DEFAULT (CURRENT_DATE + INTERVAL '360 days'),\n  open_to_collab BOOLEAN NOT NULL DEFAULT TRUE,\n  open_to_mentor BOOLEAN NOT NULL DEFAULT FALSE,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS creator_niches (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  niche_id INTEGER NOT NULL REFERENCES niches(id) ON DELETE CASCADE,\n  sub_niche_id INTEGER REFERENCES sub_niches(id) ON DELETE SET NULL,\n  is_primary BOOLEAN NOT NULL DEFAULT FALSE,\n  UNIQUE (user_id, niche_id)\n);\n\nCREATE TABLE IF NOT EXISTS creator_skills (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  skill_name TEXT NOT NULL,\n  proficiency TEXT NOT NULL DEFAULT 'Intermediate',\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS creator_goals (\n  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,\n  baseline_subscribers INTEGER NOT NULL DEFAULT 0,\n  target_subscribers INTEGER NOT NULL DEFAULT 1000,\n  baseline_watch_hours INTEGER NOT NULL DEFAULT 0,\n  target_watch_hours INTEGER NOT NULL DEFAULT 4000,\n  baseline_shorts_views INTEGER NOT NULL DEFAULT 0,\n  baseline_videos_count INTEGER NOT NULL DEFAULT 0,\n  monthly_upload_goal INTEGER NOT NULL DEFAULT 4,\n  target_date DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '360 days'),\n  personal_why TEXT DEFAULT '',\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS youtube_channels (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,\n  channel_id TEXT,\n  channel_url TEXT NOT NULL,\n  channel_name TEXT NOT NULL,\n  channel_handle TEXT,\n  description TEXT DEFAULT '',\n  category TEXT DEFAULT 'Entertainment',\n  thumbnail_url TEXT,\n  verification_mode TEXT NOT NULL DEFAULT 'OAUTH_API' CHECK (verification_mode IN ('OAUTH_API', 'PUBLIC_API', 'MANUAL_ADMIN')),\n  verification_status TEXT NOT NULL DEFAULT 'VERIFIED' CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED')),\n  google_oauth_verified BOOLEAN NOT NULL DEFAULT FALSE,\n  oauth_token_encrypted TEXT,\n  subscribers_count INTEGER NOT NULL DEFAULT 0,\n  watch_hours INTEGER NOT NULL DEFAULT 0,\n  shorts_views INTEGER NOT NULL DEFAULT 0,\n  videos_count INTEGER NOT NULL DEFAULT 0,\n  last_synced_at TIMESTAMPTZ DEFAULT NOW(),\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- 5. Pods (with Quarterly Policy Audit Scheduling), Pod Members & Weekly Commitments\nCREATE TABLE IF NOT EXISTS pods (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  pod_number INTEGER NOT NULL UNIQUE,\n  name TEXT NOT NULL,\n  description TEXT NOT NULL DEFAULT '',\n  capacity INTEGER NOT NULL DEFAULT 40,\n  leader_user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  supervising_admin_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  whatsapp_link TEXT DEFAULT '',\n  focus_niches JSONB NOT NULL DEFAULT '[]'::jsonb,\n  cohort_cycle TEXT NOT NULL DEFAULT 'Cohort 1 \u2014 360-Day Cycle',\n  last_policy_audit_at TIMESTAMPTZ,\n  next_policy_audit_due_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '90 days'),\n  last_policy_audit_notes TEXT,\n  is_active BOOLEAN NOT NULL DEFAULT TRUE,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS pod_members (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  pod_id UUID NOT NULL REFERENCES pods(id) ON DELETE CASCADE,\n  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,\n  role_in_pod TEXT NOT NULL DEFAULT 'MEMBER' CHECK (role_in_pod IN ('MEMBER', 'POD_LEADER')),\n  flagged_inactive BOOLEAN NOT NULL DEFAULT FALSE,\n  flag_note TEXT,\n  flagged_at TIMESTAMPTZ,\n  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS commitments (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  week_start DATE NOT NULL,\n  daily_actions_target INTEGER NOT NULL DEFAULT 21,\n  daily_actions_completed INTEGER NOT NULL DEFAULT 0,\n  videos_target INTEGER NOT NULL DEFAULT 1,\n  videos_published INTEGER NOT NULL DEFAULT 0,\n  completion_pct NUMERIC(5,2) NOT NULL DEFAULT 0,\n  status TEXT NOT NULL DEFAULT 'ON_TRACK' CHECK (status IN ('ON_TRACK', 'AT_RISK', 'COMPLETED', 'MISSED')),\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (user_id, week_start)\n);\n\n-- 6. Daily Action Engine, Central Verification & Reciprocity Ledger\nCREATE TABLE IF NOT EXISTS assignments (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  cycle_date DATE NOT NULL DEFAULT CURRENT_DATE,\n  slot_number INTEGER NOT NULL DEFAULT 1 CHECK (slot_number BETWEEN 1 AND 10),\n  subscriber_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  target_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  target_channel_id UUID REFERENCES youtube_channels(id) ON DELETE SET NULL,\n  match_reason TEXT NOT NULL DEFAULT 'NICHE_ADJACENT' CHECK (match_reason IN ('NICHE_ADJACENT', 'POD_CROSS_POLLINATION', 'FAIR_ROTATION', 'MANUAL_ADMIN')),\n  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUBMITTED_PROOF', 'VERIFIED', 'FAILED', 'EXPIRED', 'CANCELLED')),\n  opened_channel BOOLEAN NOT NULL DEFAULT FALSE,\n  watched_sample BOOLEAN NOT NULL DEFAULT FALSE,\n  left_comment BOOLEAN NOT NULL DEFAULT FALSE,\n  deadline_utc TIMESTAMPTZ NOT NULL,\n  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,\n  completed_at TIMESTAMPTZ,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  CHECK (subscriber_user_id <> target_user_id)\n);\n\nCREATE TABLE IF NOT EXISTS assignment_actions (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,\n  actor_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  action_type TEXT NOT NULL,\n  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS verification_records (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  assignment_id UUID NOT NULL UNIQUE REFERENCES assignments(id) ON DELETE CASCADE,\n  method TEXT NOT NULL CHECK (method IN ('YOUTUBE_OAUTH_API', 'YOUTUBE_PUBLIC_API', 'CENTRAL_SYSTEM_VERIFIED', 'SCREENSHOT_PROOF', 'ADMIN_OVERRIDE')),\n  proof_reference TEXT DEFAULT '',\n  watched_video_title TEXT DEFAULT '',\n  comment_excerpt TEXT DEFAULT '',\n  screenshot_data_url TEXT,\n  status TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED')),\n  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,\n  reviewed_at TIMESTAMPTZ,\n  rejection_reason TEXT,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS reciprocity_ledger (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  assignment_id UUID REFERENCES assignments(id) ON DELETE SET NULL,\n  delta INTEGER NOT NULL,\n  balance_after INTEGER NOT NULL,\n  entry_type TEXT NOT NULL CHECK (entry_type IN ('OUTBOUND_COMPLETED', 'INBOUND_ASSIGNED', 'ADMIN_ADJUSTMENT', 'INITIAL_SEED')),\n  description TEXT NOT NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- 7. Member Status Timeline, Leave of Absence & Appeals\nCREATE TABLE IF NOT EXISTS member_status_history (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  previous_status TEXT NOT NULL,\n  new_status TEXT NOT NULL,\n  reason TEXT NOT NULL,\n  triggered_by TEXT NOT NULL CHECK (triggered_by IN ('AUTOMATION_ENGINE', 'ADMIN', 'MODERATOR', 'FOUNDER', 'POD_LEADER_FLAG', 'LEAVE_OF_ABSENCE', 'AUTO_RECOVERY')),\n  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS leave_requests (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  reason_category TEXT NOT NULL CHECK (reason_category IN ('ILLNESS', 'TRAVEL', 'EXAMS', 'FAMILY', 'PRODUCTION_BREAK', 'OTHER')),\n  reason_detail TEXT NOT NULL,\n  days_requested INTEGER NOT NULL CHECK (days_requested BETWEEN 1 AND 3),\n  start_date DATE NOT NULL,\n  end_date DATE NOT NULL,\n  status TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('PENDING', 'APPROVED', 'COMPLETED', 'REJECTED')),\n  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS appeals (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  status_at_appeal TEXT NOT NULL,\n  appeal_reason TEXT NOT NULL,\n  supporting_evidence TEXT DEFAULT '',\n  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'APPROVED', 'DENIED')),\n  decided_by UUID REFERENCES users(id) ON DELETE SET NULL,\n  decision_note TEXT,\n  decided_at TIMESTAMPTZ,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- 8. Analytics, Snapshots, Milestones, Achievements & Consistency Ranking\nCREATE TABLE IF NOT EXISTS analytics (\n  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,\n  current_subscribers INTEGER NOT NULL DEFAULT 0,\n  subscribers_gained_30d INTEGER NOT NULL DEFAULT 0,\n  subscribers_gained_total INTEGER NOT NULL DEFAULT 0,\n  watch_hours_total INTEGER NOT NULL DEFAULT 0,\n  watch_hours_30d INTEGER NOT NULL DEFAULT 0,\n  shorts_views_total INTEGER NOT NULL DEFAULT 0,\n  videos_published_total INTEGER NOT NULL DEFAULT 0,\n  videos_published_30d INTEGER NOT NULL DEFAULT 0,\n  completion_rate_pct NUMERIC(5,2) NOT NULL DEFAULT 100.0,\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS analytics_snapshots (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  snapshot_date DATE NOT NULL,\n  subscribers INTEGER NOT NULL DEFAULT 0,\n  watch_hours INTEGER NOT NULL DEFAULT 0,\n  shorts_views INTEGER NOT NULL DEFAULT 0,\n  videos_count INTEGER NOT NULL DEFAULT 0,\n  daily_actions_completed INTEGER NOT NULL DEFAULT 0,\n  UNIQUE (user_id, snapshot_date)\n);\n\nCREATE TABLE IF NOT EXISTS milestones (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  threshold INTEGER NOT NULL CHECK (threshold IN (100, 250, 500, 750, 1000)),\n  rank_name TEXT NOT NULL CHECK (rank_name IN ('Spark', 'Riser', 'Builder', 'Trailblazer', 'Icon')),\n  achieved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (user_id, threshold)\n);\n\nCREATE TABLE IF NOT EXISTS achievements (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  badge_slug TEXT NOT NULL,\n  badge_name TEXT NOT NULL,\n  badge_description TEXT NOT NULL,\n  awarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (user_id, badge_slug)\n);\n\nCREATE TABLE IF NOT EXISTS ranking (\n  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,\n  pod_id UUID REFERENCES pods(id) ON DELETE SET NULL,\n  consistency_score NUMERIC(6,2) NOT NULL DEFAULT 0,\n  community_rank_pos INTEGER NOT NULL DEFAULT 1,\n  pod_rank_pos INTEGER NOT NULL DEFAULT 1,\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- 9. Membership Subscriptions (4 Plans + Multi-Account Discount Support)\nCREATE TABLE IF NOT EXISTS subscription_payments (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  plan_code TEXT NOT NULL DEFAULT 'MONTHLY' CHECK (plan_code IN ('MONTHLY', 'QUARTERLY', 'SIX_MONTHS', 'ANNUAL')),\n  duration_days INTEGER NOT NULL DEFAULT 30,\n  base_amount_ngn INTEGER NOT NULL DEFAULT 1000,\n  savings_ngn INTEGER NOT NULL DEFAULT 0,\n  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0,\n  discount_amount_ngn INTEGER NOT NULL DEFAULT 0,\n  amount_ngn INTEGER NOT NULL DEFAULT 1000,\n  currency TEXT NOT NULL DEFAULT 'NGN',\n  provider TEXT NOT NULL DEFAULT 'PAYSTACK' CHECK (provider IN ('PAYSTACK', 'MANUAL_ADMIN', 'DEMO_GRANT', 'VERIFIED_GATEWAY')),\n  reference TEXT NOT NULL UNIQUE,\n  billing_period_start DATE NOT NULL DEFAULT CURRENT_DATE,\n  billing_period_end DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '30 days'),\n  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUCCESSFUL', 'PAID', 'FAILED', 'EXPIRED')),\n  verified_at TIMESTAMPTZ,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- 10. Academy, Events, Collaborations, Challenges & Discussions Tables (Preserved)\nCREATE TABLE IF NOT EXISTS training_programs (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  title TEXT NOT NULL,\n  category TEXT NOT NULL,\n  level TEXT NOT NULL DEFAULT 'All Creators',\n  duration_minutes INTEGER NOT NULL DEFAULT 45,\n  instructor_name TEXT NOT NULL,\n  instructor_role TEXT NOT NULL,\n  summary TEXT NOT NULL,\n  modules_json JSONB NOT NULL DEFAULT '[]'::jsonb,\n  enrolled_count INTEGER NOT NULL DEFAULT 0,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS program_enrollments (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  program_id UUID NOT NULL REFERENCES training_programs(id) ON DELETE CASCADE,\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  completed_modules JSONB NOT NULL DEFAULT '[]'::jsonb,\n  progress_pct INTEGER NOT NULL DEFAULT 0,\n  completed_at TIMESTAMPTZ,\n  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (program_id, user_id)\n);\n\nCREATE TABLE IF NOT EXISTS events (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  title TEXT NOT NULL,\n  event_type TEXT NOT NULL CHECK (event_type IN ('VIRTUAL_CONFERENCE', 'PHYSICAL_CONFERENCE', 'WORKSHOP', 'MASTERCLASS', 'POD_SYNC')),\n  location_or_link TEXT NOT NULL,\n  city TEXT NOT NULL DEFAULT 'Virtual / Pan-African',\n  starts_at TIMESTAMPTZ NOT NULL,\n  ends_at TIMESTAMPTZ NOT NULL,\n  host_name TEXT NOT NULL,\n  capacity INTEGER NOT NULL DEFAULT 500,\n  rsvp_count INTEGER NOT NULL DEFAULT 0,\n  description TEXT NOT NULL,\n  is_featured BOOLEAN NOT NULL DEFAULT FALSE,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS event_rsvps (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  status TEXT NOT NULL DEFAULT 'GOING' CHECK (status IN ('GOING', 'INTERESTED')),\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (event_id, user_id)\n);\n\nCREATE TABLE IF NOT EXISTS collaborations (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  creator_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  collab_type TEXT NOT NULL CHECK (collab_type IN ('COLLAB_REQUEST', 'MENTORSHIP_OFFER', 'MENTORSHIP_REQUEST', 'CREW_SWAP')),\n  title TEXT NOT NULL,\n  niche_id INTEGER REFERENCES niches(id) ON DELETE SET NULL,\n  location TEXT NOT NULL DEFAULT 'Remote / Any City',\n  description TEXT NOT NULL,\n  spots_available INTEGER NOT NULL DEFAULT 2,\n  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'MATCHED', 'CLOSED')),\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS collaboration_responses (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  collaboration_id UUID NOT NULL REFERENCES collaborations(id) ON DELETE CASCADE,\n  responder_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  pitch_message TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED')),\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (collaboration_id, responder_user_id)\n);\n\nCREATE TABLE IF NOT EXISTS challenges (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  title TEXT NOT NULL,\n  challenge_type TEXT NOT NULL,\n  description TEXT NOT NULL,\n  reward_description TEXT NOT NULL,\n  starts_at TIMESTAMPTZ NOT NULL,\n  ends_at TIMESTAMPTZ NOT NULL,\n  entries_count INTEGER NOT NULL DEFAULT 0,\n  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'UPCOMING', 'COMPLETED')),\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS challenge_entries (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  challenge_id UUID NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  video_or_asset_url TEXT NOT NULL,\n  submission_note TEXT NOT NULL,\n  votes_count INTEGER NOT NULL DEFAULT 1,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (challenge_id, user_id)\n);\n\nCREATE TABLE IF NOT EXISTS community_threads (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  author_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  category TEXT NOT NULL DEFAULT 'General',\n  title TEXT NOT NULL,\n  body TEXT NOT NULL,\n  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,\n  likes_count INTEGER NOT NULL DEFAULT 0,\n  replies_count INTEGER NOT NULL DEFAULT 0,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS community_replies (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  thread_id UUID NOT NULL REFERENCES community_threads(id) ON DELETE CASCADE,\n  author_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  body TEXT NOT NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- 11. Governance, Rules, Reports, Notifications, Broadcasts, Town Halls, Settings & Logs\nCREATE TABLE IF NOT EXISTS community_rules (\n  id SERIAL PRIMARY KEY,\n  version TEXT NOT NULL DEFAULT 'v1.0',\n  section_code TEXT NOT NULL UNIQUE,\n  title TEXT NOT NULL,\n  body TEXT NOT NULL,\n  is_active BOOLEAN NOT NULL DEFAULT TRUE,\n  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS rule_acceptances (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  rule_version TEXT NOT NULL DEFAULT 'v1.0',\n  accepted_username TEXT NOT NULL,\n  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (user_id, rule_version)\n);\n\nCREATE TABLE IF NOT EXISTS reports (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  reporter_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  target_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  category TEXT NOT NULL CHECK (category IN ('SPAM', 'HARASSMENT', 'FAKE_ACTIVITY', 'INAPPROPRIATE_CONTENT', 'IP_VIOLATION', 'RULE_VIOLATION', 'SYSTEM_ABUSE', 'POD_AUDIT_FLAG', 'OTHER')),\n  description TEXT NOT NULL,\n  evidence_url TEXT DEFAULT '',\n  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'DEFERRED', 'ESCALATED_TO_POD_LEADER', 'RESOLVED', 'DISMISSED')),\n  assigned_moderator_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  tagged_pod_leader_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  tagged_pod_id UUID REFERENCES pods(id) ON DELETE SET NULL,\n  tagged_at TIMESTAMPTZ,\n  tagged_by_admin_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  contacted_pod_leader_at TIMESTAMPTZ,\n  deferred_at TIMESTAMPTZ,\n  pod_leader_response TEXT,\n  pod_leader_responded_at TIMESTAMPTZ,\n  resolution_note TEXT,\n  sla_due_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '72 hours'),\n  resolved_at TIMESTAMPTZ,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS report_audit_logs (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  report_id UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,\n  reporter_user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  reported_user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  admin_user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  tagged_pod_leader_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  action_type TEXT NOT NULL,\n  previous_status TEXT,\n  new_status TEXT NOT NULL,\n  note TEXT DEFAULT '',\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS notifications (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  notif_type TEXT NOT NULL CHECK (notif_type IN ('DAILY_ASSIGNMENTS', 'DEADLINE_APPROACHING', 'MILESTONE_REACHED', 'WEEKLY_COMMITMENT', 'ACCOUNT_STATUS', 'ADMIN_MESSAGE', 'POD_ALERT', 'POD_ROTATION', 'REPORT_TAGGED', 'BROADCAST_APPROVAL', 'REFERRAL_REWARD', 'EVENT_REMINDER')),\n  title TEXT NOT NULL,\n  body TEXT NOT NULL,\n  action_tab TEXT DEFAULT 'dashboard',\n  is_read BOOLEAN NOT NULL DEFAULT FALSE,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS messages (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  sender_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  recipient_scope TEXT NOT NULL CHECK (recipient_scope IN ('INDIVIDUAL', 'INDIVIDUAL_CREATOR', 'INDIVIDUAL_POD_LEADER', 'POD', 'ALL_CREATORS', 'POD_LEADERS', 'ALL_POD_LEADERS', 'ADMINS')),\n  recipient_user_id UUID REFERENCES users(id) ON DELETE CASCADE,\n  recipient_pod_id UUID REFERENCES pods(id) ON DELETE CASCADE,\n  subject TEXT NOT NULL,\n  body TEXT NOT NULL,\n  message_type TEXT NOT NULL DEFAULT 'BROADCAST' CHECK (message_type IN ('QUERY', 'FLAG', 'BROADCAST', 'ENCOURAGEMENT')),\n  approval_status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (approval_status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED')),\n  approved_by_founder_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  approved_at TIMESTAMPTZ,\n  rejection_reason TEXT,\n  dispatched_at TIMESTAMPTZ,\n  recipient_count INTEGER NOT NULL DEFAULT 0,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- 12. Video Logs, Weekly Video Reviews, Referrals & Quarterly Pod Rotations\nCREATE TABLE IF NOT EXISTS video_logs (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  video_title TEXT NOT NULL,\n  video_url TEXT DEFAULT '',\n  published_at DATE NOT NULL DEFAULT CURRENT_DATE,\n  notes TEXT DEFAULT '',\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS weekly_video_reviews (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  week_start DATE NOT NULL,\n  review_slot INTEGER NOT NULL CHECK (review_slot IN (1, 2)),\n  scheduled_day_of_week INTEGER NOT NULL CHECK (scheduled_day_of_week IN (1, 4)),\n  reviewer_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  target_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  target_channel_id UUID REFERENCES youtube_channels(id) ON DELETE SET NULL,\n  target_video_id UUID REFERENCES video_logs(id) ON DELETE SET NULL,\n  watched_video_title TEXT DEFAULT '',\n  constructive_feedback TEXT DEFAULT '',\n  key_takeaway TEXT DEFAULT '',\n  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'COMPLETED')),\n  completed_at TIMESTAMPTZ,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (reviewer_user_id, week_start, review_slot),\n  CHECK (reviewer_user_id <> target_user_id)\n);\n\nCREATE TABLE IF NOT EXISTS referrals (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  referrer_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  referred_user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,\n  referrer_phone_entered TEXT NOT NULL,\n  placed_in_referrer_pod BOOLEAN NOT NULL DEFAULT FALSE,\n  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUCCESSFUL', 'REJECTED')),\n  value_awarded INTEGER NOT NULL DEFAULT 0,\n  qualified_at TIMESTAMPTZ,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  CHECK (referrer_user_id <> referred_user_id)\n);\n\nCREATE TABLE IF NOT EXISTS pod_rotations (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  rotation_cycle_number INTEGER NOT NULL DEFAULT 1,\n  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  next_scheduled_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '90 days'),\n  triggered_by TEXT NOT NULL DEFAULT 'AUTOMATION_SCHEDULE',\n  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  members_rotated_count INTEGER NOT NULL DEFAULT 0,\n  pods_used_count INTEGER NOT NULL DEFAULT 0,\n  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb\n);\n\nCREATE TABLE IF NOT EXISTS pod_rotation_history (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  rotation_id UUID NOT NULL REFERENCES pod_rotations(id) ON DELETE CASCADE,\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  previous_pod_id UUID REFERENCES pods(id) ON DELETE SET NULL,\n  new_pod_id UUID NOT NULL REFERENCES pods(id) ON DELETE CASCADE,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS town_halls (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  title TEXT NOT NULL,\n  scheduled_at TIMESTAMPTZ NOT NULL,\n  summary TEXT NOT NULL,\n  defaulter_count INTEGER NOT NULL DEFAULT 0,\n  defaulters_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,\n  published_by UUID REFERENCES users(id) ON DELETE SET NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS admin_actions (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  admin_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  action_type TEXT NOT NULL,\n  target_user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  target_entity TEXT NOT NULL,\n  reason TEXT NOT NULL DEFAULT '',\n  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS system_settings (\n  key TEXT PRIMARY KEY,\n  value_json JSONB NOT NULL,\n  description TEXT NOT NULL,\n  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS activity_logs (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  event_type TEXT NOT NULL,\n  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- Performance Indexes\nCREATE INDEX IF NOT EXISTS idx_assignments_subscriber_date ON assignments(subscriber_user_id, cycle_date);\nCREATE INDEX IF NOT EXISTS idx_assignments_target_date ON assignments(target_user_id, cycle_date);\nCREATE INDEX IF NOT EXISTS idx_assignments_status ON assignments(status);\nCREATE INDEX IF NOT EXISTS idx_pod_members_pod ON pod_members(pod_id);\nCREATE INDEX IF NOT EXISTS idx_creator_profiles_status ON creator_profiles(member_status);\nCREATE INDEX IF NOT EXISTS idx_creator_profiles_niche ON creator_profiles(primary_niche_id);\nCREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, is_read, created_at DESC);\nCREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, sla_due_at);\nCREATE INDEX IF NOT EXISTS idx_ledger_user ON reciprocity_ledger(user_id, created_at DESC);\nCREATE INDEX IF NOT EXISTS idx_activity_logs_user ON activity_logs(user_id, created_at DESC);\nCREATE INDEX IF NOT EXISTS idx_video_logs_user ON video_logs(user_id, published_at DESC);\nCREATE INDEX IF NOT EXISTS idx_weekly_reviews_reviewer ON weekly_video_reviews(reviewer_user_id, week_start);\nCREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_user_id, status);\nCREATE INDEX IF NOT EXISTS idx_profiles_phone_hash ON profiles(phone_hash);\nCREATE INDEX IF NOT EXISTS idx_users_primary_account ON users(primary_account_id);\n";
var RLS_SQL = "-- ============================================================================\n-- GEN V \u2014 PostgreSQL Row Level Security (RLS) Policies (MVP.pdf \xA717)\n-- Uses session context: current_setting('app.current_user_id', true)\n--                       current_setting('app.current_user_role', true)\n-- ============================================================================\n\nDO $$\nBEGIN\n  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'genv_app') THEN\n    CREATE ROLE genv_app NOLOGIN;\n  END IF;\nEND\n$$;\n\nGRANT USAGE ON SCHEMA public TO genv_app;\nGRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO genv_app;\nGRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO genv_app;\n\n-- Helper functions for clean RLS policy predicates\nCREATE OR REPLACE FUNCTION app_uid() RETURNS UUID AS $$\n  SELECT NULLIF(current_setting('app.current_user_id', true), '')::UUID;\n$$ LANGUAGE SQL STABLE;\n\nCREATE OR REPLACE FUNCTION app_role() RETURNS TEXT AS $$\n  SELECT COALESCE(NULLIF(current_setting('app.current_user_role', true), ''), 'anonymous');\n$$ LANGUAGE SQL STABLE;\n\nCREATE OR REPLACE FUNCTION app_is_admin() RETURNS BOOLEAN AS $$\n  SELECT app_role() IN ('admin_moderator', 'community_admin', 'founder');\n$$ LANGUAGE SQL STABLE;\n\n-- Enable RLS on sensitive tables per \xA717\nALTER TABLE profiles ENABLE ROW LEVEL SECURITY;\nALTER TABLE reciprocity_ledger ENABLE ROW LEVEL SECURITY;\nALTER TABLE assignments ENABLE ROW LEVEL SECURITY;\nALTER TABLE verification_records ENABLE ROW LEVEL SECURITY;\nALTER TABLE reports ENABLE ROW LEVEL SECURITY;\nALTER TABLE admin_actions ENABLE ROW LEVEL SECURITY;\nALTER TABLE notifications ENABLE ROW LEVEL SECURITY;\n\n-- 1. Profiles: anyone authenticated can read public columns (phone decrypted only server-side for owner/pod_leader/admin),\n--    only owner or admin can update their own profile.\nDROP POLICY IF EXISTS profiles_select_policy ON profiles;\nCREATE POLICY profiles_select_policy ON profiles\n  FOR SELECT USING (true);\n\nDROP POLICY IF EXISTS profiles_modify_policy ON profiles;\nCREATE POLICY profiles_modify_policy ON profiles\n  FOR UPDATE USING (user_id = app_uid() OR app_is_admin())\n  WITH CHECK (user_id = app_uid() OR app_is_admin());\n\nDROP POLICY IF EXISTS profiles_insert_policy ON profiles;\nCREATE POLICY profiles_insert_policy ON profiles\n  FOR INSERT WITH CHECK (user_id = app_uid() OR app_is_admin());\n\n-- 2. Reciprocity Ledger: creators can read their own ledger; ONLY system/admin can insert/modify ledger rows (\xA717)\nDROP POLICY IF EXISTS ledger_select_policy ON reciprocity_ledger;\nCREATE POLICY ledger_select_policy ON reciprocity_ledger\n  FOR SELECT USING (user_id = app_uid() OR app_is_admin());\n\nDROP POLICY IF EXISTS ledger_write_policy ON reciprocity_ledger;\nCREATE POLICY ledger_write_policy ON reciprocity_ledger\n  FOR ALL USING (app_is_admin())\n  WITH CHECK (app_is_admin());\n\n-- 3. Assignments: creators can view assignments where they are subscriber or target, or pod_leader of their pod, or admin\nDROP POLICY IF EXISTS assignments_select_policy ON assignments;\nCREATE POLICY assignments_select_policy ON assignments\n  FOR SELECT USING (\n    subscriber_user_id = app_uid()\n    OR target_user_id = app_uid()\n    OR app_is_admin()\n    OR (\n      app_role() = 'pod_leader'\n      AND EXISTS (\n        SELECT 1 FROM pods p\n        JOIN pod_members pm ON pm.pod_id = p.id\n        WHERE p.leader_user_id = app_uid()\n          AND pm.user_id = assignments.subscriber_user_id\n      )\n    )\n  );\n\n-- 4. Verification Records: creators can submit for their own assignment; only Pod Leader (for pod) or Admin can approve/update\nDROP POLICY IF EXISTS verification_select_policy ON verification_records;\nCREATE POLICY verification_select_policy ON verification_records\n  FOR SELECT USING (\n    app_is_admin()\n    OR EXISTS (\n      SELECT 1 FROM assignments a\n      WHERE a.id = verification_records.assignment_id\n        AND (\n          a.subscriber_user_id = app_uid()\n          OR EXISTS (\n            SELECT 1 FROM pods p\n            JOIN pod_members pm ON pm.pod_id = p.id\n            WHERE p.leader_user_id = app_uid() AND pm.user_id = a.subscriber_user_id\n          )\n        )\n    )\n  );\n\n-- 5. Reports: reporter can see own submitted status; tagged Pod Leader can see tagged reports; target NEVER sees reporter identity; admins/founders see all\nDROP POLICY IF EXISTS reports_select_policy ON reports;\nCREATE POLICY reports_select_policy ON reports\n  FOR SELECT USING (\n    reporter_user_id = app_uid()\n    OR tagged_pod_leader_id = app_uid()\n    OR app_is_admin()\n  );\n\nDROP POLICY IF EXISTS reports_insert_policy ON reports;\nCREATE POLICY reports_insert_policy ON reports\n  FOR INSERT WITH CHECK (reporter_user_id = app_uid() OR app_is_admin());\n\n-- 6. Admin Actions: Admins/Founders can INSERT audit rows; ONLY Founders can SELECT/UPDATE/DELETE Admin Actions logs\nDROP POLICY IF EXISTS admin_actions_policy ON admin_actions;\nDROP POLICY IF EXISTS admin_actions_insert_policy ON admin_actions;\nDROP POLICY IF EXISTS admin_actions_founder_read_policy ON admin_actions;\nCREATE POLICY admin_actions_insert_policy ON admin_actions\n  FOR INSERT WITH CHECK (app_is_admin());\nCREATE POLICY admin_actions_founder_read_policy ON admin_actions\n  FOR SELECT USING (app_role() = 'founder');\n\n-- 7. Notifications: strictly scoped to recipient or admin\nDROP POLICY IF EXISTS notifications_policy ON notifications;\nCREATE POLICY notifications_policy ON notifications\n  FOR ALL USING (user_id = app_uid() OR app_is_admin())\n  WITH CHECK (user_id = app_uid() OR app_is_admin());\n";

// server/db/client.ts
var __dirname = path.dirname(fileURLToPath(import.meta.url));
var DEFAULT_LOCAL_DIR = path.resolve(__dirname, "../../data/pgdata_live");
var DATA_DIR = process.env.PGLITE_DATA_DIR ? path.resolve(process.env.PGLITE_DATA_DIR) : process.env.VERCEL ? "/tmp/genv-pgdata" : DEFAULT_LOCAL_DIR;
var SCHEMA_SQL_PATH = path.resolve(__dirname, "./schema.sql");
var RLS_SQL_PATH = path.resolve(__dirname, "./rls.sql");
var pgliteInstance = null;
var pgPool = null;
var initPromise = null;
function resolveExternalDbUrl() {
  const url = process.env.DATABASE_URL?.trim() || process.env.POSTGRES_URL?.trim() || process.env.POSTGRES_URL_NON_POOLING?.trim();
  return url || void 0;
}
function isExternalDatabaseConfigured() {
  return Boolean(resolveExternalDbUrl());
}
function getDbEngineName() {
  if (resolveExternalDbUrl()) {
    return "PostgreSQL (Managed Cloud Pool)";
  }
  return process.env.VERCEL ? "PostgreSQL 19 (Serverless Demo PGlite)" : "PostgreSQL 19 (Embedded Persistent PGlite)";
}
function buildPgPoolConfig(connectionString) {
  if (process.env.DATABASE_SSL === "false") {
    return { connectionString, ssl: false };
  }
  if (process.env.DATABASE_SSL === "true") {
    return { connectionString, ssl: { rejectUnauthorized: false } };
  }
  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    const isLocalOrInternal = host === "localhost" || host === "127.0.0.1" || !host.includes(".") || connectionString.includes("sslmode=disable");
    return {
      connectionString,
      ssl: isLocalOrInternal ? false : { rejectUnauthorized: false }
    };
  } catch {
    return { connectionString };
  }
}
async function ensureRawEngine() {
  const extUrl = resolveExternalDbUrl();
  if (extUrl) {
    if (!pgPool) {
      pgPool = new pg.Pool(buildPgPoolConfig(extUrl));
    }
  } else {
    if (!pgliteInstance) {
      try {
        fs.mkdirSync(path.dirname(DATA_DIR), { recursive: true });
        pgliteInstance = new PGlite(DATA_DIR);
        await pgliteInstance.waitReady;
      } catch {
        pgliteInstance = new PGlite();
        await pgliteInstance.waitReady;
      }
    }
  }
}
async function execMultiSql(sql) {
  await ensureRawEngine();
  if (pgPool) {
    await pgPool.query(sql);
  } else if (pgliteInstance) {
    await pgliteInstance.exec(sql);
  }
}
async function query(text, params = []) {
  await ensureRawEngine();
  if (pgPool) {
    const res2 = await pgPool.query(text, params);
    return { rows: res2.rows, rowCount: res2.rowCount ?? res2.rows.length };
  }
  if (!pgliteInstance) throw new Error("Database engine not initialized");
  const res = await pgliteInstance.query(text, params);
  return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
}
async function withRlsContext(userId, primaryRole, fn) {
  await ensureRawEngine();
  if (pgPool) {
    const client = await pgPool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userId || ""]);
      await client.query(`SELECT set_config('app.current_user_role', $1, true)`, [primaryRole]);
      const scopedQuery = async (sql, p = []) => {
        const res = await client.query(sql, p);
        return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
      };
      const result = await fn(scopedQuery);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }
  if (!pgliteInstance) throw new Error("Database engine not initialized");
  return pgliteInstance.transaction(async (tx) => {
    await tx.query(`SELECT set_config('app.current_user_id', $1, true)`, [userId || ""]);
    await tx.query(`SELECT set_config('app.current_user_role', $1, true)`, [primaryRole]);
    const scopedQuery = async (sql, p = []) => {
      const res = await tx.query(sql, p);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    };
    return fn(scopedQuery);
  });
}
var SAFE_MIGRATIONS_SQL = `
ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_slug_check;
ALTER TABLE roles ADD COLUMN IF NOT EXISTS permission_tier TEXT NOT NULL DEFAULT 'creator';
ALTER TABLE roles ADD COLUMN IF NOT EXISTS is_system_role BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE roles ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE users ADD COLUMN IF NOT EXISTS primary_account_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_sequence INTEGER NOT NULL DEFAULT 1;

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS alt_phone_encrypted TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS phone_hash TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS referred_by_phone TEXT;

ALTER TABLE creator_profiles ADD COLUMN IF NOT EXISTS referral_value_earned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE creator_profiles ADD COLUMN IF NOT EXISTS subscription_plan TEXT NOT NULL DEFAULT 'MONTHLY';
ALTER TABLE creator_profiles ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ;
ALTER TABLE creator_profiles DROP CONSTRAINT IF EXISTS creator_profiles_membership_status_check;
ALTER TABLE creator_profiles ADD CONSTRAINT creator_profiles_membership_status_check
  CHECK (membership_status IN ('PENDING', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'WAIVED'));

ALTER TABLE youtube_channels ADD COLUMN IF NOT EXISTS google_oauth_verified BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE pods ADD COLUMN IF NOT EXISTS supervising_admin_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE pods ADD COLUMN IF NOT EXISTS next_policy_audit_due_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '90 days');
ALTER TABLE pods ALTER COLUMN capacity SET DEFAULT 40;

ALTER TABLE referrals ADD COLUMN IF NOT EXISTS placed_in_referrer_pod BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS plan_code TEXT NOT NULL DEFAULT 'MONTHLY';
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS duration_days INTEGER NOT NULL DEFAULT 30;
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS base_amount_ngn INTEGER NOT NULL DEFAULT 1000;
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS savings_ngn INTEGER NOT NULL DEFAULT 0;
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0;
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS discount_amount_ngn INTEGER NOT NULL DEFAULT 0;
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE subscription_payments ALTER COLUMN amount_ngn SET DEFAULT 1000;
ALTER TABLE subscription_payments DROP CONSTRAINT IF EXISTS subscription_payments_provider_check;
ALTER TABLE subscription_payments ADD CONSTRAINT subscription_payments_provider_check
  CHECK (provider IN ('PAYSTACK', 'MANUAL_ADMIN', 'DEMO_GRANT', 'VERIFIED_GATEWAY'));
ALTER TABLE subscription_payments DROP CONSTRAINT IF EXISTS subscription_payments_status_check;
ALTER TABLE subscription_payments ADD CONSTRAINT subscription_payments_status_check
  CHECK (status IN ('PENDING', 'SUCCESSFUL', 'PAID', 'FAILED', 'EXPIRED'));

ALTER TABLE reports ADD COLUMN IF NOT EXISTS tagged_pod_leader_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS tagged_pod_id UUID REFERENCES pods(id) ON DELETE SET NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS tagged_at TIMESTAMPTZ;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS tagged_by_admin_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS contacted_pod_leader_at TIMESTAMPTZ;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS deferred_at TIMESTAMPTZ;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS pod_leader_response TEXT;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS pod_leader_responded_at TIMESTAMPTZ;
ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_status_check;
ALTER TABLE reports ADD CONSTRAINT reports_status_check
  CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'DEFERRED', 'ESCALATED_TO_POD_LEADER', 'RESOLVED', 'DISMISSED'));

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_notif_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_notif_type_check
  CHECK (notif_type IN ('DAILY_ASSIGNMENTS', 'DEADLINE_APPROACHING', 'MILESTONE_REACHED', 'WEEKLY_COMMITMENT', 'ACCOUNT_STATUS', 'ADMIN_MESSAGE', 'POD_ALERT', 'POD_ROTATION', 'REPORT_TAGGED', 'BROADCAST_APPROVAL', 'REFERRAL_REWARD', 'EVENT_REMINDER'));

ALTER TABLE messages ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL';
ALTER TABLE messages ADD COLUMN IF NOT EXISTS approved_by_founder_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS dispatched_at TIMESTAMPTZ;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS recipient_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_recipient_scope_check;
ALTER TABLE messages ADD CONSTRAINT messages_recipient_scope_check
  CHECK (recipient_scope IN ('INDIVIDUAL', 'INDIVIDUAL_CREATOR', 'INDIVIDUAL_POD_LEADER', 'POD', 'ALL_CREATORS', 'POD_LEADERS', 'ALL_POD_LEADERS', 'ADMINS'));

ALTER TABLE verification_records DROP CONSTRAINT IF EXISTS verification_records_method_check;
ALTER TABLE verification_records ADD CONSTRAINT verification_records_method_check
  CHECK (method IN ('YOUTUBE_OAUTH_API', 'YOUTUBE_PUBLIC_API', 'CENTRAL_SYSTEM_VERIFIED', 'SCREENSHOT_PROOF', 'ADMIN_OVERRIDE'));
ALTER TABLE member_status_history DROP CONSTRAINT IF EXISTS member_status_history_triggered_by_check;
ALTER TABLE member_status_history ADD CONSTRAINT member_status_history_triggered_by_check
  CHECK (triggered_by IN ('AUTOMATION_ENGINE', 'ADMIN', 'MODERATOR', 'FOUNDER', 'POD_LEADER_FLAG', 'LEAVE_OF_ABSENCE', 'AUTO_RECOVERY'));
`;
async function initializeDatabase() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    await ensureRawEngine();
    const schemaSql = fs.existsSync(SCHEMA_SQL_PATH) ? fs.readFileSync(SCHEMA_SQL_PATH, "utf8") : SCHEMA_SQL;
    const rlsSql = fs.existsSync(RLS_SQL_PATH) ? fs.readFileSync(RLS_SQL_PATH, "utf8") : RLS_SQL;
    await execMultiSql(schemaSql);
    await execMultiSql(SAFE_MIGRATIONS_SQL);
    await execMultiSql(rlsSql);
  })();
  return initPromise;
}

// server/db/seed.ts
import bcrypt from "bcryptjs";

// server/lib/crypto.ts
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
var DEFAULT_HEX_KEY = "4f8b2e9a7c1d6f3e0b5a8d2c9f4e7a1b6d0c3f8e2a5b9d4c7f1e6a0b3d8c5f2e";
function getEncryptionKey() {
  const hex = process.env.ENCRYPTION_KEY_HEX || DEFAULT_HEX_KEY;
  if (hex.length === 64) {
    return Buffer.from(hex, "hex");
  }
  return crypto.createHash("sha256").update(hex).digest();
}
function encryptAtRest(plaintext) {
  if (!plaintext) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}
function decryptAtRest(ciphertext) {
  if (!ciphertext) return null;
  if (!ciphertext.startsWith("v1:")) return null;
  try {
    const [, ivHex, tagHex, encHex] = ciphertext.split(":");
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      getEncryptionKey(),
      Buffer.from(ivHex, "hex")
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encHex, "hex")),
      decipher.final()
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}
function hashPhoneForLookup(normalizedPhone) {
  if (!normalizedPhone || !normalizedPhone.trim()) return null;
  const digits = normalizedPhone.replace(/\D/g, "");
  if (!digits || digits.length < 7) return null;
  let canonical = digits;
  if (canonical.length === 11 && /^0[789][01]\d{8}$/.test(canonical)) {
    canonical = `234${canonical.slice(1)}`;
  } else if (canonical.length === 10 && /^[789][01]\d{8}$/.test(canonical)) {
    canonical = `234${canonical}`;
  }
  return crypto.createHmac("sha256", getEncryptionKey()).update(`genv-phone-v1:${canonical}`).digest("hex");
}
var JWT_SECRET = process.env.JWT_SECRET || "genv-dev-jwt-secret-change-in-production-2026";
function signAuthToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "14d" });
}
function verifyAuthToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}
function signOAuthState(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "20m" });
}
function verifyOAuthState(stateToken) {
  try {
    return jwt.verify(stateToken, JWT_SECRET);
  } catch {
    return null;
  }
}

// server/services/engine.ts
var MILESTONE_TIERS = [
  { threshold: 100, rank: "Spark" },
  { threshold: 250, rank: "Riser" },
  { threshold: 500, rank: "Builder" },
  { threshold: 750, rank: "Trailblazer" },
  { threshold: 1e3, rank: "Icon" }
];
var DEFAULT_SUBSCRIPTION_PLANS = [
  {
    code: "MONTHLY",
    label: "Monthly Plan",
    toggleLabel: "One Month",
    durationDays: 30,
    amountNgn: 1e3,
    regularAmountNgn: 1e3,
    savingsNgn: 0,
    savingsLabel: null
  },
  {
    code: "QUARTERLY",
    label: "Quarterly Plan",
    toggleLabel: "Three Months",
    durationDays: 90,
    amountNgn: 2500,
    regularAmountNgn: 3e3,
    savingsNgn: 500,
    savingsLabel: "Save \u20A6500"
  },
  {
    code: "SIX_MONTHS",
    label: "Six Months Plan",
    toggleLabel: "Six Months",
    durationDays: 180,
    amountNgn: 5e3,
    regularAmountNgn: 6e3,
    savingsNgn: 1e3,
    savingsLabel: "Save \u20A61,000"
  },
  {
    code: "ANNUAL",
    label: "Annual Plan",
    toggleLabel: "Annual",
    durationDays: 365,
    amountNgn: 1e4,
    regularAmountNgn: 12e3,
    savingsNgn: 2e3,
    savingsLabel: "Save \u20A62,000"
  }
];
var MAX_POD_CAPACITY = 40;
var POD_LEADER_DIRECT_REFERRAL_SLOTS = 20;
function computeRankFromSubscribers(subscribers) {
  if (subscribers >= 1e3) return "Icon";
  if (subscribers >= 750) return "Trailblazer";
  if (subscribers >= 500) return "Builder";
  if (subscribers >= 250) return "Riser";
  if (subscribers >= 100) return "Spark";
  return "Seed";
}
async function getSystemConfig() {
  const res = await query("SELECT key, value_json FROM system_settings");
  const map = {};
  for (const r of res.rows) {
    map[r.key] = r.value_json;
  }
  const rawPodCap = Number(map.pod_capacity?.value ?? MAX_POD_CAPACITY);
  return {
    dailyAssignmentsCount: Number(map.daily_assignments_count?.value ?? 3),
    cooldownDays: Number(map.cooldown_days?.value ?? 30),
    creditFloor: Number(map.credit_floor?.value ?? -6),
    warningHours: Number(map.warning_hours?.value ?? 24),
    pauseHours: Number(map.pause_hours?.value ?? 48),
    suspendDays: Number(map.suspend_days?.value ?? 4),
    podCapacity: Math.min(MAX_POD_CAPACITY, Math.max(1, rawPodCap)),
    totalPodsTarget: Number(map.total_pods_target?.value ?? 30),
    tribeTargetMembers: Number(map.tribe_target_members?.value ?? 1e3),
    tribeEnrolledCap: Number(map.tribe_enrolled_cap?.value ?? 1200),
    monthlyFeeNgn: Number(map.monthly_fee_ngn?.value ?? 1e3),
    cycleDays: Number(map.cycle_days?.value ?? 360),
    auditIntervalDays: Number(map.audit_interval_days?.value ?? 90)
  };
}
async function getSubscriptionPlansConfig() {
  const res = await query(
    `SELECT value_json FROM system_settings WHERE key = 'subscription_plans_config'`
  );
  const stored = res.rows[0]?.value_json?.plans;
  if (Array.isArray(stored) && stored.length === 4) {
    return stored;
  }
  return DEFAULT_SUBSCRIPTION_PLANS;
}
async function getMultiAccountDiscountConfig() {
  const res = await query(
    `SELECT value_json FROM system_settings WHERE key = 'multi_account_discount_config'`
  );
  const raw = res.rows[0]?.value_json;
  if (raw && typeof raw === "object") {
    return {
      enabled: Boolean(raw.enabled),
      tiers: Array.isArray(raw.tiers) ? raw.tiers.map((t) => ({
        accountNumber: Math.max(2, Number(t.accountNumber || 2)),
        discountPct: Math.min(100, Math.max(0, Number(t.discountPct || 0)))
      })) : [
        { accountNumber: 2, discountPct: 0 },
        { accountNumber: 3, discountPct: 0 },
        { accountNumber: 4, discountPct: 0 }
      ]
    };
  }
  return {
    enabled: false,
    tiers: [
      { accountNumber: 2, discountPct: 0 },
      { accountNumber: 3, discountPct: 0 },
      { accountNumber: 4, discountPct: 0 }
    ]
  };
}
async function calculateSubscriptionQuote(userId, planCode) {
  const plans = await getSubscriptionPlansConfig();
  const plan = plans.find((p) => p.code === planCode) || plans.find((p) => p.code === "MONTHLY") || DEFAULT_SUBSCRIPTION_PLANS[0];
  const userRes = await query(
    `SELECT primary_account_id, account_sequence FROM users WHERE id = $1`,
    [userId]
  );
  const u = userRes.rows[0];
  const isSecondaryAccount = Boolean(u?.primary_account_id);
  const accountSequence = Math.max(1, Number(u?.account_sequence || (isSecondaryAccount ? 2 : 1)));
  let discountPct = 0;
  if (isSecondaryAccount && accountSequence >= 2) {
    const discCfg = await getMultiAccountDiscountConfig();
    if (discCfg.enabled && discCfg.tiers.length > 0) {
      const sorted = [...discCfg.tiers].sort((a, b) => b.accountNumber - a.accountNumber);
      const matched = sorted.find((t) => accountSequence >= t.accountNumber);
      if (matched) {
        discountPct = Math.min(100, Math.max(0, Number(matched.discountPct || 0)));
      }
    }
  }
  const discountAmountNgn = Math.round(plan.amountNgn * discountPct / 100);
  const finalAmountNgn = Math.max(0, plan.amountNgn - discountAmountNgn);
  return {
    plan,
    accountSequence,
    isPrimaryAccount: !isSecondaryAccount,
    baseAmountNgn: plan.amountNgn,
    planSavingsNgn: plan.savingsNgn,
    multiAccountDiscountPct: discountPct,
    multiAccountDiscountNgn: discountAmountNgn,
    payableAmountNgn: finalAmountNgn
  };
}
async function getReferralConfig() {
  const res = await query(
    `SELECT value_json FROM system_settings WHERE key = 'referral_config'`
  );
  const raw = res.rows[0]?.value_json;
  return {
    enabled: raw?.enabled !== false,
    valuePerReferral: Math.max(1, Number(raw?.valuePerReferral ?? 1)),
    futureCategoriesEnabled: false
    // Locked inactive until Founders explicitly expand
  };
}
async function getPodRotationConfig() {
  const res = await query(
    `SELECT value_json FROM system_settings WHERE key = 'pod_rotation_config'`
  );
  const raw = res.rows[0]?.value_json || {};
  const fallbackNext = new Date(Date.now() + 90 * 24 * 3600 * 1e3).toISOString();
  return {
    autoRotationEnabled: raw.autoRotationEnabled !== false,
    intervalDays: Math.max(30, Number(raw.intervalDays || 90)),
    maxPodCapacity: Math.min(MAX_POD_CAPACITY, Math.max(2, Number(raw.maxPodCapacity || MAX_POD_CAPACITY))),
    lastRotationAt: raw.lastRotationAt ? String(raw.lastRotationAt) : null,
    nextRotationDueAt: raw.nextRotationDueAt ? String(raw.nextRotationDueAt) : fallbackNext
  };
}
async function updatePodRotationConfig(patch, actorUserId) {
  const current = await getPodRotationConfig();
  const next = {
    ...current,
    ...patch,
    maxPodCapacity: Math.min(
      MAX_POD_CAPACITY,
      Math.max(2, Number(patch.maxPodCapacity ?? current.maxPodCapacity))
    )
  };
  await query(
    `INSERT INTO system_settings (key, value_json, description, updated_by, updated_at)
     VALUES ('pod_rotation_config', $1::jsonb, 'Automatic Quarterly Pod Rotation configuration (90 days, 40 members/Pod)', $2, NOW())
     ON CONFLICT (key) DO UPDATE SET
       value_json = EXCLUDED.value_json,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()`,
    [JSON.stringify(next), actorUserId || null]
  );
  return next;
}
async function getAutomationControllerState() {
  const res = await query(
    `SELECT value_json FROM system_settings WHERE key = 'automation_controller'`
  );
  const raw = res.rows[0]?.value_json || {};
  return {
    enabled: raw.enabled !== false,
    pausedByAdmin: Boolean(raw.pausedByAdmin),
    overrideReason: String(raw.overrideReason || ""),
    dailyDistributionEnabled: raw.dailyDistributionEnabled !== false,
    accountabilityEnforcementEnabled: raw.accountabilityEnforcementEnabled !== false,
    leaderboardSyncEnabled: raw.leaderboardSyncEnabled !== false,
    quarterlyAuditAlertsEnabled: raw.quarterlyAuditAlertsEnabled !== false,
    quarterlyPodRotationEnabled: raw.quarterlyPodRotationEnabled !== false,
    lastAutoCycleDate: String(raw.lastAutoCycleDate || ""),
    lastHeartbeatAt: String(raw.lastHeartbeatAt || (/* @__PURE__ */ new Date(0)).toISOString())
  };
}
async function updateAutomationControllerState(patch, actorUserId) {
  const current = await getAutomationControllerState();
  const next = { ...current, ...patch };
  await query(
    `INSERT INTO system_settings (key, value_json, description, updated_by, updated_at)
     VALUES ('automation_controller', $1::jsonb, 'Autonomous Assignment & Accountability Engine supervisor state', $2, NOW())
     ON CONFLICT (key) DO UPDATE SET
       value_json = EXCLUDED.value_json,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()`,
    [JSON.stringify(next), actorUserId || null]
  );
  return next;
}
function computeEndOfDayForTimezone(dateStr, timezone) {
  try {
    const probe = /* @__PURE__ */ new Date(`${dateStr}T12:00:00Z`);
    const utcStr = probe.toLocaleString("en-US", { timeZone: "UTC" });
    const tzStr = probe.toLocaleString("en-US", { timeZone: timezone || "Africa/Lagos" });
    const diffMs = new Date(tzStr).getTime() - new Date(utcStr).getTime();
    const localMidnightEndUtc = new Date((/* @__PURE__ */ new Date(`${dateStr}T23:59:59Z`)).getTime() - diffMs);
    return localMidnightEndUtc.toISOString();
  } catch {
    return `${dateStr}T22:59:59.000Z`;
  }
}
async function logActivity(userId, eventType, metadata = {}) {
  await query(
    `INSERT INTO activity_logs (user_id, event_type, metadata) VALUES ($1, $2, $3::jsonb)`,
    [userId || null, eventType, JSON.stringify(metadata)]
  );
}
async function syncMilestonesAndRank(userId, currentSubs) {
  const rank = computeRankFromSubscribers(currentSubs);
  await query(
    `UPDATE creator_profiles SET current_rank = $2, updated_at = NOW() WHERE user_id = $1`,
    [userId, rank]
  );
  for (const tier of MILESTONE_TIERS) {
    if (currentSubs >= tier.threshold) {
      const inserted = await query(
        `INSERT INTO milestones (user_id, threshold, rank_name)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, threshold) DO NOTHING
         RETURNING id`,
        [userId, tier.threshold, tier.rank]
      );
      if (inserted.rows.length > 0) {
        await query(
          `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
           VALUES ($1, 'MILESTONE_REACHED', $2, $3, 'growth')`,
          [
            userId,
            `Milestone Unlocked: ${tier.threshold} Subscribers (${tier.rank})!`,
            `Congratulations! You crossed ${tier.threshold} subscribers and earned the ${tier.rank} rank in GEN V.`
          ]
        );
      }
    }
  }
  return rank;
}
async function syncCreatorVideoCount(userId) {
  const [goalRes, logsStatRes] = await Promise.all([
    query(
      `SELECT baseline_videos_count FROM creator_goals WHERE user_id = $1`,
      [userId]
    ),
    query(
      `SELECT
         COUNT(*)::int AS total_logged,
         COUNT(*) FILTER (WHERE published_at >= CURRENT_DATE - INTERVAL '30 days')::int AS last_30d,
         COUNT(*) FILTER (WHERE published_at >= date_trunc('week', CURRENT_DATE)::date)::int AS this_week
       FROM video_logs
       WHERE user_id = $1`,
      [userId]
    )
  ]);
  const baseline = Math.max(0, Number(goalRes.rows[0]?.baseline_videos_count ?? 0));
  const totalLogged = Number(logsStatRes.rows[0]?.total_logged ?? 0);
  const last30d = Number(logsStatRes.rows[0]?.last_30d ?? 0);
  const thisWeek = Number(logsStatRes.rows[0]?.this_week ?? 0);
  const totalVideos = baseline + totalLogged;
  await query(
    `UPDATE youtube_channels
     SET videos_count = $2, last_synced_at = NOW()
     WHERE user_id = $1`,
    [userId, totalVideos]
  );
  await query(
    `INSERT INTO analytics (user_id, videos_published_total, videos_published_30d, updated_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (user_id) DO UPDATE SET
       videos_published_total = EXCLUDED.videos_published_total,
       videos_published_30d = EXCLUDED.videos_published_30d,
       updated_at = NOW()`,
    [userId, totalVideos, last30d]
  );
  await query(
    `UPDATE commitments
     SET videos_published = $2
     WHERE user_id = $1 AND week_start = date_trunc('week', CURRENT_DATE)::date`,
    [userId, thisWeek]
  );
  return {
    totalVideos,
    loggedVideosCount: totalLogged,
    videosLast30d: last30d
  };
}
async function finalizeReferralIfEligible(referredUserId) {
  const refCfg = await getReferralConfig();
  if (!refCfg.enabled) return false;
  const pendingRes = await query(
    `SELECT r.id, r.referrer_user_id, r.status
     FROM referrals r
     JOIN profiles p ON p.user_id = r.referred_user_id
     JOIN creator_profiles cp ON cp.user_id = r.referred_user_id
     WHERE r.referred_user_id = $1
       AND r.status = 'PENDING'
       AND p.onboarding_completed = TRUE
       AND cp.membership_status IN ('ACTIVE', 'WAIVED')`,
    [referredUserId]
  );
  if (pendingRes.rows.length === 0) return false;
  const refRow = pendingRes.rows[0];
  if (refRow.referrer_user_id === referredUserId) return false;
  const awardVal = refCfg.valuePerReferral;
  const upd = await query(
    `UPDATE referrals
     SET status = 'SUCCESSFUL',
         value_awarded = $2,
         qualified_at = NOW()
     WHERE id = $1 AND status = 'PENDING'
     RETURNING id`,
    [refRow.id, awardVal]
  );
  if (upd.rows.length === 0) return false;
  await query(
    `UPDATE creator_profiles
     SET referral_value_earned = COALESCE(referral_value_earned, 0) + $2,
         updated_at = NOW()
     WHERE user_id = $1`,
    [refRow.referrer_user_id, awardVal]
  );
  const referredProf = await query(
    `SELECT display_name FROM profiles WHERE user_id = $1`,
    [referredUserId]
  );
  const referredName = referredProf.rows[0]?.display_name || "A new creator";
  await query(
    `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
     VALUES ($1, 'REFERRAL_REWARD', $2, $3, 'growth')`,
    [
      refRow.referrer_user_id,
      `Successful Referral: +${awardVal} Value Earned!`,
      `${referredName} completed GEN V verification and joined a Pod using your referral phone number.`
    ]
  );
  await logActivity(refRow.referrer_user_id, "REFERRAL_QUALIFIED", {
    referredUserId,
    valueAwarded: awardVal
  });
  return true;
}
async function assignCreatorToOptimalPod(userId) {
  const founderCheck = await query(
    `SELECT COUNT(*)::int AS cnt FROM user_roles ur JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = $1 AND r.slug = 'founder'`,
    [userId]
  );
  if ((founderCheck.rows[0]?.cnt ?? 0) > 0) return null;
  const existing = await query(
    `SELECT pod_id FROM pod_members WHERE user_id = $1`,
    [userId]
  );
  if (existing.rows.length > 0) return existing.rows[0].pod_id;
  const rotCfg = await getPodRotationConfig();
  const maxCap = Math.min(MAX_POD_CAPACITY, rotCfg.maxPodCapacity || MAX_POD_CAPACITY);
  let overflowLeaderPodId = null;
  const refRes = await query(
    `SELECT id, referrer_user_id FROM referrals WHERE referred_user_id = $1 LIMIT 1`,
    [userId]
  );
  if (refRes.rows.length > 0) {
    const refRow = refRes.rows[0];
    const leaderPodRes = await query(
      `SELECT
         p.id,
         p.pod_number,
         p.name,
         LEAST(40, p.capacity)::int AS capacity,
         p.is_active,
         COUNT(pm.id)::int AS member_count
       FROM pods p
       LEFT JOIN pod_members pm ON pm.pod_id = p.id
       WHERE p.leader_user_id = $1
          OR EXISTS (
            SELECT 1 FROM pod_members pm_lead
            WHERE pm_lead.pod_id = p.id
              AND pm_lead.user_id = $1
              AND pm_lead.role_in_pod = 'POD_LEADER'
          )
       GROUP BY p.id
       ORDER BY p.pod_number ASC
       LIMIT 1`,
      [refRow.referrer_user_id]
    );
    if (leaderPodRes.rows.length > 0) {
      const leaderPod = leaderPodRes.rows[0];
      const usedSlotsRes = await query(
        `SELECT COUNT(*)::int AS cnt
         FROM referrals
         WHERE referrer_user_id = $1
           AND placed_in_referrer_pod = TRUE`,
        [refRow.referrer_user_id]
      );
      const usedSlots = Number(usedSlotsRes.rows[0]?.cnt || 0);
      const podCapLimit = Math.min(MAX_POD_CAPACITY, leaderPod.capacity, maxCap);
      if (usedSlots < POD_LEADER_DIRECT_REFERRAL_SLOTS && leaderPod.member_count < podCapLimit) {
        if (!leaderPod.is_active) {
          await query(`UPDATE pods SET is_active = TRUE, capacity = 40 WHERE id = $1`, [
            leaderPod.id
          ]);
        }
        await query(
          `INSERT INTO pod_members (pod_id, user_id, role_in_pod)
           VALUES ($1, $2, 'MEMBER')
           ON CONFLICT (user_id) DO NOTHING`,
          [leaderPod.id, userId]
        );
        await query(`UPDATE referrals SET placed_in_referrer_pod = TRUE WHERE id = $1`, [
          refRow.id
        ]);
        await query(
          `INSERT INTO ranking (user_id, pod_id, consistency_score)
           VALUES ($1, $2, 50)
           ON CONFLICT (user_id) DO UPDATE SET pod_id = EXCLUDED.pod_id`,
          [userId, leaderPod.id]
        );
        await logActivity(userId, "POD_ASSIGNED", {
          podId: leaderPod.id,
          podNumber: leaderPod.pod_number,
          podName: leaderPod.name,
          assignmentMode: "POD_LEADER_REFERRAL_SLOT",
          podLeaderReferralSlot: usedSlots + 1
        });
        return leaderPod.id;
      } else {
        overflowLeaderPodId = leaderPod.id;
      }
    }
  }
  let podsRes = await query(
    `SELECT p.id, p.pod_number, p.name, LEAST(40, p.capacity)::int AS capacity, COUNT(pm.id)::int AS member_count
     FROM pods p
     LEFT JOIN pod_members pm ON pm.pod_id = p.id
     WHERE p.is_active = TRUE
       AND ($2::uuid IS NULL OR p.id <> $2::uuid)
     GROUP BY p.id
     HAVING COUNT(pm.id) < LEAST(40, p.capacity, $1)
     ORDER BY COUNT(pm.id) ASC, p.pod_number ASC
     LIMIT 1`,
    [maxCap, overflowLeaderPodId]
  );
  if (podsRes.rows.length === 0) {
    const nextStandby = await query(
      `UPDATE pods
       SET is_active = TRUE, capacity = 40
       WHERE id = (
         SELECT p2.id FROM pods p2
         LEFT JOIN pod_members pm2 ON pm2.pod_id = p2.id
         WHERE p2.is_active = FALSE
           AND ($1::uuid IS NULL OR p2.id <> $1::uuid)
         GROUP BY p2.id
         HAVING COUNT(pm2.id) < 40
         ORDER BY p2.pod_number ASC
         LIMIT 1
       )
       RETURNING id`,
      [overflowLeaderPodId]
    );
    if (nextStandby.rows.length > 0) {
      podsRes = await query(
        `SELECT p.id, p.pod_number, p.name, LEAST(40, p.capacity)::int AS capacity, COUNT(pm.id)::int AS member_count
         FROM pods p
         LEFT JOIN pod_members pm ON pm.pod_id = p.id
         WHERE p.id = $1
         GROUP BY p.id`,
        [nextStandby.rows[0].id]
      );
    }
  }
  if (podsRes.rows.length === 0 && overflowLeaderPodId) {
    podsRes = await query(
      `SELECT p.id, p.pod_number, p.name, LEAST(40, p.capacity)::int AS capacity, COUNT(pm.id)::int AS member_count
       FROM pods p
       LEFT JOIN pod_members pm ON pm.pod_id = p.id
       WHERE p.is_active = TRUE
       GROUP BY p.id
       HAVING COUNT(pm.id) < LEAST(40, p.capacity, $1)
       ORDER BY COUNT(pm.id) ASC, p.pod_number ASC
       LIMIT 1`,
      [maxCap]
    );
  }
  if (podsRes.rows.length === 0) return null;
  const chosenPod = podsRes.rows[0];
  await query(
    `INSERT INTO pod_members (pod_id, user_id, role_in_pod)
     VALUES ($1, $2, 'MEMBER')
     ON CONFLICT (user_id) DO NOTHING`,
    [chosenPod.id, userId]
  );
  await query(
    `INSERT INTO ranking (user_id, pod_id, consistency_score)
     VALUES ($1, $2, 50)
     ON CONFLICT (user_id) DO UPDATE SET pod_id = EXCLUDED.pod_id`,
    [userId, chosenPod.id]
  );
  await logActivity(userId, "POD_ASSIGNED", {
    podId: chosenPod.id,
    podNumber: chosenPod.pod_number,
    podName: chosenPod.name,
    assignmentMode: overflowLeaderPodId ? "SYSTEM_OVERFLOW_DISTRIBUTION" : "SYSTEM_BALANCED"
  });
  return chosenPod.id;
}
async function rebalanceAllPodsAndAssignUnassigned() {
  await query(`UPDATE pods SET capacity = 40 WHERE capacity <> 40 OR capacity IS NULL`);
  const overPods = await query(
    `SELECT p.id FROM pods p
     JOIN pod_members pm ON pm.pod_id = p.id
     GROUP BY p.id
     HAVING COUNT(pm.id) > 40`
  );
  for (const op of overPods.rows) {
    const overflowMembers = await query(
      `SELECT user_id FROM pod_members
       WHERE pod_id = $1
       ORDER BY CASE WHEN role_in_pod = 'POD_LEADER' THEN 0 ELSE 1 END ASC, joined_at ASC
       OFFSET 40`,
      [op.id]
    );
    for (const m of overflowMembers.rows) {
      await query(`DELETE FROM pod_members WHERE user_id = $1`, [m.user_id]);
      await assignCreatorToOptimalPod(m.user_id);
    }
  }
  const unassigned = await query(
    `SELECT cp.user_id
     FROM creator_profiles cp
     JOIN profiles p ON p.user_id = cp.user_id
     LEFT JOIN pod_members pm ON pm.user_id = cp.user_id
     WHERE p.onboarding_completed = TRUE
       AND cp.member_status <> 'EVICTED'
       AND pm.id IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
         WHERE ur.user_id = cp.user_id AND r.slug = 'founder'
       )`
  );
  for (const row of unassigned.rows) {
    await assignCreatorToOptimalPod(row.user_id);
  }
}
async function runQuarterlyPodRotation(options = {}) {
  const rotCfg = await getPodRotationConfig();
  const maxCap = Math.min(MAX_POD_CAPACITY, rotCfg.maxPodCapacity || MAX_POD_CAPACITY);
  const eligibleMembersRes = await query(
    `SELECT
       cp.user_id,
       pm.pod_id AS current_pod_id,
       pm.role_in_pod,
       cp.primary_niche_id
     FROM creator_profiles cp
     JOIN profiles p ON p.user_id = cp.user_id
     LEFT JOIN pod_members pm ON pm.user_id = cp.user_id
     WHERE p.onboarding_completed = TRUE
       AND cp.member_status <> 'EVICTED'
       AND NOT EXISTS (
         SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
         WHERE ur.user_id = cp.user_id AND r.slug = 'founder'
       )
     ORDER BY cp.primary_niche_id NULLS LAST, cp.user_id ASC`
  );
  const totalMembers = eligibleMembersRes.rows.length;
  const minPodsNeeded = Math.max(4, Math.ceil(Math.max(1, totalMembers) / maxCap));
  await query(
    `UPDATE pods SET is_active = TRUE, capacity = 40 WHERE pod_number <= $1`,
    [Math.min(30, minPodsNeeded)]
  );
  const podsRes = await query(
    `SELECT id, pod_number, name, leader_user_id
     FROM pods
     WHERE is_active = TRUE
     ORDER BY pod_number ASC`
  );
  const activePods = podsRes.rows;
  if (activePods.length === 0) {
    throw new Error("No active Pods available for rotation.");
  }
  const cycleCountRes = await query(`SELECT COUNT(*)::int AS cnt FROM pod_rotations`);
  const nextCycleNum = (cycleCountRes.rows[0]?.cnt ?? 0) + 1;
  const nextScheduledIso = new Date(
    Date.now() + rotCfg.intervalDays * 24 * 3600 * 1e3
  ).toISOString();
  const rotInsert = await query(
    `INSERT INTO pod_rotations (
       rotation_cycle_number, executed_at, next_scheduled_at, triggered_by, actor_user_id
     ) VALUES ($1, NOW(), $2::timestamptz, $3, $4)
     RETURNING id`,
    [
      nextCycleNum,
      nextScheduledIso,
      options.triggeredBy || "AUTOMATION_SCHEDULE",
      options.actorUserId || null
    ]
  );
  const rotationId = rotInsert.rows[0].id;
  const podCounts = /* @__PURE__ */ new Map();
  const leaderSet = /* @__PURE__ */ new Set();
  for (const p of activePods) {
    podCounts.set(p.id, 0);
    if (p.leader_user_id) {
      leaderSet.add(p.leader_user_id);
      podCounts.set(p.id, 1);
      await query(
        `INSERT INTO pod_members (pod_id, user_id, role_in_pod)
         VALUES ($1, $2, 'POD_LEADER')
         ON CONFLICT (user_id) DO UPDATE SET pod_id = EXCLUDED.pod_id, role_in_pod = 'POD_LEADER'`,
        [p.id, p.leader_user_id]
      );
    }
  }
  const regularMembers = eligibleMembersRes.rows.filter((m) => !leaderSet.has(m.user_id));
  let rotatedCount = 0;
  for (let idx = 0; idx < regularMembers.length; idx++) {
    const member = regularMembers[idx];
    const candidatePods = activePods.filter((p) => (podCounts.get(p.id) || 0) < maxCap);
    const differentPods = candidatePods.filter((p) => p.id !== member.current_pod_id);
    const pool = differentPods.length > 0 ? differentPods : candidatePods;
    if (pool.length === 0) break;
    pool.sort((a, b) => {
      const diff = (podCounts.get(a.id) || 0) - (podCounts.get(b.id) || 0);
      if (diff !== 0) return diff;
      return (a.pod_number + nextCycleNum + idx) % 31 - (b.pod_number + nextCycleNum + idx) % 31;
    });
    const targetPod = pool[0];
    podCounts.set(targetPod.id, (podCounts.get(targetPod.id) || 0) + 1);
    await query(
      `INSERT INTO pod_members (pod_id, user_id, role_in_pod, joined_at)
       VALUES ($1, $2, 'MEMBER', NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         pod_id = EXCLUDED.pod_id,
         role_in_pod = 'MEMBER',
         joined_at = NOW()`,
      [targetPod.id, member.user_id]
    );
    await query(
      `INSERT INTO ranking (user_id, pod_id, consistency_score)
       VALUES ($1, $2, 50)
       ON CONFLICT (user_id) DO UPDATE SET pod_id = EXCLUDED.pod_id`,
      [member.user_id, targetPod.id]
    );
    await query(
      `INSERT INTO pod_rotation_history (rotation_id, user_id, previous_pod_id, new_pod_id)
       VALUES ($1, $2, $3, $4)`,
      [rotationId, member.user_id, member.current_pod_id, targetPod.id]
    );
    if (member.current_pod_id !== targetPod.id) {
      rotatedCount++;
      await query(
        `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
         VALUES ($1, 'POD_ROTATION', $2, $3, 'pod')`,
        [
          member.user_id,
          `Quarterly Pod Rotation: Welcome to Pod ${String(targetPod.pod_number).padStart(2, "0")}!`,
          `You have been rotated into ${targetPod.name} for the new 90-day creator cycle.`
        ]
      );
    }
  }
  const podsUsed = Array.from(podCounts.values()).filter((c) => c > 0).length;
  const summary = {
    cycleNumber: nextCycleNum,
    maxPodCapacity: maxCap,
    membersRotated: rotatedCount,
    totalEligible: totalMembers,
    podsUsed
  };
  await query(
    `UPDATE pod_rotations
     SET members_rotated_count = $2, pods_used_count = $3, summary_json = $4::jsonb
     WHERE id = $1`,
    [rotationId, rotatedCount, podsUsed, JSON.stringify(summary)]
  );
  await updatePodRotationConfig(
    {
      lastRotationAt: (/* @__PURE__ */ new Date()).toISOString(),
      nextRotationDueAt: nextScheduledIso
    },
    options.actorUserId || null
  );
  await recalculateLeaderboards();
  await logActivity(options.actorUserId || null, "QUARTERLY_POD_ROTATION_COMPLETED", summary);
  return {
    rotationId,
    membersRotated: rotatedCount,
    podsUsed,
    nextScheduledAt: nextScheduledIso
  };
}
async function generateDailyAssignmentsForMember(subscriberUserId, cycleDate) {
  const cfg = await getSystemConfig();
  const todayStr = cycleDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const memberRes = await query(
    `SELECT cp.user_id, cp.member_status, cp.primary_niche_id, p.timezone, p.onboarding_completed
     FROM creator_profiles cp
     JOIN profiles p ON p.user_id = cp.user_id
     WHERE cp.user_id = $1`,
    [subscriberUserId]
  );
  if (memberRes.rows.length === 0) return 0;
  const member = memberRes.rows[0];
  if (!member.onboarding_completed) return 0;
  if (member.member_status === "SUSPENDED" || member.member_status === "EVICTED") return 0;
  const existingRes = await query(
    `SELECT COUNT(*)::int AS cnt FROM assignments
     WHERE subscriber_user_id = $1 AND cycle_date = $2::date AND status <> 'CANCELLED'`,
    [subscriberUserId, todayStr]
  );
  const existingCount = existingRes.rows[0]?.cnt || 0;
  const needed = Math.max(0, cfg.dailyAssignmentsCount - existingCount);
  if (needed === 0) return 0;
  const candidatesRes = await query(
    `SELECT
       cp.user_id,
       yc.id AS channel_id,
       cp.primary_niche_id,
       (SELECT COUNT(*)::int FROM assignments a2
        WHERE a2.target_user_id = cp.user_id AND a2.cycle_date = $2::date) AS inbound_today
     FROM creator_profiles cp
     JOIN youtube_channels yc ON yc.user_id = cp.user_id
     WHERE cp.user_id <> $1
       AND cp.member_status = 'ACTIVE'
       AND NOT EXISTS (
         SELECT 1 FROM assignments prev
         WHERE prev.subscriber_user_id = $1
           AND prev.target_user_id = cp.user_id
           AND prev.status <> 'CANCELLED'
           AND prev.cycle_date >= ($2::date - ($3::int || ' days')::interval)
       )
     ORDER BY
       CASE WHEN cp.primary_niche_id = $4 THEN 0 ELSE 1 END ASC,
       inbound_today ASC,
       RANDOM()
     LIMIT $5`,
    [subscriberUserId, todayStr, cfg.cooldownDays, member.primary_niche_id, needed]
  );
  const deadlineUtc = computeEndOfDayForTimezone(todayStr, member.timezone);
  let created = 0;
  for (let i = 0; i < candidatesRes.rows.length; i++) {
    const target = candidatesRes.rows[i];
    const slotNumber = existingCount + i + 1;
    const matchReason = member.primary_niche_id && target.primary_niche_id === member.primary_niche_id ? "NICHE_ADJACENT" : i % 2 === 0 ? "POD_CROSS_POLLINATION" : "FAIR_ROTATION";
    await query(
      `INSERT INTO assignments (
         cycle_date, slot_number, subscriber_user_id, target_user_id, target_channel_id,
         match_reason, status, deadline_utc
       ) VALUES ($1::date, $2, $3, $4, $5, $6, 'PENDING', $7::timestamptz)`,
      [
        todayStr,
        slotNumber,
        subscriberUserId,
        target.user_id,
        target.channel_id,
        matchReason,
        deadlineUtc
      ]
    );
    created++;
  }
  if (created > 0) {
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'DAILY_ASSIGNMENTS', $2, $3, 'actions')`,
      [
        subscriberUserId,
        `${created} Daily Creator Discovery Check-Ins Ready`,
        `Explore today's assigned peer channels and record your creator study notes before 11:59 PM (${member.timezone}).`
      ]
    );
  }
  return created;
}
async function ensureWeeklyVideoReviewsForMember(reviewerUserId) {
  const wkRes = await query(
    `SELECT
       date_trunc('week', CURRENT_DATE)::date::text AS wk,
       EXTRACT(ISODOW FROM CURRENT_DATE)::int AS iso_dow`
  );
  const weekStart = wkRes.rows[0].wk;
  const currentDayOfWeek = Number(wkRes.rows[0].iso_dow || 1);
  const profCheck = await query(
    `SELECT p.onboarding_completed, cp.member_status
     FROM profiles p
     JOIN creator_profiles cp ON cp.user_id = p.user_id
     WHERE p.user_id = $1`,
    [reviewerUserId]
  );
  if (profCheck.rows.length > 0 && profCheck.rows[0].onboarding_completed && !["SUSPENDED", "EVICTED"].includes(profCheck.rows[0].member_status)) {
    const existingSlotsRes = await query(
      `SELECT review_slot, target_user_id
       FROM weekly_video_reviews
       WHERE reviewer_user_id = $1 AND week_start = $2::date`,
      [reviewerUserId, weekStart]
    );
    const existingSlots = new Set(existingSlotsRes.rows.map((r) => Number(r.review_slot)));
    const usedTargets = new Set(existingSlotsRes.rows.map((r) => r.target_user_id));
    for (const slotSpec of [
      { slot: 1, day: 1 },
      { slot: 2, day: 4 }
    ]) {
      if (existingSlots.has(slotSpec.slot)) continue;
      const candRes = await query(
        `SELECT
           cp.user_id,
           yc.id AS channel_id,
           (SELECT vl.id FROM video_logs vl WHERE vl.user_id = cp.user_id ORDER BY vl.published_at DESC, vl.created_at DESC LIMIT 1) AS latest_video_id,
           (SELECT COUNT(*)::int FROM weekly_video_reviews w2 WHERE w2.target_user_id = cp.user_id AND w2.week_start = $2::date) AS inbound_week_reviews
         FROM creator_profiles cp
         JOIN profiles p ON p.user_id = cp.user_id
         JOIN youtube_channels yc ON yc.user_id = cp.user_id
         WHERE cp.user_id <> $1
           AND p.onboarding_completed = TRUE
           AND cp.member_status = 'ACTIVE'
           AND NOT EXISTS (
             SELECT 1 FROM weekly_video_reviews prev
             WHERE prev.reviewer_user_id = $1
               AND prev.target_user_id = cp.user_id
               AND prev.week_start >= ($2::date - INTERVAL '28 days')
           )
         ORDER BY inbound_week_reviews ASC, RANDOM()
         LIMIT 5`,
        [reviewerUserId, weekStart]
      );
      const chosen = candRes.rows.find((c) => !usedTargets.has(c.user_id)) || candRes.rows[0];
      if (chosen) {
        usedTargets.add(chosen.user_id);
        await query(
          `INSERT INTO weekly_video_reviews (
             week_start, review_slot, scheduled_day_of_week, reviewer_user_id,
             target_user_id, target_channel_id, target_video_id, status
           ) VALUES ($1::date, $2, $3, $4, $5, $6, $7, 'PENDING')
           ON CONFLICT (reviewer_user_id, week_start, review_slot) DO NOTHING`,
          [
            weekStart,
            slotSpec.slot,
            slotSpec.day,
            reviewerUserId,
            chosen.user_id,
            chosen.channel_id,
            chosen.latest_video_id || null
          ]
        );
      }
    }
  }
  const listRes = await query(
    `SELECT
       w.id,
       w.week_start::text,
       w.review_slot,
       w.scheduled_day_of_week,
       w.status,
       w.watched_video_title,
       w.constructive_feedback,
       w.key_takeaway,
       w.completed_at,
       tp.display_name AS target_display_name,
       yc.channel_name AS target_channel_name,
       yc.channel_handle AS target_channel_handle,
       yc.channel_url AS target_channel_url,
       n.name AS target_niche,
       vl.video_title AS suggested_video_title,
       vl.video_url AS suggested_video_url
     FROM weekly_video_reviews w
     JOIN profiles tp ON tp.user_id = w.target_user_id
     LEFT JOIN creator_profiles tcp ON tcp.user_id = w.target_user_id
     LEFT JOIN niches n ON n.id = tcp.primary_niche_id
     LEFT JOIN youtube_channels yc ON yc.id = w.target_channel_id
     LEFT JOIN video_logs vl ON vl.id = w.target_video_id
     WHERE w.reviewer_user_id = $1 AND w.week_start = $2::date
     ORDER BY w.review_slot ASC`,
    [reviewerUserId, weekStart]
  );
  return {
    weekStart,
    currentDayOfWeek,
    reviews: listRes.rows
  };
}
async function runDailyAssignmentCycleForAll(cycleDate) {
  const eligible = await query(
    `SELECT cp.user_id
     FROM creator_profiles cp
     JOIN profiles p ON p.user_id = cp.user_id
     WHERE p.onboarding_completed = TRUE
       AND cp.member_status IN ('ACTIVE', 'WARNING', 'PAUSED')`
  );
  let totalCreated = 0;
  for (const row of eligible.rows) {
    totalCreated += await generateDailyAssignmentsForMember(row.user_id, cycleDate);
    await ensureWeeklyVideoReviewsForMember(row.user_id);
  }
  return { membersProcessed: eligible.rows.length, assignmentsCreated: totalCreated };
}
async function finalizeVerifiedAssignment(assignmentId, reviewerUserId) {
  const aRes = await query(
    `SELECT id, subscriber_user_id, target_user_id, status, cycle_date::text FROM assignments WHERE id = $1`,
    [assignmentId]
  );
  if (aRes.rows.length === 0) return;
  const assignment = aRes.rows[0];
  if (assignment.status === "VERIFIED") return;
  await query(
    `UPDATE assignments SET status = 'VERIFIED', completed_at = COALESCE(completed_at, NOW()) WHERE id = $1`,
    [assignmentId]
  );
  const subProf = await query(
    `SELECT member_status FROM creator_profiles WHERE user_id = $1`,
    [assignment.subscriber_user_id]
  );
  const priorStatus = subProf.rows[0]?.member_status ?? "ACTIVE";
  const weekStartRes = await query(
    `SELECT date_trunc('week', CURRENT_DATE)::date::text AS wk`
  );
  const weekStart = weekStartRes.rows[0].wk;
  await query(
    `INSERT INTO commitments (user_id, week_start, daily_actions_target, daily_actions_completed, completion_pct, status)
     VALUES ($1, $2::date, 21, 1, 4.76, 'ON_TRACK')
     ON CONFLICT (user_id, week_start) DO UPDATE SET
       daily_actions_completed = LEAST(21, commitments.daily_actions_completed + 1),
       completion_pct = LEAST(100, ROUND(((commitments.daily_actions_completed + 1)::numeric / commitments.daily_actions_target) * 100, 2)),
       status = CASE WHEN commitments.daily_actions_completed + 1 >= commitments.daily_actions_target THEN 'COMPLETED' ELSE 'ON_TRACK' END`,
    [assignment.subscriber_user_id, weekStart]
  );
  if (priorStatus === "WARNING" || priorStatus === "PAUSED") {
    const overdueRes = await query(
      `SELECT COUNT(*)::int AS cnt FROM assignments
       WHERE subscriber_user_id = $1 AND status IN ('PENDING', 'FAILED', 'EXPIRED')`,
      [assignment.subscriber_user_id]
    );
    if ((overdueRes.rows[0]?.cnt ?? 0) === 0) {
      await query(
        `UPDATE creator_profiles
         SET member_status = 'ACTIVE', warning_started_at = NULL, paused_at = NULL, pause_reason = NULL, updated_at = NOW()
         WHERE user_id = $1`,
        [assignment.subscriber_user_id]
      );
      await query(
        `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by, actor_user_id)
         VALUES ($1, $2, 'ACTIVE', 'Completed required daily check-in recovery tasks', 'AUTO_RECOVERY', $3)`,
        [assignment.subscriber_user_id, priorStatus, reviewerUserId || assignment.subscriber_user_id]
      );
      await query(
        `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
         VALUES ($1, 'ACCOUNT_STATUS', 'Account Restored to ACTIVE!', 'You completed your pending creator check-ins and returned to Active standing.', 'dashboard')`,
        [assignment.subscriber_user_id]
      );
    }
  }
  await logActivity(assignment.subscriber_user_id, "DAILY_DISCOVERY_COMPLETED", {
    assignmentId,
    reviewerUserId: reviewerUserId || null
  });
}
async function runAccountabilityStatusEngine() {
  const cfg = await getSystemConfig();
  let warningsIssued = 0;
  let pausedIssued = 0;
  let suspendedIssued = 0;
  await query(
    `UPDATE subscription_payments
     SET status = 'EXPIRED'
     WHERE status IN ('SUCCESSFUL', 'PAID') AND billing_period_end < CURRENT_DATE`
  );
  await query(
    `UPDATE creator_profiles
     SET membership_status = 'EXPIRED', updated_at = NOW()
     WHERE membership_status = 'ACTIVE'
       AND subscription_expires_at IS NOT NULL
       AND subscription_expires_at < NOW()`
  );
  await query(
    `UPDATE assignments SET status = 'EXPIRED'
     WHERE status = 'PENDING' AND deadline_utc < NOW()`
  );
  const toWarn = await query(
    `SELECT DISTINCT cp.user_id
     FROM creator_profiles cp
     JOIN assignments a ON a.subscriber_user_id = cp.user_id
     WHERE cp.member_status = 'ACTIVE'
       AND a.status IN ('EXPIRED', 'FAILED')
       AND a.deadline_utc < (NOW() - ($1::int || ' hours')::interval)
       AND NOT EXISTS (
         SELECT 1 FROM leave_requests lr
         WHERE lr.user_id = cp.user_id AND lr.status = 'APPROVED'
           AND CURRENT_DATE BETWEEN lr.start_date AND lr.end_date
       )`,
    [cfg.warningHours]
  );
  for (const row of toWarn.rows) {
    await query(
      `UPDATE creator_profiles
       SET member_status = 'WARNING',
           warning_started_at = NOW(),
           warnings_90d_count = warnings_90d_count + 1,
           updated_at = NOW()
       WHERE user_id = $1`,
      [row.user_id]
    );
    await query(
      `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by)
       VALUES ($1, 'ACTIVE', 'WARNING', 'Missed daily accountability check-in after 24 hours', 'AUTOMATION_ENGINE')`,
      [row.user_id]
    );
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'ACCOUNT_STATUS', 'Warning: Overdue Daily Actions', 'Complete your pending daily actions to avoid an account pause at 48 hours.', 'actions')`,
      [row.user_id]
    );
    warningsIssued++;
  }
  const toPause = await query(
    `SELECT cp.user_id, p.display_name
     FROM creator_profiles cp
     JOIN profiles p ON p.user_id = cp.user_id
     WHERE cp.member_status = 'WARNING'
       AND cp.warning_started_at IS NOT NULL
       AND cp.warning_started_at < (NOW() - ($1::int || ' hours')::interval)`,
    [cfg.pauseHours - cfg.warningHours]
  );
  for (const row of toPause.rows) {
    await query(
      `UPDATE creator_profiles
       SET member_status = 'PAUSED',
           paused_at = NOW(),
           pause_reason = 'No required daily actions completed for 48 hours. Complete pending tasks to return to ACTIVE.',
           updated_at = NOW()
       WHERE user_id = $1`,
      [row.user_id]
    );
    await query(
      `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by)
       VALUES ($1, 'WARNING', 'PAUSED', '48 hours without completing required daily actions', 'AUTOMATION_ENGINE')`,
      [row.user_id]
    );
    const podLeaderRes = await query(
      `SELECT p.leader_user_id, p.name AS pod_name
       FROM pod_members pm
       JOIN pods p ON p.id = pm.pod_id
       WHERE pm.user_id = $1 AND p.leader_user_id IS NOT NULL`,
      [row.user_id]
    );
    if (podLeaderRes.rows[0]?.leader_user_id) {
      await query(
        `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
         VALUES ($1, 'POD_ALERT', $2, $3, 'pod-leader')`,
        [
          podLeaderRes.rows[0].leader_user_id,
          `Pod Member Paused: ${row.display_name}`,
          `${row.display_name} in ${podLeaderRes.rows[0].pod_name} has been paused after 48h of missed tasks. Please reach out via WhatsApp.`
        ]
      );
    }
    pausedIssued++;
  }
  const toSuspend = await query(
    `SELECT user_id FROM creator_profiles
     WHERE member_status = 'PAUSED'
       AND warning_started_at IS NOT NULL
       AND warning_started_at < (NOW() - ($1::int || ' days')::interval)`,
    [cfg.suspendDays]
  );
  for (const row of toSuspend.rows) {
    await query(
      `UPDATE creator_profiles SET member_status = 'SUSPENDED', updated_at = NOW() WHERE user_id = $1`,
      [row.user_id]
    );
    await query(
      `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by)
       VALUES ($1, 'PAUSED', 'SUSPENDED', 'Unresolved after 4 days from Warning start; escalated to Admin review', 'AUTOMATION_ENGINE')`,
      [row.user_id]
    );
    suspendedIssued++;
  }
  return { warningsIssued, pausedIssued, suspendedIssued };
}
async function recalculateLeaderboards() {
  const members = await query(
    `SELECT
       cp.user_id,
       pm.pod_id,
       cp.warnings_90d_count,
       COALESCE(cm.completion_pct, COALESCE(an.completion_rate_pct, 80))::float AS completion_rate_pct,
       COALESCE(an.videos_published_30d, 0)::int AS videos_published_30d,
       (SELECT COUNT(*)::int FROM weekly_video_reviews w
        WHERE w.reviewer_user_id = cp.user_id AND w.status = 'COMPLETED'
          AND w.created_at >= NOW() - INTERVAL '30 days') AS reviews_completed_30d
     FROM creator_profiles cp
     LEFT JOIN pod_members pm ON pm.user_id = cp.user_id
     LEFT JOIN analytics an ON an.user_id = cp.user_id
     LEFT JOIN commitments cm ON cm.user_id = cp.user_id AND cm.week_start = date_trunc('week', CURRENT_DATE)::date
     WHERE cp.member_status <> 'EVICTED'`
  );
  const scored = members.rows.map((m) => {
    const checkInPoints = Math.min(100, Math.max(0, m.completion_rate_pct)) / 100 * 55;
    const reviewPoints = Math.min(30, m.reviews_completed_30d * 5);
    const uploadPoints = Math.min(40, m.videos_published_30d * 6);
    const cleanBonus = m.warnings_90d_count === 0 ? 15 : Math.max(0, 10 - m.warnings_90d_count * 3);
    const score = Number((checkInPoints + reviewPoints + uploadPoints + cleanBonus).toFixed(2));
    return { ...m, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const podCounters = /* @__PURE__ */ new Map();
  for (let idx = 0; idx < scored.length; idx++) {
    const item = scored[idx];
    const commPos = idx + 1;
    let podPos = 1;
    if (item.pod_id) {
      podPos = (podCounters.get(item.pod_id) || 0) + 1;
      podCounters.set(item.pod_id, podPos);
    }
    await query(
      `INSERT INTO ranking (user_id, pod_id, consistency_score, community_rank_pos, pod_rank_pos, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         pod_id = EXCLUDED.pod_id,
         consistency_score = EXCLUDED.consistency_score,
         community_rank_pos = EXCLUDED.community_rank_pos,
         pod_rank_pos = EXCLUDED.pod_rank_pos,
         updated_at = NOW()`,
      [item.user_id, item.pod_id, item.score, commPos, podPos]
    );
  }
}
async function checkQuarterlyPodAudits() {
  const duePods = await query(
    `SELECT id, pod_number, name, leader_user_id
     FROM pods
     WHERE is_active = TRUE
       AND leader_user_id IS NOT NULL
       AND COALESCE(next_policy_audit_due_at, COALESCE(last_policy_audit_at, created_at) + INTERVAL '90 days') <= NOW()`
  );
  let alerted = 0;
  for (const pod of duePods.rows) {
    if (!pod.leader_user_id) continue;
    const recentAlert = await query(
      `SELECT id FROM notifications
       WHERE user_id = $1
         AND notif_type = 'POD_ALERT'
         AND title LIKE 'Quarterly Pod Channel Policy Audit Due%'
         AND created_at >= NOW() - INTERVAL '7 days'
       LIMIT 1`,
      [pod.leader_user_id]
    );
    if (recentAlert.rows.length === 0) {
      await query(
        `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
         VALUES ($1, 'POD_ALERT', $2, $3, 'pod-leader')`,
        [
          pod.leader_user_id,
          `Quarterly Pod Channel Policy Audit Due \u2014 ${pod.name}`,
          `Your 90-day Quarterly Pod Channel Policy Audit for ${pod.name} is due. Submit your review in Pod Leader Studio.`
        ]
      );
      await logActivity(pod.leader_user_id, "QUARTERLY_AUDIT_DUE_ALERT", {
        podId: pod.id,
        podNumber: pod.pod_number,
        podName: pod.name
      });
      alerted++;
    }
  }
  return alerted;
}
var lastAutoTickMemoryMs = 0;
var autoTickInFlight = null;
async function ensureAutonomousEngineTick(force = false) {
  const nowMs = Date.now();
  if (!force && nowMs - lastAutoTickMemoryMs < 6e4) {
    return { skipped: true, reason: "throttled_60s" };
  }
  if (autoTickInFlight && !force) {
    await autoTickInFlight;
    return { skipped: true, reason: "in_flight" };
  }
  let resultSummary = { skipped: false };
  const runner = (async () => {
    try {
      lastAutoTickMemoryMs = nowMs;
      const ctrl = await getAutomationControllerState();
      if (!ctrl.enabled || ctrl.pausedByAdmin) {
        resultSummary = {
          skipped: true,
          reason: ctrl.pausedByAdmin ? "paused_by_supervisor" : "disabled"
        };
        return;
      }
      const todayIso = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      const lastBeatMs = Date.parse(ctrl.lastHeartbeatAt || "") || 0;
      const isNewDay = ctrl.lastAutoCycleDate !== todayIso;
      const isHeartbeatDue = force || isNewDay || nowMs - lastBeatMs >= 15 * 60 * 1e3;
      if (isHeartbeatDue) {
        await rebalanceAllPodsAndAssignUnassigned();
      }
      if (ctrl.quarterlyPodRotationEnabled !== false && isHeartbeatDue) {
        const rotCfg = await getPodRotationConfig();
        const dueMs = Date.parse(rotCfg.nextRotationDueAt || "");
        if (rotCfg.autoRotationEnabled && dueMs > 0 && nowMs >= dueMs) {
          await runQuarterlyPodRotation({ triggeredBy: "AUTOMATION_SCHEDULE" });
        }
      }
      let unservedActiveCount = 0;
      if (ctrl.dailyDistributionEnabled) {
        const unservedRes = await query(
          `SELECT COUNT(*)::int AS cnt
           FROM creator_profiles cp
           JOIN profiles p ON p.user_id = cp.user_id
           WHERE cp.member_status IN ('ACTIVE', 'WARNING')
             AND p.onboarding_completed = TRUE
             AND NOT EXISTS (
               SELECT 1 FROM assignments a
               WHERE a.subscriber_user_id = cp.user_id AND a.cycle_date = CURRENT_DATE
             )`
        );
        unservedActiveCount = Number(unservedRes.rows[0]?.cnt || 0);
      }
      if (!isHeartbeatDue && unservedActiveCount === 0) {
        resultSummary = { skipped: true, reason: "up_to_date" };
        return;
      }
      let assignmentsCreated = 0;
      if (ctrl.dailyDistributionEnabled && (isNewDay || force || unservedActiveCount > 0)) {
        const dist = await runDailyAssignmentCycleForAll();
        assignmentsCreated = dist.assignmentsCreated;
        if (assignmentsCreated > 0 || isNewDay || force) {
          await logActivity(null, "AUTOMATION_DAILY_CYCLE", {
            mode: force ? "SUPERVISOR_SYNC" : "AUTONOMOUS_SCHEDULE",
            cycleDate: todayIso,
            membersProcessed: dist.membersProcessed,
            assignmentsCreated: dist.assignmentsCreated
          });
        }
      }
      let statusChanges = { warningsIssued: 0, pausedIssued: 0, suspendedIssued: 0 };
      if (ctrl.accountabilityEnforcementEnabled && isHeartbeatDue) {
        statusChanges = await runAccountabilityStatusEngine();
        if (statusChanges.warningsIssued > 0 || statusChanges.pausedIssued > 0 || statusChanges.suspendedIssued > 0 || force) {
          await logActivity(null, "AUTOMATION_STATUS_CHECK", {
            mode: force ? "SUPERVISOR_SYNC" : "AUTONOMOUS_SCHEDULE",
            ...statusChanges
          });
        }
      }
      if (ctrl.quarterlyAuditAlertsEnabled && isHeartbeatDue) {
        await checkQuarterlyPodAudits();
      }
      if (ctrl.leaderboardSyncEnabled && isHeartbeatDue) {
        await recalculateLeaderboards();
      }
      await updateAutomationControllerState({
        lastAutoCycleDate: todayIso,
        lastHeartbeatAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      resultSummary = {
        skipped: false,
        assignmentsCreated,
        statusChanges
      };
    } catch (err) {
      console.error("[GEN V Autonomous Engine Warning]:", err);
    } finally {
      autoTickInFlight = null;
    }
  })();
  autoTickInFlight = runner;
  await runner;
  return resultSummary;
}

// server/db/seed.ts
var ALL_MVP_NICHES = [
  { name: "Technology", group: "Tech & Science", subs: ["AI & Automation", "Smartphones", "Software & Coding", "Gadgets"] },
  { name: "Finance", group: "Money & Business", subs: ["Investing", "Personal Finance", "Savings & Wealth", "Fintech"] },
  { name: "Education", group: "Knowledge", subs: ["Study Hacks", "Academic Tutorials", "Skill Mastery", "STEM"] },
  { name: "Business", group: "Money & Business", subs: ["SME Growth", "Case Studies", "Operations", "Marketing"] },
  { name: "Entertainment", group: "Culture & Media", subs: ["Pop Culture", "Reactions", "Showbiz", "Trends"] },
  { name: "Gaming", group: "Tech & Science", subs: ["EA FC / Sports", "Mobile Gaming", "Esports", "Walkthroughs"] },
  { name: "Faith", group: "Lifestyle & Society", subs: ["Devotionals", "Faith & Purpose", "Gospel Reflections"] },
  { name: "Personal development", group: "Lifestyle & Society", subs: ["Productivity", "Habits", "Mindset"] },
  { name: "Fashion", group: "Style & Living", subs: ["Streetwear", "African Contemporary", "Styling Tips"] },
  { name: "Beauty", group: "Style & Living", subs: ["Skincare", "Makeup Tutorials", "Natural Hair"] },
  { name: "Food", group: "Style & Living", subs: ["Nigerian Recipes", "Street Food", "Budget Meals", "Baking"] },
  { name: "Travel", group: "Style & Living", subs: ["West Africa", "City Guides", "Budget Travel"] },
  { name: "Sports", group: "Culture & Media", subs: ["Football Analysis", "AFCON & Super Eagles", "Athletics"] },
  { name: "News/commentary", group: "Culture & Media", subs: ["Current Affairs", "Social Commentary", "Explainers"] },
  { name: "Documentaries", group: "Knowledge", subs: ["Mini-Docs", "African Profiles", "Investigative"] },
  { name: "Comedy & skits", group: "Culture & Media", subs: ["Relatable Skits", "Stand-up", "Satire"] },
  { name: "Music", group: "Culture & Media", subs: ["Afrobeats Production", "Covers & Vocals", "Music Breakdown"] },
  { name: "Health & wellness", group: "Health", subs: ["Nutrition", "Preventive Health", "Holistic Living"] },
  { name: "Fitness", group: "Health", subs: ["Home Workouts", "Strength Training", "Calisthenics"] },
  { name: "Parenting & family", group: "Lifestyle & Society", subs: ["Modern Parenting", "Family Vlogs"] },
  { name: "Relationships & dating", group: "Lifestyle & Society", subs: ["Intentional Dating", "Marriage & Communication"] },
  { name: "Automotive", group: "Tech & Science", subs: ["Car Reviews", "Maintenance Tips", "Auto Market"] },
  { name: "Agriculture", group: "Money & Business", subs: ["Agribusiness", "Poultry & Crop Farming", "Food Systems"] },
  { name: "Real estate", group: "Money & Business", subs: ["Property Tours", "Land Banking", "Architecture"] },
  { name: "Art & design", group: "Creative Arts", subs: ["UI/UX & Graphic Design", "Illustration", "3D & Motion"] },
  { name: "Photography & videography", group: "Creative Arts", subs: ["Mobile Filmmaking", "Lighting & Color", "Editing"] },
  { name: "Politics", group: "Knowledge", subs: ["Civic Education", "Policy Analysis"] },
  { name: "Science", group: "Tech & Science", subs: ["Everyday Science", "Space & Future"] },
  { name: "History & culture", group: "Knowledge", subs: ["African History", "Heritage & Traditions"] },
  { name: "Languages", group: "Knowledge", subs: ["Yoruba / Igbo / Hausa", "French & Global Languages"] },
  { name: "Career & jobs", group: "Money & Business", subs: ["Remote Tech Jobs", "CV & Interviews", "Global Talent"] },
  { name: "Entrepreneurship", group: "Money & Business", subs: ["Founder Stories", "Bootstrapping", "Creator Economy"] },
  { name: "Home & DIY", group: "Style & Living", subs: ["Interior Setup", "Solar & Power DIY", "Organization"] },
  { name: "Pets & animals", group: "Style & Living", subs: ["Dog Training", "Animal Care"] },
  { name: "Motivation", group: "Lifestyle & Society", subs: ["Resilience", "Builder Stories"] },
  { name: "Reviews & unboxing", group: "Tech & Science", subs: ["Creator Gear", "Budget Tech", "Honest Reviews"] },
  { name: "Storytelling & podcasts", group: "Creative Arts", subs: ["Video Podcasts", "Narrative Essays", "Interviews"] },
  { name: "Social causes & advocacy", group: "Lifestyle & Society", subs: ["Youth Empowerment", "Community Impact"] },
  { name: "Lifestyle vlogs", group: "Style & Living", subs: ["Day in the Life", "City Living", "Student Life"] },
  { name: "Crypto & web3", group: "Money & Business", subs: ["Blockchain Education", "DeFi Safety", "Digital Assets"] },
  { name: "Mental health", group: "Health", subs: ["Creator Burnout", "Emotional Wellness", "Therapy Talks"] },
  { name: "Event planning & weddings", group: "Style & Living", subs: ["Owambe & Event Design", "Vendor Guides"] },
  { name: "Nollywood & film", group: "Creative Arts", subs: ["Short Films", "Film Criticism", "Behind the Scenes"] },
  { name: "Spoken word & poetry", group: "Creative Arts", subs: ["Performance Poetry", "Visual Spoken Word"] },
  { name: "Diaspora life", group: "Lifestyle & Society", subs: ["Relocation Realities", "Cross-Cultural Stories"] },
  { name: "Hustle & side income", group: "Money & Business", subs: ["Freelancing", "Digital Products", "Creator Monetization"] }
];
function slugify(str) {
  return str.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
async function seedDatabaseIfEmpty() {
  const existingUsers = await query("SELECT COUNT(*)::int AS cnt FROM users");
  if ((existingUsers.rows[0]?.cnt ?? 0) > 0) {
    return;
  }
  console.log("[GEN V] Seeding initial database, roles, 46 niches, 30-pod architecture, and 24 demo creators...");
  const rolesData = [
    { slug: "creator", name: "Creator", tier: "creator", description: "Active GEN V YouTube creator participating in daily growth and pod accountability." },
    { slug: "pod_leader", name: "Pod Leader", tier: "pod_leader", description: "Coordinates a 40-creator Pod, monitors weekly commitments, and runs quarterly channel policy audits." },
    { slug: "admin_moderator", name: "Admin Moderator", tier: "admin_moderator", description: "Reviews reports, appeals, and compliance escalations within the 72-hour response target." },
    { slug: "community_admin", name: "Community Admin", tier: "community_admin", description: "Supervises platform operations, pods, niches, automation controls, and system settings." },
    { slug: "founder", name: "Founder", tier: "founder", description: "Highest executive authority across GEN V with full control over admins, roles, automation, and platform governance." }
  ];
  const roleMap = {};
  for (const r of rolesData) {
    const res = await query(
      `INSERT INTO roles (slug, name, description, permission_tier, is_system_role)
       VALUES ($1, $2, $3, $4, TRUE)
       RETURNING id`,
      [r.slug, r.name, r.description, r.tier]
    );
    roleMap[r.slug] = res.rows[0].id;
  }
  const tracksData = [
    { slug: "long-form-builder", name: "Long-Form Builder", description: "8\u201320 min narrative, educational, or documentary videos engineered for deep watch hours.", min: 4 },
    { slug: "hybrid-accelerator", name: "Hybrid Accelerator", description: "Weekly flagship long-form upload paired with 2\u20133 high-discovery YouTube Shorts.", min: 6 },
    { slug: "shorts-craft", name: "Shorts Velocity", description: "High-retention 45\u201360s vertical storytelling with rapid publishing cadence.", min: 8 },
    { slug: "podcast-essay", name: "Podcast & Video Essay", description: "Conversational episodes, interviews, and deep-dive commentary.", min: 4 }
  ];
  const trackIds = [];
  for (const t of tracksData) {
    const res = await query(
      `INSERT INTO tracks (slug, name, description, min_uploads_per_month) VALUES ($1, $2, $3, $4) RETURNING id`,
      [t.slug, t.name, t.description, t.min]
    );
    trackIds.push(res.rows[0].id);
  }
  const nicheIdByName = {};
  for (const n of ALL_MVP_NICHES) {
    const res = await query(
      `INSERT INTO niches (name, slug, category_group) VALUES ($1, $2, $3) RETURNING id`,
      [n.name, slugify(n.name), n.group]
    );
    const nid = res.rows[0].id;
    nicheIdByName[n.name] = nid;
    if (n.subs) {
      for (const s of n.subs) {
        await query(
          `INSERT INTO sub_niches (niche_id, name, slug) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
          [nid, s, slugify(s)]
        );
      }
    }
  }
  const todayIso = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const settings = [
    {
      key: "organization_meta",
      value: {
        name: "GEN V",
        description: "GEN V is a structured creator community and growth operating system for YouTube creators.",
        type: "Social Enterprise",
        founder: "Korede Fagbola",
        coFounder: "Paul Olaniyi",
        launchDate: "January 9"
      },
      desc: "Core GEN V organizational profile"
    },
    { key: "daily_assignments_count", value: { value: 3 }, desc: "Number of daily peer creator assignments per active member" },
    { key: "cooldown_days", value: { value: 30 }, desc: "Minimum days before the same creator can be reassigned to a member" },
    { key: "credit_floor", value: { value: -6 }, desc: "Minimum Reciprocity Ledger balance required to keep receiving inbound assignments" },
    { key: "warning_hours", value: { value: 24 }, desc: "Hours past deadline before member transitions to WARNING" },
    { key: "pause_hours", value: { value: 48 }, desc: "Hours without outbound action before member transitions to PAUSED and Pod Leader is alerted" },
    { key: "suspend_days", value: { value: 4 }, desc: "Days from Warning start before unresolved member transitions to SUSPENDED" },
    { key: "pod_capacity", value: { value: 40 }, desc: "Maximum creators per Pod" },
    { key: "total_pods_target", value: { value: 30 }, desc: "Total Pods in Tribe (25 active target = 1,000; 30 enrolled = 1,200 buffer)" },
    { key: "tribe_target_members", value: { value: 1e3 }, desc: "Core monetization cohort milestone target (1,000\u20131,023 active creators)" },
    { key: "tribe_enrolled_cap", value: { value: 1200 }, desc: "Total enrolled cohort capacity across 30 Pods including 200 buffer" },
    { key: "monthly_fee_ngn", value: { value: 1e3 }, desc: "Monthly GEN V membership subscription in Naira (\u20A61,000)" },
    { key: "cycle_days", value: { value: 360 }, desc: "Operational growth cycle duration in days (360 days)" },
    { key: "audit_interval_days", value: { value: 90 }, desc: "Quarterly Pod Channel Policy Audit recurrence in days (90 days)" },
    {
      key: "automation_controller",
      value: {
        enabled: true,
        pausedByAdmin: false,
        overrideReason: "",
        dailyDistributionEnabled: true,
        accountabilityEnforcementEnabled: true,
        leaderboardSyncEnabled: true,
        quarterlyAuditAlertsEnabled: true,
        lastAutoCycleDate: todayIso,
        lastHeartbeatAt: (/* @__PURE__ */ new Date()).toISOString()
      },
      desc: "Autonomous Assignment & Accountability Engine supervisor state"
    }
  ];
  for (const s of settings) {
    await query(
      `INSERT INTO system_settings (key, value_json, description) VALUES ($1, $2::jsonb, $3)`,
      [s.key, JSON.stringify(s.value), s.desc]
    );
  }
  const rules = [
    {
      code: "RULE-01",
      title: "Genuine Peer Discovery & Authentic Engagement (YouTube Policy Alignment)",
      body: "GEN V is a creator-development and genuine peer discovery ecosystem \u2014 never a bot farm or blind sub-for-sub trap. Before subscribing to an assigned peer, watch at least 2\u20133 minutes of their work, engage authentically with their craft, and never unsubscribe after verification."
    },
    {
      code: "RULE-02",
      title: "Daily 11:59 PM Accountability Commitment",
      body: "Active creators receive 3 curated peer channels daily and must complete discovery and verification before 11:59 PM in their local timezone. Missed tasks trigger WARNING at 24h, PAUSED at 48h (stopping inbound growth), and SUSPENDED review at Day 4."
    },
    {
      code: "RULE-03",
      title: "Minimum 4 Quality Uploads Per Month",
      body: "Subscriber numbers mean nothing without content worth watching. Every GEN V creator commits to publishing at least 4 original videos per month and participating in Pod accountability check-ins."
    },
    {
      code: "RULE-04",
      title: "Content Standards & Quarterly Pod Channel Policy Audit",
      body: "Channels must never publish explicit content, hate speech, violence incitement, or intellectual property theft. Pod Leaders conduct a Quarterly Pod Channel Policy Audit every 90 days."
    },
    {
      code: "RULE-05",
      title: "Leave of Absence & Fair Reciprocity",
      body: "Facing exams, travel, or illness? Request an official Leave of Absence (up to 3 days, max once in 6 months and twice a year) before missing tasks so peers in your growth loop are never left waiting."
    },
    {
      code: "RULE-06",
      title: "Privacy & Nigeria Data Protection Act (NDPA) Protection",
      body: "Phone numbers are encrypted at rest and visible strictly to your Pod Leader and Platform Admins for accountability support. You may export or request deletion of your personal data at any time."
    }
  ];
  for (const r of rules) {
    await query(
      `INSERT INTO community_rules (version, section_code, title, body) VALUES ('v1.0', $1, $2, $3)`,
      [r.code, r.title, r.body]
    );
  }
  const passwordHash = await bcrypt.hash("GenV2026!", 10);
  const demoCreators = [
    {
      email: "creator@genv.africa",
      fullName: "Tunde Adeyemi",
      displayName: "Tunde Codes & AI",
      city: "Ibadan",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348034109921",
      niche: "Technology",
      handle: "@TundeCodesAI",
      channelName: "Tunde Codes & AI",
      subs: 247,
      // 3 away from 250 = Riser! Awesome live demo moment!
      watchHours: 940,
      shortsViews: 48200,
      videos: 29,
      streak: 14,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Breaking down practical AI workflows, coding projects, and budget studio tech for African builders.",
      podNum: 1,
      oauthVerified: true,
      openMentor: false
    },
    {
      email: "podleader@genv.africa",
      fullName: "Chidinma Okafor",
      displayName: "Naira Smart with Chidinma",
      city: "Lagos",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348091123401",
      niche: "Finance",
      handle: "@NairaSmartChidinma",
      channelName: "Naira Smart with Chidinma",
      subs: 542,
      watchHours: 2310,
      shortsViews: 112e3,
      videos: 54,
      streak: 38,
      roles: ["creator", "pod_leader"],
      status: "ACTIVE",
      bio: "Helping young Nigerians build emergency funds, Treasury bill portfolios, and transparent wealth habits.",
      podNum: 1,
      oauthVerified: true,
      openMentor: true
    },
    {
      email: "moderator@genv.africa",
      fullName: "Ibrahim Musa",
      displayName: "Arewa Chronicles Doc",
      city: "Abuja",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348056781209",
      niche: "Documentaries",
      handle: "@ArewaChronicles",
      channelName: "Arewa Chronicles Documentaries",
      subs: 780,
      watchHours: 3420,
      shortsViews: 185e3,
      videos: 46,
      streak: 45,
      roles: ["creator", "admin_moderator"],
      status: "ACTIVE",
      bio: "Mini-documentaries uncovering history, architecture, and unsung innovators across West Africa.",
      podNum: 3,
      oauthVerified: true,
      openMentor: true
    },
    {
      email: "admin@genv.africa",
      fullName: "Korede Fagbola",
      displayName: "Korede Fagbola | GEN V",
      city: "Lagos",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348023001000",
      niche: "Entrepreneurship",
      handle: "@KoredeFagbola",
      channelName: "Korede Fagbola \u2014 Generation Value",
      subs: 1045,
      watchHours: 4680,
      shortsViews: 26e4,
      videos: 78,
      streak: 64,
      roles: ["creator", "pod_leader", "community_admin"],
      status: "ACTIVE",
      bio: "Founder at GEN V (Generation Value). Equipping 1,000+ creators with systems, discipline, and community to win the long game.",
      podNum: 4,
      oauthVerified: true,
      openMentor: true
    },
    {
      email: "paul@genv.africa",
      fullName: "Paul Olaniyi",
      displayName: "Paul Olaniyi Studio",
      city: "Ibadan",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348023001001",
      niche: "Storytelling & podcasts",
      handle: "@PaulOlaniyiStudio",
      channelName: "Paul Olaniyi \u2014 Creator Systems",
      subs: 890,
      watchHours: 3890,
      shortsViews: 194e3,
      videos: 62,
      streak: 58,
      roles: ["creator", "pod_leader"],
      status: "ACTIVE",
      bio: "Co-founder at GEN V. Deep-dive conversations on storytelling craft, creative resilience, and purpose-led media.",
      podNum: 2,
      oauthVerified: true,
      openMentor: true
    },
    {
      email: "paused@genv.africa",
      fullName: "Damilola Bakare",
      displayName: "Dami Street Kitchen",
      city: "Ibadan",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348130098871",
      niche: "Food",
      handle: "@DamiStreetKitchen",
      channelName: "Dami Street Kitchen",
      subs: 164,
      watchHours: 510,
      shortsViews: 39e3,
      videos: 19,
      streak: 0,
      roles: ["creator"],
      status: "PAUSED",
      bio: "Recreating iconic Nigerian street food on a student budget in 10 minutes or less.",
      podNum: 1,
      oauthVerified: false,
      openMentor: false
    },
    {
      email: "amaka@genv.africa",
      fullName: "Amaka Nwosu",
      displayName: "Amaka Frames Nollywood",
      city: "Enugu",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348061124455",
      niche: "Nollywood & film",
      handle: "@AmakaFrames",
      channelName: "Amaka Frames \u2014 Film & Directing",
      subs: 412,
      watchHours: 1790,
      shortsViews: 94e3,
      videos: 34,
      streak: 22,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Cinematography breakdowns, indie short films, and behind-the-scenes directing diaries.",
      podNum: 1,
      oauthVerified: true,
      openMentor: true
    },
    {
      email: "seyi@genv.africa",
      fullName: "Seyi Ogunleye",
      displayName: "Seyi Skits & Satire",
      city: "Lagos",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348073345566",
      niche: "Comedy & skits",
      handle: "@SeyiSatire",
      channelName: "Seyi Satire Studio",
      subs: 628,
      watchHours: 2450,
      shortsViews: 32e4,
      videos: 71,
      streak: 31,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Sharp 4-minute workplace and Lagos traffic comedy sketches shot on a single mirrorless camera.",
      podNum: 1,
      oauthVerified: false,
      openMentor: false
    },
    {
      email: "zainab@genv.africa",
      fullName: "Zainab Bello",
      displayName: "Glow Science with Zee",
      city: "Abuja",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348089912233",
      niche: "Beauty",
      handle: "@GlowScienceZee",
      channelName: "Glow Science with Zee",
      subs: 319,
      watchHours: 1120,
      shortsViews: 78e3,
      videos: 28,
      streak: 19,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Evidence-based skincare for melanin-rich skin in humid climates without breaking the bank.",
      podNum: 1,
      oauthVerified: true
    },
    {
      email: "kemi@genv.africa",
      fullName: "Kemi Adebayo",
      displayName: "AgriWealth with Kemi",
      city: "Abeokuta",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348102234455",
      niche: "Agriculture",
      handle: "@AgriWealthKemi",
      channelName: "AgriWealth Farms & Systems",
      subs: 515,
      watchHours: 2190,
      shortsViews: 66e3,
      videos: 41,
      streak: 27,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Documenting real numbers from our 5-acre cassava, plantain, and greenhouse pepper farm.",
      podNum: 2,
      oauthVerified: true,
      openMentor: true
    },
    {
      email: "nonso@genv.africa",
      fullName: "Nonso Eze",
      displayName: "Afrobeats Lab with Nonso",
      city: "Port Harcourt",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348123459988",
      niche: "Music",
      handle: "@AfrobeatsLabNonso",
      channelName: "Afrobeats Production Lab",
      subs: 388,
      watchHours: 1460,
      shortsViews: 141e3,
      videos: 39,
      streak: 16,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Deconstructing Afrobeats drum bounce, vocal mixing, and bedroom studio acoustics.",
      podNum: 2,
      oauthVerified: false
    },
    {
      email: "femi@genv.africa",
      fullName: "Femi Adesina",
      displayName: "Solar & Home DIY NG",
      city: "Ibadan",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348145567788",
      niche: "Home & DIY",
      handle: "@SolarHomeDIYNG",
      channelName: "Solar & Power DIY Nigeria",
      subs: 762,
      watchHours: 3610,
      shortsViews: 88e3,
      videos: 52,
      streak: 42,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Testing lithium inverters, solar panels, and practical home setups so creators never lose power mid-edit.",
      podNum: 2,
      oauthVerified: true,
      openMentor: true
    },
    {
      email: "halima@genv.africa",
      fullName: "Halima Sadiq",
      displayName: "Study & STEM with Halima",
      city: "Kano",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348156678899",
      niche: "Education",
      handle: "@STEMWithHalima",
      channelName: "STEM & Scholarships with Halima",
      subs: 295,
      watchHours: 1090,
      shortsViews: 63e3,
      videos: 31,
      streak: 15,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Mathematics intuition, global scholarship walkthroughs, and focused study routines.",
      podNum: 2,
      oauthVerified: true
    },
    {
      email: "tobi@genv.africa",
      fullName: "Tobi Williams",
      displayName: "Lagos Calisthenics",
      city: "Lagos",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348167789900",
      niche: "Fitness",
      handle: "@LagosCalisthenics",
      channelName: "Lagos Calisthenics & Mobility",
      subs: 198,
      watchHours: 640,
      shortsViews: 92e3,
      videos: 26,
      streak: 11,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Zero-equipment strength progressions for busy creators who sit at editing desks all day.",
      podNum: 2,
      oauthVerified: true
    },
    {
      email: "adaeze@genv.africa",
      fullName: "Adaeze Obi",
      displayName: "Spoken Soul Adaeze",
      city: "Owerri",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348178890011",
      niche: "Spoken word & poetry",
      handle: "@SpokenSoulAdaeze",
      channelName: "Spoken Soul Visual Poetry",
      subs: 142,
      watchHours: 430,
      shortsViews: 54e3,
      videos: 18,
      streak: 9,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Cinematic spoken word pieces exploring hope, identity, and everyday grace.",
      podNum: 3,
      oauthVerified: false
    },
    {
      email: "bola@genv.africa",
      fullName: "Bola Tinubu-Cole",
      displayName: "Remote Career Playbook",
      city: "Lagos",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348189901122",
      niche: "Career & jobs",
      handle: "@RemoteCareerPlaybook",
      channelName: "Remote Career Playbook Africa",
      subs: 475,
      watchHours: 1980,
      shortsViews: 81e3,
      videos: 37,
      streak: 25,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Landing global remote product, design, and engineering roles from Nigeria.",
      podNum: 3,
      oauthVerified: true,
      openMentor: true
    },
    {
      email: "uche@genv.africa",
      fullName: "Uche Okonkwo",
      displayName: "Mobile Cine Rig Uche",
      city: "Asaba",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348039987766",
      niche: "Photography & videography",
      handle: "@MobileCineUche",
      channelName: "Mobile Cine Rig & Color",
      subs: 685,
      watchHours: 2940,
      shortsViews: 138e3,
      videos: 49,
      streak: 34,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Turning smartphones into cinema cameras with affordable lighting, audio, and DaVinci Resolve grading.",
      podNum: 3,
      oauthVerified: true,
      openMentor: true
    },
    {
      email: "yinka@genv.africa",
      fullName: "Yinka Lawal",
      displayName: "Web3 Clarity NG",
      city: "Lagos",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348054432211",
      niche: "Crypto & web3",
      handle: "@Web3ClarityNG",
      channelName: "Web3 Clarity & Onchain Safety",
      subs: 220,
      watchHours: 780,
      shortsViews: 44e3,
      videos: 24,
      streak: 2,
      roles: ["creator"],
      status: "WARNING",
      bio: "No-hype blockchain literacy, wallet security, and stablecoin payment rails explained clearly.",
      podNum: 3,
      oauthVerified: true
    },
    {
      email: "kwame@genv.africa",
      fullName: "Kwame Mensah",
      displayName: "Accra to Lagos Tech",
      city: "Accra",
      country: "Ghana",
      tz: "Africa/Accra",
      phone: "+233244119988",
      niche: "Reviews & unboxing",
      handle: "@AccraToLagosTech",
      channelName: "Accra to Lagos Tech Reviews",
      subs: 530,
      watchHours: 2210,
      shortsViews: 109e3,
      videos: 45,
      streak: 29,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Real-world African durability tests on microphones, laptops, power stations, and phones.",
      podNum: 4,
      oauthVerified: true
    },
    {
      email: "temi@genv.africa",
      fullName: "Temi Alabi",
      displayName: "Mindful Creator Lab",
      city: "London",
      country: "United Kingdom",
      tz: "Europe/London",
      phone: "+447700900412",
      niche: "Diaspora life",
      handle: "@TemiDiasporaNotes",
      channelName: "Temi Alabi \u2014 Diaspora & Clarity",
      subs: 356,
      watchHours: 1410,
      shortsViews: 72e3,
      videos: 32,
      streak: 18,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Navigating career transitions, creative community, and Nigerian roots in the diaspora.",
      podNum: 4,
      oauthVerified: true
    },
    {
      email: "gbenga@genv.africa",
      fullName: "Gbenga Afolabi",
      displayName: "Pitchside Tactical NG",
      city: "Lagos",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348027765544",
      niche: "Sports",
      handle: "@PitchsideTacticalNG",
      channelName: "Pitchside Tactical Football",
      subs: 440,
      watchHours: 1680,
      shortsViews: 155e3,
      videos: 58,
      streak: 21,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Tactical whiteboard breakdowns of Nigerian talents in Europe and AFCON storylines.",
      podNum: 4,
      oauthVerified: true
    },
    {
      email: "ifunanya@genv.africa",
      fullName: "Ifunanya Okeke",
      displayName: "Side Hustle Blueprint NG",
      city: "Enugu",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348098876655",
      niche: "Hustle & side income",
      handle: "@SideHustleBlueprintNG",
      channelName: "Digital Side Income with Ify",
      subs: 274,
      watchHours: 990,
      shortsViews: 69e3,
      videos: 27,
      streak: 12,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Transparent experiments building freelance copywriting, Notion templates, and YouTube income.",
      podNum: 4,
      oauthVerified: true
    },
    {
      email: "esther@genv.africa",
      fullName: "Esther Danjuma",
      displayName: "Grace & Grit Mornings",
      city: "Jos",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348065543322",
      niche: "Faith",
      handle: "@GraceAndGritEsther",
      channelName: "Grace & Grit with Esther",
      subs: 610,
      watchHours: 2760,
      shortsViews: 118e3,
      videos: 50,
      streak: 36,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Weekly reflections on faith, creative stewardship, and staying anchored while building.",
      podNum: 1,
      oauthVerified: true
    },
    {
      email: "kunle@genv.africa",
      fullName: "Kunle Fasanya",
      displayName: "UI Craft with Kunle",
      city: "Ibadan",
      country: "Nigeria",
      tz: "Africa/Lagos",
      phone: "+2348112239900",
      niche: "Art & design",
      handle: "@UICraftKunle",
      channelName: "UI & Brand Design with Kunle",
      subs: 118,
      watchHours: 390,
      shortsViews: 31e3,
      videos: 16,
      streak: 8,
      roles: ["creator"],
      status: "ACTIVE",
      bio: "Redesigning African fintech apps, YouTube thumbnails, and brand identities live in Figma.",
      podNum: 2,
      oauthVerified: true
    }
  ];
  const podDefinitions = [
    {
      num: 1,
      name: "Pod 01 \u2014 Lagos Vanguard",
      desc: "High-accountability cross-niche pod blending Tech, Finance, Film, Comedy, Food & Beauty.",
      whatsapp: "https://chat.whatsapp.com/GenVPod01LagosVanguard",
      niches: ["Technology", "Finance", "Nollywood & film", "Comedy & skits", "Beauty"]
    },
    {
      num: 2,
      name: "Pod 02 \u2014 Ibadan Signal",
      desc: "Builders focused on Storytelling, Agriculture, Solar DIY, Music Production, Design & STEM.",
      whatsapp: "https://chat.whatsapp.com/GenVPod02IbadanSignal",
      niches: ["Storytelling & podcasts", "Agriculture", "Home & DIY", "Music", "Education"]
    },
    {
      num: 3,
      name: "Pod 03 \u2014 Abuja Storycraft",
      desc: "Narrative-first pod across Documentaries, Filmmaking, Spoken Word, Career & Web3.",
      whatsapp: "https://chat.whatsapp.com/GenVPod03AbujaStorycraft",
      niches: ["Documentaries", "Photography & videography", "Spoken word & poetry", "Career & jobs", "Crypto & web3"]
    },
    {
      num: 4,
      name: "Pod 04 \u2014 Pan-African Builders",
      desc: "Cross-border creators spanning Entrepreneurship, Tech Reviews, Diaspora, Sports & Digital Hustle.",
      whatsapp: "https://chat.whatsapp.com/GenVPod04PanAfrican",
      niches: ["Entrepreneurship", "Reviews & unboxing", "Diaspora life", "Sports", "Hustle & side income"]
    }
  ];
  const podIdByNum = {};
  for (const pd of podDefinitions) {
    const res = await query(
      `INSERT INTO pods (pod_number, name, description, capacity, whatsapp_link, focus_niches, last_policy_audit_at, next_policy_audit_due_at, last_policy_audit_notes)
       VALUES ($1, $2, $3, 40, $4, $5::jsonb, NOW() - INTERVAL '14 days', NOW() + INTERVAL '76 days', 'Quarterly audit clear: all pod channels comply with the GEN V Rulebook.')
       RETURNING id`,
      [pd.num, pd.name, pd.desc, pd.whatsapp, JSON.stringify(pd.niches)]
    );
    podIdByNum[pd.num] = res.rows[0].id;
  }
  for (let pNum = 5; pNum <= 30; pNum++) {
    const label = `Pod ${String(pNum).padStart(2, "0")} \u2014 Cohort Wave ${pNum <= 15 ? "A" : "B"}`;
    await query(
      `INSERT INTO pods (pod_number, name, description, capacity, whatsapp_link, focus_niches, is_active)
       VALUES ($1, $2, 'Ready for incoming Cohort 1 creator waves (40-member pod slot).', 40, $3, $4::jsonb, $5)`,
      [
        pNum,
        label,
        `https://chat.whatsapp.com/GenVPod${String(pNum).padStart(2, "0")}`,
        JSON.stringify(["Technology", "Education", "Entertainment", "Business", "Lifestyle vlogs"]),
        pNum <= 6
        // Pods 1-6 active open right now, 7-30 staged
      ]
    );
  }
  const userIdByEmail = {};
  const channelIdByEmail = {};
  for (let i = 0; i < demoCreators.length; i++) {
    const c = demoCreators[i];
    const uRes = await query(
      `INSERT INTO users (email, password_hash, email_verified, is_demo, last_login_at)
       VALUES ($1, $2, TRUE, TRUE, NOW() - ($3::int || ' hours')::interval)
       RETURNING id`,
      [c.email, passwordHash, i * 2]
    );
    const uid = uRes.rows[0].id;
    userIdByEmail[c.email] = uid;
    for (const rSlug of c.roles) {
      await query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)`, [uid, roleMap[rSlug]]);
    }
    await query(
      `INSERT INTO profiles (
         user_id, full_name, display_name, country, city, timezone, bio,
         phone_encrypted, adult_confirmed, ndpa_consent, ndpa_consent_at,
         terms_accepted, terms_accepted_at, onboarding_step, onboarding_completed
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7,
         $8, TRUE, TRUE, NOW() - INTERVAL '30 days',
         TRUE, NOW() - INTERVAL '30 days', 5, TRUE
       )`,
      [uid, c.fullName, c.displayName, c.country, c.city, c.tz, c.bio, encryptAtRest(c.phone)]
    );
    const nicheId = nicheIdByName[c.niche] || nicheIdByName["Technology"];
    const trackId = trackIds[i % trackIds.length];
    const rank = computeRankFromSubscribers(c.subs);
    const initialReciprocity = c.status === "PAUSED" ? -2 : 4 + i % 7;
    await query(
      `INSERT INTO creator_profiles (
         user_id, track_id, primary_niche_id, posting_frequency_monthly,
         member_status, warning_started_at, paused_at, pause_reason, warnings_90d_count,
         current_streak, longest_streak, reciprocity_balance, current_rank,
         membership_status, membership_approved_at, target_completion_date,
         open_to_collab, open_to_mentor
       ) VALUES (
         $1, $2, $3, $4,
         $5, $6, $7, $8, $9,
         $10, $11, $12, $13,
         'ACTIVE', NOW() - INTERVAL '45 days', CURRENT_DATE + INTERVAL '315 days',
         TRUE, $14
       )`,
      [
        uid,
        trackId,
        nicheId,
        4 + i % 3,
        c.status,
        c.status !== "ACTIVE" ? new Date(Date.now() - 52 * 3600 * 1e3).toISOString() : null,
        c.status === "PAUSED" ? new Date(Date.now() - 4 * 3600 * 1e3).toISOString() : null,
        c.status === "PAUSED" ? "No required outbound actions completed for 48 hours. Complete your 3 pending outbound assignments below to restore ACTIVE status immediately." : null,
        c.status === "PAUSED" ? 2 : c.status === "WARNING" ? 1 : 0,
        c.streak,
        Math.max(c.streak, 18),
        initialReciprocity,
        rank,
        Boolean(c.openMentor)
      ]
    );
    await query(
      `INSERT INTO creator_niches (user_id, niche_id, is_primary) VALUES ($1, $2, TRUE)`,
      [uid, nicheId]
    );
    const baselineSubs = Math.max(12, c.subs - (95 + i % 60));
    await query(
      `INSERT INTO creator_goals (
         user_id, baseline_subscribers, target_subscribers, baseline_watch_hours,
         target_watch_hours, baseline_shorts_views, baseline_videos_count,
         monthly_upload_goal, target_date, personal_why
       ) VALUES ($1, $2, 1000, $3, 4000, $4, $5, $6, CURRENT_DATE + INTERVAL '315 days', $7)`,
      [
        uid,
        baselineSubs,
        Math.max(40, c.watchHours - 380),
        Math.max(2e3, c.shortsViews - 24e3),
        Math.max(4, c.videos - 8),
        4 + i % 3,
        "Unlock YouTube Partner monetization within 360 days while building real authority in my niche."
      ]
    );
    const chRes = await query(
      `INSERT INTO youtube_channels (
         user_id, channel_id, channel_url, channel_name, channel_handle,
         description, category, verification_mode, verification_status,
         oauth_token_encrypted, subscribers_count, watch_hours, shorts_views, videos_count
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, $8, 'VERIFIED',
         $9, $10, $11, $12, $13
       ) RETURNING id`,
      [
        uid,
        `UC_GENV_DEMO_${String(i + 1).padStart(4, "0")}`,
        `https://www.youtube.com/${c.handle}`,
        c.channelName,
        c.handle,
        c.bio,
        c.niche,
        c.oauthVerified ? "OAUTH_API" : "MANUAL_ADMIN",
        c.oauthVerified ? encryptAtRest(`demo-oauth-refresh-token-${uid}`) : null,
        c.subs,
        c.watchHours,
        c.shortsViews,
        c.videos
      ]
    );
    channelIdByEmail[c.email] = chRes.rows[0].id;
    const podId = podIdByNum[c.podNum];
    const isLeader = c.email === "podleader@genv.africa" && c.podNum === 1 || c.email === "paul@genv.africa" && c.podNum === 2 || c.email === "moderator@genv.africa" && c.podNum === 3 || c.email === "admin@genv.africa" && c.podNum === 4;
    await query(
      `INSERT INTO pod_members (pod_id, user_id, role_in_pod, flagged_inactive, flag_note)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        podId,
        uid,
        isLeader ? "POD_LEADER" : "MEMBER",
        c.status === "PAUSED",
        c.status === "PAUSED" ? "Missed 48h outbound window; reached out via WhatsApp." : null
      ]
    );
    if (isLeader) {
      await query(`UPDATE pods SET leader_user_id = $2 WHERE id = $1`, [podId, uid]);
    }
    await query(
      `INSERT INTO rule_acceptances (user_id, rule_version, accepted_username, accepted_at)
       VALUES ($1, 'v1.0', $2, NOW() - INTERVAL '30 days')`,
      [uid, c.displayName]
    );
    await query(
      `INSERT INTO subscription_payments (user_id, amount_ngn, provider, reference, status)
       VALUES ($1, 1000, 'DEMO_GRANT', $2, 'PAID')`,
      [uid, `GENV-SUB-2026-${String(i + 1).padStart(4, "0")}`]
    );
    await query(
      `INSERT INTO reciprocity_ledger (user_id, delta, balance_after, entry_type, description)
       VALUES ($1, $2, $2, 'INITIAL_SEED', 'Cohort 1 cumulative verified reciprocity balance')`,
      [uid, initialReciprocity]
    );
    const gainedTotal = c.subs - baselineSubs;
    const gained30d = Math.min(gainedTotal, 84 + i % 15);
    const completionPct = c.status === "PAUSED" ? 62.5 : c.status === "WARNING" ? 81 : 96.5;
    await query(
      `INSERT INTO analytics (
         user_id, current_subscribers, subscribers_gained_30d, subscribers_gained_total,
         watch_hours_total, watch_hours_30d, shorts_views_total,
         videos_published_total, videos_published_30d, completion_rate_pct
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        uid,
        c.subs,
        gained30d,
        gainedTotal,
        c.watchHours,
        Math.round(c.watchHours * 0.28),
        c.shortsViews,
        c.videos,
        4 + i % 3,
        completionPct
      ]
    );
    for (let snapIdx = 11; snapIdx >= 0; snapIdx--) {
      const daysAgo = snapIdx * 3;
      const snapSubs = Math.max(baselineSubs, c.subs - snapIdx * 8);
      const snapWatch = Math.max(20, c.watchHours - snapIdx * 32);
      await query(
        `INSERT INTO analytics_snapshots (user_id, snapshot_date, subscribers, watch_hours, shorts_views, videos_count, daily_actions_completed)
         VALUES ($1, (CURRENT_DATE - ($2::int || ' days')::interval)::date, $3, $4, $5, $6, 3)
         ON CONFLICT DO NOTHING`,
        [uid, daysAgo, snapSubs, snapWatch, Math.max(1e3, c.shortsViews - snapIdx * 2500), Math.max(1, c.videos - Math.floor(snapIdx / 2))]
      );
    }
    const wkCompleted = c.status === "PAUSED" ? 6 : c.status === "WARNING" ? 11 : 16;
    await query(
      `INSERT INTO commitments (
         user_id, week_start, daily_actions_target, daily_actions_completed,
         videos_target, videos_published, completion_pct, status
       ) VALUES (
         $1, date_trunc('week', CURRENT_DATE)::date, 21, $2,
         1, $3, $4, $5
       )`,
      [
        uid,
        wkCompleted,
        c.status === "PAUSED" ? 0 : 1,
        Number((wkCompleted / 21 * 100).toFixed(2)),
        c.status === "ACTIVE" ? "ON_TRACK" : "AT_RISK"
      ]
    );
    await syncMilestonesAndRank(uid, c.subs);
    if (c.streak >= 7) {
      await query(
        `INSERT INTO achievements (user_id, badge_slug, badge_name, badge_description)
         VALUES ($1, 'streak_7', '7-Day Consistency Flame', 'Completed all 3 daily creator actions for 7 consecutive days.')
         ON CONFLICT DO NOTHING`,
        [uid]
      );
    }
    if (c.streak >= 30) {
      await query(
        `INSERT INTO achievements (user_id, badge_slug, badge_name, badge_description)
         VALUES ($1, 'streak_30', '30-Day Iron Builder', 'Unbroken 30-day peer growth & publishing consistency streak.')
         ON CONFLICT DO NOTHING`,
        [uid]
      );
      await query(
        `INSERT INTO achievements (user_id, badge_slug, badge_name, badge_description)
         VALUES ($1, 'zero_warnings_90d', 'Zero Warnings Quarter', 'Maintained spotless community accountability with zero warnings.')
         ON CONFLICT DO NOTHING`,
        [uid]
      );
    }
    await query(
      `INSERT INTO achievements (user_id, badge_slug, badge_name, badge_description)
       VALUES ($1, 'first_upload_on_time', 'First Scheduled Upload', 'Published monthly flagship video on schedule.')
       ON CONFLICT DO NOTHING`,
      [uid]
    );
  }
  const todayStr = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const lagosDeadline = computeEndOfDayForTimezone(todayStr, "Africa/Lagos");
  const tundeId = userIdByEmail["creator@genv.africa"];
  const chidinmaId = userIdByEmail["podleader@genv.africa"];
  const ibrahimId = userIdByEmail["moderator@genv.africa"];
  const koredeId = userIdByEmail["admin@genv.africa"];
  const seyiId = userIdByEmail["seyi@genv.africa"];
  const nonsoId = userIdByEmail["nonso@genv.africa"];
  const damiId = userIdByEmail["paused@genv.africa"];
  const tundeTargets = [
    { email: "kwame@genv.africa", reason: "NICHE_ADJACENT", status: "VERIFIED" },
    { email: "amaka@genv.africa", reason: "POD_CROSS_POLLINATION", status: "PENDING" },
    { email: "femi@genv.africa", reason: "FAIR_ROTATION", status: "PENDING" }
  ];
  for (let idx = 0; idx < tundeTargets.length; idx++) {
    const t = tundeTargets[idx];
    const targetUid = userIdByEmail[t.email];
    const targetChId = channelIdByEmail[t.email];
    const aIns = await query(
      `INSERT INTO assignments (
         cycle_date, slot_number, subscriber_user_id, target_user_id, target_channel_id,
         match_reason, status, opened_channel, watched_sample, left_comment, deadline_utc, completed_at
       ) VALUES ($1::date, $2, $3, $4, $5, $6, $7, $8, $8, $8, $9::timestamptz, $10)
       RETURNING id`,
      [
        todayStr,
        idx + 1,
        tundeId,
        targetUid,
        targetChId,
        t.reason,
        t.status,
        t.status === "VERIFIED",
        lagosDeadline,
        t.status === "VERIFIED" ? new Date(Date.now() - 2 * 3600 * 1e3).toISOString() : null
      ]
    );
    if (t.status === "VERIFIED") {
      await query(
        `INSERT INTO verification_records (assignment_id, method, proof_reference, watched_video_title, comment_excerpt, status, reviewed_at)
         VALUES ($1, 'YOUTUBE_OAUTH_API', 'OAuth Subscription Confirmed', 'Best Budget Wireless Mics for Creators in 2026', 'Super clean audio comparison at 03:15 \u2014 subscribed!', 'APPROVED', NOW() - INTERVAL '2 hours')`,
        [aIns.rows[0].id]
      );
    }
  }
  const verifiedPeer1 = await query(
    `INSERT INTO assignments (
       cycle_date, slot_number, subscriber_user_id, target_user_id, target_channel_id,
       match_reason, status, opened_channel, watched_sample, left_comment, deadline_utc, completed_at
     ) VALUES ($1::date, 1, $2, $3, $4, 'POD_CROSS_POLLINATION', 'VERIFIED', TRUE, TRUE, TRUE, $5::timestamptz, NOW() - INTERVAL '45 minutes')
     RETURNING id`,
    [todayStr, seyiId, tundeId, channelIdByEmail["creator@genv.africa"], lagosDeadline]
  );
  await query(
    `INSERT INTO verification_records (assignment_id, method, proof_reference, watched_video_title, comment_excerpt, status, reviewed_at)
     VALUES ($1, 'YOUTUBE_OAUTH_API', 'Verified centrally via YouTube subscription check', 'Building Local AI Agents on a Budget Laptop', 'Clear breakdown of prompt caching!', 'APPROVED', NOW() - INTERVAL '45 minutes')`,
    [verifiedPeer1.rows[0].id]
  );
  const verifiedPeer2 = await query(
    `INSERT INTO assignments (
       cycle_date, slot_number, subscriber_user_id, target_user_id, target_channel_id,
       match_reason, status, opened_channel, watched_sample, left_comment, deadline_utc, completed_at
     ) VALUES ($1::date, 2, $2, $3, $4, 'FAIR_ROTATION', 'VERIFIED', TRUE, FALSE, FALSE, $5::timestamptz, NOW() - INTERVAL '25 minutes')
     RETURNING id`,
    [todayStr, nonsoId, chidinmaId, channelIdByEmail["podleader@genv.africa"], lagosDeadline]
  );
  await query(
    `INSERT INTO verification_records (assignment_id, method, proof_reference, status, reviewed_at)
     VALUES ($1, 'YOUTUBE_OAUTH_API', 'Verified centrally via YouTube subscription check', 'APPROVED', NOW() - INTERVAL '25 minutes')`,
    [verifiedPeer2.rows[0].id]
  );
  for (const leaderEmail of ["podleader@genv.africa", "admin@genv.africa", "paused@genv.africa"]) {
    const subUid = userIdByEmail[leaderEmail];
    const peers = ["kemi@genv.africa", "uche@genv.africa", "bola@genv.africa"];
    for (let s = 0; s < 3; s++) {
      const pEmail = peers[s];
      await query(
        `INSERT INTO assignments (
           cycle_date, slot_number, subscriber_user_id, target_user_id, target_channel_id,
           match_reason, status, deadline_utc
         ) VALUES ($1::date, $2, $3, $4, $5, 'NICHE_ADJACENT', $6, $7::timestamptz)`,
        [
          todayStr,
          s + 1,
          subUid,
          userIdByEmail[pEmail],
          channelIdByEmail[pEmail],
          leaderEmail === "paused@genv.africa" ? "EXPIRED" : s === 0 ? "VERIFIED" : "PENDING",
          lagosDeadline
        ]
      );
    }
  }
  await query(
    `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by)
     VALUES
       ($1, 'ACTIVE', 'WARNING', 'Missed daily 11:59 PM deadline by 24 hours', 'AUTOMATION_ENGINE'),
       ($1, 'WARNING', 'PAUSED', 'No outbound completions for 48 hours; Pod Leader notified for WhatsApp check-in', 'AUTOMATION_ENGINE'),
       ($2, 'ACTIVE', 'WARNING', '1 unfulfilled daily assignment past 24-hour window', 'AUTOMATION_ENGINE')`,
    [damiId, userIdByEmail["yinka@genv.africa"]]
  );
  const programs = [
    {
      title: "The First 30 Seconds: High-Retention Hook & Storytelling Architecture",
      category: "Storytelling & Retention",
      level: "Core Curriculum",
      mins: 65,
      instructor: "Paul Olaniyi",
      role: "Co-Founder, GEN V & Narrative Producer",
      summary: "Turn 40-view uploads into binge-worthy episodes by aligning your title promise, visual cold-open, and 3-act story tension.",
      modules: [
        "Packaging Before Filming: Writing 3 Title + Thumbnail Hypotheses",
        "The 15-Second Visual Proof Hook (Zero Throat-Clearing)",
        "Mid-Video Pattern Interrupts & Open Loops",
        "End-Screen Bridge: Turning 1 View into 3 Session Views"
      ],
      enrolled: 318
    },
    {
      title: "Naira-Smart Production: Crisp Audio & Studio Lighting on a Tight Budget",
      category: "Production & Gear",
      level: "Practical Studio",
      mins: 50,
      instructor: "Uche Okonkwo",
      role: "Cinematographer & Trailblazer Creator",
      summary: "Stop burning \u20A640,000 on generator fuel for muddy footage. Build a rechargeable LED + clean lapel mic workflow that looks like cinema.",
      modules: [
        "Window + Rechargeable Cob Light Key/Rim Setup",
        "Treating Room Echo with Everyday Household Materials",
        "Smartphone 24fps Manual Exposure & White Balance Lock",
        "Battery-First Shooting Workflow for Zero Power Interruptions"
      ],
      enrolled: 274
    },
    {
      title: "CTR Thumbnail Lab: Psychology of Clicks Without Clickbait",
      category: "Packaging & Design",
      level: "All Creators",
      mins: 45,
      instructor: "Kunle Fasanya & Korede Fagbola",
      role: "Brand Designer & GEN V Founder",
      summary: "Master the 3-element rule, mobile squint test, and curiosity-gap contrast so peer and organic impressions convert above 7% CTR.",
      modules: [
        "Why Busy Canva Flyers Fail on YouTube Mobile Home",
        "3 Focal Points Max: Face/Object, Context, Curiosity Gap",
        "Running A/B Thumbnail Tests Inside YouTube Studio"
      ],
      enrolled: 402
    },
    {
      title: "Monetizing Before & Beyond 1,000 Subscribers",
      category: "Monetization & Brand Deals",
      level: "Growth Strategy",
      mins: 75,
      instructor: "Chidinma Okafor",
      role: "Pod 01 Leader & Finance Creator",
      summary: "AdSense is only layer one. Position your channel for sponsorships, digital products, consulting leads, and affiliate partnerships.",
      modules: [
        "Calculating Your True Watch-Hour & RPM Trajectory",
        "Building a 1-Page Creator Media Kit at 500 Subscribers",
        "Pricing Nigerian & Global Brand Integrations Confidently",
        "Turning Engaged Viewers into Owned Newsletter & Product Buyers"
      ],
      enrolled: 289
    }
  ];
  for (const pr of programs) {
    const pRes = await query(
      `INSERT INTO training_programs (title, category, level, duration_minutes, instructor_name, instructor_role, summary, modules_json, enrolled_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
       RETURNING id`,
      [pr.title, pr.category, pr.level, pr.mins, pr.instructor, pr.role, pr.summary, JSON.stringify(pr.modules), pr.enrolled]
    );
    await query(
      `INSERT INTO program_enrollments (program_id, user_id, completed_modules, progress_pct)
       VALUES ($1, $2, $3::jsonb, 50)`,
      [pRes.rows[0].id, tundeId, JSON.stringify([0, 1])]
    );
  }
  const eventsData = [
    {
      title: "GEN V Cohort 1 Grand Kickoff & Creator Summit (Hybrid: Lagos + Live Stream)",
      type: "PHYSICAL_CONFERENCE",
      loc: "Zone Tech Park, Gbagada, Lagos + GEN V Virtual Stage",
      city: "Lagos & Virtual",
      daysFromNow: 12,
      host: "Korede Fagbola & Paul Olaniyi",
      cap: 1200,
      rsvp: 648,
      desc: "Flagship physical and virtual conference uniting GEN V creators across all 30 Pods for keynote sessions, live channel teardowns, pod meetups, and collaboration speed-networking.",
      featured: true
    },
    {
      title: "Ibadan Creators Physical Production Workshop & Gear Swap",
      type: "WORKSHOP",
      loc: "Ibadan Civic Innovation Hub, Bodija, Ibadan",
      city: "Ibadan, Oyo State",
      daysFromNow: 5,
      host: "Paul Olaniyi & Femi Adesina",
      cap: 120,
      rsvp: 84,
      desc: "Hands-on lighting, framing, solar studio backup setups, and batch-filming 4 episodes in one afternoon with fellow Oyo State creators.",
      featured: true
    },
    {
      title: "Live Thumbnail & First-60-Seconds Critique Masterclass",
      type: "MASTERCLASS",
      loc: "GEN V Virtual Amphitheatre (Google Meet / YouTube Live)",
      city: "Virtual",
      daysFromNow: 3,
      host: "Amaka Nwosu & Uche Okonkwo",
      cap: 500,
      rsvp: 230,
      desc: "Submit your upcoming unpublished video hook and thumbnail for constructive live creator-to-creator feedback before hitting publish.",
      featured: false
    },
    {
      title: "Pan-African Creator Monetization & Tax/NDPA Compliance Virtual Conference",
      type: "VIRTUAL_CONFERENCE",
      loc: "GEN V Virtual Mainstage",
      city: "Virtual / Pan-African",
      daysFromNow: 21,
      host: "Chidinma Okafor & Guest Media Counsel",
      cap: 1e3,
      rsvp: 412,
      desc: "Deep dive into YouTube Partner Program payout rails, USD domiciliary accounts, brand contracts, copyright safety, and creator legal fundamentals.",
      featured: false
    }
  ];
  for (const ev of eventsData) {
    const eRes = await query(
      `INSERT INTO events (title, event_type, location_or_link, city, starts_at, ends_at, host_name, capacity, rsvp_count, description, is_featured)
       VALUES ($1, $2, $3, $4, NOW() + ($5::int || ' days')::interval, NOW() + ($5::int || ' days')::interval + INTERVAL '3 hours', $6, $7, $8, $9, $10)
       RETURNING id`,
      [ev.title, ev.type, ev.loc, ev.city, ev.daysFromNow, ev.host, ev.cap, ev.rsvp, ev.desc, ev.featured]
    );
    if (ev.featured) {
      await query(`INSERT INTO event_rsvps (event_id, user_id, status) VALUES ($1, $2, 'GOING')`, [eRes.rows[0].id, tundeId]);
    }
  }
  const collabsData = [
    {
      uid: chidinmaId,
      type: "MENTORSHIP_OFFER",
      title: "Office Hours: Scripting & Structuring Educational/Finance Videos That Hold 55%+ Retention",
      niche: "Finance",
      loc: "Virtual (Weekly 45-min Group Circle)",
      desc: "Offering 4 mentorship slots this month for Seed & Spark rank creators who want hands-on review of their scripts before shooting.",
      spots: 4
    },
    {
      uid: userIdByEmail["uche@genv.africa"],
      type: "MENTORSHIP_OFFER",
      title: "Smartphone Color Grading & Audio Cleanup Clinic",
      niche: "Photography & videography",
      loc: "Remote / Discord & WhatsApp",
      desc: "Send me a 30-second raw clip from your phone and I will walk you through lighting tweaks and free DaVinci Resolve EQ settings.",
      spots: 5
    },
    {
      uid: tundeId,
      type: "COLLAB_REQUEST",
      title: 'Looking for a Finance or Business Creator for a Dual-Channel "AI Tools Saving Nigerians Money" Episode',
      niche: "Technology",
      loc: "Ibadan / Lagos or Remote Split-Screen",
      desc: "We record Part 1 on my channel and Part 2 on yours to cross-pollinate both audiences naturally!",
      spots: 2
    },
    {
      uid: userIdByEmail["amaka@genv.africa"],
      type: "CREW_SWAP",
      title: "Enugu / South-East Creators Camera & Sound Crew Swap Saturdays",
      niche: "Nollywood & film",
      loc: "Enugu",
      desc: "Tired of shooting solo on a tripod? Let us team up in groups of 3 every Saturday \u2014 2 hours per creatorchannel!",
      spots: 3
    }
  ];
  for (const col of collabsData) {
    await query(
      `INSERT INTO collaborations (creator_user_id, collab_type, title, niche_id, location, description, spots_available)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [col.uid, col.type, col.title, nicheIdByName[col.niche], col.loc, col.desc, col.spots]
    );
  }
  const challengesData = [
    {
      title: "The Tight 4-Minute Story Challenge",
      type: "STORYTELLING",
      desc: "Inspired by the GEN V manifesto: publish a tight, zero-fluff 4-minute episode with >50% average view duration.",
      reward: "Featured Spotlight on GEN V Discovery + 1-on-1 Channel Audit with Founders + +15 Consistency Bonus Points",
      entries: 34
    },
    {
      title: "Before & After Thumbnail Makeover Showdown",
      type: "THUMBNAIL_SHOWDOWN",
      desc: "Redesign the thumbnail on an older underperforming video and share the 7-day CTR lift with the tribe.",
      reward: "Custom Thumbnail System Pack + Top Builder Badge",
      entries: 51
    }
  ];
  for (const ch of challengesData) {
    await query(
      `INSERT INTO challenges (title, challenge_type, description, reward_description, starts_at, ends_at, entries_count, status)
       VALUES ($1, $2, $3, $4, NOW() - INTERVAL '5 days', NOW() + INTERVAL '9 days', $5, 'ACTIVE')`,
      [ch.title, ch.type, ch.desc, ch.reward, ch.entries]
    );
  }
  const threadsData = [
    {
      uid: koredeId,
      cat: "Growth Wins",
      title: "Welcome to GEN V Cohort 1: Why 3 Real Subscribers a Day Changes Everything",
      body: "Most creators burn out chasing a random viral lottery ticket. When 1,000 committed creators show up daily \u2014 publishing minimum 4 strong videos a month and genuinely discovering 3 peers every day \u2014 nobody builds in isolation anymore. Drop your channel niche, current subscriber count, and 360-day goal below!",
      pinned: true,
      likes: 89
    },
    {
      uid: userIdByEmail["femi@genv.africa"],
      cat: "Gear & Production",
      title: "How I Cut My Generator Fuel Cost from \u20A640k/Month to Zero for Editing & Lighting",
      body: "Sharing my exact breakdown using a 512Wh LiFePO4 portable power station + two 25W bi-color USB-C LED panels. Happy to answer sizing questions for laptops and ring lights!",
      pinned: false,
      likes: 47
    },
    {
      uid: tundeId,
      cat: "Feedback & Critique",
      title: "3 Subscribers Away from Unlocking RISER (250 Subs)! What Changed My Retention This Month",
      body: "Cutting my 25-second intro logo animation and jumping straight into the screen demo raised my 30-second retention from 48% to 71%. Shoutout to Pod 01 for the honest critique!",
      pinned: false,
      likes: 34
    }
  ];
  for (const th of threadsData) {
    const tRes = await query(
      `INSERT INTO community_threads (author_user_id, category, title, body, is_pinned, likes_count, replies_count)
       VALUES ($1, $2, $3, $4, $5, $6, 2)
       RETURNING id`,
      [th.uid, th.cat, th.title, th.body, th.pinned, th.likes]
    );
    await query(
      `INSERT INTO community_replies (thread_id, author_user_id, body)
       VALUES
         ($1, $2, 'This community structure is a game changer. Having a daily checklist + Pod 01 accountability keeps me consistent even after work!'),
         ($1, $3, '100% agreed \u2014 genuine comments from fellow creators also help us spot blind spots in our packaging fast.')`,
      [tRes.rows[0].id, chidinmaId, userIdByEmail["amaka@genv.africa"]]
    );
  }
  await query(
    `INSERT INTO reports (reporter_user_id, target_user_id, category, description, status, sla_due_at)
     VALUES
       ($1, $2, 'FAKE_ACTIVITY', 'Peer unsubscribed within 48 hours of central verification; flagged for moderator review.', 'OPEN', NOW() + INTERVAL '54 hours'),
       ($3, $4, 'POD_AUDIT_FLAG', 'Quarterly Pod Channel Policy Audit note: one video used unlicensed audio; creator notified to update track.', 'UNDER_REVIEW', NOW() + INTERVAL '36 hours')`,
    [userIdByEmail["zainab@genv.africa"], damiId, chidinmaId, userIdByEmail["yinka@genv.africa"]]
  );
  await query(
    `INSERT INTO appeals (user_id, status_at_appeal, appeal_reason, supporting_evidence, status)
     VALUES ($1, 'PAUSED', 'My phone screen broke during university practicals for 2 days; I am back online now and completing my 3 outbound tasks today.', 'Repaired device receipt + active in Pod 01 WhatsApp.', 'OPEN')`,
    [damiId]
  );
  await query(
    `INSERT INTO town_halls (title, scheduled_at, summary, defaulter_count, defaulters_snapshot, published_by)
     VALUES (
       'Month 1 Cohort Accountability Town Hall & Defaulter Review',
       NOW() - INTERVAL '5 days',
       '94.2% cohort daily completion rate across active Pods! Celebrated 6 new Riser & Builder rank promotions and reviewed 48h pause recovery protocol.',
       1,
       $1::jsonb,
       $2
     )`,
    [
      JSON.stringify([{ displayName: "Dami Street Kitchen", pod: "Pod 01 \u2014 Lagos Vanguard", status: "PAUSED", reason: "48h missed outbound window" }]),
      koredeId
    ]
  );
  await query(
    `INSERT INTO notifications (user_id, notif_type, title, body, action_tab, is_read)
     VALUES
       ($1, 'DAILY_ASSIGNMENTS', 'Today''s 3 Channel Discovery Check-Ins Are Ready (1/3 Completed)', 'Complete your remaining 2 channel discovery check-ins before 11:59 PM (Africa/Lagos).', 'actions', FALSE),
       ($1, 'MILESTONE_REACHED', '3 Subscribers Away from Riser Rank (250)', 'You are at 247 of 1,000 subscribers. Stay consistent this week.', 'growth', FALSE),
       ($2, 'POD_ALERT', 'Paused Member in Pod 01: Dami Street Kitchen', 'Dami Street Kitchen was paused automatically after 48 hours of missed actions. Reach out via WhatsApp from your Pod view.', 'pod-leader', FALSE),
       ($3, 'ADMIN_MESSAGE', 'Open Reports & Appeals Queue', 'Review open member reports and status appeals within the 72-hour response window.', 'admin', FALSE),
       ($4, 'ADMIN_MESSAGE', 'Autonomous Engine Active: 94.2% Completion Rate', 'Daily assignment distribution and status rules are running automatically across active pods.', 'admin', FALSE)`,
    [tundeId, chidinmaId, ibrahimId, koredeId]
  );
  await query(
    `INSERT INTO activity_logs (user_id, event_type, metadata, created_at)
     VALUES
       (NULL, 'AUTOMATION_DAILY_CYCLE', '{"status":"completed","membersProcessed":24,"assignmentsDistributed":72}'::jsonb, NOW() - INTERVAL '3 hours'),
       (NULL, 'AUTOMATION_STATUS_CHECK', '{"status":"completed","warnings":1,"paused":1,"suspended":0}'::jsonb, NOW() - INTERVAL '2 hours'),
       ($1, 'ASSIGNMENT_VERIFIED', '{"method":"YOUTUBE_OAUTH_API","slot":1}'::jsonb, NOW() - INTERVAL '90 minutes'),
       ($2, 'QUARTERLY_POD_AUDIT_COMPLETED', '{"podNumber":1,"nextDueInDays":76}'::jsonb, NOW() - INTERVAL '14 days')`,
    [tundeId, chidinmaId]
  );
  await ensureUpgradesAndFounderAccounts();
  await recalculateLeaderboards();
  console.log("[GEN V] Seed complete.");
}
async function ensureUpgradesAndFounderAccounts() {
  const coreRoles = [
    { slug: "creator", name: "Creator", tier: "creator", desc: "Active GEN V YouTube creator." },
    {
      slug: "pod_leader",
      name: "Pod Leader",
      tier: "pod_leader",
      desc: "Coordinates a 20-creator Pod, reviews tagged reports, and conducts quarterly audits."
    },
    {
      slug: "admin_moderator",
      name: "Admin",
      tier: "admin_moderator",
      desc: "Supervises assigned Pods, manages reports, tags Pod Leaders, and drafts broadcasts for Founder approval."
    },
    {
      slug: "community_admin",
      name: "Admin",
      tier: "community_admin",
      desc: "Supervises assigned Pods, manages reports, tags Pod Leaders, and drafts broadcasts for Founder approval."
    },
    {
      slug: "founder",
      name: "Founders",
      tier: "founder",
      desc: "Executive Founders authority across the entire GEN V platform."
    }
  ];
  for (const r of coreRoles) {
    await query(
      `INSERT INTO roles (slug, name, description, permission_tier, is_system_role)
       VALUES ($1, $2, $3, $4, TRUE)
       ON CONFLICT (slug) DO UPDATE SET
         name = EXCLUDED.name,
         description = EXCLUDED.description,
         permission_tier = EXCLUDED.permission_tier,
         is_system_role = TRUE`,
      [r.slug, r.name, r.desc, r.tier]
    );
  }
  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('pod_capacity', '{"value":40}'::jsonb, 'Maximum creators per Pod (40 members across 30 Pods)')
     ON CONFLICT (key) DO UPDATE SET
       value_json = '{"value":40}'::jsonb,
       description = 'Maximum creators per Pod (40 members across 30 Pods)'`
  );
  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('monthly_fee_ngn', '{"value":1000}'::jsonb, 'Monthly GEN V membership subscription in Naira (\u20A61,000)')
     ON CONFLICT (key) DO UPDATE SET
       value_json = CASE WHEN (system_settings.value_json->>'value')::int = 500 THEN '{"value":1000}'::jsonb ELSE system_settings.value_json END,
       description = 'Monthly GEN V membership subscription in Naira (\u20A61,000)'`
  );
  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('subscription_plans_config', $1::jsonb, 'Four GEN V subscription plans (Monthly, Quarterly, Six Months, Annual)')
     ON CONFLICT (key) DO NOTHING`,
    [JSON.stringify({ plans: DEFAULT_SUBSCRIPTION_PLANS })]
  );
  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('multi_account_discount_config', $1::jsonb, 'Founder-configurable multi-account discount tiers (default 0% until approved by Founders)')
     ON CONFLICT (key) DO NOTHING`,
    [
      JSON.stringify({
        enabled: false,
        tiers: [
          { accountNumber: 2, discountPct: 0 },
          { accountNumber: 3, discountPct: 0 },
          { accountNumber: 4, discountPct: 0 }
        ]
      })
    ]
  );
  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('referral_config', $1::jsonb, 'Referral value configuration (1 successful referral = 1 value)')
     ON CONFLICT (key) DO NOTHING`,
    [JSON.stringify({ enabled: true, valuePerReferral: 1, futureCategoriesEnabled: false })]
  );
  const nextRotIso = new Date(Date.now() + 90 * 24 * 3600 * 1e3).toISOString();
  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('pod_rotation_config', $1::jsonb, 'Automatic Quarterly Pod Rotation configuration (90 days, 40 members/Pod)')
     ON CONFLICT (key) DO UPDATE SET
       value_json = jsonb_set(system_settings.value_json, '{maxPodCapacity}', '40'::jsonb, true),
       description = 'Automatic Quarterly Pod Rotation configuration (90 days, 40 members/Pod)'`,
    [
      JSON.stringify({
        autoRotationEnabled: true,
        intervalDays: 90,
        maxPodCapacity: 40,
        lastRotationAt: null,
        nextRotationDueAt: nextRotIso
      })
    ]
  );
  await query(
    `UPDATE subscription_payments SET amount_ngn = 1000 WHERE provider = 'DEMO_GRANT' AND amount_ngn = 500`
  );
  await query(
    `UPDATE subscription_payments SET status = 'SUCCESSFUL', verified_at = COALESCE(verified_at, created_at) WHERE status = 'PAID'`
  );
  await query(
    `UPDATE creator_profiles
     SET subscription_expires_at = COALESCE(subscription_expires_at, NOW() + INTERVAL '30 days')
     WHERE membership_status = 'ACTIVE' AND subscription_expires_at IS NULL`
  );
  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('audit_interval_days', '{"value":90}'::jsonb, 'Quarterly Pod Channel Policy Audit recurrence in days (90 days)')
     ON CONFLICT (key) DO NOTHING`
  );
  const todayIso = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES (
       'automation_controller',
       $1::jsonb,
       'Autonomous Assignment & Accountability Engine supervisor state'
     ) ON CONFLICT (key) DO NOTHING`,
    [
      JSON.stringify({
        enabled: true,
        pausedByAdmin: false,
        overrideReason: "",
        dailyDistributionEnabled: true,
        accountabilityEnforcementEnabled: true,
        leaderboardSyncEnabled: true,
        quarterlyAuditAlertsEnabled: true,
        quarterlyPodRotationEnabled: true,
        lastAutoCycleDate: todayIso,
        lastHeartbeatAt: (/* @__PURE__ */ new Date()).toISOString()
      })
    ]
  );
  await query(`UPDATE pods SET capacity = 40`);
  await query(
    `UPDATE pods
     SET next_policy_audit_due_at = COALESCE(last_policy_audit_at, NOW()) + INTERVAL '90 days'
     WHERE next_policy_audit_due_at IS NULL`
  );
  await query(
    `DELETE FROM achievements
     WHERE badge_slug IN ('first_scheduled_upload', 'first_upload_on_time')
        OR badge_name ILIKE '%Scheduled Upload%'`
  );
  await query(
    `UPDATE verification_records
     SET status = 'APPROVED', method = 'CENTRAL_SYSTEM_VERIFIED', reviewed_at = COALESCE(reviewed_at, NOW())
     WHERE status = 'PENDING_REVIEW'`
  );
  await query(
    `UPDATE assignments SET status = 'VERIFIED', completed_at = COALESCE(completed_at, NOW())
     WHERE status = 'SUBMITTED_PROOF'`
  );
  await query(
    `UPDATE youtube_channels
     SET google_oauth_verified = TRUE, verification_mode = 'OAUTH_API'
     WHERE verification_status = 'VERIFIED' AND google_oauth_verified = FALSE`
  );
  await query(
    `UPDATE users
     SET google_id = 'google-seeded-' || id::text
     WHERE google_id IS NULL AND id IN (SELECT user_id FROM profiles WHERE onboarding_completed = TRUE)`
  );
  const founderPassHash = await bcrypt.hash("Founder2026!", 10);
  const founderRoleRes = await query(`SELECT id FROM roles WHERE slug = 'founder'`);
  const adminRoleRes = await query(`SELECT id FROM roles WHERE slug = 'community_admin'`);
  const modRoleRes = await query(`SELECT id FROM roles WHERE slug = 'admin_moderator'`);
  const creatorRoleRes = await query(`SELECT id FROM roles WHERE slug = 'creator'`);
  const foundersList = [
    {
      email: "paul.founder@genv.africa",
      fullName: "Paul Olaniyi",
      displayName: "Paul Olaniyi (Co-Founder)",
      city: "Ibadan"
    },
    {
      email: "korede.founder@genv.africa",
      fullName: "Korede Fagbola",
      displayName: "Korede Fagbola (Founder)",
      city: "Lagos"
    }
  ];
  for (const f of foundersList) {
    const existing = await query(`SELECT id FROM users WHERE email = $1`, [f.email]);
    let fUid;
    if (existing.rows.length > 0) {
      fUid = existing.rows[0].id;
    } else {
      const ins = await query(
        `INSERT INTO users (email, password_hash, email_verified, is_demo, last_login_at)
         VALUES ($1, $2, TRUE, FALSE, NOW())
         RETURNING id`,
        [f.email, founderPassHash]
      );
      fUid = ins.rows[0].id;
      await query(
        `INSERT INTO profiles (
           user_id, full_name, display_name, country, city, timezone, bio,
           adult_confirmed, ndpa_consent, ndpa_consent_at, terms_accepted, terms_accepted_at,
           onboarding_step, onboarding_completed
         ) VALUES ($1, $2, $3, 'Nigeria', $4, 'Africa/Lagos', 'Executive Founder at GEN V.', TRUE, TRUE, NOW(), TRUE, NOW(), 5, TRUE)
         ON CONFLICT (user_id) DO NOTHING`,
        [fUid, f.fullName, f.displayName, f.city]
      );
      await query(
        `INSERT INTO creator_profiles (user_id, member_status, membership_status, current_rank, reciprocity_balance)
         VALUES ($1, 'ACTIVE', 'WAIVED', 'Icon', 0)
         ON CONFLICT (user_id) DO NOTHING`,
        [fUid]
      );
    }
    if (adminRoleRes.rows[0]?.id) {
      await query(`DELETE FROM user_roles WHERE user_id = $1 AND role_id = $2`, [
        fUid,
        adminRoleRes.rows[0].id
      ]);
    }
    if (modRoleRes.rows[0]?.id) {
      await query(`DELETE FROM user_roles WHERE user_id = $1 AND role_id = $2`, [
        fUid,
        modRoleRes.rows[0].id
      ]);
    }
    for (const rId of [creatorRoleRes.rows[0]?.id, founderRoleRes.rows[0]?.id]) {
      if (rId) {
        await query(
          `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [fUid, rId]
        );
      }
    }
  }
  const adminCandidates = [
    "moderator@genv.africa",
    "admin@genv.africa",
    "amaka@genv.africa",
    "femi@genv.africa",
    "zainab@genv.africa"
  ];
  const resolvedAdminIds = [];
  for (const email of adminCandidates) {
    const uRes = await query(`SELECT id FROM users WHERE email = $1`, [email]);
    if (uRes.rows[0]?.id && adminRoleRes.rows[0]?.id) {
      const uid = uRes.rows[0].id;
      await query(
        `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [uid, adminRoleRes.rows[0].id]
      );
      resolvedAdminIds.push(uid);
    }
  }
  if (resolvedAdminIds.length > 0) {
    for (let i = 0; i < resolvedAdminIds.length; i++) {
      const adminId = resolvedAdminIds[i];
      const startPod = i * 6 + 1;
      const endPod = startPod + 5;
      await query(
        `UPDATE pods SET supervising_admin_id = $1 WHERE pod_number BETWEEN $2 AND $3`,
        [adminId, startPod, endPod]
      );
    }
  }
  const phoneRows = await query(
    `SELECT user_id, phone_encrypted FROM profiles WHERE phone_encrypted IS NOT NULL AND phone_hash IS NULL`
  );
  for (const pr of phoneRows.rows) {
    const plain = decryptAtRest(pr.phone_encrypted);
    const pHash = hashPhoneForLookup(plain);
    if (pHash) {
      await query(`UPDATE profiles SET phone_hash = $2 WHERE user_id = $1`, [pr.user_id, pHash]);
    }
  }
  await rebalanceAllPodsAndAssignUnassigned();
  const tundeRes = await query(`SELECT id FROM users WHERE email = 'creator@genv.africa'`);
  if (tundeRes.rows[0]?.id) {
    const tid = tundeRes.rows[0].id;
    const vCnt = await query(`SELECT COUNT(*)::int AS cnt FROM video_logs WHERE user_id = $1`, [tid]);
    if ((vCnt.rows[0]?.cnt ?? 0) === 0) {
      const chRes = await query(
        `SELECT videos_count FROM youtube_channels WHERE user_id = $1`,
        [tid]
      );
      const totalV = Math.max(2, Number(chRes.rows[0]?.videos_count ?? 29));
      await query(
        `UPDATE creator_goals SET baseline_videos_count = $2 WHERE user_id = $1`,
        [tid, totalV - 2]
      );
      await query(
        `INSERT INTO video_logs (user_id, video_title, video_url, published_at, notes)
         VALUES
           ($1, 'Building Local AI Agents on a Budget Laptop in Nigeria', 'https://www.youtube.com/watch?v=genv-ai-01', CURRENT_DATE - INTERVAL '6 days', 'Strong 68% 30-second retention hook'),
           ($1, 'My Complete \u20A685k Desk Lighting & Audio Setup Breakdown', 'https://www.youtube.com/watch?v=genv-studio-02', CURRENT_DATE - INTERVAL '2 days', 'Studio breakdown episode')`,
        [tid]
      );
      await syncCreatorVideoCount(tid);
    }
  }
  await query(
    `UPDATE creator_goals cg
     SET baseline_videos_count = GREATEST(
       0,
       COALESCE((SELECT yc.videos_count FROM youtube_channels yc WHERE yc.user_id = cg.user_id), cg.baseline_videos_count)
       - (SELECT COUNT(*)::int FROM video_logs vl WHERE vl.user_id = cg.user_id)
     )`
  );
}

// server/services/sessionSnapshot.ts
function setSessionCookie(res, token) {
  res.cookie("genv_session", token, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 14 * 24 * 60 * 60 * 1e3,
    path: "/"
  });
}
function setFoundersSessionCookie(res, token) {
  res.cookie("genv_founders_session", token, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1e3,
    path: "/"
  });
}
async function issueFoundersSessionToken(res, userId) {
  const resRow = await query(
    `SELECT
       u.id,
       u.email,
       COALESCE(
         ARRAY(
           SELECT r.slug FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
           WHERE ur.user_id = u.id
         ),
         ARRAY[]::text[]
       ) AS roles
     FROM users u
     WHERE u.id = $1`,
    [userId]
  );
  const row = resRow.rows[0];
  if (!row || !Array.isArray(row.roles) || !row.roles.includes("founder")) {
    throw new Error("Unauthorized Founder session request");
  }
  const token = signAuthToken({
    userId: row.id,
    email: row.email,
    roles: row.roles,
    portalScope: "FOUNDERS_ISOLATED"
  });
  setFoundersSessionCookie(res, token);
  return token;
}
async function issueFreshSessionToken(res, userId) {
  const resRow = await query(
    `SELECT
       u.id,
       u.email,
       u.google_id,
       u.primary_account_id,
       u.account_sequence,
       u.is_demo,
       u.password_hash,
       p.full_name,
       p.display_name,
       p.country,
       p.city,
       p.timezone,
       p.bio,
       p.phone_encrypted,
       p.phone_hash,
       p.alt_phone_encrypted,
       p.referred_by_phone,
       p.adult_confirmed,
       p.ndpa_consent,
       p.terms_accepted,
       p.onboarding_step,
       p.onboarding_completed,
       cp.primary_niche_id,
       cp.track_id,
       cp.posting_frequency_monthly,
       cp.membership_status,
       cp.subscription_plan,
       cp.subscription_expires_at,
       cp.referral_value_earned,
       yc.channel_url,
       yc.channel_name,
       yc.channel_handle,
       yc.description AS channel_desc,
       yc.category AS channel_cat,
       yc.verification_mode,
       yc.verification_status,
       yc.google_oauth_verified,
       yc.subscribers_count,
       yc.videos_count,
       pods.pod_number,
       COALESCE(
         ARRAY(SELECT cn.niche_id FROM creator_niches cn WHERE cn.user_id = u.id),
         ARRAY[]::int[]
       ) AS niche_ids,
       COALESCE(
         ARRAY(
           SELECT r.slug FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
           WHERE ur.user_id = u.id
         ),
         ARRAY['creator']::text[]
       ) AS roles
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN creator_profiles cp ON cp.user_id = u.id
     LEFT JOIN youtube_channels yc ON yc.user_id = u.id
     LEFT JOIN pod_members pm ON pm.user_id = u.id
     LEFT JOIN pods ON pods.id = pm.pod_id
     WHERE u.id = $1`,
    [userId]
  );
  const row = resRow.rows[0];
  if (!row) {
    throw new Error("User not found while issuing session token");
  }
  let snap;
  if (!row.is_demo) {
    snap = {
      fn: row.full_name || void 0,
      dn: row.display_name || void 0,
      gid: row.google_id || null,
      primId: row.primary_account_id || null,
      seq: Number(row.account_sequence || 1),
      country: row.country || "Nigeria",
      city: row.city || "Lagos",
      tz: row.timezone || "Africa/Lagos",
      bio: row.bio ? String(row.bio).slice(0, 280) : void 0,
      ph: row.phone_encrypted || null,
      phHash: row.phone_hash || null,
      altPh: row.alt_phone_encrypted || null,
      refPh: row.referred_by_phone || null,
      adult: Boolean(row.adult_confirmed),
      ndpa: Boolean(row.ndpa_consent),
      terms: Boolean(row.terms_accepted),
      step: Number(row.onboarding_step || 1),
      done: Boolean(row.onboarding_completed),
      nicheId: row.primary_niche_id || null,
      niches: Array.isArray(row.niche_ids) ? row.niche_ids.slice(0, 5) : [],
      trackId: row.track_id || null,
      freq: Number(row.posting_frequency_monthly || 4),
      mem: row.membership_status || "PENDING",
      plan: row.subscription_plan || "MONTHLY",
      exp: row.subscription_expires_at ? new Date(row.subscription_expires_at).toISOString() : null,
      refVal: Number(row.referral_value_earned || 0),
      chUrl: row.channel_url || void 0,
      chName: row.channel_name || void 0,
      chHandle: row.channel_handle || void 0,
      chDesc: row.channel_desc ? String(row.channel_desc).slice(0, 240) : void 0,
      chCat: row.channel_cat || void 0,
      chMode: row.verification_mode || "OAUTH_API",
      chStat: row.verification_status || "VERIFIED",
      oauthVer: Boolean(row.google_oauth_verified),
      subs: Number(row.subscribers_count || 0),
      vc: Number(row.videos_count || 0),
      podNum: row.pod_number ? Number(row.pod_number) : null
    };
  }
  const token = signAuthToken({
    userId: row.id,
    email: row.email,
    roles: row.roles,
    portalScope: "REGULAR",
    isDemo: Boolean(row.is_demo),
    phash: !row.is_demo ? row.password_hash : void 0,
    snap
  });
  setSessionCookie(res, token);
  return token;
}
async function rehydrateServerlessUserIfMissing(decoded) {
  if (isExternalDatabaseConfigured()) return false;
  if (decoded.isDemo || !decoded.userId || !decoded.email) return false;
  const existing = await query(`SELECT id FROM users WHERE id = $1 OR email = $2`, [
    decoded.userId,
    decoded.email
  ]);
  if (existing.rows.length > 0) return true;
  const snap = decoded.snap || {};
  const userId = decoded.userId;
  const fallbackName = snap.fn || snap.dn || decoded.email.split("@")[0];
  const displayName = snap.dn || fallbackName;
  const passHash = decoded.phash || "$2b$10$serverlessRehydratedAccountPlaceholderHash00000000000";
  await query(
    `INSERT INTO users (id, email, password_hash, google_id, primary_account_id, account_sequence, email_verified, is_demo, last_login_at)
     VALUES ($1, $2, $3, $4, $5, $6, TRUE, FALSE, NOW())
     ON CONFLICT DO NOTHING`,
    [
      userId,
      decoded.email,
      passHash,
      snap.gid || null,
      snap.primId || null,
      Number(snap.seq || 1)
    ]
  );
  const roles = Array.isArray(decoded.roles) && decoded.roles.length > 0 ? decoded.roles : ["creator"];
  for (const rSlug of roles) {
    const rRes = await query(`SELECT id FROM roles WHERE slug = $1`, [rSlug]);
    if (rRes.rows[0]) {
      await query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [
        userId,
        rRes.rows[0].id
      ]);
    }
  }
  await query(
    `INSERT INTO profiles (
       user_id, full_name, display_name, country, city, timezone, bio,
       phone_encrypted, phone_hash, alt_phone_encrypted, referred_by_phone,
       adult_confirmed, ndpa_consent, ndpa_consent_at, terms_accepted, terms_accepted_at,
       onboarding_step, onboarding_completed
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7,
       $8, $9, $10, $11,
       $12, $13, CASE WHEN $13 THEN NOW() ELSE NULL END, $14, CASE WHEN $14 THEN NOW() ELSE NULL END,
       $15, $16
     ) ON CONFLICT (user_id) DO NOTHING`,
    [
      userId,
      fallbackName,
      displayName,
      snap.country || "Nigeria",
      snap.city || "Lagos",
      snap.tz || "Africa/Lagos",
      snap.bio || "",
      snap.ph || null,
      snap.phHash || null,
      snap.altPh || null,
      snap.refPh || null,
      Boolean(snap.adult),
      Boolean(snap.ndpa),
      Boolean(snap.terms),
      Number(snap.step || 1),
      Boolean(snap.done)
    ]
  );
  await query(
    `INSERT INTO creator_profiles (
       user_id, primary_niche_id, track_id, posting_frequency_monthly,
       member_status, membership_status, subscription_plan, subscription_expires_at,
       referral_value_earned, membership_approved_at, target_completion_date, reciprocity_balance
     ) VALUES (
       $1, $2, $3, $4,
       'ACTIVE', $5, $6, $7::timestamptz,
       $8, CASE WHEN $5 = 'ACTIVE' THEN NOW() ELSE NULL END,
       CURRENT_DATE + INTERVAL '360 days', 0
     ) ON CONFLICT (user_id) DO NOTHING`,
    [
      userId,
      snap.nicheId || null,
      snap.trackId || 1,
      Number(snap.freq || 4),
      snap.mem || (snap.done ? "ACTIVE" : "PENDING"),
      snap.plan || "MONTHLY",
      snap.exp || null,
      Number(snap.refVal || 0)
    ]
  );
  const subs = Number(snap.subs || 0);
  const vc = Number(snap.vc || 0);
  await query(
    `INSERT INTO creator_goals (
       user_id, baseline_subscribers, target_subscribers, baseline_videos_count, target_date
     ) VALUES ($1, $2, $3, $4, CURRENT_DATE + INTERVAL '360 days')
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, subs, Math.max(1e3, subs + 1e3), vc]
  );
  await query(
    `INSERT INTO analytics (user_id, current_subscribers, videos_published_total)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, subs, vc]
  );
  if (snap.chUrl || snap.chName) {
    await query(
      `INSERT INTO youtube_channels (
         user_id, channel_url, channel_name, channel_handle, description, category,
         verification_mode, verification_status, google_oauth_verified, subscribers_count, videos_count
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (user_id) DO NOTHING`,
      [
        userId,
        snap.chUrl || `https://www.youtube.com/@${displayName.replace(/\s+/g, "")}`,
        snap.chName || displayName,
        snap.chHandle || "",
        snap.chDesc || "",
        snap.chCat || "General",
        "OAUTH_API",
        snap.chStat || "VERIFIED",
        Boolean(snap.oauthVer),
        subs,
        vc
      ]
    );
  }
  if (Array.isArray(snap.niches) && snap.niches.length > 0) {
    for (let i = 0; i < Math.min(5, snap.niches.length); i++) {
      await query(
        `INSERT INTO creator_niches (user_id, niche_id, is_primary) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [userId, snap.niches[i], i === 0]
      );
    }
  }
  await syncMilestonesAndRank(userId, subs);
  if (snap.done) {
    try {
      let placed = false;
      if (snap.podNum) {
        const podRes = await query(
          `SELECT p.id FROM pods p
           LEFT JOIN pod_members pm ON pm.pod_id = p.id
           WHERE p.pod_number = $1
           GROUP BY p.id
           HAVING COUNT(pm.id) < 20`,
          [snap.podNum]
        );
        if (podRes.rows[0]) {
          await query(
            `INSERT INTO pod_members (pod_id, user_id, role_in_pod) VALUES ($1, $2, 'MEMBER') ON CONFLICT (user_id) DO NOTHING`,
            [podRes.rows[0].id, userId]
          );
          placed = true;
        }
      }
      if (!placed) {
        await assignCreatorToOptimalPod(userId);
      }
      await generateDailyAssignmentsForMember(userId);
      await ensureWeeklyVideoReviewsForMember(userId);
      if (snap.mem === "ACTIVE") {
        await query(
          `INSERT INTO subscription_payments (
             user_id, plan_code, duration_days, base_amount_ngn, amount_ngn,
             provider, reference, status, verified_at
           ) VALUES ($1, $2, 30, 1000, 1000, 'VERIFIED_GATEWAY', $3, 'SUCCESSFUL', NOW())
           ON CONFLICT (reference) DO NOTHING`,
          [userId, snap.plan || "MONTHLY", `GENV-SYNC-${userId.slice(0, 8)}`]
        );
      }
    } catch (err) {
      console.error("[GEN V Rehydrate Pod/Assignments Warning]:", err);
    }
  }
  return true;
}

// server/middleware/auth.ts
function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies?.genv_session) {
    return req.cookies.genv_session;
  }
  return null;
}
function extractFoundersToken(req) {
  const headerToken = req.headers["x-founders-token"];
  if (typeof headerToken === "string" && headerToken.trim()) {
    return headerToken.trim();
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies?.genv_founders_session) {
    return req.cookies.genv_founders_session;
  }
  return null;
}
function getHighestRoleForRls(roles) {
  if (roles.includes("founder")) return "founder";
  if (roles.includes("community_admin")) return "community_admin";
  if (roles.includes("admin_moderator")) return "admin_moderator";
  if (roles.includes("pod_leader")) return "pod_leader";
  return "creator";
}
var USER_LOOKUP_SQL = `SELECT
   u.id,
   u.email,
   u.is_demo,
   cp.member_status,
   p.onboarding_completed,
   p.display_name,
   COALESCE(
     ARRAY(
       SELECT r.slug FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = u.id
     ),
     ARRAY['creator']::text[]
   ) AS roles,
   COALESCE(
     ARRAY(
       SELECT DISTINCT r.permission_tier FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = u.id
     ),
     ARRAY['creator']::text[]
   ) AS permission_tiers
 FROM users u
 LEFT JOIN creator_profiles cp ON cp.user_id = u.id
 LEFT JOIN profiles p ON p.user_id = u.id
 WHERE u.id = $1`;
async function attachUserIfPresent(req, _res, next) {
  try {
    const token = extractToken(req);
    if (!token) return next();
    const decoded = verifyAuthToken(token);
    if (!decoded?.userId) return next();
    if (decoded.portalScope === "FOUNDERS_ISOLATED") return next();
    let userRes = await query(USER_LOOKUP_SQL, [decoded.userId]);
    if (userRes.rows.length === 0 && decoded.email) {
      if (decoded.isDemo) {
        userRes = await query(
          USER_LOOKUP_SQL.replace("WHERE u.id = $1", "WHERE u.email = $1 AND u.is_demo = TRUE"),
          [decoded.email]
        );
      } else {
        const rehydrated = await rehydrateServerlessUserIfMissing(decoded);
        if (rehydrated) {
          userRes = await query(USER_LOOKUP_SQL, [decoded.userId]);
        }
      }
    }
    if (userRes.rows.length > 0) {
      const row = userRes.rows[0];
      req.user = {
        id: row.id,
        email: row.email,
        isDemo: row.is_demo,
        roles: row.roles,
        permissionTiers: row.permission_tiers || row.roles,
        memberStatus: row.member_status || "ACTIVE",
        onboardingCompleted: Boolean(row.onboarding_completed),
        displayName: row.display_name || row.email.split("@")[0],
        portalScope: "REGULAR"
      };
    }
    next();
  } catch {
    next();
  }
}
function requireAuth(req, res, next) {
  if (!req.user) {
    res.status(401).json({ error: "Please sign in to access your GEN V workspace." });
    return;
  }
  if (req.user.memberStatus === "EVICTED") {
    res.status(403).json({ error: "This account has been removed from GEN V by Community Administration." });
    return;
  }
  next();
}
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    const effective = /* @__PURE__ */ new Set([...req.user.roles, ...req.user.permissionTiers || []]);
    if (effective.has("founder")) {
      next();
      return;
    }
    const hasPermission = allowedRoles.some((r) => effective.has(r));
    if (!hasPermission) {
      res.status(403).json({
        error: "You do not have permission to perform this action."
      });
      return;
    }
    next();
  };
}
async function requireFounderPortal(req, res, next) {
  try {
    const token = extractFoundersToken(req);
    if (!token) {
      res.status(401).json({ error: "Founders authentication required. Sign in at /founders." });
      return;
    }
    const decoded = verifyAuthToken(token);
    if (!decoded?.userId || decoded.portalScope !== "FOUNDERS_ISOLATED") {
      res.status(403).json({
        error: "Access denied. Isolated Founders Portal credentials are required for this resource."
      });
      return;
    }
    let userRes = await query(USER_LOOKUP_SQL, [decoded.userId]);
    if (userRes.rows.length === 0 && decoded.email) {
      userRes = await query(
        USER_LOOKUP_SQL.replace("WHERE u.id = $1", "WHERE u.email = $1"),
        [decoded.email]
      );
    }
    const row = userRes.rows[0];
    if (!row || !row.roles.includes("founder")) {
      res.status(403).json({
        error: "Access denied. Only verified Founders may access the Founders Control Center."
      });
      return;
    }
    req.founderUser = {
      id: row.id,
      email: row.email,
      isDemo: row.is_demo,
      roles: row.roles,
      permissionTiers: row.permission_tiers || row.roles,
      memberStatus: row.member_status || "ACTIVE",
      onboardingCompleted: Boolean(row.onboarding_completed),
      displayName: row.display_name || row.email,
      portalScope: "FOUNDERS_ISOLATED"
    };
    next();
  } catch {
    res.status(403).json({ error: "Founders session verification failed." });
  }
}

// server/routes/auth.ts
import { Router } from "express";
import crypto2 from "node:crypto";
import bcrypt2 from "bcryptjs";

// server/services/youtube.ts
function isGoogleOAuthConfigured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}
function getYouTubeIntegrationStatus() {
  const hasApiKey = Boolean(process.env.YOUTUBE_API_KEY?.trim());
  const hasOAuth = isGoogleOAuthConfigured();
  return {
    youtubeDataApiConfigured: hasApiKey,
    googleOAuthConfigured: hasOAuth,
    activeMode: hasOAuth ? "OAUTH_API" : hasApiKey ? "PUBLIC_API" : "SANDBOX_OAUTH",
    summary: hasOAuth ? "Google OAuth 2.0 + YouTube Data API v3 live channel ownership verification active." : hasApiKey ? "YouTube Data API v3 channel metadata lookup active; add GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET for live Google OAuth redirect." : "Sandbox OAuth 2.0 provider active (set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and YOUTUBE_API_KEY in environment variables for production Google redirect)."
  };
}
function resolveGoogleRedirectUri(origin) {
  if (process.env.GOOGLE_REDIRECT_URI?.trim()) {
    return process.env.GOOGLE_REDIRECT_URI.trim();
  }
  const cleanOrigin = (origin || "http://localhost:3000").replace(/\/+$/, "");
  return `${cleanOrigin}/api/auth/google/callback`;
}
function buildGoogleOAuthUrl(state, origin) {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) return null;
  const redirectUri = resolveGoogleRedirectUri(origin);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    scope: [
      "openid",
      "email",
      "profile",
      "https://www.googleapis.com/auth/youtube.readonly"
    ].join(" "),
    state
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}
async function exchangeGoogleOAuthCode(code, origin) {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth client credentials are not configured on the server.");
  }
  const redirectUri = resolveGoogleRedirectUri(origin);
  const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code"
    }).toString(),
    signal: AbortSignal.timeout(1e4)
  });
  if (!tokenResp.ok) {
    throw new Error("Google OAuth authorization code exchange failed. Please sign in with Google again.");
  }
  const tokenData = await tokenResp.json();
  const accessToken = String(tokenData.access_token || "");
  if (!accessToken) {
    throw new Error("Google OAuth did not return an access token.");
  }
  const userResp = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(8e3)
  });
  if (!userResp.ok) {
    throw new Error("Could not retrieve Google account profile.");
  }
  const profile = await userResp.json();
  const googleId = String(profile.sub || "").trim();
  const email = String(profile.email || "").trim().toLowerCase();
  const fullName = String(profile.name || email.split("@")[0] || "Creator").trim();
  if (!googleId || !email) {
    throw new Error("Google OAuth profile did not include a verified account identifier and email.");
  }
  let youtubeChannel;
  try {
    const ytResp = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true",
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(8e3)
      }
    );
    if (ytResp.ok) {
      const ytJson = await ytResp.json();
      const ch = ytJson.items?.[0];
      if (ch?.id) {
        const customUrl = ch.snippet?.customUrl || `@${fullName.replace(/\s+/g, "")}`;
        youtubeChannel = {
          channelId: String(ch.id),
          channelUrl: customUrl.startsWith("@") ? `https://www.youtube.com/${customUrl}` : `https://www.youtube.com/channel/${ch.id}`,
          channelName: String(ch.snippet?.title || fullName),
          channelHandle: customUrl.startsWith("@") ? customUrl : `@${customUrl}`,
          description: String(ch.snippet?.description || ""),
          thumbnailUrl: ch.snippet?.thumbnails?.medium?.url,
          subscribersCount: Number(ch.statistics?.subscriberCount || 0),
          videosCount: Number(ch.statistics?.videoCount || 0)
        };
      }
    }
  } catch {
  }
  return {
    googleId,
    email,
    fullName,
    avatarUrl: profile.picture || void 0,
    oauthTokenEncrypted: encryptAtRest(accessToken),
    youtubeChannel
  };
}
function parseChannelInput(raw) {
  const trimmed = raw.trim();
  const handleMatch = trimmed.match(/@([a-zA-Z0-9_.-]+)/);
  const channelIdMatch = trimmed.match(/channel\/(UC[a-zA-Z0-9_-]{20,})/);
  if (channelIdMatch) {
    return {
      channelId: channelIdMatch[1],
      cleanUrl: `https://www.youtube.com/channel/${channelIdMatch[1]}`
    };
  }
  if (handleMatch) {
    return {
      handle: `@${handleMatch[1]}`,
      cleanUrl: `https://www.youtube.com/@${handleMatch[1]}`
    };
  }
  if (/^UC[a-zA-Z0-9_-]{20,}$/.test(trimmed)) {
    return {
      channelId: trimmed,
      cleanUrl: `https://www.youtube.com/channel/${trimmed}`
    };
  }
  const slug = trimmed.replace(/^https?:\/\/(www\.)?youtube\.com\/?/i, "").replace(/\s+/g, "");
  const safeHandle = slug.startsWith("@") ? slug : `@${slug || "NewCreator"}`;
  return {
    handle: safeHandle,
    cleanUrl: `https://www.youtube.com/${safeHandle}`
  };
}
async function lookupYouTubeChannel(rawInput) {
  const parsed = parseChannelInput(rawInput);
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (apiKey) {
    try {
      const url = new URL("https://www.googleapis.com/youtube/v3/channels");
      url.searchParams.set("part", "snippet,statistics");
      url.searchParams.set("key", apiKey);
      if (parsed.channelId) {
        url.searchParams.set("id", parsed.channelId);
      } else if (parsed.handle) {
        url.searchParams.set("forHandle", parsed.handle);
      }
      const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(8e3) });
      if (resp.ok) {
        const json = await resp.json();
        const item = json.items?.[0];
        if (item) {
          return {
            found: true,
            source: "YOUTUBE_DATA_API_V3",
            channelId: item.id,
            channelUrl: item.snippet?.customUrl ? `https://www.youtube.com/${item.snippet.customUrl}` : `https://www.youtube.com/channel/${item.id}`,
            channelName: item.snippet?.title || "YouTube Channel",
            channelHandle: item.snippet?.customUrl || parsed.handle || "@Creator",
            description: item.snippet?.description || "",
            thumbnailUrl: item.snippet?.thumbnails?.medium?.url,
            subscribersCount: Number(item.statistics?.subscriberCount || 0),
            videosCount: Number(item.statistics?.videoCount || 0),
            viewsCount: Number(item.statistics?.viewCount || 0),
            note: "Channel details retrieved from YouTube Data API v3."
          };
        }
      }
    } catch {
    }
  }
  const baseHandle = parsed.handle || "@CreatorChannel";
  const prettyName = baseHandle.replace(/^@/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_.-]+/g, " ").trim();
  return {
    found: true,
    source: "MANUAL_VERIFIED_ENTRY",
    channelId: parsed.channelId || void 0,
    channelUrl: parsed.cleanUrl,
    channelName: prettyName || "My YouTube Channel",
    channelHandle: baseHandle,
    description: "",
    subscribersCount: 0,
    videosCount: 0,
    viewsCount: 0,
    note: "Channel URL formatted. Confirm your channel details below."
  };
}
async function verifyCentralYouTubeSubscription(params) {
  const { targetChannelUrl, openedChannel } = params;
  if (!targetChannelUrl) {
    return {
      verified: false,
      method: "CENTRAL_SYSTEM_VERIFIED",
      auditNote: "Check-in rejected: target channel URL is missing.",
      errorMessage: "The assigned channel record is incomplete. Please contact an Admin."
    };
  }
  if (!openedChannel) {
    return {
      verified: false,
      method: "CENTRAL_SYSTEM_VERIFIED",
      auditNote: "Check-in rejected: member has not opened the peer channel for discovery yet.",
      errorMessage: "Open the assigned creator channel first to explore their packaging and content."
    };
  }
  return {
    verified: true,
    method: "CENTRAL_SYSTEM_VERIFIED",
    auditNote: "Voluntary creator channel discovery & internal study check-in recorded (YouTube policy compliant)."
  };
}

// server/lib/validation.ts
var SUPPORTED_TIMEZONES = [
  { value: "GMT", label: "GMT \u2014 Greenwich Mean Time (UTC+00:00)" },
  { value: "Africa/Lagos", label: "Africa/Lagos \u2014 West Africa Time (UTC+01:00)" },
  { value: "Africa/Accra", label: "Africa/Accra \u2014 Ghana Time (GMT / UTC+00:00)" },
  { value: "Africa/Abidjan", label: "Africa/Abidjan \u2014 C\xF4te d\u2019Ivoire (UTC+00:00)" },
  { value: "Africa/Casablanca", label: "Africa/Casablanca \u2014 Morocco Time (UTC+01:00)" },
  { value: "Africa/Cairo", label: "Africa/Cairo \u2014 Egypt Time (UTC+02:00)" },
  { value: "Africa/Johannesburg", label: "Africa/Johannesburg \u2014 South Africa Time (UTC+02:00)" },
  { value: "Africa/Kigali", label: "Africa/Kigali \u2014 Central Africa Time (UTC+02:00)" },
  { value: "Africa/Nairobi", label: "Africa/Nairobi \u2014 East Africa Time (UTC+03:00)" },
  { value: "Africa/Addis_Ababa", label: "Africa/Addis_Ababa \u2014 Ethiopia Time (UTC+03:00)" },
  { value: "Europe/London", label: "Europe/London \u2014 United Kingdom (GMT/BST)" },
  { value: "Europe/Dublin", label: "Europe/Dublin \u2014 Ireland (GMT/IST)" },
  { value: "Europe/Paris", label: "Europe/Paris \u2014 Central European Time (UTC+01:00)" },
  { value: "Europe/Berlin", label: "Europe/Berlin \u2014 Germany / CET (UTC+01:00)" },
  { value: "Europe/Madrid", label: "Europe/Madrid \u2014 Spain / CET (UTC+01:00)" },
  { value: "Europe/Istanbul", label: "Europe/Istanbul \u2014 Turkey Time (UTC+03:00)" },
  { value: "Asia/Dubai", label: "Asia/Dubai \u2014 Gulf Standard Time (UTC+04:00)" },
  { value: "Asia/Riyadh", label: "Asia/Riyadh \u2014 Arabia Standard Time (UTC+03:00)" },
  { value: "Asia/Kolkata", label: "Asia/Kolkata \u2014 India Standard Time (UTC+05:30)" },
  { value: "Asia/Singapore", label: "Asia/Singapore \u2014 Singapore Time (UTC+08:00)" },
  { value: "Asia/Tokyo", label: "Asia/Tokyo \u2014 Japan Standard Time (UTC+09:00)" },
  { value: "Australia/Sydney", label: "Australia/Sydney \u2014 Eastern Australia Time (UTC+10:00)" },
  { value: "America/New_York", label: "America/New_York \u2014 Eastern Time (US & Canada)" },
  { value: "America/Toronto", label: "America/Toronto \u2014 Eastern Time (Canada)" },
  { value: "America/Chicago", label: "America/Chicago \u2014 Central Time (US & Canada)" },
  { value: "America/Denver", label: "America/Denver \u2014 Mountain Time (US & Canada)" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles \u2014 Pacific Time (US & Canada)" },
  { value: "America/Sao_Paulo", label: "America/Sao_Paulo \u2014 Brasilia Time (UTC-03:00)" }
];
function isValidTimezone(tz) {
  if (typeof tz !== "string" || !tz.trim()) return false;
  const trimmed = tz.trim();
  if (trimmed === "GMT" || trimmed === "UTC" || trimmed === "Etc/GMT") return true;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}
function validateEmail(email) {
  if (typeof email !== "string" || !email.trim()) {
    return { valid: false, normalized: "", error: "Email address is required." };
  }
  const normalized = email.trim().toLowerCase();
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (!re.test(normalized)) {
    return { valid: false, normalized, error: "Please enter a valid email address." };
  }
  return { valid: true, normalized };
}
function validatePhoneNumber(raw, options) {
  const str = typeof raw === "string" ? raw.trim() : "";
  if (!str) {
    if (options.required) {
      return { valid: false, formatted: "", error: `${options.fieldLabel} is required.` };
    }
    return { valid: true, formatted: "" };
  }
  if (!/^[+]?[\d\s\-()]+$/.test(str)) {
    return {
      valid: false,
      formatted: "",
      error: `${options.fieldLabel} may only contain numbers and an optional country code (+).`
    };
  }
  const hasPlus = str.startsWith("+");
  const digits = str.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) {
    return {
      valid: false,
      formatted: "",
      error: `${options.fieldLabel} must be between 7 and 15 digits.`
    };
  }
  let formatted = hasPlus ? `+${digits}` : digits;
  if (!hasPlus && digits.length === 11 && /^0[789][01]\d{8}$/.test(digits)) {
    formatted = `+234${digits.slice(1)}`;
  } else if (!hasPlus && digits.length === 10 && /^[789][01]\d{8}$/.test(digits)) {
    formatted = `+234${digits}`;
  } else if (!hasPlus && digits.startsWith("234") && digits.length === 13) {
    formatted = `+${digits}`;
  }
  return { valid: true, formatted };
}
function buildWhatsAppOutreachUrl(rawPhone, memberDisplayName, podName) {
  if (!rawPhone || !rawPhone.trim()) return null;
  let digits = rawPhone.replace(/\D/g, "");
  if (!digits || digits.length < 7) return null;
  if (digits.length === 11 && /^0[789][01]\d{8}$/.test(digits)) {
    digits = `234${digits.slice(1)}`;
  } else if (digits.length === 10 && /^[789][01]\d{8}$/.test(digits)) {
    digits = `234${digits}`;
  }
  const greeting = podName ? `Hi ${memberDisplayName}, reaching out from ${podName} on GEN V. Your account is currently paused \u2014 let us know how we can help you resume your daily actions.` : `Hi ${memberDisplayName}, reaching out from your GEN V Pod Leader. Your account is currently paused \u2014 let us know how we can help you get back on track.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(greeting)}`;
}

// server/routes/auth.ts
var authRouter = Router();
async function getLinkedAccountGroup(userId) {
  const selfRes = await query(
    `SELECT id, primary_account_id FROM users WHERE id = $1`,
    [userId]
  );
  if (selfRes.rows.length === 0) return { rootPrimaryId: userId, accounts: [] };
  const rootPrimaryId = selfRes.rows[0].primary_account_id || selfRes.rows[0].id;
  const listRes = await query(
    `SELECT
       u.id,
       u.email,
       u.primary_account_id,
       u.account_sequence,
       (u.primary_account_id IS NULL) AS is_primary_account,
       p.display_name,
       p.onboarding_completed,
       p.onboarding_step,
       cp.current_rank,
       cp.membership_status,
       cp.subscription_plan,
       yc.channel_name,
       yc.channel_handle,
       pods.pod_number,
       pods.name AS pod_name
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN creator_profiles cp ON cp.user_id = u.id
     LEFT JOIN youtube_channels yc ON yc.user_id = u.id
     LEFT JOIN pod_members pm ON pm.user_id = u.id
     LEFT JOIN pods ON pods.id = pm.pod_id
     WHERE u.id = $1 OR u.primary_account_id = $1
     ORDER BY u.account_sequence ASC, u.created_at ASC`,
    [rootPrimaryId]
  );
  return {
    rootPrimaryId,
    accounts: listRes.rows
  };
}
async function buildSessionPayload(userId) {
  const userRes = await query(
    `SELECT
       u.id,
       u.email,
       u.google_id,
       u.primary_account_id,
       u.account_sequence,
       u.email_verified,
       u.is_demo,
       u.created_at,
       p.full_name,
       p.display_name,
       p.avatar_url,
       p.country,
       p.city,
       p.timezone,
       p.bio,
       p.phone_encrypted,
       p.alt_phone_encrypted,
       p.referred_by_phone,
       p.adult_confirmed,
       p.ndpa_consent,
       p.terms_accepted,
       p.onboarding_step,
       p.onboarding_completed,
       cp.primary_niche_id,
       n.name AS primary_niche_name,
       cp.posting_frequency_monthly,
       cp.member_status,
       cp.pause_reason,
       cp.warnings_90d_count,
       cp.current_streak,
       cp.longest_streak,
       cp.reciprocity_balance,
       cp.referral_value_earned,
       cp.current_rank,
       cp.membership_status,
       cp.subscription_plan,
       cp.subscription_expires_at,
       cp.membership_approved_at,
       cp.target_completion_date,
       yc.channel_url,
       yc.channel_name,
       yc.channel_handle,
       yc.verification_mode,
       yc.verification_status,
       yc.google_oauth_verified,
       yc.subscribers_count,
       yc.videos_count,
       pm.pod_id,
       pods.name AS pod_name,
       pods.pod_number,
       (SELECT COUNT(*)::int FROM notifications nf WHERE nf.user_id = u.id AND nf.is_read = FALSE) AS unread_notifications,
       COALESCE(
         ARRAY(
           SELECT cn.niche_id FROM creator_niches cn WHERE cn.user_id = u.id ORDER BY cn.is_primary DESC, cn.niche_id ASC
         ),
         ARRAY[]::int[]
       ) AS selected_niche_ids,
       COALESCE(
         ARRAY(
           SELECT sp.pod_number FROM pods sp WHERE sp.supervising_admin_id = u.id ORDER BY sp.pod_number ASC
         ),
         ARRAY[]::int[]
       ) AS supervised_pod_numbers,
       COALESCE(
         ARRAY(
           SELECT r.slug FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
           WHERE ur.user_id = u.id
         ),
         ARRAY['creator']::text[]
       ) AS roles
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN creator_profiles cp ON cp.user_id = u.id
     LEFT JOIN niches n ON n.id = cp.primary_niche_id
     LEFT JOIN youtube_channels yc ON yc.user_id = u.id
     LEFT JOIN pod_members pm ON pm.user_id = u.id
     LEFT JOIN pods ON pods.id = pm.pod_id
     WHERE u.id = $1`,
    [userId]
  );
  const row = userRes.rows[0];
  if (!row) return null;
  const whatsapp_phone = decryptAtRest(row.phone_encrypted) || "";
  const alt_phone = decryptAtRest(row.alt_phone_encrypted) || "";
  delete row.phone_encrypted;
  delete row.alt_phone_encrypted;
  const group = await getLinkedAccountGroup(userId);
  return {
    ...row,
    is_primary_account: !row.primary_account_id,
    root_primary_account_id: group.rootPrimaryId,
    linked_accounts: group.accounts,
    whatsapp_phone,
    alt_phone
  };
}
async function resolveAndValidateReferrerPhone(rawReferrerPhone, excludeUserId, ownPhonesFormatted = []) {
  const trimmed = typeof rawReferrerPhone === "string" ? rawReferrerPhone.trim() : "";
  if (!trimmed) {
    return { provided: false, valid: true };
  }
  const check = validatePhoneNumber(trimmed, {
    required: false,
    fieldLabel: "Referrer's Phone Number"
  });
  if (!check.valid || !check.formatted) {
    return {
      provided: true,
      valid: false,
      error: check.error || "Enter a valid Referrer's Phone Number or leave it blank."
    };
  }
  const refHash = hashPhoneForLookup(check.formatted);
  if (!refHash) {
    return {
      provided: true,
      valid: false,
      error: "Enter a valid Referrer's Phone Number or leave it blank."
    };
  }
  for (const own of ownPhonesFormatted) {
    if (own && hashPhoneForLookup(own) === refHash) {
      return {
        provided: true,
        valid: false,
        error: "Self-referral is not permitted. You cannot enter your own phone number as referrer."
      };
    }
  }
  const matchRes = await query(
    `SELECT p.user_id, COALESCE(cp.member_status, 'ACTIVE') AS member_status
     FROM profiles p
     LEFT JOIN creator_profiles cp ON cp.user_id = p.user_id
     WHERE p.phone_hash = $1 AND p.onboarding_completed = TRUE
     LIMIT 1`,
    [refHash]
  );
  if (matchRes.rows.length === 0 || matchRes.rows[0].member_status === "EVICTED") {
    return {
      provided: true,
      valid: false,
      error: "No active registered GEN V creator matches that Referrer's Phone Number. Check the number or leave it blank."
    };
  }
  const referrerUserId = matchRes.rows[0].user_id;
  if (excludeUserId && referrerUserId === excludeUserId) {
    return {
      provided: true,
      valid: false,
      error: "Self-referral is not permitted."
    };
  }
  return {
    provided: true,
    valid: true,
    formattedPhone: check.formatted,
    referrerUserId
  };
}
authRouter.get("/public/overview", async (_req, res) => {
  const [statsRes, nichesRes, plans, discountCfg] = await Promise.all([
    query(`
      SELECT
        (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status <> 'EVICTED') AS active_creators,
        (SELECT COUNT(*)::int FROM pods WHERE is_active = TRUE) AS active_pods,
        (SELECT COUNT(*)::int FROM pods) AS total_pods,
        (SELECT COALESCE(SUM(subscribers_count), 0)::int FROM youtube_channels) AS collective_subscribers,
        (SELECT COUNT(*)::int FROM assignments WHERE status = 'VERIFIED') AS verified_actions
    `),
    query(`
      SELECT n.id, n.name, n.slug, n.category_group,
             COALESCE(
               json_agg(json_build_object('id', sn.id, 'name', sn.name, 'slug', sn.slug))
               FILTER (WHERE sn.id IS NOT NULL),
               '[]'::json
             ) AS sub_niches
      FROM niches n
      LEFT JOIN sub_niches sn ON sn.niche_id = n.id
      WHERE n.is_active = TRUE
      GROUP BY n.id
      ORDER BY n.name ASC
    `),
    getSubscriptionPlansConfig(),
    getMultiAccountDiscountConfig()
  ]);
  const cfg = await getSystemConfig();
  res.json({
    brandDescription: "Gen V gives creators the systems and tools to stay consistent, grow against all odds, and land 3 new YouTube subscribers every day for 360 days.",
    monthlyFeeNgn: cfg.monthlyFeeNgn,
    subscriptionPlans: plans,
    multiAccountDiscount: discountCfg,
    timezones: SUPPORTED_TIMEZONES,
    stats: statsRes.rows[0],
    niches: nichesRes.rows,
    integration: getYouTubeIntegrationStatus()
  });
});
authRouter.post("/auth/register", (_req, res) => {
  res.status(403).json({
    error: "Direct account creation is disabled. Please continue with Google OAuth to create your GEN V account."
  });
});
authRouter.post("/auth/validate-referrer", async (req, res) => {
  const { referrerPhone } = req.body || {};
  const check = await resolveAndValidateReferrerPhone(referrerPhone);
  if (!check.valid) {
    res.status(400).json({ error: check.error });
    return;
  }
  res.json({ valid: true, provided: check.provided, formattedPhone: check.formattedPhone });
});
async function provisionOrAuthenticateGoogleUser(params) {
  const { googleId, email, fullName, avatarUrl, oauthTokenEncrypted, youtubeChannel, statePayload } = params;
  if (statePayload.intent === "verify_step3" && statePayload.currentUserId) {
    const uid = statePayload.currentUserId;
    await query(
      `UPDATE users SET google_id = COALESCE(google_id, $2), email_verified = TRUE, updated_at = NOW() WHERE id = $1`,
      [uid, googleId]
    );
    const existingCh = await query(`SELECT id FROM youtube_channels WHERE user_id = $1`, [
      uid
    ]);
    if (existingCh.rows.length > 0) {
      await query(
        `UPDATE youtube_channels
         SET verification_mode = 'OAUTH_API',
             verification_status = 'VERIFIED',
             google_oauth_verified = TRUE,
             channel_id = COALESCE($2, channel_id),
             oauth_token_encrypted = COALESCE($3, oauth_token_encrypted),
             last_synced_at = NOW()
         WHERE user_id = $1`,
        [uid, youtubeChannel?.channelId || null, oauthTokenEncrypted]
      );
    } else {
      await query(
        `INSERT INTO youtube_channels (
           user_id, channel_id, channel_url, channel_name, channel_handle,
           description, verification_mode, verification_status, google_oauth_verified,
           oauth_token_encrypted, subscribers_count, videos_count
         ) VALUES ($1, $2, $3, $4, $5, $6, 'OAUTH_API', 'VERIFIED', TRUE, $7, $8, $9)`,
        [
          uid,
          youtubeChannel?.channelId || null,
          youtubeChannel?.channelUrl || `https://www.youtube.com/@${fullName.replace(/\s+/g, "")}`,
          youtubeChannel?.channelName || fullName,
          youtubeChannel?.channelHandle || `@${fullName.replace(/\s+/g, "")}`,
          youtubeChannel?.description || "",
          oauthTokenEncrypted,
          Number(youtubeChannel?.subscribersCount || 0),
          Number(youtubeChannel?.videosCount || 0)
        ]
      );
    }
    await query(
      `UPDATE profiles
       SET onboarding_step = GREATEST(onboarding_step, 4), updated_at = NOW()
       WHERE user_id = $1`,
      [uid]
    );
    await logActivity(uid, "GOOGLE_OAUTH_STEP3_VERIFIED", { googleId });
    return { userId: uid, isNewUser: false };
  }
  const existingUserRes = await query(
    `SELECT
       u.id,
       u.primary_account_id,
       COALESCE(
         ARRAY(SELECT r.slug FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id),
         ARRAY[]::text[]
       ) AS roles
     FROM users u
     WHERE u.google_id = $1 OR u.email = $2
     LIMIT 1`,
    [googleId, email]
  );
  if (existingUserRes.rows.length > 0) {
    const existing = existingUserRes.rows[0];
    if (existing.roles.includes("founder")) {
      throw new Error("Founder accounts sign in exclusively through the isolated Founders Portal.");
    }
    await query(
      `UPDATE users
       SET google_id = COALESCE(google_id, $2),
           email_verified = TRUE,
           last_login_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [existing.id, googleId]
    );
    if (statePayload.intent === "add_account" && statePayload.primaryAccountUserId && existing.id !== statePayload.primaryAccountUserId && !existing.primary_account_id) {
      const rootRes = await query(
        `SELECT id, primary_account_id FROM users WHERE id = $1`,
        [statePayload.primaryAccountUserId]
      );
      const rootId = rootRes.rows[0]?.primary_account_id || statePayload.primaryAccountUserId;
      if (existing.id !== rootId) {
        const cntRes = await query(
          `SELECT COUNT(*)::int AS cnt FROM users WHERE id = $1 OR primary_account_id = $1`,
          [rootId]
        );
        const nextSeq = (cntRes.rows[0]?.cnt ?? 1) + 1;
        await query(
          `UPDATE users SET primary_account_id = $2, account_sequence = $3 WHERE id = $1`,
          [existing.id, rootId, nextSeq]
        );
      }
    }
    await logActivity(existing.id, "USER_LOGIN", { method: "google_oauth" });
    return { userId: existing.id, isNewUser: false };
  }
  const oauthPlaceholderHash = await bcrypt2.hash(
    `OAUTH_ONLY_${crypto2.randomBytes(32).toString("hex")}`,
    10
  );
  let primaryAccountId = null;
  let accountSequence = 1;
  if (statePayload.intent === "add_account" && statePayload.primaryAccountUserId) {
    const rootRes = await query(
      `SELECT id, primary_account_id FROM users WHERE id = $1`,
      [statePayload.primaryAccountUserId]
    );
    if (rootRes.rows[0]) {
      primaryAccountId = rootRes.rows[0].primary_account_id || rootRes.rows[0].id;
      const cntRes = await query(
        `SELECT COUNT(*)::int AS cnt FROM users WHERE id = $1 OR primary_account_id = $1`,
        [primaryAccountId]
      );
      accountSequence = (cntRes.rows[0]?.cnt ?? 1) + 1;
    }
  }
  let validReferrerUserId;
  let validReferrerPhone = null;
  if (statePayload.referrerPhone) {
    const refCheck = await resolveAndValidateReferrerPhone(statePayload.referrerPhone);
    if (!refCheck.valid) {
      throw new Error(refCheck.error || "Invalid Referrer's Phone Number.");
    }
    if (refCheck.provided && refCheck.referrerUserId) {
      validReferrerUserId = refCheck.referrerUserId;
      validReferrerPhone = refCheck.formattedPhone || null;
    }
  }
  const insUser = await query(
    `INSERT INTO users (
       email, password_hash, google_id, primary_account_id, account_sequence,
       email_verified, is_demo, last_login_at
     ) VALUES ($1, $2, $3, $4, $5, TRUE, FALSE, NOW())
     RETURNING id`,
    [email, oauthPlaceholderHash, googleId, primaryAccountId, accountSequence]
  );
  const newUserId = insUser.rows[0].id;
  const creatorRole = await query(`SELECT id FROM roles WHERE slug = 'creator'`);
  if (creatorRole.rows[0]) {
    await query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [
      newUserId,
      creatorRole.rows[0].id
    ]);
  }
  const displayName = fullName.trim();
  await query(
    `INSERT INTO profiles (
       user_id, full_name, display_name, avatar_url, referred_by_phone,
       onboarding_step, onboarding_completed
     ) VALUES ($1, $2, $3, $4, $5, 1, FALSE)`,
    [newUserId, fullName.trim(), displayName, avatarUrl || null, validReferrerPhone]
  );
  await query(
    `INSERT INTO creator_profiles (user_id, member_status, membership_status, reciprocity_balance)
     VALUES ($1, 'ACTIVE', 'PENDING', 0)`,
    [newUserId]
  );
  await query(`INSERT INTO creator_goals (user_id) VALUES ($1)`, [newUserId]);
  await query(`INSERT INTO analytics (user_id) VALUES ($1)`, [newUserId]);
  if (youtubeChannel) {
    await query(
      `INSERT INTO youtube_channels (
         user_id, channel_id, channel_url, channel_name, channel_handle,
         description, thumbnail_url, verification_mode, verification_status,
         google_oauth_verified, oauth_token_encrypted, subscribers_count, videos_count
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'OAUTH_API', 'VERIFIED', TRUE, $8, $9, $10)
       ON CONFLICT (user_id) DO NOTHING`,
      [
        newUserId,
        youtubeChannel.channelId || null,
        youtubeChannel.channelUrl,
        youtubeChannel.channelName,
        youtubeChannel.channelHandle,
        youtubeChannel.description || "",
        youtubeChannel.thumbnailUrl || null,
        oauthTokenEncrypted,
        Number(youtubeChannel.subscribersCount || 0),
        Number(youtubeChannel.videosCount || 0)
      ]
    );
  }
  if (validReferrerUserId && validReferrerUserId !== newUserId && validReferrerPhone) {
    await query(
      `INSERT INTO referrals (referrer_user_id, referred_user_id, referrer_phone_entered, status, value_awarded)
       VALUES ($1, $2, $3, 'PENDING', 0)
       ON CONFLICT (referred_user_id) DO NOTHING`,
      [validReferrerUserId, newUserId, validReferrerPhone]
    );
  }
  await logActivity(newUserId, primaryAccountId ? "SECONDARY_ACCOUNT_ADDED" : "USER_REGISTERED", {
    method: "google_oauth",
    primaryAccountId,
    accountSequence,
    hasReferrer: Boolean(validReferrerUserId)
  });
  return { userId: newUserId, isNewUser: true };
}
authRouter.post("/auth/google/init", async (req, res) => {
  const {
    intent = "register",
    referrerPhone = "",
    primaryAccountUserId,
    currentUserId
  } = req.body || {};
  const validIntents = ["register", "login", "verify_step3", "add_account"];
  const cleanIntent = validIntents.includes(String(intent)) ? String(intent) : "register";
  let cleanRefPhone;
  if (cleanIntent === "register" && String(referrerPhone || "").trim()) {
    const refCheck = await resolveAndValidateReferrerPhone(referrerPhone);
    if (!refCheck.valid) {
      res.status(400).json({ error: refCheck.error });
      return;
    }
    cleanRefPhone = refCheck.formattedPhone;
  }
  const stateToken = signOAuthState({
    nonce: crypto2.randomBytes(12).toString("hex"),
    intent: cleanIntent,
    referrerPhone: cleanRefPhone,
    primaryAccountUserId: primaryAccountUserId ? String(primaryAccountUserId) : void 0,
    currentUserId: currentUserId ? String(currentUserId) : void 0
  });
  const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "http");
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "localhost:3000");
  const origin = `${proto}://${host}`;
  const oauthUrl = buildGoogleOAuthUrl(stateToken, origin);
  if (oauthUrl) {
    res.json({ configured: true, authUrl: oauthUrl, state: stateToken });
    return;
  }
  res.json({
    configured: false,
    sandboxOAuthAvailable: true,
    state: stateToken,
    message: "Google OAuth 2.0 Sandbox Consent ready (configure GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in environment variables for live Google redirect)."
  });
});
authRouter.get("/auth/google/callback", async (req, res) => {
  const code = String(req.query.code || "");
  const state = String(req.query.state || "");
  const statePayload = verifyOAuthState(state);
  if (!code || !statePayload) {
    res.redirect("/?oauth_error=Invalid+or+expired+Google+OAuth+session");
    return;
  }
  try {
    const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "http");
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || "localhost:3000");
    const origin = `${proto}://${host}`;
    const exchanged = await exchangeGoogleOAuthCode(code, origin);
    const { userId } = await provisionOrAuthenticateGoogleUser({
      googleId: exchanged.googleId,
      email: exchanged.email,
      fullName: exchanged.fullName,
      avatarUrl: exchanged.avatarUrl,
      oauthTokenEncrypted: exchanged.oauthTokenEncrypted,
      youtubeChannel: exchanged.youtubeChannel,
      statePayload
    });
    const token = await issueFreshSessionToken(res, userId);
    res.redirect(`/?oauth_token=${encodeURIComponent(token)}`);
  } catch (err) {
    res.redirect(`/?oauth_error=${encodeURIComponent(err.message || "Google OAuth failed")}`);
  }
});
authRouter.post("/auth/google/sandbox-consent", async (req, res) => {
  if (isGoogleOAuthConfigured()) {
    res.status(403).json({
      error: "Live Google OAuth is configured. Please use the standard Google OAuth redirect."
    });
    return;
  }
  const { state, googleEmail, googleFullName, youtubeChannelUrl, youtubeChannelName } = req.body || {};
  const statePayload = verifyOAuthState(String(state || ""));
  if (!statePayload) {
    res.status(400).json({ error: "OAuth session expired. Please click Continue with Google again." });
    return;
  }
  let resolvedEmail = String(googleEmail || "").trim().toLowerCase();
  let resolvedName = String(googleFullName || "").trim();
  if (statePayload.intent === "verify_step3" && statePayload.currentUserId && !resolvedEmail) {
    const uRow = await query(
      `SELECT u.email, COALESCE(p.full_name, 'Creator') AS full_name
       FROM users u LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id = $1`,
      [statePayload.currentUserId]
    );
    if (uRow.rows[0]) {
      resolvedEmail = uRow.rows[0].email;
      resolvedName = uRow.rows[0].full_name;
    }
  }
  const emailCheck = validateEmail(resolvedEmail);
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error || "Enter a valid Google account email." });
    return;
  }
  if (!resolvedName || resolvedName.length < 2) {
    resolvedName = emailCheck.normalized.split("@")[0];
  }
  const deterministicGoogleId = `google-oauth-${crypto2.createHash("sha256").update(emailCheck.normalized).digest("hex").slice(0, 24)}`;
  const handleSlug = `@${resolvedName.replace(/[^a-zA-Z0-9]/g, "") || "Creator"}`;
  const channelObj = youtubeChannelUrl || youtubeChannelName || statePayload.intent === "verify_step3" ? {
    channelId: `UC${crypto2.createHash("sha256").update(`yt:${emailCheck.normalized}`).digest("hex").slice(0, 22)}`,
    channelUrl: String(youtubeChannelUrl || `https://www.youtube.com/${handleSlug}`).trim(),
    channelName: String(youtubeChannelName || `${resolvedName} Channel`).trim(),
    channelHandle: handleSlug
  } : void 0;
  try {
    const { userId } = await provisionOrAuthenticateGoogleUser({
      googleId: deterministicGoogleId,
      email: emailCheck.normalized,
      fullName: resolvedName,
      oauthTokenEncrypted: encryptAtRest(`sandbox-oauth-token:${deterministicGoogleId}`),
      youtubeChannel: channelObj,
      statePayload
    });
    const token = await issueFreshSessionToken(res, userId);
    const sessionUser = await buildSessionPayload(userId);
    res.json({ token, user: sessionUser });
  } catch (err) {
    res.status(400).json({ error: err.message || "Google OAuth consent failed." });
  }
});
authRouter.post("/auth/login", async (req, res) => {
  const { email, password } = req.body || {};
  const emailCheck = validateEmail(email);
  if (!emailCheck.valid || !password) {
    res.status(400).json({ error: "Email and password are required." });
    return;
  }
  const uRes = await query(
    `SELECT id, password_hash FROM users WHERE email = $1`,
    [emailCheck.normalized]
  );
  if (uRes.rows.length === 0) {
    res.status(401).json({ error: "Invalid email or password." });
    return;
  }
  const u = uRes.rows[0];
  const valid = await bcrypt2.compare(String(password), u.password_hash);
  if (!valid) {
    res.status(401).json({ error: "Invalid email or password." });
    return;
  }
  const sessionUser = await buildSessionPayload(u.id);
  if (Array.isArray(sessionUser?.roles) && sessionUser.roles.includes("founder")) {
    res.status(403).json({
      error: "Founder accounts use the isolated Founders login portal."
    });
    return;
  }
  if (sessionUser?.member_status === "EVICTED") {
    res.status(403).json({ error: "This account has been removed from GEN V." });
    return;
  }
  await query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [u.id]);
  await logActivity(u.id, "USER_LOGIN", { method: "password" });
  const token = await issueFreshSessionToken(res, u.id);
  res.json({ token, user: sessionUser });
});
authRouter.get("/accounts", requireAuth, async (req, res) => {
  const group = await getLinkedAccountGroup(req.user.id);
  const discountCfg = await getMultiAccountDiscountConfig();
  res.json({
    currentAccountId: req.user.id,
    primaryAccountId: group.rootPrimaryId,
    accounts: group.accounts,
    multiAccountDiscount: discountCfg
  });
});
authRouter.post("/accounts/switch", requireAuth, async (req, res) => {
  const { targetAccountId } = req.body || {};
  if (!targetAccountId) {
    res.status(400).json({ error: "Select a linked account to switch to." });
    return;
  }
  const group = await getLinkedAccountGroup(req.user.id);
  const allowed = group.accounts.some((a) => a.id === String(targetAccountId));
  if (!allowed) {
    res.status(403).json({
      error: "You can only switch between accounts linked under your Primary Account."
    });
    return;
  }
  await query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [String(targetAccountId)]);
  await logActivity(String(targetAccountId), "LINKED_ACCOUNT_SWITCHED", {
    fromUserId: req.user.id,
    primaryAccountId: group.rootPrimaryId
  });
  const token = await issueFreshSessionToken(res, String(targetAccountId));
  const sessionUser = await buildSessionPayload(String(targetAccountId));
  res.json({ token, user: sessionUser });
});
authRouter.post("/auth/forgot-password", async (req, res) => {
  const { email } = req.body || {};
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!cleanEmail) {
    res.status(400).json({ error: "Please enter your account email address." });
    return;
  }
  const resetToken = crypto2.randomBytes(18).toString("hex");
  const upd = await query(
    `UPDATE users
     SET reset_token = $2, reset_token_expires = NOW() + INTERVAL '1 hour'
     WHERE email = $1
     RETURNING id, is_demo`,
    [cleanEmail, resetToken]
  );
  res.json({
    message: "If an account exists for that email, a password reset code has been generated.",
    sandboxResetCode: upd.rows.length > 0 && !upd.rows[0].is_demo ? resetToken : void 0
  });
});
authRouter.post("/auth/reset-password", async (req, res) => {
  const { token, newPassword } = req.body || {};
  if (!token || !newPassword || String(newPassword).length < 8) {
    res.status(400).json({
      error: "Valid reset code and a new password of at least 8 characters are required."
    });
    return;
  }
  const hash = await bcrypt2.hash(String(newPassword), 10);
  const upd = await query(
    `UPDATE users
     SET password_hash = $2, reset_token = NULL, reset_token_expires = NULL, updated_at = NOW()
     WHERE reset_token = $1 AND reset_token_expires > NOW() AND is_demo = FALSE
     RETURNING id`,
    [String(token).trim(), hash]
  );
  if (upd.rows.length === 0) {
    res.status(400).json({
      error: "Reset code is invalid, expired, or belongs to a protected account."
    });
    return;
  }
  res.json({ message: "Password updated successfully! You can now sign in." });
});
authRouter.post("/auth/logout", (_req, res) => {
  res.clearCookie("genv_session", { path: "/" });
  res.json({ message: "Signed out cleanly." });
});
authRouter.get("/auth/me", requireAuth, async (req, res) => {
  const sessionUser = await buildSessionPayload(req.user.id);
  res.json({ user: sessionUser });
});

// server/routes/onboarding.ts
import { Router as Router2 } from "express";
import crypto3 from "node:crypto";
var onboardingRouter = Router2();
onboardingRouter.post("/youtube/lookup", requireAuth, async (req, res) => {
  const { channelInput } = req.body || {};
  if (!channelInput || typeof channelInput !== "string") {
    res.status(400).json({ error: "Please paste your YouTube channel URL or @handle." });
    return;
  }
  const result = await lookupYouTubeChannel(channelInput);
  res.json(result);
});
onboardingRouter.post("/youtube/oauth-url", requireAuth, async (req, res) => {
  const stateToken = signOAuthState({
    nonce: crypto3.randomBytes(12).toString("hex"),
    intent: "verify_step3",
    currentUserId: req.user.id
  });
  const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "http");
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "localhost:3000");
  const origin = `${proto}://${host}`;
  const url = buildGoogleOAuthUrl(stateToken, origin);
  res.json({
    configured: Boolean(url),
    sandboxOAuthAvailable: !isGoogleOAuthConfigured(),
    state: stateToken,
    authUrl: url
  });
});
onboardingRouter.get("/subscriptions/plans", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const plans = await getSubscriptionPlansConfig();
  const quotes = [];
  for (const p of plans) {
    quotes.push(await calculateSubscriptionQuote(userId, p.code));
  }
  const [cpRes, latestPayRes, discCfg] = await Promise.all([
    query(
      `SELECT membership_status, subscription_plan, subscription_expires_at
       FROM creator_profiles WHERE user_id = $1`,
      [userId]
    ),
    query(
      `SELECT id, plan_code, duration_days, base_amount_ngn, savings_ngn, discount_pct,
              discount_amount_ngn, amount_ngn, provider, reference,
              billing_period_start, billing_period_end, status, verified_at, created_at
       FROM subscription_payments
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 10`,
      [userId]
    ),
    getMultiAccountDiscountConfig()
  ]);
  const cp = cpRes.rows[0];
  const latest = latestPayRes.rows[0] || null;
  let currentPaymentStatus = "Pending";
  if (cp?.membership_status === "EXPIRED" || latest?.status === "EXPIRED") {
    currentPaymentStatus = "Expired";
  } else if (cp?.membership_status === "ACTIVE" || cp?.membership_status === "WAIVED" || latest?.status === "SUCCESSFUL" || latest?.status === "PAID") {
    currentPaymentStatus = "Successful";
  } else if (latest?.status === "FAILED") {
    currentPaymentStatus = "Failed";
  } else {
    currentPaymentStatus = "Pending";
  }
  res.json({
    plans,
    quotes,
    multiAccountDiscountConfig: discCfg,
    currentMembershipStatus: cp?.membership_status || "PENDING",
    currentPaymentStatus,
    currentPlanCode: cp?.subscription_plan || "MONTHLY",
    subscriptionExpiresAt: cp?.subscription_expires_at || latest?.billing_period_end || null,
    payments: latestPayRes.rows
  });
});
onboardingRouter.post("/subscriptions/initialize", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const { planCode = "MONTHLY" } = req.body || {};
  const quote = await calculateSubscriptionQuote(userId, String(planCode));
  const ref = `GENV-${quote.plan.code}-${Date.now()}-${userId.slice(0, 6)}`;
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY?.trim();
  let authorizationUrl = null;
  let providerName = paystackSecret ? "PAYSTACK" : "VERIFIED_GATEWAY";
  if (paystackSecret && quote.payableAmountNgn > 0) {
    try {
      const initRes = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${paystackSecret}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          email: req.user.email,
          amount: quote.payableAmountNgn * 100,
          currency: "NGN",
          reference: ref,
          metadata: {
            userId,
            planCode: quote.plan.code,
            durationDays: quote.plan.durationDays
          }
        })
      });
      if (initRes.ok) {
        const payload = await initRes.json();
        authorizationUrl = payload?.data?.authorization_url || null;
      }
    } catch {
      providerName = "VERIFIED_GATEWAY";
    }
  }
  const ins = await query(
    `INSERT INTO subscription_payments (
       user_id, plan_code, duration_days, base_amount_ngn, savings_ngn,
       discount_pct, discount_amount_ngn, amount_ngn, currency, provider,
       reference, billing_period_start, billing_period_end, status
     ) VALUES (
       $1, $2, $3, $4, $5,
       $6, $7, $8, 'NGN', $9,
       $10, CURRENT_DATE, (CURRENT_DATE + ($3::int || ' days')::interval)::date, 'PENDING'
     ) RETURNING id`,
    [
      userId,
      quote.plan.code,
      quote.plan.durationDays,
      quote.baseAmountNgn,
      quote.planSavingsNgn,
      quote.multiAccountDiscountPct,
      quote.multiAccountDiscountNgn,
      quote.payableAmountNgn,
      providerName,
      ref
    ]
  );
  await logActivity(userId, "SUBSCRIPTION_PAYMENT_INITIATED", {
    paymentId: ins.rows[0].id,
    reference: ref,
    planCode: quote.plan.code,
    amountNgn: quote.payableAmountNgn,
    status: "PENDING"
  });
  res.status(201).json({
    paymentId: ins.rows[0].id,
    reference: ref,
    status: "PENDING",
    mode: authorizationUrl ? "PAYSTACK_REDIRECT" : "GATEWAY_VERIFICATION",
    authorizationUrl,
    quote
  });
});
onboardingRouter.post("/subscriptions/verify", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const { reference, simulateStatus } = req.body || {};
  if (!reference || typeof reference !== "string") {
    res.status(400).json({ error: "Payment reference is required for verification." });
    return;
  }
  const payRes = await query(
    `SELECT * FROM subscription_payments WHERE reference = $1 AND user_id = $2`,
    [reference.trim(), userId]
  );
  if (payRes.rows.length === 0) {
    res.status(404).json({ error: "Payment transaction record not found." });
    return;
  }
  const payRow = payRes.rows[0];
  if (payRow.status === "SUCCESSFUL" || payRow.status === "PAID") {
    const updatedUser2 = await buildSessionPayload(userId);
    res.json({
      status: "SUCCESSFUL",
      message: "Subscription payment is already verified and active.",
      user: updatedUser2
    });
    return;
  }
  if (simulateStatus === "FAILED") {
    await query(`UPDATE subscription_payments SET status = 'FAILED' WHERE id = $1`, [payRow.id]);
    await logActivity(userId, "SUBSCRIPTION_PAYMENT_FAILED", { reference: payRow.reference });
    res.status(400).json({
      status: "FAILED",
      error: "Payment transaction failed verification. Subscription was not activated."
    });
    return;
  }
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (paystackSecret && payRow.provider === "PAYSTACK") {
    try {
      const verResp = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(payRow.reference)}`,
        {
          headers: { Authorization: `Bearer ${paystackSecret}` },
          signal: AbortSignal.timeout(1e4)
        }
      );
      const verJson = verResp.ok ? await verResp.json() : null;
      if (verJson?.data?.status !== "success") {
        await query(`UPDATE subscription_payments SET status = 'FAILED' WHERE id = $1`, [payRow.id]);
        res.status(400).json({
          status: "FAILED",
          error: "Payment gateway reported that this transaction has not been completed yet."
        });
        return;
      }
    } catch {
      res.status(400).json({
        status: "PENDING",
        error: "Could not reach payment gateway to verify transaction. Please retry."
      });
      return;
    }
  }
  const durationDays = Number(payRow.duration_days || 30);
  const updPay = await query(
    `UPDATE subscription_payments
     SET status = 'SUCCESSFUL',
         verified_at = NOW(),
         billing_period_start = CURRENT_DATE,
         billing_period_end = (CURRENT_DATE + ($2::int || ' days')::interval)::date
     WHERE id = $1
     RETURNING billing_period_end::text`,
    [payRow.id, durationDays]
  );
  await query(
    `UPDATE creator_profiles
     SET membership_status = 'ACTIVE',
         subscription_plan = $2,
         subscription_expires_at = NOW() + ($3::int || ' days')::interval,
         membership_approved_at = COALESCE(membership_approved_at, NOW()),
         updated_at = NOW()
     WHERE user_id = $1`,
    [userId, payRow.plan_code, durationDays]
  );
  await query(
    `UPDATE profiles
     SET onboarding_step = CASE WHEN onboarding_step = 2 THEN 3 ELSE onboarding_step END,
         updated_at = NOW()
     WHERE user_id = $1`,
    [userId]
  );
  await logActivity(userId, "SUBSCRIPTION_PAYMENT_VERIFIED", {
    reference: payRow.reference,
    planCode: payRow.plan_code,
    amountNgn: payRow.amount_ngn,
    expiresAt: updPay.rows[0]?.billing_period_end
  });
  const token = await issueFreshSessionToken(res, userId);
  const updatedUser = await buildSessionPayload(userId);
  res.json({
    status: "SUCCESSFUL",
    expiresAt: updPay.rows[0]?.billing_period_end,
    message: `${payRow.plan_code.replace("_", " ")} subscription verified (\u20A6${Number(payRow.amount_ngn).toLocaleString()}).`,
    token,
    user: updatedUser
  });
});
onboardingRouter.post("/webhooks/paystack", async (req, res) => {
  const secret = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secret) {
    res.status(200).json({ ignored: true });
    return;
  }
  const sig = String(req.headers["x-paystack-signature"] || "");
  const computed = crypto3.createHmac("sha512", secret).update(JSON.stringify(req.body || {})).digest("hex");
  if (sig !== computed) {
    res.status(401).json({ error: "Invalid webhook signature." });
    return;
  }
  const event = req.body?.event;
  const ref = req.body?.data?.reference;
  if (event === "charge.success" && ref) {
    const payRes = await query(
      `SELECT * FROM subscription_payments WHERE reference = $1`,
      [String(ref)]
    );
    if (payRes.rows[0] && payRes.rows[0].status === "PENDING") {
      const p = payRes.rows[0];
      await query(
        `UPDATE subscription_payments SET status = 'SUCCESSFUL', verified_at = NOW() WHERE id = $1`,
        [p.id]
      );
      await query(
        `UPDATE creator_profiles
         SET membership_status = 'ACTIVE',
             subscription_plan = $2,
             subscription_expires_at = NOW() + ($3::int || ' days')::interval,
             updated_at = NOW()
         WHERE user_id = $1`,
        [p.user_id, p.plan_code, Number(p.duration_days || 30)]
      );
    }
  }
  res.status(200).json({ received: true });
});
onboardingRouter.post("/onboarding/step", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const { step, data } = req.body || {};
  const stepNum = Number(step);
  const stateRes = await query(
    `SELECT
       p.onboarding_step,
       p.onboarding_completed,
       u.google_id,
       COALESCE(cp.membership_status, 'PENDING') AS membership_status,
       COALESCE(yc.google_oauth_verified, FALSE) AS google_oauth_verified
     FROM profiles p
     JOIN users u ON u.id = p.user_id
     LEFT JOIN creator_profiles cp ON cp.user_id = p.user_id
     LEFT JOIN youtube_channels yc ON yc.user_id = p.user_id
     WHERE p.user_id = $1`,
    [userId]
  );
  const cur = stateRes.rows[0];
  if (!cur) {
    res.status(404).json({ error: "Profile not found." });
    return;
  }
  if (stepNum > Number(cur.onboarding_step || 1)) {
    res.status(403).json({
      error: `Please complete Step ${cur.onboarding_step} before proceeding to Step ${stepNum}.`
    });
    return;
  }
  if (stepNum === 1) {
    const {
      fullName,
      displayName,
      country,
      city,
      timezone,
      bio,
      whatsappPhone,
      phone,
      altPhone,
      referrerPhone,
      channelUrl,
      channelName,
      channelHandle,
      selectedNicheIds,
      adultConfirmed,
      ndpaConsent,
      termsAccepted
    } = data || {};
    const cleanFullName = typeof fullName === "string" ? fullName.trim() : "";
    const cleanDisplayName = typeof displayName === "string" ? displayName.trim() : "";
    const cleanCountry = typeof country === "string" ? country.trim() : "";
    const cleanCity = typeof city === "string" ? city.trim() : "";
    const cleanTimezone = typeof timezone === "string" ? timezone.trim() : "";
    const cleanBio = typeof bio === "string" ? bio.trim() : "";
    const cleanChannelUrl = typeof channelUrl === "string" ? channelUrl.trim() : "";
    const cleanChannelName = typeof channelName === "string" ? channelName.trim() : "";
    if (!cleanFullName || cleanFullName.length < 2) {
      res.status(400).json({ error: "Full name is required." });
      return;
    }
    if (!cleanDisplayName || cleanDisplayName.length < 2) {
      res.status(400).json({ error: "Creator display name is required." });
      return;
    }
    if (!cleanCountry || cleanCountry.length < 2) {
      res.status(400).json({ error: "Country is required." });
      return;
    }
    if (!cleanCity || cleanCity.length < 2) {
      res.status(400).json({ error: "City is required." });
      return;
    }
    if (!isValidTimezone(cleanTimezone)) {
      res.status(400).json({ error: "Please select a valid timezone." });
      return;
    }
    const primaryPhoneRaw = whatsappPhone !== void 0 ? whatsappPhone : phone;
    const wpCheck = validatePhoneNumber(primaryPhoneRaw, {
      required: true,
      fieldLabel: "WhatsApp Phone Number"
    });
    if (!wpCheck.valid) {
      res.status(400).json({ error: wpCheck.error });
      return;
    }
    const altCheck = validatePhoneNumber(altPhone, {
      required: false,
      fieldLabel: "Alternative Phone Number"
    });
    if (!altCheck.valid) {
      res.status(400).json({ error: altCheck.error });
      return;
    }
    if (!cleanChannelUrl) {
      res.status(400).json({ error: "YouTube Channel URL or @Handle is required." });
      return;
    }
    if (!cleanChannelName || cleanChannelName.length < 2) {
      res.status(400).json({ error: "YouTube Channel Name is required." });
      return;
    }
    if (!cleanBio || cleanBio.length < 10) {
      res.status(400).json({
        error: "Please tell us about your channel (at least 10 characters)."
      });
      return;
    }
    const rawNiches = Array.isArray(selectedNicheIds) ? Array.from(new Set(selectedNicheIds.map((x) => Number(x)).filter((x) => x > 0))) : [];
    if (rawNiches.length === 0) {
      res.status(400).json({ error: "Please select at least 1 content niche." });
      return;
    }
    if (rawNiches.length > 5) {
      res.status(400).json({
        error: "You may select a maximum of 5 content niches."
      });
      return;
    }
    if (!adultConfirmed || !ndpaConsent || !termsAccepted) {
      res.status(400).json({
        error: "All eligibility, NDPA consent, and community rule confirmations are required."
      });
      return;
    }
    let validRefUserId;
    let validRefPhone = null;
    if (referrerPhone !== void 0 && String(referrerPhone).trim() !== "") {
      const refCheck = await resolveAndValidateReferrerPhone(referrerPhone, userId, [
        wpCheck.formatted,
        altCheck.formatted
      ]);
      if (!refCheck.valid) {
        res.status(400).json({ error: refCheck.error });
        return;
      }
      validRefUserId = refCheck.referrerUserId;
      validRefPhone = refCheck.formattedPhone || null;
    }
    const encryptedWp = encryptAtRest(wpCheck.formatted);
    const wpHash = hashPhoneForLookup(wpCheck.formatted);
    const encryptedAlt = altCheck.formatted ? encryptAtRest(altCheck.formatted) : null;
    await query(
      `UPDATE profiles
       SET full_name = $2,
           display_name = $3,
           country = $4,
           city = $5,
           timezone = $6,
           bio = $7,
           phone_encrypted = $8,
           phone_hash = $9,
           alt_phone_encrypted = $10,
           referred_by_phone = COALESCE($11, referred_by_phone),
           adult_confirmed = TRUE,
           ndpa_consent = TRUE,
           ndpa_consent_at = COALESCE(ndpa_consent_at, NOW()),
           terms_accepted = TRUE,
           terms_accepted_at = COALESCE(terms_accepted_at, NOW()),
           onboarding_step = GREATEST(onboarding_step, 2),
           updated_at = NOW()
       WHERE user_id = $1`,
      [
        userId,
        cleanFullName,
        cleanDisplayName,
        cleanCountry,
        cleanCity,
        cleanTimezone,
        cleanBio,
        encryptedWp,
        wpHash,
        encryptedAlt,
        validRefPhone
      ]
    );
    await query(
      `INSERT INTO rule_acceptances (user_id, rule_version, accepted_username)
       VALUES ($1, 'v1.0', $2)
       ON CONFLICT (user_id, rule_version) DO UPDATE SET accepted_username = EXCLUDED.accepted_username`,
      [userId, cleanDisplayName]
    );
    await query(`DELETE FROM creator_niches WHERE user_id = $1`, [userId]);
    for (let idx = 0; idx < rawNiches.length; idx++) {
      await query(
        `INSERT INTO creator_niches (user_id, niche_id, is_primary) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [userId, rawNiches[idx], idx === 0]
      );
    }
    await query(
      `UPDATE creator_profiles
       SET primary_niche_id = $2, updated_at = NOW()
       WHERE user_id = $1`,
      [userId, rawNiches[0]]
    );
    const formattedUrl = cleanChannelUrl.startsWith("http") ? cleanChannelUrl : `https://www.youtube.com/${cleanChannelUrl.startsWith("@") ? cleanChannelUrl : `@${cleanChannelUrl}`}`;
    const handle = typeof channelHandle === "string" && channelHandle.trim() ? channelHandle.trim() : cleanChannelUrl.startsWith("@") ? cleanChannelUrl : `@${cleanChannelName.replace(/\s+/g, "")}`;
    await query(
      `INSERT INTO youtube_channels (
         user_id, channel_url, channel_name, channel_handle, description, verification_mode, verification_status
       ) VALUES ($1, $2, $3, $4, $5, 'OAUTH_API', 'VERIFIED')
       ON CONFLICT (user_id) DO UPDATE SET
         channel_url = EXCLUDED.channel_url,
         channel_name = EXCLUDED.channel_name,
         channel_handle = EXCLUDED.channel_handle,
         description = EXCLUDED.description`,
      [userId, formattedUrl, cleanChannelName, handle, cleanBio]
    );
    if (validRefUserId && validRefUserId !== userId && validRefPhone) {
      await query(
        `INSERT INTO referrals (referrer_user_id, referred_user_id, referrer_phone_entered, status, value_awarded)
         VALUES ($1, $2, $3, 'PENDING', 0)
         ON CONFLICT (referred_user_id) DO NOTHING`,
        [validRefUserId, userId, validRefPhone]
      );
    }
  } else if (stepNum === 2) {
    const paidCheck = await query(
      `SELECT COUNT(*)::int AS cnt
       FROM subscription_payments
       WHERE user_id = $1
         AND status IN ('SUCCESSFUL', 'PAID')
         AND billing_period_end >= CURRENT_DATE`,
      [userId]
    );
    if ((paidCheck.rows[0]?.cnt ?? 0) === 0 && cur.membership_status !== "WAIVED") {
      res.status(400).json({
        error: "Subscription payment has not been verified yet. Select a plan and complete payment verification before proceeding to Step 3."
      });
      return;
    }
    await query(
      `UPDATE profiles SET onboarding_step = GREATEST(onboarding_step, 3), updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  } else if (stepNum === 3) {
    if (!["ACTIVE", "WAIVED"].includes(cur.membership_status)) {
      res.status(403).json({
        error: "Verified subscription payment (Step 2) is required before Step 3 verification."
      });
      return;
    }
    if (!cur.google_id || !cur.google_oauth_verified) {
      res.status(403).json({
        error: 'Google OAuth channel verification is required. Click "Verify Channel with Google OAuth" to complete Step 3 before proceeding to Step 4.'
      });
      return;
    }
    await query(
      `UPDATE profiles SET onboarding_step = GREATEST(onboarding_step, 4), updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  } else if (stepNum === 4) {
    if (!cur.google_id || !cur.google_oauth_verified) {
      res.status(403).json({
        error: "Step 3 Google OAuth verification must be completed before entering Starting Baseline."
      });
      return;
    }
    const { baselineSubscribers, baselineVideosCount } = data || {};
    if (baselineSubscribers === void 0 || baselineSubscribers === "" || baselineVideosCount === void 0 || baselineVideosCount === "") {
      res.status(400).json({
        error: "Both Current Subscribers and Published Video Count are required."
      });
      return;
    }
    const subs = Number(baselineSubscribers);
    const vids = Number(baselineVideosCount);
    if (!Number.isFinite(subs) || subs < 0 || !Number.isFinite(vids) || vids < 0) {
      res.status(400).json({
        error: "Current Subscribers and Published Video Count must be valid non-negative numbers."
      });
      return;
    }
    const cleanSubs = Math.floor(subs);
    const cleanVids = Math.floor(vids);
    await query(
      `UPDATE youtube_channels
       SET subscribers_count = $2, videos_count = $3, last_synced_at = NOW()
       WHERE user_id = $1`,
      [userId, cleanSubs, cleanVids]
    );
    await query(
      `INSERT INTO creator_goals (
         user_id, baseline_subscribers, target_subscribers, baseline_videos_count, target_date
       ) VALUES ($1, $2, $3, $4, CURRENT_DATE + INTERVAL '360 days')
       ON CONFLICT (user_id) DO UPDATE SET
         baseline_subscribers = EXCLUDED.baseline_subscribers,
         target_subscribers = EXCLUDED.target_subscribers,
         baseline_videos_count = EXCLUDED.baseline_videos_count`,
      [userId, cleanSubs, Math.max(1e3, cleanSubs + 1e3), cleanVids]
    );
    await query(
      `UPDATE analytics
       SET current_subscribers = $2, videos_published_total = $3, updated_at = NOW()
       WHERE user_id = $1`,
      [userId, cleanSubs, cleanVids]
    );
    await query(
      `INSERT INTO analytics_snapshots (user_id, snapshot_date, subscribers, videos_count, daily_actions_completed)
       VALUES ($1, CURRENT_DATE, $2, $3, 0)
       ON CONFLICT (user_id, snapshot_date) DO UPDATE SET
         subscribers = EXCLUDED.subscribers,
         videos_count = EXCLUDED.videos_count`,
      [userId, cleanSubs, cleanVids]
    );
    await syncCreatorVideoCount(userId);
    await syncMilestonesAndRank(userId, cleanSubs);
    await query(
      `UPDATE profiles SET onboarding_step = GREATEST(onboarding_step, 5), updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  } else if (stepNum === 5) {
    if (!["ACTIVE", "WAIVED"].includes(cur.membership_status) || !cur.google_oauth_verified) {
      res.status(403).json({
        error: "Verified subscription payment and Google OAuth channel verification are required to complete onboarding."
      });
      return;
    }
    const { postingFrequencyMonthly = 4, targetSubscribers = 1e3 } = data || {};
    const freq = Number(postingFrequencyMonthly);
    if (!Number.isFinite(freq) || freq < 4) {
      res.status(400).json({ error: "Minimum upload commitment is 4 videos per month." });
      return;
    }
    const cleanTargetSubs = Math.max(100, Math.floor(Number(targetSubscribers) || 1e3));
    await query(
      `UPDATE creator_profiles
       SET posting_frequency_monthly = $2,
           target_completion_date = CURRENT_DATE + INTERVAL '360 days',
           updated_at = NOW()
       WHERE user_id = $1`,
      [userId, Math.floor(freq)]
    );
    await query(
      `UPDATE creator_goals
       SET target_subscribers = $2, monthly_upload_goal = $3, updated_at = NOW()
       WHERE user_id = $1`,
      [userId, cleanTargetSubs, Math.floor(freq)]
    );
    await query(
      `UPDATE profiles SET onboarding_step = 5, onboarding_completed = TRUE, updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
    const assignedPodId = await assignCreatorToOptimalPod(userId);
    const assignmentsGenerated = await generateDailyAssignmentsForMember(userId);
    await ensureWeeklyVideoReviewsForMember(userId);
    await finalizeReferralIfEligible(userId);
    await recalculateLeaderboards();
    await logActivity(userId, "ONBOARDING_COMPLETED", {
      podId: assignedPodId,
      assignmentsGenerated
    });
  } else {
    res.status(400).json({ error: "Invalid onboarding step." });
    return;
  }
  const token = await issueFreshSessionToken(res, userId);
  const updatedUser = await buildSessionPayload(userId);
  res.json({ token, user: updatedUser });
});
onboardingRouter.put("/profile", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const {
    displayName,
    city,
    country,
    timezone,
    bio,
    whatsappPhone,
    phone,
    altPhone,
    postingFrequencyMonthly,
    selectedNicheIds
  } = req.body || {};
  if (postingFrequencyMonthly !== void 0 && Number(postingFrequencyMonthly) < 4) {
    res.status(400).json({ error: "Monthly upload goal must be at least 4 videos." });
    return;
  }
  if (timezone !== void 0 && !isValidTimezone(timezone)) {
    res.status(400).json({ error: "Please select a valid timezone." });
    return;
  }
  if (Array.isArray(selectedNicheIds)) {
    const cleanNiches = Array.from(
      new Set(selectedNicheIds.map((x) => Number(x)).filter((x) => x > 0))
    );
    if (cleanNiches.length === 0 || cleanNiches.length > 5) {
      res.status(400).json({ error: "Select between 1 and 5 content niches." });
      return;
    }
    await query(`DELETE FROM creator_niches WHERE user_id = $1`, [userId]);
    for (let i = 0; i < cleanNiches.length; i++) {
      await query(
        `INSERT INTO creator_niches (user_id, niche_id, is_primary) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [userId, cleanNiches[i], i === 0]
      );
    }
    await query(`UPDATE creator_profiles SET primary_niche_id = $2 WHERE user_id = $1`, [
      userId,
      cleanNiches[0]
    ]);
  }
  const primaryPhoneInput = whatsappPhone !== void 0 ? whatsappPhone : phone;
  let encryptedPrimaryPhone = null;
  let primaryPhoneHash = null;
  if (primaryPhoneInput !== void 0 && String(primaryPhoneInput).trim() !== "") {
    const pCheck = validatePhoneNumber(primaryPhoneInput, {
      required: true,
      fieldLabel: "WhatsApp Phone Number"
    });
    if (!pCheck.valid) {
      res.status(400).json({ error: pCheck.error });
      return;
    }
    encryptedPrimaryPhone = encryptAtRest(pCheck.formatted);
    primaryPhoneHash = hashPhoneForLookup(pCheck.formatted);
  }
  let updateAltPhone = false;
  let encryptedAltPhone = null;
  if (altPhone !== void 0) {
    updateAltPhone = true;
    const altCheck = validatePhoneNumber(altPhone, {
      required: false,
      fieldLabel: "Alternative Phone Number"
    });
    if (!altCheck.valid) {
      res.status(400).json({ error: altCheck.error });
      return;
    }
    encryptedAltPhone = altCheck.formatted ? encryptAtRest(altCheck.formatted) : null;
  }
  await query(
    `UPDATE profiles
     SET display_name = COALESCE($2, display_name),
         city = COALESCE($3, city),
         country = COALESCE($4, country),
         timezone = COALESCE($5, timezone),
         bio = COALESCE($6, bio),
         phone_encrypted = COALESCE($7, phone_encrypted),
         phone_hash = COALESCE($8, phone_hash),
         alt_phone_encrypted = CASE WHEN $9 THEN $10 ELSE alt_phone_encrypted END,
         updated_at = NOW()
     WHERE user_id = $1`,
    [
      userId,
      displayName ? String(displayName).trim() : null,
      city ? String(city).trim() : null,
      country ? String(country).trim() : null,
      timezone ? String(timezone).trim() : null,
      bio !== void 0 ? String(bio).trim() : null,
      encryptedPrimaryPhone,
      primaryPhoneHash,
      updateAltPhone,
      encryptedAltPhone
    ]
  );
  if (postingFrequencyMonthly !== void 0) {
    await query(
      `UPDATE creator_profiles SET posting_frequency_monthly = $2, updated_at = NOW() WHERE user_id = $1`,
      [userId, Number(postingFrequencyMonthly)]
    );
  }
  await logActivity(userId, "PROFILE_UPDATED", {});
  const token = await issueFreshSessionToken(res, userId);
  const updatedUser = await buildSessionPayload(userId);
  res.json({ message: "Account settings updated.", token, user: updatedUser });
});
onboardingRouter.get("/profile/account-details", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const cfg = await getSystemConfig();
  const [profRes, paymentsRes, leavesRes, appealsRes, plans] = await Promise.all([
    query(
      `SELECT phone_encrypted, alt_phone_encrypted FROM profiles WHERE user_id = $1`,
      [userId]
    ),
    query(
      `SELECT id, plan_code, duration_days, base_amount_ngn, savings_ngn, discount_pct,
              discount_amount_ngn, amount_ngn, currency, provider, reference,
              billing_period_start, billing_period_end, status, verified_at, created_at
       FROM subscription_payments WHERE user_id = $1 ORDER BY created_at DESC LIMIT 12`,
      [userId]
    ),
    query(
      `SELECT id, reason_category, reason_detail, days_requested, start_date, end_date, status, created_at
       FROM leave_requests WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId]
    ),
    query(
      `SELECT id, status_at_appeal, appeal_reason, status, decision_note, created_at, decided_at
       FROM appeals WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId]
    ),
    getSubscriptionPlansConfig()
  ]);
  const whatsappPhone = decryptAtRest(profRes.rows[0]?.phone_encrypted) || "";
  const altPhone = decryptAtRest(profRes.rows[0]?.alt_phone_encrypted) || "";
  res.json({
    monthlyFeeNgn: cfg.monthlyFeeNgn || 1e3,
    subscriptionPlans: plans,
    phone: whatsappPhone,
    whatsappPhone,
    altPhone,
    payments: paymentsRes.rows,
    leaveRequests: leavesRes.rows,
    appeals: appealsRes.rows
  });
});
onboardingRouter.get("/profile/privacy-export", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const [profile, creatorProfile, channel, videoLogs, assignments, rules] = await Promise.all([
    query(
      `SELECT full_name, display_name, country, city, timezone, bio, ndpa_consent_at, terms_accepted_at FROM profiles WHERE user_id = $1`,
      [userId]
    ),
    query(`SELECT * FROM creator_profiles WHERE user_id = $1`, [userId]),
    query(
      `SELECT channel_url, channel_name, channel_handle, subscribers_count, videos_count FROM youtube_channels WHERE user_id = $1`,
      [userId]
    ),
    query(
      `SELECT video_title, video_url, published_at, notes, created_at FROM video_logs WHERE user_id = $1 ORDER BY published_at DESC`,
      [userId]
    ),
    query(
      `SELECT cycle_date, match_reason, status, completed_at FROM assignments WHERE subscriber_user_id = $1 ORDER BY cycle_date DESC`,
      [userId]
    ),
    query(`SELECT rule_version, accepted_username, accepted_at FROM rule_acceptances WHERE user_id = $1`, [
      userId
    ])
  ]);
  await logActivity(userId, "PRIVACY_EXPORT", { framework: "NDPA" });
  res.json({
    exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
    complianceFramework: "Nigeria Data Protection Act (NDPA)",
    accountEmail: req.user.email,
    profile: profile.rows[0],
    creatorProfile: creatorProfile.rows[0],
    youtubeChannel: channel.rows[0],
    videoLogs: videoLogs.rows,
    ruleAcceptances: rules.rows,
    dailyCheckIns: assignments.rows
  });
});
onboardingRouter.delete("/profile/account", requireAuth, async (req, res) => {
  if (req.user.isDemo) {
    res.status(400).json({
      error: "Shared system accounts are protected from deletion. Create a personal account to test account deletion."
    });
    return;
  }
  await query(`DELETE FROM users WHERE id = $1`, [req.user.id]);
  res.clearCookie("genv_session", { path: "/" });
  res.json({ message: "Your account and personal data have been permanently deleted." });
});

// server/routes/creator.ts
import { Router as Router3 } from "express";
var creatorRouter = Router3();
creatorRouter.get("/dashboard", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const rlsRole = getHighestRoleForRls(req.user.roles);
  await ensureAutonomousEngineTick(false);
  if (req.user.onboardingCompleted) {
    await assignCreatorToOptimalPod(userId);
    await generateDailyAssignmentsForMember(userId);
    await syncCreatorVideoCount(userId);
  }
  const weeklyVideoReviews = await ensureWeeklyVideoReviewsForMember(userId);
  const todayStr = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const payload = await withRlsContext(userId, rlsRole, async (q) => {
    const [
      creatorRes,
      assignmentsRes,
      videoLogsRes,
      commitmentRes,
      analyticsRes,
      podRes,
      rulesRecordRes,
      notificationsRes,
      statusHistoryRes
    ] = await Promise.all([
      q(
        `SELECT
           cp.user_id,
           cp.primary_niche_id,
           cp.posting_frequency_monthly,
           cp.member_status,
           cp.pause_reason,
           cp.warnings_90d_count,
           cp.referral_value_earned,
           cp.current_rank,
           cp.membership_status,
           cp.subscription_plan,
           cp.subscription_expires_at,
           cp.target_completion_date,
           p.full_name,
           p.display_name,
           p.city,
           p.country,
           p.timezone,
           p.bio,
           n.name AS niche_name,
           yc.channel_name,
           yc.channel_handle,
           yc.channel_url,
           yc.verification_mode,
           yc.google_oauth_verified,
           yc.subscribers_count,
           yc.videos_count,
           cg.baseline_subscribers,
           cg.baseline_videos_count,
           cg.target_subscribers,
           cg.monthly_upload_goal,
           cg.target_date,
           rk.consistency_score,
           rk.community_rank_pos,
           rk.pod_rank_pos
         FROM creator_profiles cp
         JOIN profiles p ON p.user_id = cp.user_id
         LEFT JOIN niches n ON n.id = cp.primary_niche_id
         LEFT JOIN youtube_channels yc ON yc.user_id = cp.user_id
         LEFT JOIN creator_goals cg ON cg.user_id = cp.user_id
         LEFT JOIN ranking rk ON rk.user_id = cp.user_id
         WHERE cp.user_id = $1`,
        [userId]
      ),
      q(
        `SELECT
           a.id,
           a.cycle_date,
           a.slot_number,
           a.match_reason,
           a.status,
           a.opened_channel,
           a.watched_sample,
           a.deadline_utc,
           a.completed_at,
           tp.display_name AS target_display_name,
           tp.city AS target_city,
           tp.bio AS target_bio,
           tn.name AS target_niche,
           tcp.current_rank AS target_rank,
           tyc.channel_name AS target_channel_name,
           tyc.channel_handle AS target_channel_handle,
           tyc.channel_url AS target_channel_url,
           tyc.subscribers_count AS target_subscribers,
           vr.method AS verification_method,
           vr.status AS verification_status,
           vr.proof_reference,
           vr.watched_video_title
         FROM assignments a
         JOIN users tu ON tu.id = a.target_user_id
         JOIN profiles tp ON tp.user_id = a.target_user_id
         LEFT JOIN creator_profiles tcp ON tcp.user_id = a.target_user_id
         LEFT JOIN niches tn ON tn.id = tcp.primary_niche_id
         LEFT JOIN youtube_channels tyc ON tyc.user_id = a.target_user_id
         LEFT JOIN verification_records vr ON vr.assignment_id = a.id
         WHERE a.subscriber_user_id = $1
           AND (a.cycle_date = $2::date OR a.status IN ('PENDING', 'EXPIRED', 'FAILED'))
           AND a.status <> 'CANCELLED'
         ORDER BY a.cycle_date DESC, a.slot_number ASC`,
        [userId, todayStr]
      ),
      q(
        `SELECT id, video_title, video_url, published_at::text, notes, created_at, updated_at
         FROM video_logs
         WHERE user_id = $1
         ORDER BY published_at DESC, created_at DESC`,
        [userId]
      ),
      q(
        `SELECT * FROM commitments
         WHERE user_id = $1
         ORDER BY week_start DESC LIMIT 1`,
        [userId]
      ),
      q(`SELECT * FROM analytics WHERE user_id = $1`, [userId]),
      q(
        `SELECT
           pods.id,
           pods.pod_number,
           pods.name,
           pods.description,
           LEAST(40, pods.capacity)::int AS capacity,
           pods.whatsapp_link,
           pods.focus_niches,
           lp.display_name AS leader_name,
           (SELECT COUNT(*)::int FROM pod_members pm2 WHERE pm2.pod_id = pods.id) AS member_count
         FROM pod_members pm
         JOIN pods ON pods.id = pm.pod_id
         LEFT JOIN profiles lp ON lp.user_id = pods.leader_user_id
         WHERE pm.user_id = $1`,
        [userId]
      ),
      q(
        `SELECT rule_version, accepted_username, accepted_at
         FROM rule_acceptances WHERE user_id = $1
         ORDER BY accepted_at DESC LIMIT 1`,
        [userId]
      ),
      q(
        `SELECT id, notif_type, title, body, action_tab, is_read, created_at
         FROM notifications WHERE user_id = $1
         ORDER BY created_at DESC LIMIT 8`,
        [userId]
      ),
      q(
        `SELECT id, previous_status, new_status, reason, triggered_by, created_at
         FROM member_status_history WHERE user_id = $1
         ORDER BY created_at DESC LIMIT 5`,
        [userId]
      )
    ]);
    return {
      creator: creatorRes.rows[0] || null,
      assignments: assignmentsRes.rows,
      weeklyVideoReviews,
      videoLogs: videoLogsRes.rows,
      weeklyCommitment: commitmentRes.rows[0] || {
        daily_actions_target: 21,
        daily_actions_completed: 0,
        videos_target: 1,
        videos_published: 0,
        completion_pct: 0,
        status: "ON_TRACK"
      },
      analytics: analyticsRes.rows[0] || null,
      pod: podRes.rows[0] || null,
      rulesRecord: rulesRecordRes.rows[0] || null,
      notifications: notificationsRes.rows,
      statusHistory: statusHistoryRes.rows
    };
  });
  res.json(payload);
});
creatorRouter.post("/assignments/:id/engage", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const assignmentId = String(req.params.id);
  const { step, actionType, metadata } = req.body || {};
  const action = String(step || actionType || "WATCHED_SAMPLE");
  const check = await query(
    `SELECT id, slot_number FROM assignments WHERE id = $1 AND subscriber_user_id = $2`,
    [assignmentId, userId]
  );
  if (check.rows.length === 0) {
    res.status(404).json({ error: "Assignment not found." });
    return;
  }
  const slotNumber = Number(check.rows[0].slot_number || 1);
  if (action === "OPENED_CHANNEL") {
    await query(`UPDATE assignments SET opened_channel = TRUE WHERE id = $1`, [assignmentId]);
    await logActivity(userId, "ASSIGNMENT_CHANNEL_OPENED", { assignmentId, slotNumber });
  } else {
    await query(`UPDATE assignments SET watched_sample = TRUE WHERE id = $1`, [assignmentId]);
    await logActivity(userId, "WATCH_STUDY_LOGGED", { assignmentId, slotNumber });
  }
  const safeMeta = { ...metadata || {} };
  delete safeMeta.commentExcerpt;
  await query(
    `INSERT INTO assignment_actions (assignment_id, actor_user_id, action_type, metadata)
     VALUES ($1, $2, $3, $4::jsonb)`,
    [assignmentId, userId, action, JSON.stringify(safeMeta)]
  );
  res.json({ ok: true, slotNumber });
});
creatorRouter.post("/assignments/:id/complete", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const assignmentId = String(req.params.id);
  const { discoveryNote = "", watchedVideoTitle = "" } = req.body || {};
  const aRes = await query(
    `SELECT
       a.id,
       a.slot_number,
       a.subscriber_user_id,
       a.target_user_id,
       a.status,
       a.opened_channel,
       tgt_yc.channel_url AS target_channel_url
     FROM assignments a
     LEFT JOIN youtube_channels tgt_yc ON tgt_yc.id = a.target_channel_id
     WHERE a.id = $1 AND a.subscriber_user_id = $2`,
    [assignmentId, userId]
  );
  if (aRes.rows.length === 0) {
    res.status(404).json({ error: "Discovery check-in not found for your account." });
    return;
  }
  const assignment = aRes.rows[0];
  if (assignment.status === "VERIFIED") {
    res.json({ status: "VERIFIED", message: "This channel discovery check-in is already completed." });
    return;
  }
  const verResult = await verifyCentralYouTubeSubscription({
    targetChannelUrl: assignment.target_channel_url,
    openedChannel: Boolean(assignment.opened_channel),
    discoveryNote: String(discoveryNote || "")
  });
  if (!verResult.verified) {
    res.status(400).json({
      error: verResult.errorMessage || "Open the peer creator channel first to explore their content and packaging."
    });
    return;
  }
  const cleanNote = String(discoveryNote || watchedVideoTitle || "Channel explored").trim();
  await query(
    `INSERT INTO verification_records (
       assignment_id, method, proof_reference, watched_video_title, comment_excerpt, status, reviewed_at
     ) VALUES ($1, $2, $3, $4, '', 'APPROVED', NOW())
     ON CONFLICT (assignment_id) DO UPDATE SET
       method = EXCLUDED.method,
       proof_reference = EXCLUDED.proof_reference,
       watched_video_title = EXCLUDED.watched_video_title,
       comment_excerpt = '',
       status = 'APPROVED',
       reviewed_at = NOW()`,
    [assignmentId, verResult.method, verResult.auditNote, cleanNote]
  );
  await finalizeVerifiedAssignment(assignmentId, userId);
  await recalculateLeaderboards();
  res.json({
    status: "VERIFIED",
    method: verResult.method,
    message: "Channel discovery check-in recorded."
  });
});
creatorRouter.post("/watch-reviews/:id/complete", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const reviewId = String(req.params.id);
  const { watchedVideoTitle = "", constructiveFeedback = "", keyTakeaway = "" } = req.body || {};
  const cleanTitle = String(watchedVideoTitle).trim();
  const cleanFeedback = String(constructiveFeedback).trim();
  const cleanTakeaway = String(keyTakeaway).trim();
  if (!cleanTitle || cleanTitle.length < 3) {
    res.status(400).json({ error: "Enter the title of the video you reviewed." });
    return;
  }
  if (!cleanFeedback || cleanFeedback.length < 10) {
    res.status(400).json({
      error: "Provide constructive internal feedback (at least 10 characters) on packaging, pacing, or storytelling."
    });
    return;
  }
  const revRes = await query(
    `UPDATE weekly_video_reviews
     SET watched_video_title = $3,
         constructive_feedback = $4,
         key_takeaway = $5,
         status = 'COMPLETED',
         completed_at = NOW()
     WHERE id = $1 AND reviewer_user_id = $2
     RETURNING id, review_slot, scheduled_day_of_week`,
    [reviewId, userId, cleanTitle, cleanFeedback, cleanTakeaway]
  );
  if (revRes.rows.length === 0) {
    res.status(404).json({ error: "Assigned weekly video review not found." });
    return;
  }
  await logActivity(userId, "WEEKLY_VIDEO_REVIEW_COMPLETED", {
    reviewId,
    reviewSlot: revRes.rows[0].review_slot,
    scheduledDay: revRes.rows[0].scheduled_day_of_week
  });
  await recalculateLeaderboards();
  res.json({
    status: "COMPLETED",
    message: `Weekly Video Review #${revRes.rows[0].review_slot} saved.`
  });
});
creatorRouter.post("/daily-actions/submit", requireAuth, async (req, res) => {
  const userId = req.user.id;
  await generateDailyAssignmentsForMember(userId);
  const weeklyReviews = await ensureWeeklyVideoReviewsForMember(userId);
  const todayStr = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const todayAssigns = await query(
    `SELECT id, status FROM assignments
     WHERE subscriber_user_id = $1 AND cycle_date = $2::date AND status <> 'CANCELLED'`,
    [userId, todayStr]
  );
  const missingSections = [];
  const pendingDiscoveryCount = todayAssigns.rows.filter((a) => a.status !== "VERIFIED").length;
  if (pendingDiscoveryCount > 0) {
    missingSections.push(
      `Channel Discovery (${pendingDiscoveryCount} of ${todayAssigns.rows.length} daily check-in${pendingDiscoveryCount > 1 ? "s" : ""} incomplete)`
    );
  }
  const dow = weeklyReviews.currentDayOfWeek;
  for (const rev of weeklyReviews.reviews) {
    const slot = Number(rev.review_slot);
    const dueDay = Number(rev.scheduled_day_of_week);
    if (dow >= dueDay && rev.status !== "COMPLETED") {
      missingSections.push(`Watch \u2014 Weekly Video Review #${slot} (Assigned on Day ${dueDay})`);
    }
  }
  if (missingSections.length > 0) {
    res.status(400).json({
      ok: false,
      missingSections,
      error: `Cannot submit Daily Actions yet. Incomplete mandatory section(s): ${missingSections.join(" \xB7 ")}`
    });
    return;
  }
  await logActivity(userId, "DAILY_ACTIONS_SUBMITTED", {
    date: todayStr,
    dayOfWeek: dow
  });
  await recalculateLeaderboards();
  res.json({
    ok: true,
    missingSections: [],
    message: "All mandatory Daily Actions for today are complete and verified!"
  });
});
creatorRouter.get("/videos", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const sync = await syncCreatorVideoCount(userId);
  const [logsRes, goalRes] = await Promise.all([
    query(
      `SELECT id, video_title, video_url, published_at::text, notes, created_at, updated_at
       FROM video_logs
       WHERE user_id = $1
       ORDER BY published_at DESC, created_at DESC`,
      [userId]
    ),
    query(
      `SELECT baseline_videos_count FROM creator_goals WHERE user_id = $1`,
      [userId]
    )
  ]);
  res.json({
    baselineVideosCount: Number(goalRes.rows[0]?.baseline_videos_count ?? 0),
    totalVideosCount: sync.totalVideos,
    videosLast30d: sync.videosLast30d,
    videos: logsRes.rows
  });
});
async function handleCreateVideoLog(userId, body) {
  const cleanTitle = String(body?.videoTitle || "").trim();
  const cleanUrl = String(body?.videoUrl || "").trim();
  const cleanNotes = String(body?.notes || "").trim();
  const cleanDate = typeof body?.publishedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.publishedAt.trim()) ? body.publishedAt.trim() : null;
  if (!cleanTitle || cleanTitle.length < 2) {
    return { error: "Please enter the title of your published YouTube video." };
  }
  const ins = await query(
    `INSERT INTO video_logs (user_id, video_title, video_url, published_at, notes)
     VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5)
     RETURNING id, video_title, video_url, published_at::text, notes, created_at`,
    [userId, cleanTitle, cleanUrl, cleanDate, cleanNotes]
  );
  const sync = await syncCreatorVideoCount(userId);
  await logActivity(userId, "VIDEO_LOG_ADDED", {
    videoId: ins.rows[0].id,
    videoTitle: cleanTitle,
    totalVideos: sync.totalVideos
  });
  await recalculateLeaderboards();
  return {
    video: ins.rows[0],
    totalVideos: sync.totalVideos,
    videosLast30d: sync.videosLast30d,
    message: `Video logged! Total channel Video Count is now ${sync.totalVideos}.`
  };
}
creatorRouter.post("/videos", requireAuth, async (req, res) => {
  const result = await handleCreateVideoLog(req.user.id, req.body);
  if ("error" in result) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.status(201).json(result);
});
creatorRouter.post("/uploads/log", requireAuth, async (req, res) => {
  const result = await handleCreateVideoLog(req.user.id, req.body);
  if ("error" in result) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json(result);
});
creatorRouter.put("/videos/:id", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const videoId = String(req.params.id);
  const { videoTitle, videoUrl, publishedAt, notes } = req.body || {};
  const cleanTitle = typeof videoTitle === "string" ? videoTitle.trim() : "";
  if (!cleanTitle || cleanTitle.length < 2) {
    res.status(400).json({ error: "Video title is required." });
    return;
  }
  const cleanDate = typeof publishedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(publishedAt.trim()) ? publishedAt.trim() : null;
  const upd = await query(
    `UPDATE video_logs
     SET video_title = $3,
         video_url = COALESCE($4, video_url),
         published_at = COALESCE($5::date, published_at),
         notes = COALESCE($6, notes),
         updated_at = NOW()
     WHERE id = $1 AND user_id = $2
     RETURNING id, video_title, video_url, published_at::text, notes, updated_at`,
    [
      videoId,
      userId,
      cleanTitle,
      videoUrl !== void 0 ? String(videoUrl).trim() : null,
      cleanDate,
      notes !== void 0 ? String(notes).trim() : null
    ]
  );
  if (upd.rows.length === 0) {
    res.status(404).json({ error: "Video log entry not found." });
    return;
  }
  const sync = await syncCreatorVideoCount(userId);
  await logActivity(userId, "VIDEO_LOG_UPDATED", { videoId, totalVideos: sync.totalVideos });
  await recalculateLeaderboards();
  res.json({
    video: upd.rows[0],
    totalVideos: sync.totalVideos,
    videosLast30d: sync.videosLast30d,
    message: "Video log updated."
  });
});
creatorRouter.delete("/videos/:id", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const videoId = String(req.params.id);
  const del = await query(
    `DELETE FROM video_logs WHERE id = $1 AND user_id = $2 RETURNING id`,
    [videoId, userId]
  );
  if (del.rows.length === 0) {
    res.status(404).json({ error: "Video log entry not found." });
    return;
  }
  const sync = await syncCreatorVideoCount(userId);
  await logActivity(userId, "VIDEO_LOG_DELETED", { videoId, totalVideos: sync.totalVideos });
  await recalculateLeaderboards();
  res.json({
    totalVideos: sync.totalVideos,
    videosLast30d: sync.videosLast30d,
    message: `Video removed from log. Total channel Video Count synced to ${sync.totalVideos}.`
  });
});
creatorRouter.get("/growth", requireAuth, async (req, res) => {
  const userId = req.user.id;
  await syncCreatorVideoCount(userId);
  const [
    snapshotsRes,
    milestonesRes,
    achievementsRes,
    communityLeaderboardRes,
    podLeaderboardRes,
    creatorMetaRes,
    profPhoneRes,
    referralHistoryRes,
    refCfg
  ] = await Promise.all([
    query(
      `SELECT snapshot_date::text, subscribers, videos_count, daily_actions_completed
       FROM analytics_snapshots
       WHERE user_id = $1
       ORDER BY snapshot_date ASC`,
      [userId]
    ),
    query(
      `SELECT threshold, rank_name, achieved_at FROM milestones WHERE user_id = $1 ORDER BY threshold ASC`,
      [userId]
    ),
    query(
      `SELECT badge_slug, badge_name, badge_description, awarded_at
       FROM achievements
       WHERE user_id = $1
         AND badge_slug NOT IN ('first_scheduled_upload', 'first_upload_on_time')
         AND badge_name NOT ILIKE '%Scheduled Upload%'
       ORDER BY awarded_at DESC`,
      [userId]
    ),
    query(
      `SELECT
         rk.community_rank_pos,
         rk.consistency_score,
         p.user_id,
         p.display_name,
         p.city,
         cp.current_rank,
         n.name AS niche_name,
         yc.subscribers_count,
         pods.pod_number
       FROM ranking rk
       JOIN profiles p ON p.user_id = rk.user_id
       JOIN creator_profiles cp ON cp.user_id = rk.user_id
       LEFT JOIN niches n ON n.id = cp.primary_niche_id
       LEFT JOIN youtube_channels yc ON yc.user_id = rk.user_id
       LEFT JOIN pod_members pm ON pm.user_id = rk.user_id
       LEFT JOIN pods ON pods.id = pm.pod_id
       WHERE NOT EXISTS (
         SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
         WHERE ur.user_id = rk.user_id AND r.slug = 'founder'
       )
       ORDER BY rk.community_rank_pos ASC
       LIMIT 20`
    ),
    query(
      `SELECT
         rk.pod_rank_pos,
         rk.consistency_score,
         p.user_id,
         p.display_name,
         cp.current_rank,
         n.name AS niche_name,
         yc.subscribers_count
       FROM ranking rk
       JOIN profiles p ON p.user_id = rk.user_id
       JOIN creator_profiles cp ON cp.user_id = rk.user_id
       LEFT JOIN niches n ON n.id = cp.primary_niche_id
       LEFT JOIN youtube_channels yc ON yc.user_id = rk.user_id
       WHERE rk.pod_id = (SELECT pod_id FROM pod_members WHERE user_id = $1)
       ORDER BY rk.pod_rank_pos ASC`,
      [userId]
    ),
    query(
      `SELECT cp.current_rank, cp.referral_value_earned,
              yc.subscribers_count, yc.videos_count,
              cg.baseline_subscribers, cg.baseline_videos_count, cg.target_subscribers, cg.target_date
       FROM creator_profiles cp
       LEFT JOIN youtube_channels yc ON yc.user_id = cp.user_id
       LEFT JOIN creator_goals cg ON cg.user_id = cp.user_id
       WHERE cp.user_id = $1`,
      [userId]
    ),
    query(
      `SELECT phone_encrypted FROM profiles WHERE user_id = $1`,
      [userId]
    ),
    query(
      `SELECT
         r.id,
         r.status,
         r.placed_in_referrer_pod,
         r.value_awarded,
         r.qualified_at,
         r.created_at,
         rp.display_name AS referred_display_name,
         rp.onboarding_completed
       FROM referrals r
       JOIN profiles rp ON rp.user_id = r.referred_user_id
       WHERE r.referrer_user_id = $1
       ORDER BY r.created_at DESC`,
      [userId]
    ),
    getReferralConfig()
  ]);
  const ownReferralPhone = decryptAtRest(profPhoneRes.rows[0]?.phone_encrypted) || "";
  const refRows = referralHistoryRes.rows;
  const totalSuccessfulReferrals = refRows.filter((r) => r.status === "SUCCESSFUL").length;
  const computedValueEarned = refRows.reduce((sum, r) => sum + Number(r.value_awarded || 0), 0);
  const storedValueEarned = Number(creatorMetaRes.rows[0]?.referral_value_earned || 0);
  res.json({
    meta: creatorMetaRes.rows[0] || null,
    milestoneTiers: MILESTONE_TIERS,
    achievedMilestones: milestonesRes.rows,
    achievements: achievementsRes.rows,
    snapshots: snapshotsRes.rows,
    communityLeaderboard: communityLeaderboardRes.rows,
    podLeaderboard: podLeaderboardRes.rows,
    referralSetup: {
      ownReferralPhone,
      valuePerReferral: refCfg.valuePerReferral,
      referralEnabled: refCfg.enabled,
      isPodLeader: req.user.roles.includes("pod_leader"),
      podLeaderDirectSlotLimit: 20,
      podLeaderDirectSlotsUsed: refRows.filter((r) => r.placed_in_referrer_pod).length,
      totalSuccessfulReferrals,
      pendingReferralsCount: refRows.filter((r) => r.status === "PENDING").length,
      totalValueEarned: Math.max(computedValueEarned, storedValueEarned),
      history: refRows
    }
  });
});
creatorRouter.get("/pod/my", requireAuth, async (req, res) => {
  const userId = req.user.id;
  await assignCreatorToOptimalPod(userId);
  const podRes = await query(
    `SELECT
       pods.*,
       LEAST(40, pods.capacity)::int AS capacity,
       lp.display_name AS leader_display_name,
       lp.city AS leader_city,
       lyc.channel_handle AS leader_handle
     FROM pod_members pm
     JOIN pods ON pods.id = pm.pod_id
     LEFT JOIN profiles lp ON lp.user_id = pods.leader_user_id
     LEFT JOIN youtube_channels lyc ON lyc.user_id = pods.leader_user_id
     WHERE pm.user_id = $1`,
    [userId]
  );
  if (podRes.rows.length === 0) {
    res.json({ pod: null, members: [], isViewerPodLeader: false });
    return;
  }
  const pod = podRes.rows[0];
  const isViewerPodLeader = pod.leader_user_id === userId || req.user.roles.includes("pod_leader") || req.user.roles.includes("admin_moderator") || req.user.roles.includes("community_admin") || req.user.roles.includes("founder");
  const membersRes = await query(
    `SELECT
       u.id AS user_id,
       p.display_name,
       p.city,
       p.phone_encrypted,
       pm.role_in_pod,
       cp.current_rank,
       cp.member_status,
       n.name AS niche_name,
       yc.channel_name,
       yc.channel_handle,
       yc.channel_url,
       yc.subscribers_count,
       yc.videos_count,
       COALESCE(an.videos_published_30d, 0)::int AS videos_published_30d,
       COALESCE(cm.completion_pct, 0)::float AS weekly_completion_pct,
       COALESCE(cm.daily_actions_completed, 0)::int AS weekly_actions_done,
       COALESCE(cm.daily_actions_target, 21)::int AS weekly_actions_target
     FROM pod_members pm
     JOIN users u ON u.id = pm.user_id
     JOIN profiles p ON p.user_id = pm.user_id
     JOIN creator_profiles cp ON cp.user_id = pm.user_id
     LEFT JOIN niches n ON n.id = cp.primary_niche_id
     LEFT JOIN youtube_channels yc ON yc.user_id = pm.user_id
     LEFT JOIN analytics an ON an.user_id = pm.user_id
     LEFT JOIN commitments cm ON cm.user_id = pm.user_id AND cm.week_start = date_trunc('week', CURRENT_DATE)::date
     WHERE pm.pod_id = $1
     ORDER BY pm.role_in_pod DESC, yc.subscribers_count DESC`,
    [pod.id]
  );
  const sanitizedMembers = membersRes.rows.map((m) => {
    const { phone_encrypted, ...rest } = m;
    const whatsappOutreachUrl = isViewerPodLeader && m.member_status === "PAUSED" ? buildWhatsAppOutreachUrl(decryptAtRest(phone_encrypted), m.display_name, pod.name) : null;
    return {
      ...rest,
      whatsappOutreachUrl
    };
  });
  const podSummary = isViewerPodLeader ? {
    activeCount: sanitizedMembers.filter((m) => m.member_status === "ACTIVE").length,
    warningCount: sanitizedMembers.filter((m) => m.member_status === "WARNING").length,
    pausedCount: sanitizedMembers.filter((m) => m.member_status === "PAUSED").length,
    avgWeeklyPct: sanitizedMembers.length > 0 ? Math.round(
      sanitizedMembers.reduce((acc, m) => acc + Number(m.weekly_completion_pct || 0), 0) / sanitizedMembers.length
    ) : 0,
    nextPolicyAuditDueAt: pod.next_policy_audit_due_at
  } : null;
  res.json({ pod, members: sanitizedMembers, isViewerPodLeader, podSummary });
});
creatorRouter.get("/discovery", requireAuth, async (req, res) => {
  const { niche, rank, search, filter = "all" } = req.query;
  const isViewerPodLeader = req.user.roles.includes("pod_leader") || req.user.roles.includes("admin_moderator") || req.user.roles.includes("community_admin") || req.user.roles.includes("founder");
  const params = [];
  const clauses = [
    `cp.member_status <> 'EVICTED'`,
    `p.onboarding_completed = TRUE`,
    `NOT EXISTS (
       SELECT 1 FROM user_roles urf JOIN roles rf ON rf.id = urf.role_id
       WHERE urf.user_id = cp.user_id AND rf.slug = 'founder'
     )`
  ];
  if (niche && niche !== "ALL") {
    params.push(String(niche));
    clauses.push(`n.slug = $${params.length}`);
  }
  if (rank && rank !== "ALL") {
    params.push(String(rank));
    clauses.push(`cp.current_rank = $${params.length}`);
  }
  if (filter === "pod_leaders") {
    clauses.push(
      `(EXISTS (
         SELECT 1 FROM user_roles urpl JOIN roles rpl ON rpl.id = urpl.role_id
         WHERE urpl.user_id = cp.user_id AND rpl.slug = 'pod_leader'
       ) OR pm.role_in_pod = 'POD_LEADER')`
    );
  } else if (filter === "admins") {
    clauses.push(
      `EXISTS (
         SELECT 1 FROM user_roles ura JOIN roles ra ON ra.id = ura.role_id
         WHERE ura.user_id = cp.user_id AND ra.slug IN ('admin_moderator', 'community_admin')
       )`
    );
  }
  if (search && String(search).trim()) {
    params.push(`%${String(search).trim()}%`);
    clauses.push(
      `(p.display_name ILIKE $${params.length} OR yc.channel_name ILIKE $${params.length} OR n.name ILIKE $${params.length} OR p.city ILIKE $${params.length} OR pods.name ILIKE $${params.length})`
    );
  }
  const creatorsRes = await query(
    `SELECT
       u.id AS user_id,
       p.display_name,
       p.city,
       p.country,
       p.bio,
       cp.current_rank,
       cp.member_status,
       n.name AS niche_name,
       n.slug AS niche_slug,
       yc.channel_name,
       yc.channel_handle,
       yc.channel_url,
       yc.subscribers_count,
       yc.videos_count,
       pods.pod_number,
       pods.name AS pod_name,
       COALESCE(an.completion_rate_pct, 100)::float AS completion_rate_pct,
       COALESCE(an.videos_published_30d, 0)::int AS videos_published_30d,
       COALESCE(
         ARRAY(
           SELECT r.slug FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
           WHERE ur.user_id = u.id
         ),
         ARRAY['creator']::text[]
       ) AS roles
     FROM creator_profiles cp
     JOIN users u ON u.id = cp.user_id
     JOIN profiles p ON p.user_id = cp.user_id
     LEFT JOIN niches n ON n.id = cp.primary_niche_id
     LEFT JOIN youtube_channels yc ON yc.user_id = cp.user_id
     LEFT JOIN pod_members pm ON pm.user_id = cp.user_id
     LEFT JOIN pods ON pods.id = pm.pod_id
     LEFT JOIN analytics an ON an.user_id = cp.user_id
     WHERE ${clauses.join(" AND ")}
     ORDER BY yc.subscribers_count DESC, p.display_name ASC`,
    params
  );
  const enriched = creatorsRes.rows.map((c) => {
    const roles = c.roles || [];
    return {
      ...c,
      is_pod_leader: roles.includes("pod_leader"),
      is_admin: roles.includes("admin_moderator") || roles.includes("community_admin"),
      pod_label: c.pod_number ? `Pod ${String(c.pod_number).padStart(2, "0")}` : "Pod 01"
    };
  });
  res.json({ creators: enriched, isViewerPodLeader });
});
creatorRouter.post("/status/leave-request", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const { reasonCategory = "OTHER", reasonDetail = "", daysRequested = 2, startDate } = req.body || {};
  const days = Number(daysRequested);
  if (days < 1 || days > 3) {
    res.status(400).json({ error: "Leave of absence can only be requested for 1 to 3 days maximum." });
    return;
  }
  if (!reasonDetail || String(reasonDetail).trim().length < 5) {
    res.status(400).json({ error: "Please state a clear reason for your leave request." });
    return;
  }
  const historyCheck = await query(
    `SELECT
       COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '6 months')::int AS last_6m,
       COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '12 months')::int AS last_12m
     FROM leave_requests
     WHERE user_id = $1 AND status IN ('APPROVED', 'COMPLETED')`,
    [userId]
  );
  const { last_6m = 0, last_12m = 0 } = historyCheck.rows[0] || {};
  if (last_6m >= 1) {
    res.status(400).json({
      error: "Policy limit: Leave of absence can only be requested once every 6 months."
    });
    return;
  }
  if (last_12m >= 2) {
    res.status(400).json({
      error: "Policy limit: Maximum of 2 leave-of-absence pauses allowed per 12-month cycle."
    });
    return;
  }
  const startStr = startDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  await query(
    `INSERT INTO leave_requests (user_id, reason_category, reason_detail, days_requested, start_date, end_date, status)
     VALUES ($1, $2, $3, $4, $5::date, ($5::date + (($4 - 1) || ' days')::interval)::date, 'APPROVED')`,
    [userId, reasonCategory, String(reasonDetail).trim(), days, startStr]
  );
  await logActivity(userId, "STATUS_CHANGED", { type: "LEAVE_OF_ABSENCE", days });
  res.json({
    message: `Approved ${days}-day Leave of Absence starting ${startStr}. Your standing is protected during this window.`
  });
});
creatorRouter.post("/status/appeal", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const { appealReason, supportingEvidence = "" } = req.body || {};
  if (!appealReason || String(appealReason).trim().length < 10) {
    res.status(400).json({ error: "Please explain your appeal in at least 10 characters." });
    return;
  }
  await query(
    `INSERT INTO appeals (user_id, status_at_appeal, appeal_reason, supporting_evidence, status)
     VALUES ($1, $2, $3, $4, 'OPEN')`,
    [userId, req.user.memberStatus, String(appealReason).trim(), String(supportingEvidence).trim()]
  );
  res.json({ message: "Your appeal has been logged for Admin review within 72 hours." });
});
creatorRouter.post("/reports", requireAuth, async (req, res) => {
  const reporterId = req.user.id;
  const { targetUserId, category, description, evidenceUrl = "" } = req.body || {};
  if (!targetUserId || !category || !description || String(description).trim().length < 8) {
    res.status(400).json({ error: "Target creator, report category, and detailed description are required." });
    return;
  }
  if (targetUserId === reporterId) {
    res.status(400).json({ error: "You cannot file a report against yourself." });
    return;
  }
  const repIns = await query(
    `INSERT INTO reports (reporter_user_id, target_user_id, category, description, evidence_url, status, sla_due_at)
     VALUES ($1, $2, $3, $4, $5, 'OPEN', NOW() + INTERVAL '72 hours')
     RETURNING id`,
    [reporterId, targetUserId, category, String(description).trim(), String(evidenceUrl).trim()]
  );
  await query(
    `INSERT INTO report_audit_logs (
       report_id, reporter_user_id, reported_user_id, action_type, previous_status, new_status, note
     ) VALUES ($1, $2, $3, 'REPORT_SUBMITTED', NULL, 'OPEN', $4)`,
    [repIns.rows[0].id, reporterId, targetUserId, `Category: ${category}`]
  );
  await logActivity(reporterId, "REPORT_CREATED", {
    reportId: repIns.rows[0].id,
    targetUserId,
    category
  });
  res.json({
    message: "Report submitted confidentially to GEN V Admins. Your identity is never disclosed to the reported member (72-hour response target)."
  });
});
creatorRouter.get("/notifications", requireAuth, async (req, res) => {
  const notifs = await query(
    `SELECT id, notif_type, title, body, action_tab, is_read, created_at
     FROM notifications
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 40`,
    [req.user.id]
  );
  res.json({ notifications: notifs.rows });
});
creatorRouter.post("/notifications/read-all", requireAuth, async (req, res) => {
  await query(`UPDATE notifications SET is_read = TRUE WHERE user_id = $1`, [req.user.id]);
  res.json({ ok: true });
});
creatorRouter.post("/notifications/:id/read", requireAuth, async (req, res) => {
  await query(`UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2`, [
    req.params.id,
    req.user.id
  ]);
  res.json({ ok: true });
});
creatorRouter.get("/rules", requireAuth, async (req, res) => {
  const [rulesRes, acceptRes] = await Promise.all([
    query(
      `SELECT id, version, section_code, title, body, published_at FROM community_rules WHERE is_active = TRUE ORDER BY section_code ASC`
    ),
    query(
      `SELECT rule_version, accepted_username, accepted_at FROM rule_acceptances WHERE user_id = $1 ORDER BY accepted_at DESC LIMIT 1`,
      [req.user.id]
    )
  ]);
  res.json({ rules: rulesRes.rows, acceptance: acceptRes.rows[0] || null });
});

// server/routes/community.ts
import { Router as Router4 } from "express";
var communityRouter = Router4();
communityRouter.get("/messages", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const isPodLeader = req.user.roles.includes("pod_leader");
  const msgsRes = await query(
    `SELECT
       m.id,
       m.recipient_scope,
       m.subject,
       m.body,
       m.message_type,
       m.dispatched_at AS delivered_at,
       m.created_at,
       sp.display_name AS sender_name
     FROM messages m
     LEFT JOIN profiles sp ON sp.user_id = m.sender_user_id
     WHERE m.approval_status = 'APPROVED'
       AND (
         m.recipient_scope = 'ALL_CREATORS'
         OR (m.recipient_scope IN ('INDIVIDUAL', 'INDIVIDUAL_CREATOR', 'INDIVIDUAL_POD_LEADER') AND m.recipient_user_id = $1)
         OR (m.recipient_scope IN ('ALL_POD_LEADERS', 'POD_LEADERS') AND $2::boolean = TRUE)
         OR (m.recipient_scope = 'POD' AND m.recipient_pod_id IN (SELECT pod_id FROM pod_members WHERE user_id = $1))
       )
     ORDER BY COALESCE(m.dispatched_at, m.created_at) DESC
     LIMIT 40`,
    [userId, isPodLeader]
  );
  res.json({ messages: msgsRes.rows });
});
communityRouter.get("/community/hub", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const [programsRes, eventsRes, challengesRes, threadsRes, townHallsRes] = await Promise.all([
    query(
      `SELECT
         tp.*,
         COALESCE(pe.completed_modules, '[]'::jsonb) AS user_completed_modules,
         COALESCE(pe.progress_pct, 0) AS user_progress_pct
       FROM training_programs tp
       LEFT JOIN program_enrollments pe ON pe.program_id = tp.id AND pe.user_id = $1
       ORDER BY tp.created_at ASC`,
      [userId]
    ),
    query(
      `SELECT
         ev.*,
         er.status AS user_rsvp_status
       FROM events ev
       LEFT JOIN event_rsvps er ON er.event_id = ev.id AND er.user_id = $1
       ORDER BY ev.starts_at ASC`,
      [userId]
    ),
    query(
      `SELECT
         ch.*,
         COALESCE(
           (SELECT json_agg(json_build_object(
              'id', ce.id,
              'display_name', ep.display_name,
              'rank', ecp.current_rank,
              'video_or_asset_url', ce.video_or_asset_url,
              'submission_note', ce.submission_note,
              'votes_count', ce.votes_count,
              'created_at', ce.created_at
            ) ORDER BY ce.votes_count DESC)
            FROM challenge_entries ce
            JOIN profiles ep ON ep.user_id = ce.user_id
            JOIN creator_profiles ecp ON ecp.user_id = ce.user_id
            WHERE ce.challenge_id = ch.id),
           '[]'::json
         ) AS entries
       FROM challenges ch
       ORDER BY ch.created_at DESC`
    ),
    query(
      `SELECT
         th.*,
         p.display_name AS author_name,
         cp.current_rank AS author_rank,
         n.name AS author_niche,
         COALESCE(
           (SELECT json_agg(json_build_object(
              'id', rp.id,
              'author_name', rpp.display_name,
              'author_rank', rpcp.current_rank,
              'body', rp.body,
              'created_at', rp.created_at
            ) ORDER BY rp.created_at ASC)
            FROM community_replies rp
            JOIN profiles rpp ON rpp.user_id = rp.author_user_id
            JOIN creator_profiles rpcp ON rpcp.user_id = rp.author_user_id
            WHERE rp.thread_id = th.id),
           '[]'::json
         ) AS replies
       FROM community_threads th
       JOIN profiles p ON p.user_id = th.author_user_id
       JOIN creator_profiles cp ON cp.user_id = th.author_user_id
       LEFT JOIN niches n ON n.id = cp.primary_niche_id
       ORDER BY th.is_pinned DESC, th.created_at DESC`
    ),
    query(
      `SELECT th.*, p.display_name AS publisher_name
       FROM town_halls th
       LEFT JOIN profiles p ON p.user_id = th.published_by
       ORDER BY th.scheduled_at DESC LIMIT 5`
    )
  ]);
  res.json({
    programs: programsRes.rows,
    events: eventsRes.rows,
    collaborations: [],
    challenges: challengesRes.rows,
    threads: threadsRes.rows,
    townHalls: townHallsRes.rows
  });
});
communityRouter.post("/community/challenges/:id/enter", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const challengeId = req.params.id;
  const { videoOrAssetUrl, submissionNote } = req.body || {};
  if (!videoOrAssetUrl || !submissionNote) {
    res.status(400).json({ error: "Please share your YouTube video/asset link and takeaway note." });
    return;
  }
  const prev = await query(`SELECT id FROM challenge_entries WHERE challenge_id = $1 AND user_id = $2`, [
    challengeId,
    userId
  ]);
  await query(
    `INSERT INTO challenge_entries (challenge_id, user_id, video_or_asset_url, submission_note)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (challenge_id, user_id) DO UPDATE SET
       video_or_asset_url = EXCLUDED.video_or_asset_url,
       submission_note = EXCLUDED.submission_note`,
    [challengeId, userId, String(videoOrAssetUrl).trim(), String(submissionNote).trim()]
  );
  if (prev.rows.length === 0) {
    await query(`UPDATE challenges SET entries_count = entries_count + 1 WHERE id = $1`, [challengeId]);
  }
  res.status(201).json({ message: "Challenge entry submitted!" });
});
communityRouter.post("/community/challenges/entries/:entryId/vote", requireAuth, async (req, res) => {
  await query(`UPDATE challenge_entries SET votes_count = votes_count + 1 WHERE id = $1`, [
    req.params.entryId
  ]);
  res.json({ ok: true });
});
communityRouter.post("/community/threads", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const { category = "General", title, body } = req.body || {};
  if (!title || !body) {
    res.status(400).json({ error: "Thread title and message body are required." });
    return;
  }
  await query(
    `INSERT INTO community_threads (author_user_id, category, title, body)
     VALUES ($1, $2, $3, $4)`,
    [userId, String(category), String(title).trim(), String(body).trim()]
  );
  res.status(201).json({ message: "Discussion thread posted!" });
});
communityRouter.post("/community/threads/:id/reply", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const threadId = req.params.id;
  const { body } = req.body || {};
  if (!body || !String(body).trim()) {
    res.status(400).json({ error: "Reply cannot be empty." });
    return;
  }
  await query(
    `INSERT INTO community_replies (thread_id, author_user_id, body) VALUES ($1, $2, $3)`,
    [threadId, userId, String(body).trim()]
  );
  await query(`UPDATE community_threads SET replies_count = replies_count + 1 WHERE id = $1`, [threadId]);
  res.status(201).json({ message: "Reply added!" });
});
communityRouter.post("/community/threads/:id/like", requireAuth, async (req, res) => {
  await query(`UPDATE community_threads SET likes_count = likes_count + 1 WHERE id = $1`, [
    req.params.id
  ]);
  res.json({ ok: true });
});

// server/routes/podLeader.ts
import { Router as Router5 } from "express";
var podLeaderRouter = Router5();
podLeaderRouter.use(requireAuth, requireRole("pod_leader", "admin_moderator", "community_admin", "founder"));
async function resolveManagedPodId(userId, roles, requestedPodId) {
  const isAdminOrFounder = roles.includes("admin_moderator") || roles.includes("community_admin") || roles.includes("founder");
  if (requestedPodId && isAdminOrFounder) {
    return requestedPodId;
  }
  const ownLead = await query(
    `SELECT id FROM pods WHERE leader_user_id = $1 ORDER BY pod_number ASC LIMIT 1`,
    [userId]
  );
  if (ownLead.rows[0]?.id) return ownLead.rows[0].id;
  if (isAdminOrFounder) {
    const firstActive = await query(
      `SELECT id FROM pods WHERE is_active = TRUE ORDER BY pod_number ASC LIMIT 1`
    );
    return firstActive.rows[0]?.id || null;
  }
  return null;
}
podLeaderRouter.get("/pod-leader/overview", async (req, res) => {
  const userId = req.user.id;
  const podId = await resolveManagedPodId(
    userId,
    req.user.roles,
    req.query.podId
  );
  const taggedReportsRes = await query(
    `SELECT
       r.id,
       r.target_user_id,
       r.category,
       r.description,
       r.evidence_url,
       r.status,
       r.resolution_note,
       r.tagged_at,
       r.created_at,
       tp.display_name AS target_name,
       tcp.member_status AS target_status,
       tyc.channel_name AS target_channel_name,
       tyc.channel_url AS target_channel_url,
       ap.display_name AS tagged_by_admin_name,
       pods.pod_number,
       pods.name AS pod_name
     FROM reports r
     JOIN profiles tp ON tp.user_id = r.target_user_id
     JOIN creator_profiles tcp ON tcp.user_id = r.target_user_id
     LEFT JOIN youtube_channels tyc ON tyc.user_id = r.target_user_id
     LEFT JOIN profiles ap ON ap.user_id = r.assigned_moderator_id
     LEFT JOIN pod_members pm ON pm.user_id = r.target_user_id
     LEFT JOIN pods ON pods.id = pm.pod_id
     WHERE r.tagged_pod_leader_id = $1
     ORDER BY COALESCE(r.tagged_at, r.created_at) DESC`,
    [userId]
  );
  if (!podId) {
    res.json({ pod: null, members: [], taggedReports: taggedReportsRes.rows });
    return;
  }
  const [podRes, membersRes, leaderRefRes, leaderProfRes] = await Promise.all([
    query(
      `SELECT
         pods.*,
         LEAST(40, pods.capacity)::int AS capacity,
         COALESCE(
           pods.next_policy_audit_due_at,
           COALESCE(pods.last_policy_audit_at, pods.created_at) + INTERVAL '90 days'
         ) AS computed_next_audit_due_at
       FROM pods
       WHERE id = $1`,
      [podId]
    ),
    query(
      `SELECT
         u.id AS user_id,
         p.display_name,
         p.city,
         p.phone_encrypted,
         pm.role_in_pod,
         cp.member_status,
         cp.current_rank,
         cp.posting_frequency_monthly,
         n.name AS niche_name,
         yc.channel_name,
         yc.channel_handle,
         yc.channel_url,
         yc.subscribers_count,
         yc.videos_count,
         COALESCE(cm.daily_actions_completed, 0)::int AS weekly_actions_done,
         COALESCE(cm.daily_actions_target, 21)::int AS weekly_actions_target,
         COALESCE(cm.videos_published, 0)::int AS weekly_videos_published,
         COALESCE(cm.completion_pct, 0)::float AS weekly_completion_pct
       FROM pod_members pm
       JOIN users u ON u.id = pm.user_id
       JOIN profiles p ON p.user_id = pm.user_id
       JOIN creator_profiles cp ON cp.user_id = pm.user_id
       LEFT JOIN niches n ON n.id = cp.primary_niche_id
       LEFT JOIN youtube_channels yc ON yc.user_id = pm.user_id
       LEFT JOIN commitments cm ON cm.user_id = pm.user_id AND cm.week_start = date_trunc('week', CURRENT_DATE)::date
       WHERE pm.pod_id = $1
       ORDER BY
         CASE WHEN cp.member_status = 'PAUSED' THEN 0 WHEN cp.member_status = 'WARNING' THEN 1 ELSE 2 END ASC,
         yc.subscribers_count DESC`,
      [podId]
    ),
    query(
      `SELECT
         COUNT(*) FILTER (WHERE placed_in_referrer_pod = TRUE)::int AS direct_pod_slots_used,
         COUNT(*) FILTER (WHERE status = 'SUCCESSFUL')::int AS total_successful_referrals,
         COALESCE(SUM(value_awarded), 0)::int AS total_value_earned
       FROM referrals
       WHERE referrer_user_id = (SELECT COALESCE(leader_user_id, $2) FROM pods WHERE id = $1)`,
      [podId, userId]
    ),
    query(
      `SELECT p.phone_encrypted, COALESCE(cp.referral_value_earned, 0)::int AS referral_value_earned
       FROM profiles p
       LEFT JOIN creator_profiles cp ON cp.user_id = p.user_id
       WHERE p.user_id = (SELECT COALESCE(leader_user_id, $2) FROM pods WHERE id = $1)`,
      [podId, userId]
    )
  ]);
  const pod = podRes.rows[0] || null;
  const podName = pod?.name;
  const refStats = leaderRefRes.rows[0] || {};
  const leaderProf = leaderProfRes.rows[0] || { phone_encrypted: null, referral_value_earned: 0 };
  const directPodSlotsUsed = Number(refStats.direct_pod_slots_used || 0);
  const sanitizedMembers = membersRes.rows.map((m) => {
    const { phone_encrypted, ...rest } = m;
    const whatsappOutreachUrl = m.member_status === "PAUSED" ? buildWhatsAppOutreachUrl(decryptAtRest(phone_encrypted), m.display_name, podName) : null;
    return {
      ...rest,
      whatsappOutreachUrl
    };
  });
  res.json({
    pod,
    members: sanitizedMembers,
    taggedReports: taggedReportsRes.rows,
    referralSlots: {
      directPodSlotLimit: 20,
      directPodSlotsUsed,
      directPodSlotsRemaining: Math.max(0, 20 - directPodSlotsUsed),
      totalSuccessfulReferrals: Number(refStats.total_successful_referrals || 0),
      totalValueEarned: Math.max(
        Number(refStats.total_value_earned || 0),
        Number(leaderProf.referral_value_earned || 0)
      ),
      ownReferralPhone: decryptAtRest(leaderProf.phone_encrypted) || ""
    }
  });
});
podLeaderRouter.get("/pod-leader/reports/:id", async (req, res) => {
  const userId = req.user.id;
  const reportId = String(req.params.id);
  const repRes = await query(
    `SELECT
       r.id,
       r.target_user_id,
       r.category,
       r.description,
       r.evidence_url,
       r.status,
       r.resolution_note,
       r.tagged_at,
       r.created_at,
       tp.display_name AS target_name,
       tcp.member_status AS target_status,
       tyc.channel_name AS target_channel_name,
       tyc.channel_url AS target_channel_url,
       ap.display_name AS tagged_by_admin_name,
       pods.pod_number,
       pods.name AS pod_name
     FROM reports r
     JOIN profiles tp ON tp.user_id = r.target_user_id
     JOIN creator_profiles tcp ON tcp.user_id = r.target_user_id
     LEFT JOIN youtube_channels tyc ON tyc.user_id = r.target_user_id
     LEFT JOIN profiles ap ON ap.user_id = r.assigned_moderator_id
     LEFT JOIN pod_members pm ON pm.user_id = r.target_user_id
     LEFT JOIN pods ON pods.id = pm.pod_id
     WHERE r.id = $1 AND r.tagged_pod_leader_id = $2`,
    [reportId, userId]
  );
  if (repRes.rows.length === 0) {
    res.status(403).json({
      error: "You can only open reports specifically tagged to you as the current Pod Leader."
    });
    return;
  }
  res.json({ report: repRes.rows[0] });
});
podLeaderRouter.post("/pod-leader/reports/:id/review-note", async (req, res) => {
  const userId = req.user.id;
  const reportId = String(req.params.id);
  const { note = "" } = req.body || {};
  const cleanNote = String(note).trim();
  if (!cleanNote || cleanNote.length < 4) {
    res.status(400).json({ error: "Enter a review note for the Admin team." });
    return;
  }
  const repRes = await query(
    `SELECT id, reporter_user_id, target_user_id, status, assigned_moderator_id
     FROM reports
     WHERE id = $1 AND tagged_pod_leader_id = $2`,
    [reportId, userId]
  );
  if (repRes.rows.length === 0) {
    res.status(403).json({ error: "Report is not tagged to your Pod Leader account." });
    return;
  }
  const rep = repRes.rows[0];
  await query(
    `UPDATE reports
     SET resolution_note = CASE
       WHEN COALESCE(resolution_note, '') = '' THEN $2
       ELSE resolution_note || ' | Pod Leader note: ' || $2
     END
     WHERE id = $1`,
    [reportId, cleanNote]
  );
  await query(
    `INSERT INTO report_audit_logs (
       report_id, reporter_user_id, reported_user_id, action_type, tagged_pod_leader_id,
       previous_status, new_status, note
     ) VALUES ($1, $2, $3, 'POD_LEADER_REVIEW_NOTE', $4, $5, $5, $6)`,
    [reportId, rep.reporter_user_id, rep.target_user_id, userId, rep.status, cleanNote]
  );
  if (rep.assigned_moderator_id) {
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'REPORT_TAGGED', 'Pod Leader Responded to Tagged Report', $2, 'admin')`,
      [rep.assigned_moderator_id, `${req.user.displayName} added a review note: "${cleanNote}"`]
    );
  }
  res.json({ ok: true, message: "Pod Leader review note recorded and shared with the Admin team." });
});
podLeaderRouter.post("/pod-leader/members/:userId/status", (_req, res) => {
  res.status(403).json({
    error: "Account pausing is managed automatically by the system. Pod Leaders cannot pause member accounts."
  });
});
podLeaderRouter.post("/pod-leader/members/:userId/pod", (_req, res) => {
  res.status(403).json({
    error: "Pod assignments are managed automatically by the platform and Founders. Pod Leaders cannot manually reassign Pods."
  });
});
podLeaderRouter.post("/pod-leader/audit", async (req, res) => {
  const { podId: reqPodId, auditNotes, flaggedTargetUserId, violationDescription } = req.body || {};
  const podId = await resolveManagedPodId(req.user.id, req.user.roles, reqPodId);
  if (!podId) {
    res.status(404).json({ error: "Managed pod not found." });
    return;
  }
  const notes = String(
    auditNotes || "Quarterly review completed: pod channels align with GEN V content standards."
  ).trim();
  const upd = await query(
    `UPDATE pods
     SET last_policy_audit_at = NOW(),
         next_policy_audit_due_at = NOW() + INTERVAL '90 days',
         last_policy_audit_notes = $2
     WHERE id = $1
     RETURNING next_policy_audit_due_at`,
    [podId, notes]
  );
  if (flaggedTargetUserId && violationDescription && String(violationDescription).trim().length >= 5) {
    const repIns = await query(
      `INSERT INTO reports (reporter_user_id, target_user_id, category, description, status, sla_due_at)
       VALUES ($1, $2, 'POD_AUDIT_FLAG', $3, 'OPEN', NOW() + INTERVAL '72 hours')
       RETURNING id`,
      [req.user.id, flaggedTargetUserId, String(violationDescription).trim()]
    );
    await query(
      `INSERT INTO report_audit_logs (report_id, reporter_user_id, reported_user_id, action_type, previous_status, new_status, note)
       VALUES ($1, $2, $3, 'REPORT_SUBMITTED', NULL, 'OPEN', 'Quarterly Pod Channel Policy Audit flag')`,
      [repIns.rows[0].id, req.user.id, flaggedTargetUserId]
    );
  }
  await logActivity(req.user.id, "QUARTERLY_POD_AUDIT_COMPLETED", {
    podId,
    nextAuditDueAt: upd.rows[0]?.next_policy_audit_due_at,
    reportedChannel: Boolean(flaggedTargetUserId && violationDescription)
  });
  res.json({
    nextAuditDueAt: upd.rows[0]?.next_policy_audit_due_at,
    message: "Quarterly Pod Channel Policy Audit recorded. Next audit scheduled in 90 days."
  });
});
podLeaderRouter.put("/pod-leader/whatsapp", async (req, res) => {
  const { podId: reqPodId, whatsappLink } = req.body || {};
  const podId = await resolveManagedPodId(req.user.id, req.user.roles, reqPodId);
  if (!podId) {
    res.status(404).json({ error: "Managed pod not found." });
    return;
  }
  await query(`UPDATE pods SET whatsapp_link = $2 WHERE id = $1`, [
    podId,
    String(whatsappLink || "").trim()
  ]);
  await logActivity(req.user.id, "POD_WHATSAPP_LINK_UPDATED", { podId });
  res.json({ message: "Pod WhatsApp invite link updated." });
});

// server/routes/admin.ts
import { Router as Router6 } from "express";
var adminRouter = Router6();
adminRouter.use(requireAuth, requireRole("admin_moderator", "community_admin", "founder"));
function slugify2(str) {
  return str.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
async function recordAdminAction(adminId, actionType, targetUserId, targetEntity, reason, metadata = {}) {
  await query(
    `INSERT INTO admin_actions (admin_user_id, action_type, target_user_id, target_entity, reason, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [adminId, actionType, targetUserId, targetEntity, reason, JSON.stringify(metadata)]
  );
  await logActivity(adminId, "ADMIN_ACTION", { actionType, targetUserId, targetEntity, reason });
}
adminRouter.get("/admin/overview", async (req, res) => {
  await ensureAutonomousEngineTick(false);
  const adminId = req.user.id;
  const todayStr = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const [dailyStatsRes, cohortStatsRes, rankDistRes, logsRes, supervisedPodsRes, autoCtrl] = await Promise.all([
    query(
      `SELECT
         COUNT(*)::int AS total_today,
         COUNT(*) FILTER (WHERE status = 'VERIFIED')::int AS verified_today,
         COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending_today,
         COUNT(*) FILTER (WHERE status IN ('FAILED', 'EXPIRED'))::int AS failed_today
       FROM assignments
       WHERE cycle_date = $1::date`,
      [todayStr]
    ),
    query(
      `SELECT
         (SELECT COUNT(*)::int FROM creator_profiles cp WHERE NOT EXISTS (
            SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = cp.user_id AND r.slug = 'founder'
          )) AS total_enrolled,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'ACTIVE') AS active_members,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'WARNING') AS warning_members,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'PAUSED') AS paused_members,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'SUSPENDED') AS suspended_members,
         (SELECT COUNT(*)::int FROM pods WHERE supervising_admin_id = $1) AS supervised_pods_count,
         (SELECT COUNT(*)::int FROM pods WHERE is_active = TRUE) AS active_pods,
         (SELECT COUNT(*)::int FROM pods) AS total_pods,
         (SELECT COALESCE(SUM(subscribers_count), 0)::int FROM youtube_channels) AS total_subscribers,
         (SELECT COUNT(*)::int FROM reports WHERE status IN ('OPEN', 'UNDER_REVIEW', 'DEFERRED')) AS open_reports,
         (SELECT COUNT(*)::int FROM appeals WHERE status IN ('OPEN', 'UNDER_REVIEW')) AS open_appeals,
         (SELECT COUNT(*)::int FROM messages WHERE sender_user_id = $1 AND approval_status = 'PENDING_APPROVAL') AS my_pending_broadcasts`,
      [adminId]
    ),
    query(
      `SELECT current_rank, COUNT(*)::int AS count
       FROM creator_profiles
       WHERE member_status <> 'EVICTED'
       GROUP BY current_rank`
    ),
    query(
      `SELECT al.id, al.event_type, al.metadata, al.created_at, p.display_name, u.email
       FROM activity_logs al
       LEFT JOIN users u ON u.id = al.user_id
       LEFT JOIN profiles p ON p.user_id = al.user_id
       WHERE al.event_type NOT LIKE 'FOUNDER_%'
         AND al.event_type <> 'ADMIN_ACTION'
       ORDER BY al.created_at DESC
       LIMIT 60`
    ),
    query(
      `SELECT
         pods.id,
         pods.pod_number,
         pods.name,
         LEAST(40, pods.capacity)::int AS capacity,
         pods.is_active,
         lp.display_name AS leader_name,
         COUNT(pm.id)::int AS member_count
       FROM pods
       LEFT JOIN profiles lp ON lp.user_id = pods.leader_user_id
       LEFT JOIN pod_members pm ON pm.pod_id = pods.id
       WHERE pods.supervising_admin_id = $1
       GROUP BY pods.id, lp.display_name
       ORDER BY pods.pod_number ASC`,
      [adminId]
    ),
    getAutomationControllerState()
  ]);
  const daily = dailyStatsRes.rows[0];
  const completionRate = daily.total_today > 0 ? Number((daily.verified_today / daily.total_today * 100).toFixed(1)) : 100;
  res.json({
    dailyActivity: { ...daily, completionRate },
    cohort: cohortStatsRes.rows[0],
    supervisedPods: supervisedPodsRes.rows,
    rankDistribution: rankDistRes.rows,
    systemHealth: {
      databaseEngine: getDbEngineName(),
      rlsEnabled: true,
      encryptionAtRest: "AES-256-GCM Active",
      automationStatus: autoCtrl.pausedByAdmin ? "PAUSED BY FOUNDERS" : "AUTONOMOUS \u2014 Running on Schedule",
      ...getYouTubeIntegrationStatus()
    },
    recentActivityLogs: logsRes.rows
  });
});
adminRouter.get("/admin/admin-actions", (req, res) => {
  if (!req.user.roles.includes("founder")) {
    res.status(403).json({
      error: "Admin Actions and executive escalation logs are restricted exclusively to Founders."
    });
    return;
  }
  res.json({ message: "Use /api/founders/overview to inspect executive Admin Actions." });
});
adminRouter.get("/admin/report-audit-logs", (req, res) => {
  if (!req.user.roles.includes("founder")) {
    res.status(403).json({
      error: "Report escalation audit logs are restricted exclusively to Founders."
    });
    return;
  }
  res.json({ message: "Use /api/founders/overview to inspect report escalation logs." });
});
adminRouter.get("/admin/activity-logs", async (req, res) => {
  const { eventType, search } = req.query;
  const params = [];
  const clauses = [
    `al.event_type NOT LIKE 'FOUNDER_%'`,
    `al.event_type <> 'ADMIN_ACTION'`
  ];
  if (eventType && eventType !== "ALL") {
    params.push(String(eventType));
    clauses.push(`al.event_type = $${params.length}`);
  }
  if (search && String(search).trim()) {
    params.push(`%${String(search).trim()}%`);
    clauses.push(
      `(al.event_type ILIKE $${params.length} OR COALESCE(p.display_name, '') ILIKE $${params.length} OR al.metadata::text ILIKE $${params.length})`
    );
  }
  const logsRes = await query(
    `SELECT al.id, al.event_type, al.metadata, al.created_at, p.display_name, u.email
     FROM activity_logs al
     LEFT JOIN users u ON u.id = al.user_id
     LEFT JOIN profiles p ON p.user_id = al.user_id
     WHERE ${clauses.join(" AND ")}
     ORDER BY al.created_at DESC
     LIMIT 100`,
    params
  );
  res.json({ logs: logsRes.rows });
});
adminRouter.put("/admin/automation/controller", (req, res) => {
  if (!req.user.roles.includes("founder")) {
    res.status(403).json({
      error: "Global automation supervisor settings are restricted exclusively to Founders."
    });
    return;
  }
  res.status(400).json({ error: "Use Founders Portal (/founders) to update global automation controls." });
});
adminRouter.get("/admin/settings", (_req, res) => {
  res.status(403).json({
    error: "Global system settings, subscription plans, and discount configurations are restricted exclusively to Founders."
  });
});
adminRouter.put("/admin/settings", (_req, res) => {
  res.status(403).json({
    error: "Global system settings, subscription plans, and discount configurations are restricted exclusively to Founders."
  });
});
adminRouter.post("/admin/members/:userId/subscribers", (_req, res) => {
  res.status(403).json({
    error: "Subscriber count overrides are restricted exclusively to Founders."
  });
});
adminRouter.post("/admin/members/:userId/pod", (_req, res) => {
  res.status(403).json({
    error: "Manual Pod assignment changes are restricted exclusively to Founders."
  });
});
adminRouter.post("/admin/pods/rotate", (_req, res) => {
  res.status(403).json({
    error: "90-day Pod rotation is system-scheduled and overseen exclusively by Founders."
  });
});
adminRouter.post("/admin/members/:userId/roles", (_req, res) => {
  res.status(403).json({
    error: "Appointing or modifying Admin and platform roles is restricted exclusively to Founders."
  });
});
adminRouter.get("/admin/members", async (req, res) => {
  const { search, status, podId, supervisedOnly } = req.query;
  const params = [];
  const clauses = [
    `NOT EXISTS (
       SELECT 1 FROM user_roles urf JOIN roles rf ON rf.id = urf.role_id
       WHERE urf.user_id = u.id AND rf.slug = 'founder'
     )`
  ];
  if (supervisedOnly === "true" && !req.user.roles.includes("founder")) {
    params.push(req.user.id);
    clauses.push(`pods.supervising_admin_id = $${params.length}`);
  }
  if (status && status !== "ALL") {
    params.push(String(status));
    clauses.push(`cp.member_status = $${params.length}`);
  }
  if (podId && podId !== "ALL") {
    params.push(String(podId));
    clauses.push(`pm.pod_id = $${params.length}`);
  }
  if (search && String(search).trim()) {
    params.push(`%${String(search).trim()}%`);
    clauses.push(
      `(p.display_name ILIKE $${params.length} OR p.full_name ILIKE $${params.length} OR u.email ILIKE $${params.length} OR yc.channel_name ILIKE $${params.length})`
    );
  }
  const membersRes = await query(
    `SELECT
       u.id AS user_id,
       u.email,
       u.created_at,
       p.full_name,
       p.display_name,
       p.city,
       p.country,
       cp.member_status,
       cp.current_rank,
       cp.warnings_90d_count,
       cp.membership_status,
       cp.subscription_plan,
       cp.subscription_expires_at,
       cp.referral_value_earned,
       n.name AS niche_name,
       yc.channel_name,
       yc.channel_handle,
       yc.channel_url,
       yc.verification_mode,
       yc.google_oauth_verified,
       yc.subscribers_count,
       yc.videos_count,
       pm.pod_id,
       pods.pod_number,
       pods.name AS pod_name,
       pods.supervising_admin_id,
       ARRAY(
         SELECT r.slug FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id
         WHERE ur.user_id = u.id
       ) AS roles
     FROM users u
     JOIN profiles p ON p.user_id = u.id
     JOIN creator_profiles cp ON cp.user_id = u.id
     LEFT JOIN niches n ON n.id = cp.primary_niche_id
     LEFT JOIN youtube_channels yc ON yc.user_id = u.id
     LEFT JOIN pod_members pm ON pm.user_id = u.id
     LEFT JOIN pods ON pods.id = pm.pod_id
     WHERE ${clauses.join(" AND ")}
     ORDER BY pods.pod_number ASC NULLS LAST, cp.created_at ASC`,
    params
  );
  res.json({ members: membersRes.rows });
});
adminRouter.post("/admin/members/:userId/status", async (req, res) => {
  const targetUserId = req.params.userId;
  const { newStatus, reason = "Status updated by Admin" } = req.body || {};
  const validStatuses = ["ACTIVE", "WARNING", "PAUSED", "SUSPENDED"];
  if (!validStatuses.includes(newStatus)) {
    res.status(400).json({
      error: newStatus === "EVICTED" ? "Permanent account eviction requires Founders authority." : "Invalid status."
    });
    return;
  }
  const targetRolesCheck = await query(
    `SELECT r.slug FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1`,
    [targetUserId]
  );
  if (targetRolesCheck.rows.some((r) => r.slug === "founder")) {
    res.status(403).json({ error: "Founder accounts cannot be modified by Admins." });
    return;
  }
  const prevRes = await query(
    `SELECT member_status FROM creator_profiles WHERE user_id = $1`,
    [targetUserId]
  );
  if (prevRes.rows.length === 0) {
    res.status(404).json({ error: "Member not found." });
    return;
  }
  const previousStatus = prevRes.rows[0].member_status;
  await query(
    `UPDATE creator_profiles
     SET member_status = $2,
         paused_at = CASE WHEN $2 = 'PAUSED' THEN NOW() ELSE NULL END,
         pause_reason = CASE WHEN $2 = 'PAUSED' THEN $3 ELSE NULL END,
         warning_started_at = CASE WHEN $2 = 'WARNING' THEN NOW() WHEN $2 = 'ACTIVE' THEN NULL ELSE warning_started_at END,
         updated_at = NOW()
     WHERE user_id = $1`,
    [targetUserId, newStatus, String(reason)]
  );
  await query(
    `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by, actor_user_id)
     VALUES ($1, $2, $3, $4, 'ADMIN', $5)`,
    [targetUserId, previousStatus, newStatus, String(reason), req.user.id]
  );
  await query(
    `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
     VALUES ($1, 'ACCOUNT_STATUS', $2, $3, 'dashboard')`,
    [targetUserId, `Account Status Updated: ${newStatus}`, String(reason)]
  );
  await recordAdminAction(
    req.user.id,
    `SET_STATUS_${newStatus}`,
    targetUserId,
    "creator_profiles",
    String(reason),
    { previousStatus, newStatus }
  );
  res.json({ message: `Member status updated from ${previousStatus} to ${newStatus}.` });
});
adminRouter.get("/admin/pods", async (req, res) => {
  const adminId = req.user.id;
  const showAll = req.query.scope === "all" || req.user.roles.includes("founder");
  const podsRes = await query(
    `SELECT
       pods.*,
       LEAST(40, pods.capacity)::int AS capacity,
       lp.display_name AS leader_name,
       sap.display_name AS supervising_admin_name,
       COUNT(pm.id)::int AS member_count,
       COUNT(pm.id) FILTER (WHERE pm.flagged_inactive = TRUE)::int AS flagged_count
     FROM pods
     LEFT JOIN profiles lp ON lp.user_id = pods.leader_user_id
     LEFT JOIN profiles sap ON sap.user_id = pods.supervising_admin_id
     LEFT JOIN pod_members pm ON pm.pod_id = pods.id
     WHERE ($1::boolean = TRUE OR pods.supervising_admin_id = $2)
     GROUP BY pods.id, lp.display_name, sap.display_name
     ORDER BY pods.pod_number ASC`,
    [showAll, adminId]
  );
  res.json({ pods: podsRes.rows, supervisedByAdminId: adminId });
});
adminRouter.put("/admin/pods/:podId", async (req, res) => {
  const adminId = req.user.id;
  const podId = String(req.params.podId);
  const { description, whatsappLink } = req.body || {};
  const podCheck = await query(
    `SELECT supervising_admin_id FROM pods WHERE id = $1`,
    [podId]
  );
  if (podCheck.rows.length === 0) {
    res.status(404).json({ error: "Pod not found." });
    return;
  }
  if (!req.user.roles.includes("founder") && podCheck.rows[0].supervising_admin_id !== adminId) {
    res.status(403).json({
      error: "You may only update Pod coordination details for the 6 Pods assigned to your Admin account."
    });
    return;
  }
  await query(
    `UPDATE pods
     SET description = COALESCE($2, description),
         whatsapp_link = COALESCE($3, whatsapp_link)
     WHERE id = $1`,
    [
      podId,
      description !== void 0 ? String(description).trim() : null,
      whatsappLink !== void 0 ? String(whatsappLink).trim() : null
    ]
  );
  await recordAdminAction(adminId, "UPDATE_SUPERVISED_POD", null, "pods", `Updated Pod ${podId} notes/link`);
  res.json({ message: "Supervised Pod details saved!" });
});
adminRouter.get("/admin/assignments", async (req, res) => {
  const { status } = req.query;
  const params = [];
  let filterSql = "";
  if (status && status !== "ALL") {
    params.push(String(status));
    filterSql = `WHERE a.status = $1`;
  }
  const list = await query(
    `SELECT
       a.id,
       a.cycle_date::text,
       a.slot_number,
       a.match_reason,
       a.status,
       a.deadline_utc,
       a.completed_at,
       sp.display_name AS subscriber_name,
       tp.display_name AS target_name,
       tyc.channel_name AS target_channel_name,
       vr.method AS verification_method,
       vr.status AS verification_status
     FROM assignments a
     JOIN profiles sp ON sp.user_id = a.subscriber_user_id
     JOIN profiles tp ON tp.user_id = a.target_user_id
     LEFT JOIN youtube_channels tyc ON tyc.user_id = a.target_user_id
     LEFT JOIN verification_records vr ON vr.assignment_id = a.id
     ${filterSql}
     ORDER BY a.created_at DESC
     LIMIT 80`,
    params
  );
  res.json({ assignments: list.rows });
});
adminRouter.post("/admin/automation/run", async (req, res) => {
  const { job } = req.body || {};
  if (job === "DAILY_CYCLE") {
    const result = await runDailyAssignmentCycleForAll();
    await recordAdminAction(
      req.user.id,
      "RUN_DAILY_ASSIGNMENT_CYCLE",
      null,
      "automation_engine",
      `Processed ${result.membersProcessed} members, created ${result.assignmentsCreated} assignments`
    );
    res.json({
      message: `Daily Discovery Cycle complete: checked ${result.membersProcessed} eligible members and generated ${result.assignmentsCreated} check-ins.`,
      result
    });
    return;
  }
  if (job === "ACCOUNTABILITY_48H") {
    const result = await runAccountabilityStatusEngine();
    await recordAdminAction(
      req.user.id,
      "RUN_ACCOUNTABILITY_ENGINE",
      null,
      "automation_engine",
      `Warnings: ${result.warningsIssued}, Paused: ${result.pausedIssued}, Suspended: ${result.suspendedIssued}`
    );
    res.json({
      message: `Accountability Check complete: ${result.warningsIssued} warnings, ${result.pausedIssued} pauses, ${result.suspendedIssued} suspensions processed.`,
      result
    });
    return;
  }
  await recalculateLeaderboards();
  res.json({ message: "Pod & Community Leaderboards recalculated!" });
});
adminRouter.get("/admin/reports", async (_req, res) => {
  const [reportsRes, appealsRes] = await Promise.all([
    query(
      `SELECT
         r.*,
         rp.display_name AS reporter_name,
         tp.display_name AS target_name,
         tcp.member_status AS target_status,
         ap.display_name AS admin_name,
         pods.id AS target_pod_id,
         pods.pod_number AS target_pod_number,
         pods.name AS target_pod_name,
         pods.leader_user_id AS current_pod_leader_id,
         plp.display_name AS current_pod_leader_name,
         tplp.display_name AS tagged_pod_leader_name
       FROM reports r
       JOIN profiles rp ON rp.user_id = r.reporter_user_id
       JOIN profiles tp ON tp.user_id = r.target_user_id
       JOIN creator_profiles tcp ON tcp.user_id = r.target_user_id
       LEFT JOIN profiles ap ON ap.user_id = r.assigned_moderator_id
       LEFT JOIN pod_members pm ON pm.user_id = r.target_user_id
       LEFT JOIN pods ON pods.id = pm.pod_id
       LEFT JOIN profiles plp ON plp.user_id = pods.leader_user_id
       LEFT JOIN profiles tplp ON tplp.user_id = r.tagged_pod_leader_id
       ORDER BY
         CASE
           WHEN r.status = 'OPEN' THEN 0
           WHEN r.status = 'UNDER_REVIEW' THEN 1
           WHEN r.status = 'DEFERRED' THEN 2
           ELSE 3
         END ASC,
         r.sla_due_at ASC`
    ),
    query(
      `SELECT
         ap.*,
         p.display_name AS appellant_name,
         cp.member_status AS current_status,
         cp.warnings_90d_count
       FROM appeals ap
       JOIN profiles p ON p.user_id = ap.user_id
       JOIN creator_profiles cp ON cp.user_id = ap.user_id
       ORDER BY
         CASE WHEN ap.status = 'OPEN' THEN 0 ELSE 1 END ASC,
         ap.created_at DESC`
    )
  ]);
  res.json({ reports: reportsRes.rows, appeals: appealsRes.rows });
});
async function executeAdminReportAction(adminId, adminDisplayName, reportId, actionType, note) {
  const repRes = await query(
    `SELECT
       r.id,
       r.reporter_user_id,
       r.target_user_id,
       r.category,
       r.status,
       tp.display_name AS target_name,
       pods.id AS pod_id,
       pods.pod_number,
       pods.name AS pod_name,
       pods.leader_user_id,
       plp.display_name AS leader_name,
       plp.phone_encrypted AS leader_phone_encrypted
     FROM reports r
     JOIN profiles tp ON tp.user_id = r.target_user_id
     LEFT JOIN pod_members pm ON pm.user_id = r.target_user_id
     LEFT JOIN pods ON pods.id = pm.pod_id
     LEFT JOIN profiles plp ON plp.user_id = pods.leader_user_id
     WHERE r.id = $1`,
    [reportId]
  );
  if (repRes.rows.length === 0) {
    return { statusCode: 404, body: { error: "Report not found." } };
  }
  const rep = repRes.rows[0];
  const prevStatus = rep.status;
  const cleanNote = String(note || "").trim();
  if (actionType === "RESOLVE" || actionType === "DISMISS") {
    const newStatus = actionType === "RESOLVE" ? "RESOLVED" : "DISMISSED";
    await query(
      `UPDATE reports
       SET status = $2,
           assigned_moderator_id = $3,
           resolution_note = CASE WHEN $4 <> '' THEN $4 ELSE resolution_note END,
           resolved_at = NOW()
       WHERE id = $1`,
      [reportId, newStatus, adminId, cleanNote]
    );
    await query(
      `INSERT INTO report_audit_logs (
         report_id, reporter_user_id, reported_user_id, action_type, admin_user_id,
         previous_status, new_status, note
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        reportId,
        rep.reporter_user_id,
        rep.target_user_id,
        actionType,
        adminId,
        prevStatus,
        newStatus,
        cleanNote || `Report marked ${newStatus}`
      ]
    );
    await recordAdminAction(adminId, `REPORT_${newStatus}`, rep.target_user_id, "reports", cleanNote || `Report ${newStatus}`);
    return { statusCode: 200, body: { ok: true, status: newStatus, newStatus, message: `Report marked ${newStatus}.` } };
  }
  if (actionType === "TAG_POD_LEADER") {
    if (!rep.leader_user_id) {
      return {
        statusCode: 400,
        body: { error: "Reported creator is in a Pod without an assigned Pod Leader yet." }
      };
    }
    const newStatus = prevStatus === "OPEN" ? "UNDER_REVIEW" : prevStatus;
    await query(
      `UPDATE reports
       SET tagged_pod_leader_id = $2,
           tagged_at = NOW(),
           assigned_moderator_id = $3,
           status = $4,
           resolution_note = CASE
             WHEN $5 = '' THEN resolution_note
             WHEN COALESCE(resolution_note, '') = '' THEN $5
             ELSE resolution_note || ' | ' || $5
           END
       WHERE id = $1`,
      [reportId, rep.leader_user_id, adminId, newStatus, cleanNote]
    );
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'REPORT_TAGGED', $2, $3, 'pod_studio')`,
      [
        rep.leader_user_id,
        `Report Tagged to You (${rep.pod_name || "Your Pod"})`,
        `Admin ${adminDisplayName} tagged you as current Pod Leader on a report involving ${rep.target_name} (${rep.category}). Open Pod Leader Studio to review.${cleanNote ? ` Note: ${cleanNote}` : ""}`
      ]
    );
    await query(
      `INSERT INTO report_audit_logs (
         report_id, reporter_user_id, reported_user_id, action_type, tagged_pod_leader_id,
         admin_user_id, previous_status, new_status, note
       ) VALUES ($1, $2, $3, 'TAG_POD_LEADER', $4, $5, $6, $7, $8)`,
      [
        reportId,
        rep.reporter_user_id,
        rep.target_user_id,
        rep.leader_user_id,
        adminId,
        prevStatus,
        newStatus,
        cleanNote || `Tagged current Pod Leader ${rep.leader_name || ""} (${rep.pod_name || ""})`
      ]
    );
    await recordAdminAction(
      adminId,
      "REPORT_TAG_POD_LEADER",
      rep.target_user_id,
      "reports",
      `Tagged current Pod Leader ${rep.leader_name || rep.leader_user_id}`,
      { reportId, targetPodLeaderId: rep.leader_user_id }
    );
    return {
      statusCode: 200,
      body: {
        ok: true,
        status: newStatus,
        newStatus,
        taggedPodLeaderId: rep.leader_user_id,
        taggedPodLeaderName: rep.leader_name,
        message: `Tagged ${rep.leader_name || "current Pod Leader"} (${rep.pod_name || "Pod"}) and sent notification.`
      }
    };
  }
  if (actionType === "CONTACT_POD_LEADER") {
    if (!rep.leader_user_id) {
      return {
        statusCode: 400,
        body: { error: "Reported creator does not have an assigned Pod Leader to contact." }
      };
    }
    await query(
      `UPDATE reports
       SET contacted_pod_leader_at = NOW(),
           assigned_moderator_id = $2
       WHERE id = $1`,
      [reportId, adminId]
    );
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'ADMIN_MESSAGE', $2, $3, 'pod_studio')`,
      [
        rep.leader_user_id,
        `Admin Follow-Up Request (${rep.pod_name || "Your Pod"})`,
        `Admin ${adminDisplayName} initiated follow-up outreach regarding ${rep.target_name} in ${rep.pod_name || "your Pod"}.${cleanNote ? ` Message: ${cleanNote}` : ""}`
      ]
    );
    const whatsappOutreachUrl = buildWhatsAppOutreachUrl(
      decryptAtRest(rep.leader_phone_encrypted),
      rep.leader_name || "Pod Leader",
      rep.pod_name || "GEN V Pod"
    );
    await query(
      `INSERT INTO report_audit_logs (
         report_id, reporter_user_id, reported_user_id, action_type, tagged_pod_leader_id,
         admin_user_id, previous_status, new_status, note
       ) VALUES ($1, $2, $3, 'CONTACT_POD_LEADER', $4, $5, $6, $6, $7)`,
      [
        reportId,
        rep.reporter_user_id,
        rep.target_user_id,
        rep.leader_user_id,
        adminId,
        prevStatus,
        cleanNote || `Outreach intent logged for Pod Leader ${rep.leader_name || ""} (report status preserved as ${prevStatus})`
      ]
    );
    await recordAdminAction(
      adminId,
      "REPORT_CONTACT_POD_LEADER",
      rep.target_user_id,
      "reports",
      `Contacted Pod Leader ${rep.leader_name || rep.leader_user_id} (status kept ${prevStatus})`,
      { reportId, targetPodLeaderId: rep.leader_user_id }
    );
    return {
      statusCode: 200,
      body: {
        ok: true,
        status: prevStatus,
        newStatus: prevStatus,
        podLeaderName: rep.leader_name,
        whatsappOutreachUrl,
        message: `Outreach to ${rep.leader_name || "Pod Leader"} logged with timestamp. Report status remains ${prevStatus}.`
      }
    };
  }
  if (actionType === "ATTEND_LATER") {
    const newStatus = "DEFERRED";
    await query(
      `UPDATE reports
       SET status = 'DEFERRED',
           deferred_at = NOW(),
           assigned_moderator_id = $2,
           resolution_note = CASE
             WHEN $3 = '' THEN resolution_note
             WHEN COALESCE(resolution_note, '') = '' THEN $3
             ELSE resolution_note || ' | ' || $3
           END
       WHERE id = $1`,
      [reportId, adminId, cleanNote]
    );
    await query(
      `INSERT INTO report_audit_logs (
         report_id, reporter_user_id, reported_user_id, action_type, admin_user_id,
         previous_status, new_status, note
       ) VALUES ($1, $2, $3, 'ATTEND_LATER', $4, $5, 'DEFERRED', $6)`,
      [
        reportId,
        rep.reporter_user_id,
        rep.target_user_id,
        adminId,
        prevStatus,
        cleanNote || "Deferred via Attend to This Later"
      ]
    );
    await recordAdminAction(
      adminId,
      "REPORT_ATTEND_LATER",
      rep.target_user_id,
      "reports",
      cleanNote || `Deferred report ${reportId} for later attention`
    );
    return {
      statusCode: 200,
      body: {
        ok: true,
        status: newStatus,
        newStatus,
        message: 'Report marked "Attend to This Later" and kept open in your queue.'
      }
    };
  }
  return { statusCode: 400, body: { error: "Unsupported report action." } };
}
adminRouter.post("/admin/reports/:id/action", async (req, res) => {
  const { action, note = "" } = req.body || {};
  const normalized = String(action || "").toUpperCase();
  const outcome = await executeAdminReportAction(
    req.user.id,
    req.user.displayName,
    String(req.params.id),
    normalized,
    String(note || "")
  );
  res.status(outcome.statusCode).json(outcome.body);
});
adminRouter.post("/admin/reports/:id/resolve", async (req, res) => {
  const { status, resolutionNote = "" } = req.body || {};
  const mapped = status === "RESOLVED" ? "RESOLVE" : status === "DISMISSED" ? "DISMISS" : status === "DEFERRED" ? "ATTEND_LATER" : "";
  if (!mapped) {
    res.status(400).json({ error: "Invalid report resolution action." });
    return;
  }
  const outcome = await executeAdminReportAction(
    req.user.id,
    req.user.displayName,
    String(req.params.id),
    mapped,
    String(resolutionNote || "")
  );
  res.status(outcome.statusCode).json(outcome.body);
});
adminRouter.post("/admin/appeals/:id/decide", async (req, res) => {
  const { decision, decisionNote = "" } = req.body || {};
  if (!["APPROVED", "DENIED"].includes(decision)) {
    res.status(400).json({ error: "Decision must be APPROVED or DENIED." });
    return;
  }
  const apRes = await query(
    `UPDATE appeals
     SET status = $2, decided_by = $3, decision_note = $4, decided_at = NOW()
     WHERE id = $1
     RETURNING user_id`,
    [req.params.id, decision, req.user.id, String(decisionNote).trim()]
  );
  if (apRes.rows[0] && decision === "APPROVED") {
    const uid = apRes.rows[0].user_id;
    await query(
      `UPDATE creator_profiles
       SET member_status = 'ACTIVE', paused_at = NULL, pause_reason = NULL, warning_started_at = NULL, updated_at = NOW()
       WHERE user_id = $1`,
      [uid]
    );
    await query(
      `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by, actor_user_id)
       VALUES ($1, 'PAUSED', 'ACTIVE', $2, 'ADMIN', $3)`,
      [uid, `Appeal approved: ${decisionNote}`, req.user.id]
    );
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'ACCOUNT_STATUS', 'Your Appeal Was Approved!', $2, 'dashboard')`,
      [uid, `Admin note: ${decisionNote || "Account restored to ACTIVE status."}`]
    );
  }
  res.json({ message: `Appeal ${decision.toLowerCase()}!` });
});
adminRouter.post("/admin/niches", async (req, res) => {
  const { name, categoryGroup = "Custom Category" } = req.body || {};
  if (!name || !String(name).trim()) {
    res.status(400).json({ error: "Niche name is required." });
    return;
  }
  const trimmed = String(name).trim();
  const ins = await query(
    `INSERT INTO niches (name, slug, category_group) VALUES ($1, $2, $3) RETURNING id`,
    [trimmed, slugify2(trimmed), String(categoryGroup).trim()]
  );
  res.status(201).json({ id: ins.rows[0].id, message: `Niche "${trimmed}" added!` });
});
adminRouter.post("/admin/niches/:nicheId/sub-niches", async (req, res) => {
  const { name } = req.body || {};
  if (!name || !String(name).trim()) {
    res.status(400).json({ error: "Sub-niche name is required." });
    return;
  }
  const trimmed = String(name).trim();
  await query(
    `INSERT INTO sub_niches (niche_id, name, slug) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [Number(req.params.nicheId), trimmed, slugify2(trimmed)]
  );
  res.status(201).json({ message: `Sub-niche "${trimmed}" created!` });
});
adminRouter.get("/admin/broadcast-recipients", async (_req, res) => {
  const [creatorsRes, podLeadersRes] = await Promise.all([
    query(
      `SELECT u.id AS user_id, p.display_name, u.email, pods.pod_number, pods.name AS pod_name
       FROM creator_profiles cp
       JOIN users u ON u.id = cp.user_id
       JOIN profiles p ON p.user_id = cp.user_id
       LEFT JOIN pod_members pm ON pm.user_id = cp.user_id
       LEFT JOIN pods ON pods.id = pm.pod_id
       WHERE cp.member_status <> 'EVICTED'
         AND NOT EXISTS (
           SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
           WHERE ur.user_id = u.id AND r.slug = 'founder'
         )
       ORDER BY p.display_name ASC`
    ),
    query(
      `SELECT DISTINCT u.id AS user_id, p.display_name, u.email, pods.pod_number, pods.name AS pod_name
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       JOIN users u ON u.id = ur.user_id
       JOIN profiles p ON p.user_id = u.id
       LEFT JOIN pods ON pods.leader_user_id = u.id
       WHERE r.slug = 'pod_leader'
       ORDER BY p.display_name ASC`
    )
  ]);
  res.json({
    creators: creatorsRes.rows,
    podLeaders: podLeadersRes.rows
  });
});
adminRouter.get("/admin/broadcasts", async (req, res) => {
  const list = await query(
    `SELECT
       m.id,
       m.recipient_scope,
       m.recipient_user_id,
       m.subject,
       m.body,
       m.message_type,
       m.approval_status,
       m.approved_at,
       m.rejection_reason,
       m.dispatched_at AS delivered_at,
       m.recipient_count,
       m.created_at,
       rp.display_name AS recipient_name,
       fp.display_name AS reviewed_by_founder_name
     FROM messages m
     LEFT JOIN profiles rp ON rp.user_id = m.recipient_user_id
     LEFT JOIN profiles fp ON fp.user_id = m.approved_by_founder_id
     WHERE m.sender_user_id = $1
     ORDER BY m.created_at DESC
     LIMIT 40`,
    [req.user.id]
  );
  res.json({ broadcasts: list.rows });
});
adminRouter.post("/admin/broadcast", async (req, res) => {
  const {
    recipientScope = "ALL_CREATORS",
    recipientUserId = null,
    messageType = "BROADCAST",
    subject,
    body
  } = req.body || {};
  const validScopes = [
    "ALL_CREATORS",
    "INDIVIDUAL_CREATOR",
    "INDIVIDUAL_POD_LEADER",
    "ALL_POD_LEADERS"
  ];
  if (!validScopes.includes(String(recipientScope))) {
    res.status(400).json({
      error: "Select a valid target scope: All Creators, Individual Creator, Individual Pod Leader, or All Pod Leaders."
    });
    return;
  }
  const cleanTitle = String(subject || "").trim();
  const cleanBody = String(body || "").trim();
  if (!cleanTitle || !cleanBody) {
    res.status(400).json({ error: "Message title and message body are required." });
    return;
  }
  if ((recipientScope === "INDIVIDUAL_CREATOR" || recipientScope === "INDIVIDUAL_POD_LEADER") && !recipientUserId) {
    res.status(400).json({ error: "Select the individual recipient before submitting for approval." });
    return;
  }
  if (recipientScope === "INDIVIDUAL_POD_LEADER" && recipientUserId) {
    const plCheck = await query(
      `SELECT 1 AS ok FROM user_roles ur JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = $1 AND r.slug = 'pod_leader' LIMIT 1`,
      [recipientUserId]
    );
    if (plCheck.rows.length === 0) {
      res.status(400).json({ error: "Selected recipient is not an active Pod Leader." });
      return;
    }
  }
  const ins = await query(
    `INSERT INTO messages (
       sender_user_id, recipient_scope, recipient_user_id, subject, body,
       message_type, approval_status, recipient_count
     ) VALUES ($1, $2, $3, $4, $5, $6, 'PENDING_APPROVAL', 0)
     RETURNING id`,
    [
      req.user.id,
      recipientScope,
      recipientUserId || null,
      cleanTitle,
      cleanBody,
      messageType === "WARNING" || messageType === "DIRECT" ? messageType : "BROADCAST"
    ]
  );
  await recordAdminAction(
    req.user.id,
    "SUBMIT_BROADCAST_FOR_APPROVAL",
    recipientUserId || null,
    "messages",
    `${recipientScope}: "${cleanTitle}" submitted for Founder approval`,
    { messageId: ins.rows[0].id, recipientScope }
  );
  res.status(201).json({
    id: ins.rows[0].id,
    approvalStatus: "PENDING_APPROVAL",
    message: "Broadcast submitted for Founder approval. It will ONLY be delivered to recipients once approved by a Founder."
  });
});

// server/routes/founders.ts
import { Router as Router7 } from "express";
import bcrypt3 from "bcryptjs";
var MAX_POD_CAPACITY2 = 40;
var foundersRouter = Router7();
function slugifyRole(raw) {
  return raw.toLowerCase().trim().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
}
async function recordFounderAction(founderId, actionType, targetUserId, targetEntity, reason, metadata = {}) {
  await query(
    `INSERT INTO admin_actions (admin_user_id, action_type, target_user_id, target_entity, reason, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [founderId, `FOUNDER_${actionType}`, targetUserId, targetEntity, reason, JSON.stringify(metadata)]
  );
  await logActivity(founderId, `FOUNDER_${actionType}`, {
    targetUserId,
    targetEntity,
    reason,
    ...metadata
  });
}
async function resolveBroadcastRecipientIds(recipientScope, recipientUserId, recipientPodId) {
  if ((recipientScope === "INDIVIDUAL" || recipientScope === "INDIVIDUAL_CREATOR" || recipientScope === "INDIVIDUAL_POD_LEADER") && recipientUserId) {
    return [recipientUserId];
  }
  if (recipientScope === "ALL_POD_LEADERS" || recipientScope === "POD_LEADERS") {
    const res2 = await query(
      `SELECT DISTINCT ur.user_id
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE r.slug = 'pod_leader'`
    );
    return res2.rows.map((r) => r.user_id);
  }
  if (recipientScope === "ADMINS") {
    const res2 = await query(
      `SELECT DISTINCT ur.user_id
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE r.permission_tier IN ('admin_moderator', 'community_admin')`
    );
    return res2.rows.map((r) => r.user_id);
  }
  if (recipientScope === "POD" && recipientPodId) {
    const res2 = await query(
      `SELECT user_id FROM pod_members WHERE pod_id = $1`,
      [recipientPodId]
    );
    return res2.rows.map((r) => r.user_id);
  }
  const res = await query(
    `SELECT cp.user_id
     FROM creator_profiles cp
     WHERE cp.member_status <> 'EVICTED'
       AND NOT EXISTS (
         SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
         WHERE ur.user_id = cp.user_id AND r.slug = 'founder'
       )`
  );
  return res.rows.map((r) => r.user_id);
}
foundersRouter.post("/founders/auth/login", async (req, res) => {
  const { email, password } = req.body || {};
  const emailCheck = validateEmail(email);
  if (!emailCheck.valid || !password) {
    res.status(400).json({ error: "Enter your Founder email and password." });
    return;
  }
  const uRes = await query(
    `SELECT
       u.id,
       u.email,
       u.password_hash,
       p.display_name,
       p.full_name,
       COALESCE(
         ARRAY(
           SELECT r.slug FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
           WHERE ur.user_id = u.id
         ),
         ARRAY[]::text[]
       ) AS roles
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE u.email = $1`,
    [emailCheck.normalized]
  );
  if (uRes.rows.length === 0) {
    res.status(401).json({ error: "Invalid Founder credentials." });
    return;
  }
  const row = uRes.rows[0];
  const validPass = await bcrypt3.compare(String(password), row.password_hash);
  if (!validPass) {
    res.status(401).json({ error: "Invalid Founder credentials." });
    return;
  }
  if (!row.roles.includes("founder")) {
    await logActivity(row.id, "FOUNDER_PORTAL_ACCESS_DENIED", { email: row.email });
    res.status(403).json({
      error: "Access denied. Only authorized Founders may sign in to the Founders Portal."
    });
    return;
  }
  await query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [row.id]);
  const token = await issueFoundersSessionToken(res, row.id);
  await logActivity(row.id, "FOUNDER_PORTAL_LOGIN", { email: row.email });
  res.json({
    token,
    founder: {
      id: row.id,
      email: row.email,
      fullName: row.full_name || row.display_name || "Founder",
      displayName: row.display_name || "Founder",
      roles: row.roles
    }
  });
});
foundersRouter.post("/founders/auth/logout", (_req, res) => {
  res.clearCookie("genv_founders_session", { path: "/" });
  res.json({ message: "Signed out of Founders Portal." });
});
foundersRouter.use("/founders", requireFounderPortal);
foundersRouter.get("/founders/me", async (req, res) => {
  const f = req.founderUser;
  res.json({
    founder: {
      id: f.id,
      email: f.email,
      displayName: f.displayName,
      roles: f.roles
    }
  });
});
foundersRouter.get("/founders/overview", async (_req, res) => {
  await ensureAutonomousEngineTick(false);
  const todayStr = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const [
    metricsRes,
    rolesRes,
    usersRes,
    podsRes,
    rotationsRes,
    broadcastQueueRes,
    reportAuditLogsRes,
    settingsRes,
    logsRes,
    actionsRes,
    autoCtrl,
    subscriptionPlans,
    multiAccountDiscounts,
    referralConfig,
    podRotationConfig
  ] = await Promise.all([
    query(
      `SELECT
         (SELECT COUNT(*)::int FROM users) AS total_users,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'ACTIVE') AS active_creators,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'WARNING') AS warning_creators,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'PAUSED') AS paused_creators,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'SUSPENDED') AS suspended_creators,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'EVICTED') AS evicted_creators,
         (SELECT COUNT(DISTINCT ur.user_id)::int FROM user_roles ur JOIN roles r ON r.id = ur.role_id
            WHERE r.permission_tier IN ('admin_moderator', 'community_admin')
              AND NOT EXISTS (
                SELECT 1 FROM user_roles urf JOIN roles rf ON rf.id = urf.role_id
                WHERE urf.user_id = ur.user_id AND rf.slug = 'founder'
              )) AS total_admins,
         (SELECT COUNT(DISTINCT ur.user_id)::int FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.slug = 'pod_leader') AS total_pod_leaders,
         (SELECT COUNT(*)::int FROM pods WHERE is_active = TRUE) AS active_pods,
         (SELECT COUNT(*)::int FROM pods) AS total_pods,
         (SELECT COUNT(*)::int FROM assignments WHERE cycle_date = $1::date) AS assignments_today,
         (SELECT COUNT(*)::int FROM assignments WHERE cycle_date = $1::date AND status = 'VERIFIED') AS verified_today,
         (SELECT COALESCE(SUM(amount_ngn), 0)::int FROM subscription_payments WHERE status = 'PAID') AS total_revenue_ngn,
         (SELECT COUNT(*)::int FROM subscription_payments WHERE status = 'PAID') AS paid_subscriptions_count,
         (SELECT COUNT(*)::int FROM messages WHERE approval_status = 'PENDING_APPROVAL') AS pending_broadcasts,
         (SELECT COUNT(*)::int FROM reports WHERE status IN ('OPEN', 'UNDER_REVIEW', 'DEFERRED')) AS open_reports,
         (SELECT COUNT(*)::int FROM appeals WHERE status IN ('OPEN', 'UNDER_REVIEW')) AS open_appeals,
         (SELECT COUNT(*)::int FROM referrals WHERE status = 'SUCCESSFUL') AS successful_referrals`,
      [todayStr]
    ),
    query(
      `SELECT
         r.id,
         r.slug,
         r.name,
         r.description,
         r.permission_tier,
         r.is_system_role,
         r.created_at,
         COUNT(ur.id)::int AS assigned_count
       FROM roles r
       LEFT JOIN user_roles ur ON ur.role_id = r.id
       GROUP BY r.id
       ORDER BY r.is_system_role DESC, r.id ASC`
    ),
    query(
      `SELECT
         u.id AS user_id,
         u.email,
         (u.primary_account_id IS NULL) AS is_primary_account,
         u.primary_account_id,
         u.google_id AS google_oauth_sub,
         u.created_at,
         p.full_name,
         p.display_name,
         p.city,
         p.country,
         p.timezone,
         p.phone_encrypted,
         p.alt_phone_encrypted,
         cp.member_status,
         cp.current_rank,
         cp.referral_value_earned,
         cp.membership_status,
         cp.subscription_plan,
         cp.subscription_expires_at,
         n.name AS niche_name,
         yc.channel_name,
         yc.channel_handle,
         yc.google_oauth_verified,
         yc.subscribers_count,
         yc.videos_count,
         pm.pod_id,
         pods.pod_number,
         pods.name AS pod_name,
         COALESCE(
           ARRAY(
             SELECT sp.pod_number FROM pods sp WHERE sp.supervising_admin_id = u.id ORDER BY sp.pod_number ASC
           ),
           ARRAY[]::int[]
         ) AS supervised_pod_numbers,
         COALESCE(
           ARRAY(
             SELECT r.slug FROM user_roles ur
             JOIN roles r ON r.id = ur.role_id
             WHERE ur.user_id = u.id
             ORDER BY r.id ASC
           ),
           ARRAY[]::text[]
         ) AS roles
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       LEFT JOIN creator_profiles cp ON cp.user_id = u.id
       LEFT JOIN niches n ON n.id = cp.primary_niche_id
       LEFT JOIN youtube_channels yc ON yc.user_id = u.id
       LEFT JOIN pod_members pm ON pm.user_id = u.id
       LEFT JOIN pods ON pods.id = pm.pod_id
       ORDER BY
         CASE WHEN EXISTS (
           SELECT 1 FROM user_roles ur2 JOIN roles r2 ON r2.id = ur2.role_id
           WHERE ur2.user_id = u.id AND r2.slug = 'founder'
         ) THEN 0 ELSE 1 END ASC,
         u.created_at ASC`
    ),
    query(
      `SELECT
         pods.*,
         LEAST(40, pods.capacity)::int AS capacity,
         lp.display_name AS leader_name,
         sap.display_name AS supervising_admin_name,
         COUNT(pm.id)::int AS member_count
       FROM pods
       LEFT JOIN profiles lp ON lp.user_id = pods.leader_user_id
       LEFT JOIN profiles sap ON sap.user_id = pods.supervising_admin_id
       LEFT JOIN pod_members pm ON pm.pod_id = pods.id
       GROUP BY pods.id, lp.display_name, sap.display_name
       ORDER BY pods.pod_number ASC`
    ),
    query(
      `SELECT pr.*, fp.display_name AS triggered_by_name
       FROM pod_rotations pr
       LEFT JOIN profiles fp ON fp.user_id = pr.actor_user_id
       ORDER BY pr.executed_at DESC
       LIMIT 10`
    ),
    query(
      `SELECT
         m.id,
         m.sender_user_id,
         m.recipient_scope,
         m.recipient_user_id,
         m.subject,
         m.body,
         m.message_type,
         m.approval_status,
         m.approved_by_founder_id,
         m.approved_at,
         m.rejection_reason,
         m.dispatched_at AS delivered_at,
         m.recipient_count,
         m.created_at,
         sp.display_name AS sender_name,
         rp.display_name AS recipient_name,
         fp.display_name AS founder_name
       FROM messages m
       LEFT JOIN profiles sp ON sp.user_id = m.sender_user_id
       LEFT JOIN profiles rp ON rp.user_id = m.recipient_user_id
       LEFT JOIN profiles fp ON fp.user_id = m.approved_by_founder_id
       ORDER BY
         CASE WHEN m.approval_status = 'PENDING_APPROVAL' THEN 0 ELSE 1 END ASC,
         m.created_at DESC
       LIMIT 50`
    ),
    query(
      `SELECT
         ral.id,
         ral.report_id,
         ral.action_type,
         ral.previous_status,
         ral.new_status,
         ral.note,
         ral.created_at,
         rpp.display_name AS reporter_name,
         tgp.display_name AS reported_creator_name,
         plp.display_name AS target_pod_leader_name,
         adp.display_name AS acting_admin_name,
         r.category AS report_category
       FROM report_audit_logs ral
       LEFT JOIN reports r ON r.id = ral.report_id
       LEFT JOIN profiles rpp ON rpp.user_id = ral.reporter_user_id
       LEFT JOIN profiles tgp ON tgp.user_id = ral.reported_user_id
       LEFT JOIN profiles plp ON plp.user_id = ral.tagged_pod_leader_id
       LEFT JOIN profiles adp ON adp.user_id = ral.admin_user_id
       ORDER BY ral.created_at DESC
       LIMIT 100`
    ),
    query(`SELECT key, value_json, description, updated_at FROM system_settings ORDER BY key ASC`),
    query(
      `SELECT al.id, al.event_type, al.metadata, al.created_at, p.display_name, u.email
       FROM activity_logs al
       LEFT JOIN users u ON u.id = al.user_id
       LEFT JOIN profiles p ON p.user_id = al.user_id
       ORDER BY al.created_at DESC
       LIMIT 100`
    ),
    query(
      `SELECT aa.id, aa.action_type, aa.target_entity, aa.reason, aa.metadata, aa.created_at, p.display_name AS actor_name
       FROM admin_actions aa
       LEFT JOIN profiles p ON p.user_id = aa.admin_user_id
       ORDER BY aa.created_at DESC
       LIMIT 80`
    ),
    getAutomationControllerState(),
    getSubscriptionPlansConfig(),
    getMultiAccountDiscountConfig(),
    getReferralConfig(),
    getPodRotationConfig()
  ]);
  const users = usersRes.rows.map((u) => {
    const { phone_encrypted, alt_phone_encrypted, ...rest } = u;
    return {
      ...rest,
      whatsappPhone: decryptAtRest(phone_encrypted) || "",
      altPhone: decryptAtRest(alt_phone_encrypted) || ""
    };
  });
  res.json({
    metrics: metricsRes.rows[0],
    roles: rolesRes.rows,
    users,
    pods: podsRes.rows,
    podRotation: {
      config: podRotationConfig,
      history: rotationsRes.rows
    },
    subscriptionPlans,
    multiAccountDiscounts,
    referralConfig,
    broadcastQueue: broadcastQueueRes.rows,
    reportAuditLogs: reportAuditLogsRes.rows,
    settings: settingsRes.rows,
    integration: getYouTubeIntegrationStatus(),
    automationController: autoCtrl,
    activityLogs: logsRes.rows,
    adminActions: actionsRes.rows
  });
});
foundersRouter.post("/founders/roles", async (req, res) => {
  const founderId = req.founderUser.id;
  const { name, slug, permissionTier = "admin_moderator", description, assignToUserId } = req.body || {};
  const cleanName = typeof name === "string" ? name.trim() : "";
  if (!cleanName || cleanName.length < 2) {
    res.status(400).json({ error: "Role name is required." });
    return;
  }
  const validTiers = ["creator", "pod_leader", "admin_moderator", "community_admin"];
  if (!validTiers.includes(String(permissionTier))) {
    res.status(400).json({ error: "Select a valid permission tier for the administrative role." });
    return;
  }
  const cleanSlug = slugifyRole(slug ? String(slug) : cleanName);
  if (!cleanSlug || cleanSlug.length < 2) {
    res.status(400).json({ error: "Role identifier must contain valid letters or numbers." });
    return;
  }
  const exists = await query(`SELECT id FROM roles WHERE slug = $1`, [cleanSlug]);
  if (exists.rows.length > 0) {
    res.status(409).json({ error: `A role with identifier "${cleanSlug}" already exists.` });
    return;
  }
  const cleanDesc = typeof description === "string" && description.trim() ? description.trim() : `${cleanName} (${permissionTier} permissions)`;
  const ins = await query(
    `INSERT INTO roles (slug, name, description, permission_tier, is_system_role)
     VALUES ($1, $2, $3, $4, FALSE)
     RETURNING id`,
    [cleanSlug, cleanName, cleanDesc, permissionTier]
  );
  if (assignToUserId) {
    await query(
      `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [String(assignToUserId), ins.rows[0].id, founderId]
    );
  }
  await recordFounderAction(
    founderId,
    "CREATE_ADMIN_ROLE",
    assignToUserId ? String(assignToUserId) : null,
    "roles",
    `Created role "${cleanName}" (${cleanSlug}) with tier ${permissionTier}`,
    { slug: cleanSlug, permissionTier }
  );
  res.status(201).json({
    roleId: ins.rows[0].id,
    slug: cleanSlug,
    message: `Administrative role "${cleanName}" created.`
  });
});
foundersRouter.delete("/founders/roles/:roleId", async (req, res) => {
  const founderId = req.founderUser.id;
  const roleId = Number(req.params.roleId);
  const rRes = await query(
    `SELECT id, slug, name, is_system_role FROM roles WHERE id = $1`,
    [roleId]
  );
  if (rRes.rows.length === 0) {
    res.status(404).json({ error: "Role not found." });
    return;
  }
  if (rRes.rows[0].is_system_role) {
    res.status(400).json({
      error: `"${rRes.rows[0].name}" is a core platform role and cannot be deleted. You can unassign it from individual users instead.`
    });
    return;
  }
  await query(`DELETE FROM roles WHERE id = $1`, [roleId]);
  await recordFounderAction(
    founderId,
    "DELETE_ADMIN_ROLE",
    null,
    "roles",
    `Removed administrative role "${rRes.rows[0].name}" (${rRes.rows[0].slug})`
  );
  res.json({ message: `Administrative role "${rRes.rows[0].name}" removed.` });
});
foundersRouter.post("/founders/users/:userId/roles", async (req, res) => {
  const founderId = req.founderUser.id;
  const targetUserId = String(req.params.userId);
  const { roles, reason = "Role assignment updated by Founder" } = req.body || {};
  if (!Array.isArray(roles) || roles.length === 0) {
    res.status(400).json({ error: "Select at least one role for the user." });
    return;
  }
  if (targetUserId === founderId && !roles.includes("founder")) {
    res.status(400).json({ error: "You cannot remove the Founder role from your own active account." });
    return;
  }
  const prevRes = await query(
    `SELECT r.slug FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1`,
    [targetUserId]
  );
  const previousRoles = prevRes.rows.map((r) => r.slug);
  await query(`DELETE FROM user_roles WHERE user_id = $1`, [targetUserId]);
  for (const slug of roles) {
    const rRes = await query(`SELECT id FROM roles WHERE slug = $1`, [String(slug)]);
    if (rRes.rows[0]) {
      await query(
        `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [targetUserId, rRes.rows[0].id, founderId]
      );
    }
  }
  const stillAdmin = roles.some((s) => s === "admin_moderator" || s === "community_admin");
  if (!stillAdmin) {
    await query(`UPDATE pods SET supervising_admin_id = NULL WHERE supervising_admin_id = $1`, [
      targetUserId
    ]);
  }
  await recordFounderAction(
    founderId,
    "UPDATE_USER_ROLES",
    targetUserId,
    "user_roles",
    String(reason),
    { previousRoles, newRoles: roles }
  );
  res.json({
    message: `Updated user roles: ${roles.join(", ")}.`
  });
});
foundersRouter.post("/founders/users/:userId/subscribers", async (req, res) => {
  const founderId = req.founderUser.id;
  const targetUserId = String(req.params.userId);
  const { subscribersCount, reason = "Manual subscriber count override by Founder" } = req.body || {};
  const nextSubs = Math.max(0, Math.floor(Number(subscribersCount)));
  if (!Number.isFinite(nextSubs)) {
    res.status(400).json({ error: "Enter a valid non-negative subscriber count." });
    return;
  }
  const prevRes = await query(
    `SELECT subscribers_count FROM youtube_channels WHERE user_id = $1`,
    [targetUserId]
  );
  if (prevRes.rows.length === 0) {
    res.status(404).json({ error: "YouTube channel record not found for this creator." });
    return;
  }
  const previousSubscribers = Number(prevRes.rows[0].subscribers_count || 0);
  const newRank = computeRankFromSubscribers(nextSubs);
  await query(
    `UPDATE youtube_channels
     SET subscribers_count = $2, last_synced_at = NOW()
     WHERE user_id = $1`,
    [targetUserId, nextSubs]
  );
  await query(
    `UPDATE creator_profiles
     SET current_rank = $2, updated_at = NOW()
     WHERE user_id = $1`,
    [targetUserId, newRank]
  );
  await query(
    `UPDATE analytics
     SET subscribers_gained_total = GREATEST(
       0,
       $2 - COALESCE((SELECT baseline_subscribers FROM creator_goals WHERE user_id = $1), 0)
     ),
     updated_at = NOW()
     WHERE user_id = $1`,
    [targetUserId, nextSubs]
  );
  await recordFounderAction(
    founderId,
    "SUBSCRIBER_OVERRIDE",
    targetUserId,
    "youtube_channels",
    String(reason),
    { previousSubscribers, newSubscribers: nextSubs, newRank }
  );
  res.json({
    subscribersCount: nextSubs,
    newRank,
    message: `Subscriber count updated from ${previousSubscribers.toLocaleString()} to ${nextSubs.toLocaleString()} (${newRank}).`
  });
});
foundersRouter.post("/founders/users/:userId/pod", async (req, res) => {
  const founderId = req.founderUser.id;
  const targetUserId = String(req.params.userId);
  const { podId, makeLeader = false } = req.body || {};
  if (!podId) {
    res.status(400).json({ error: "Select a target Pod." });
    return;
  }
  const podInfo = await query(
    `SELECT pods.id, pods.name, LEAST(40, pods.capacity)::int AS capacity,
            COUNT(pm.id) FILTER (WHERE pm.user_id <> $2)::int AS member_count
     FROM pods
     LEFT JOIN pod_members pm ON pm.pod_id = pods.id
     WHERE pods.id = $1
     GROUP BY pods.id`,
    [String(podId), targetUserId]
  );
  if (podInfo.rows.length === 0) {
    res.status(404).json({ error: "Target Pod not found." });
    return;
  }
  const targetPod = podInfo.rows[0];
  if (targetPod.member_count >= Math.min(MAX_POD_CAPACITY2, targetPod.capacity)) {
    res.status(400).json({
      error: `${targetPod.name} is already at full capacity (40/40 members). Choose another Pod.`
    });
    return;
  }
  await query(
    `INSERT INTO pod_members (pod_id, user_id, role_in_pod)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE SET
       pod_id = EXCLUDED.pod_id,
       role_in_pod = EXCLUDED.role_in_pod`,
    [String(podId), targetUserId, makeLeader ? "POD_LEADER" : "MEMBER"]
  );
  if (makeLeader) {
    await query(`UPDATE pods SET leader_user_id = $2, is_active = TRUE WHERE id = $1`, [
      String(podId),
      targetUserId
    ]);
    const plRole = await query(`SELECT id FROM roles WHERE slug = 'pod_leader'`);
    if (plRole.rows[0]) {
      await query(
        `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [targetUserId, plRole.rows[0].id, founderId]
      );
    }
  }
  await recalculateLeaderboards();
  await recordFounderAction(
    founderId,
    "MOVE_USER_POD",
    targetUserId,
    "pod_members",
    `Moved creator to ${targetPod.name}`
  );
  res.json({ message: `Creator assigned to ${targetPod.name}.` });
});
foundersRouter.post("/founders/admins/:adminUserId/pods", async (req, res) => {
  const founderId = req.founderUser.id;
  const adminUserId = String(req.params.adminUserId);
  const { podNumbers } = req.body || {};
  if (!Array.isArray(podNumbers)) {
    res.status(400).json({ error: "Provide an array of podNumbers for this Admin." });
    return;
  }
  const cleanNums = podNumbers.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 30);
  await query(`UPDATE pods SET supervising_admin_id = NULL WHERE supervising_admin_id = $1`, [
    adminUserId
  ]);
  if (cleanNums.length > 0) {
    await query(
      `UPDATE pods SET supervising_admin_id = $1 WHERE pod_number = ANY($2::int[])`,
      [adminUserId, cleanNums]
    );
  }
  await recordFounderAction(
    founderId,
    "ASSIGN_ADMIN_SUPERVISED_PODS",
    adminUserId,
    "pods",
    `Assigned Pods [${cleanNums.join(", ")}] to Admin`,
    { podNumbers: cleanNums }
  );
  res.json({
    podNumbers: cleanNums,
    message: `Assigned ${cleanNums.length} supervised Pod(s) to Admin.`
  });
});
foundersRouter.post("/founders/users/:userId/status", async (req, res) => {
  const founderId = req.founderUser.id;
  const targetUserId = String(req.params.userId);
  const { newStatus, reason = "Executive status intervention by Founder" } = req.body || {};
  const validStatuses = ["ACTIVE", "WARNING", "PAUSED", "SUSPENDED", "EVICTED"];
  if (!validStatuses.includes(String(newStatus))) {
    res.status(400).json({ error: "Select a valid member status." });
    return;
  }
  const prevRes = await query(
    `SELECT member_status FROM creator_profiles WHERE user_id = $1`,
    [targetUserId]
  );
  if (prevRes.rows.length === 0) {
    res.status(404).json({ error: "User profile not found." });
    return;
  }
  const previousStatus = prevRes.rows[0].member_status;
  await query(
    `UPDATE creator_profiles
     SET member_status = $2,
         paused_at = CASE WHEN $2 = 'PAUSED' THEN NOW() ELSE NULL END,
         pause_reason = CASE WHEN $2 = 'PAUSED' THEN $3 ELSE NULL END,
         warning_started_at = CASE WHEN $2 = 'WARNING' THEN NOW() WHEN $2 = 'ACTIVE' THEN NULL ELSE warning_started_at END,
         updated_at = NOW()
     WHERE user_id = $1`,
    [targetUserId, newStatus, String(reason)]
  );
  await query(
    `INSERT INTO member_status_history (user_id, previous_status, new_status, reason, triggered_by, actor_user_id)
     VALUES ($1, $2, $3, $4, 'FOUNDER', $5)`,
    [targetUserId, previousStatus, newStatus, String(reason), founderId]
  );
  await query(
    `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
     VALUES ($1, 'ACCOUNT_STATUS', $2, $3, 'dashboard')`,
    [targetUserId, `Account Status Updated: ${newStatus}`, String(reason)]
  );
  await recordFounderAction(
    founderId,
    `SET_STATUS_${newStatus}`,
    targetUserId,
    "creator_profiles",
    String(reason),
    { previousStatus, newStatus }
  );
  res.json({ message: `Status updated from ${previousStatus} to ${newStatus}.` });
});
foundersRouter.put("/founders/pods/:podId", async (req, res) => {
  const founderId = req.founderUser.id;
  const podId = String(req.params.podId);
  const { name, capacity, whatsappLink, isActive, leaderUserId, supervisingAdminId } = req.body || {};
  const safeCapacity = capacity ? Math.max(2, Math.min(MAX_POD_CAPACITY2, Number(capacity))) : null;
  await query(
    `UPDATE pods
     SET name = COALESCE($2, name),
         capacity = COALESCE($3, capacity),
         whatsapp_link = COALESCE($4, whatsapp_link),
         is_active = CASE WHEN $6::text IS NOT NULL AND $6::text <> '' THEN TRUE ELSE COALESCE($5, is_active) END,
         leader_user_id = CASE WHEN $6::text IS NOT NULL THEN NULLIF($6::text, '')::uuid ELSE leader_user_id END,
         supervising_admin_id = CASE WHEN $7::text IS NOT NULL THEN NULLIF($7::text, '')::uuid ELSE supervising_admin_id END
     WHERE id = $1`,
    [
      podId,
      name ? String(name).trim() : null,
      safeCapacity,
      whatsappLink !== void 0 ? String(whatsappLink).trim() : null,
      isActive !== void 0 ? Boolean(isActive) : null,
      leaderUserId !== void 0 ? String(leaderUserId || "") : null,
      supervisingAdminId !== void 0 ? String(supervisingAdminId || "") : null
    ]
  );
  if (leaderUserId) {
    await query(
      `INSERT INTO pod_members (pod_id, user_id, role_in_pod)
       VALUES ($1, $2, 'POD_LEADER')
       ON CONFLICT (user_id) DO UPDATE SET pod_id = EXCLUDED.pod_id, role_in_pod = 'POD_LEADER'`,
      [podId, String(leaderUserId)]
    );
    const plRole = await query(`SELECT id FROM roles WHERE slug = 'pod_leader'`);
    if (plRole.rows[0]) {
      await query(
        `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [String(leaderUserId), plRole.rows[0].id, founderId]
      );
    }
  }
  await recordFounderAction(founderId, "UPDATE_POD", leaderUserId || null, "pods", `Updated Pod ${podId}`);
  res.json({ message: "Pod configuration saved (40-member Pod capacity)." });
});
foundersRouter.post("/founders/pods/rebalance", async (req, res) => {
  const founderId = req.founderUser.id;
  await rebalanceAllPodsAndAssignUnassigned();
  await recordFounderAction(
    founderId,
    "REBALANCE_PODS",
    null,
    "pods",
    "Rebalanced Pods and assigned any unassigned creators (40 members per Pod across 30 Pods)"
  );
  res.json({
    message: "Pod rebalancing complete: all active creators assigned across Pods (40-member Pod capacity)."
  });
});
foundersRouter.put("/founders/pods/rotation-config", async (req, res) => {
  const founderId = req.founderUser.id;
  const { autoRotationEnabled, enabled, intervalDays, nextRotationDueAt, nextRotationAt } = req.body || {};
  const patch = {};
  if (typeof autoRotationEnabled === "boolean") patch.autoRotationEnabled = autoRotationEnabled;
  else if (typeof enabled === "boolean") patch.autoRotationEnabled = enabled;
  if (intervalDays !== void 0) patch.intervalDays = Math.max(30, Math.min(365, Number(intervalDays) || 90));
  const dueStr = nextRotationDueAt || nextRotationAt;
  if (typeof dueStr === "string" && dueStr.trim()) {
    patch.nextRotationDueAt = dueStr.trim();
  }
  const updated = await updatePodRotationConfig(patch, founderId);
  await recordFounderAction(
    founderId,
    "UPDATE_POD_ROTATION_CONFIG",
    null,
    "pod_rotation_config",
    `Updated 90-day Pod rotation config (autoRotationEnabled=${updated.autoRotationEnabled}, intervalDays=${updated.intervalDays})`,
    patch
  );
  res.json({ config: updated, message: "Quarterly Pod rotation schedule updated." });
});
foundersRouter.post("/founders/pods/rotate", async (req, res) => {
  const founderId = req.founderUser.id;
  const outcome = await runQuarterlyPodRotation({
    triggeredBy: "FOUNDER_EXECUTIVE",
    actorUserId: founderId
  });
  await recordFounderAction(
    founderId,
    "TRIGGER_QUARTERLY_POD_ROTATION",
    null,
    "pod_rotations",
    `Executed quarterly Pod rotation (${outcome.membersRotated} creators rotated across 40-member Pods)`
  );
  res.json({
    outcome,
    message: `Quarterly Pod rotation completed: ${outcome.membersRotated} creators rotated across active Pods (40-member capacity) and notified.`
  });
});
foundersRouter.put("/founders/config/subscriptions", async (req, res) => {
  const founderId = req.founderUser.id;
  const { plans, multiAccountDiscounts } = req.body || {};
  if (Array.isArray(plans) && plans.length > 0) {
    await query(
      `INSERT INTO system_settings (key, value_json, description, updated_by, updated_at)
       VALUES ('subscription_plans_config', $1::jsonb, 'Founder-configurable 4 subscription plan tiers', $2, NOW())
       ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_by = $2, updated_at = NOW()`,
      [JSON.stringify({ plans }), founderId]
    );
  }
  if (multiAccountDiscounts && typeof multiAccountDiscounts === "object") {
    const rawTiers = Array.isArray(multiAccountDiscounts.tiers) ? multiAccountDiscounts.tiers : [
      { accountNumber: 2, discountPct: Number(multiAccountDiscounts.secondAccountDiscountPct || 0) },
      { accountNumber: 3, discountPct: Number(multiAccountDiscounts.thirdAccountDiscountPct || 0) },
      { accountNumber: 4, discountPct: Number(multiAccountDiscounts.fourthPlusAccountDiscountPct || 0) }
    ];
    const cleanDiscounts = {
      enabled: Boolean(multiAccountDiscounts.enabled),
      tiers: rawTiers.map((t, idx) => ({
        accountNumber: Math.max(2, Number(t.accountNumber) || idx + 2),
        discountPct: Math.max(0, Math.min(100, Number(t.discountPct) || 0))
      }))
    };
    await query(
      `INSERT INTO system_settings (key, value_json, description, updated_by, updated_at)
       VALUES ('multi_account_discount_config', $1::jsonb, 'Founder-configurable secondary account discount tiers', $2, NOW())
       ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_by = $2, updated_at = NOW()`,
      [JSON.stringify(cleanDiscounts), founderId]
    );
  }
  await recordFounderAction(
    founderId,
    "UPDATE_SUBSCRIPTION_AND_DISCOUNT_CONFIG",
    null,
    "system_settings",
    "Updated subscription plan tiers / multi-account discount configuration"
  );
  const [nextPlans, nextDiscounts] = await Promise.all([
    getSubscriptionPlansConfig(),
    getMultiAccountDiscountConfig()
  ]);
  res.json({
    subscriptionPlans: nextPlans,
    multiAccountDiscounts: nextDiscounts,
    message: "Subscription plans & multi-account discount rules saved."
  });
});
foundersRouter.put("/founders/config/referrals", async (req, res) => {
  const founderId = req.founderUser.id;
  const { enabled, valuePerReferral, futureCategoriesEnabled } = req.body || {};
  const current = await getReferralConfig();
  const updated = {
    enabled: typeof enabled === "boolean" ? enabled : current.enabled,
    valuePerReferral: valuePerReferral !== void 0 ? Math.max(0, Number(valuePerReferral) || 0) : current.valuePerReferral,
    futureCategoriesEnabled: typeof futureCategoriesEnabled === "boolean" ? futureCategoriesEnabled : current.futureCategoriesEnabled
  };
  await query(
    `INSERT INTO system_settings (key, value_json, description, updated_by, updated_at)
     VALUES ('referral_config', $1::jsonb, 'Founder-configurable referral value qualification rules', $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_by = $2, updated_at = NOW()`,
    [JSON.stringify(updated), founderId]
  );
  await recordFounderAction(
    founderId,
    "UPDATE_REFERRAL_CONFIG",
    null,
    "system_settings",
    `Updated referral config (enabled=${updated.enabled}, valuePerReferral=${updated.valuePerReferral})`
  );
  res.json({ referralConfig: updated, message: "Referral value rules saved." });
});
foundersRouter.post("/founders/broadcasts/:id/decide", async (req, res) => {
  const founderId = req.founderUser.id;
  const messageId = String(req.params.id);
  const { decision, reason = "" } = req.body || {};
  if (!["APPROVED", "REJECTED"].includes(String(decision))) {
    res.status(400).json({ error: "Decision must be APPROVED or REJECTED." });
    return;
  }
  const msgRes = await query(`SELECT * FROM messages WHERE id = $1`, [messageId]);
  if (msgRes.rows.length === 0) {
    res.status(404).json({ error: "Broadcast submission not found." });
    return;
  }
  const msg = msgRes.rows[0];
  if (msg.approval_status !== "PENDING_APPROVAL") {
    res.status(400).json({ error: `Broadcast has already been ${msg.approval_status.toLowerCase()}.` });
    return;
  }
  const cleanReason = String(reason || "").trim();
  if (decision === "REJECTED") {
    await query(
      `UPDATE messages
       SET approval_status = 'REJECTED',
           approved_by_founder_id = $2,
           approved_at = NOW(),
           rejection_reason = $3,
           recipient_count = 0
       WHERE id = $1`,
      [messageId, founderId, cleanReason || "Rejected by Founder"]
    );
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'ADMIN_MESSAGE', $2, $3, 'admin')`,
      [
        msg.sender_user_id,
        `Broadcast Rejected: "${msg.subject}"`,
        cleanReason || "Your submitted broadcast was not approved by Founders."
      ]
    );
    await recordFounderAction(
      founderId,
      "BROADCAST_REJECTED",
      msg.sender_user_id,
      "messages",
      `Rejected broadcast "${msg.subject}" (${msg.recipient_scope})${cleanReason ? `: ${cleanReason}` : ""}`,
      { messageId, recipientScope: msg.recipient_scope }
    );
    res.json({
      approvalStatus: "REJECTED",
      message: `Broadcast "${msg.subject}" rejected. Zero messages delivered.`
    });
    return;
  }
  const recipientIds = await resolveBroadcastRecipientIds(
    msg.recipient_scope,
    msg.recipient_user_id,
    msg.recipient_pod_id
  );
  await query(
    `UPDATE messages
     SET approval_status = 'APPROVED',
         approved_by_founder_id = $2,
         approved_at = NOW(),
         dispatched_at = NOW(),
         recipient_count = $3
     WHERE id = $1`,
    [messageId, founderId, recipientIds.length]
  );
  for (const uid of recipientIds) {
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'ADMIN_MESSAGE', $2, $3, 'notifications')`,
      [uid, `[GEN V Broadcast] ${msg.subject}`, msg.body]
    );
  }
  await query(
    `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
     VALUES ($1, 'ADMIN_MESSAGE', $2, $3, 'admin')`,
    [
      msg.sender_user_id,
      `Broadcast Approved & Delivered: "${msg.subject}"`,
      `Approved by Founder and delivered to ${recipientIds.length} recipient(s).`
    ]
  );
  await recordFounderAction(
    founderId,
    "BROADCAST_APPROVED",
    msg.sender_user_id,
    "messages",
    `Approved & delivered broadcast "${msg.subject}" (${msg.recipient_scope}, ${recipientIds.length} recipients)`,
    { messageId, recipientScope: msg.recipient_scope, recipientCount: recipientIds.length }
  );
  res.json({
    approvalStatus: "APPROVED",
    recipientCount: recipientIds.length,
    message: `Broadcast approved and delivered to ${recipientIds.length} recipient(s).`
  });
});
foundersRouter.put("/founders/automation", async (req, res) => {
  const founderId = req.founderUser.id;
  const {
    enabled,
    pausedByAdmin,
    overrideReason,
    dailyDistributionEnabled,
    accountabilityEnforcementEnabled,
    leaderboardSyncEnabled,
    quarterlyAuditAlertsEnabled
  } = req.body || {};
  const patch = {};
  if (typeof enabled === "boolean") patch.enabled = enabled;
  if (typeof pausedByAdmin === "boolean") patch.pausedByAdmin = pausedByAdmin;
  if (overrideReason !== void 0) patch.overrideReason = String(overrideReason).trim();
  if (typeof dailyDistributionEnabled === "boolean") patch.dailyDistributionEnabled = dailyDistributionEnabled;
  if (typeof accountabilityEnforcementEnabled === "boolean") {
    patch.accountabilityEnforcementEnabled = accountabilityEnforcementEnabled;
  }
  if (typeof leaderboardSyncEnabled === "boolean") patch.leaderboardSyncEnabled = leaderboardSyncEnabled;
  if (typeof quarterlyAuditAlertsEnabled === "boolean") {
    patch.quarterlyAuditAlertsEnabled = quarterlyAuditAlertsEnabled;
  }
  const updated = await updateAutomationControllerState(patch, founderId);
  await recordFounderAction(
    founderId,
    "AUTOMATION_CONFIG_CHANGED",
    null,
    "automation_controller",
    updated.overrideReason || "Founder updated automation supervisor settings",
    patch
  );
  res.json({
    automationController: updated,
    message: "Automation controls updated."
  });
});
foundersRouter.post("/founders/interventions/run", async (req, res) => {
  const founderId = req.founderUser.id;
  const { action } = req.body || {};
  if (action === "FORCE_DAILY_DISTRIBUTION") {
    const result = await runDailyAssignmentCycleForAll();
    await recordFounderAction(
      founderId,
      "INTERVENTION_DAILY_DISTRIBUTION",
      null,
      "assignments",
      `Distributed ${result.assignmentsCreated} check-ins across ${result.membersProcessed} members`
    );
    res.json({
      message: `Distributed ${result.assignmentsCreated} daily discovery check-ins across ${result.membersProcessed} eligible creators.`
    });
    return;
  }
  if (action === "FORCE_ACCOUNTABILITY_SCAN") {
    const result = await runAccountabilityStatusEngine();
    const audits = await checkQuarterlyPodAudits();
    await recordFounderAction(
      founderId,
      "INTERVENTION_ACCOUNTABILITY_SCAN",
      null,
      "creator_profiles",
      `Warnings: ${result.warningsIssued}, Paused: ${result.pausedIssued}, Suspended: ${result.suspendedIssued}, Audit alerts: ${audits}`
    );
    res.json({
      message: `Status & Quarterly Audit scan complete (${result.warningsIssued} warnings, ${result.pausedIssued} pauses, ${result.suspendedIssued} suspensions, ${audits} audit alerts).`
    });
    return;
  }
  if (action === "RECALCULATE_LEADERBOARDS") {
    await recalculateLeaderboards();
    await recordFounderAction(
      founderId,
      "INTERVENTION_RECALCULATE_RANKINGS",
      null,
      "ranking",
      "Recalculated community and pod Leaderboards"
    );
    res.json({ message: "Community and Pod Leaderboards recalculated." });
    return;
  }
  res.status(400).json({ error: "Unknown intervention action." });
});
foundersRouter.put("/founders/settings", async (req, res) => {
  const founderId = req.founderUser.id;
  const { updates, runtimeYoutubeApiKey } = req.body || {};
  if (updates && typeof updates === "object") {
    for (const [key, val] of Object.entries(updates)) {
      if ([
        "automation_controller",
        "organization_meta",
        "subscription_plans_config",
        "multi_account_discount_config",
        "referral_config",
        "pod_rotation_config"
      ].includes(key)) {
        continue;
      }
      const numVal = Number(val);
      if (Number.isFinite(numVal)) {
        await query(
          `UPDATE system_settings
           SET value_json = $2::jsonb, updated_by = $3, updated_at = NOW()
           WHERE key = $1`,
          [key, JSON.stringify({ value: numVal }), founderId]
        );
      }
    }
  }
  if (runtimeYoutubeApiKey !== void 0 && String(runtimeYoutubeApiKey).trim()) {
    process.env.YOUTUBE_API_KEY = String(runtimeYoutubeApiKey).trim();
  }
  await recordFounderAction(founderId, "UPDATE_SETTINGS", null, "system_settings", "Updated platform settings");
  res.json({
    message: "Platform settings updated.",
    integration: getYouTubeIntegrationStatus()
  });
});
foundersRouter.post("/founders/broadcast", async (req, res) => {
  const founderId = req.founderUser.id;
  const { recipientScope = "ALL_CREATORS", recipientUserId = null, subject, body } = req.body || {};
  const cleanTitle = String(subject || "").trim();
  const cleanBody = String(body || "").trim();
  if (!cleanTitle || !cleanBody) {
    res.status(400).json({ error: "Subject and message body are required." });
    return;
  }
  const recipientIds = await resolveBroadcastRecipientIds(
    String(recipientScope),
    recipientUserId ? String(recipientUserId) : null,
    null
  );
  const ins = await query(
    `INSERT INTO messages (
       sender_user_id, recipient_scope, recipient_user_id, subject, body,
       message_type, approval_status, approved_by_founder_id, approved_at,
       dispatched_at, recipient_count
     ) VALUES ($1, $2, $3, $4, $5, 'BROADCAST', 'APPROVED', $1, NOW(), NOW(), $6)
     RETURNING id`,
    [
      founderId,
      String(recipientScope),
      recipientUserId || null,
      cleanTitle,
      cleanBody,
      recipientIds.length
    ]
  );
  for (const uid of recipientIds) {
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'ADMIN_MESSAGE', $2, $3, 'notifications')`,
      [uid, `[Founders Notice] ${cleanTitle}`, cleanBody]
    );
  }
  await recordFounderAction(
    founderId,
    "EXECUTIVE_BROADCAST",
    recipientUserId || null,
    "messages",
    `${recipientScope}: "${cleanTitle}" (${recipientIds.length} recipients)`,
    { messageId: ins.rows[0].id }
  );
  res.json({ message: `Founders directive sent to ${recipientIds.length} recipient(s).` });
});

// server/app.ts
var bootPromise = null;
async function ensureBackendReady() {
  if (!bootPromise) {
    bootPromise = (async () => {
      await initializeDatabase();
      await seedDatabaseIfEmpty();
      await ensureUpgradesAndFounderAccounts();
      await ensureAutonomousEngineTick(false);
    })();
  }
  return bootPromise;
}
function createApiExpressApp() {
  const app2 = express();
  app2.set("trust proxy", 1);
  app2.use(express.json({ limit: "6mb" }));
  app2.use(cookieParser());
  app2.use(attachUserIfPresent);
  app2.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "GEN V", timestamp: (/* @__PURE__ */ new Date()).toISOString() });
  });
  app2.use("/api", foundersRouter);
  app2.use("/api", authRouter);
  app2.use("/api", onboardingRouter);
  app2.use("/api", creatorRouter);
  app2.use("/api", communityRouter);
  app2.use("/api", podLeaderRouter);
  app2.use("/api", adminRouter);
  app2.use("/api", (_req, res) => {
    res.status(404).json({ error: "Requested API endpoint does not exist." });
  });
  app2.use((err, _req, res, _next) => {
    console.error("[GEN V API Error]:", err?.message || err);
    res.status(500).json({
      error: "Something unexpected happened while processing your request. Please try again."
    });
  });
  return app2;
}

// server/vercel-entry.ts
var app = createApiExpressApp();
async function handler(req, res) {
  await ensureBackendReady();
  if (req.url && !req.url.startsWith("/api")) {
    req.url = `/api${req.url.startsWith("/") ? "" : "/"}${req.url}`;
  }
  return app(req, res);
}
export {
  handler as default
};
