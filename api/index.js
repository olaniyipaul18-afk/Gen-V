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
var SCHEMA_SQL = "-- ============================================================================\n-- GEN V \u2014 Production PostgreSQL Schema\n-- ============================================================================\n\n-- 1. Core Identity & Roles\nCREATE TABLE IF NOT EXISTS users (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  email TEXT NOT NULL UNIQUE,\n  password_hash TEXT NOT NULL,\n  google_id TEXT UNIQUE,\n  supabase_auth_id UUID UNIQUE,\n  primary_account_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  account_sequence INTEGER NOT NULL DEFAULT 1,\n  email_verified BOOLEAN NOT NULL DEFAULT FALSE,\n  verification_token TEXT,\n  reset_token TEXT,\n  reset_token_expires TIMESTAMPTZ,\n  is_demo BOOLEAN NOT NULL DEFAULT FALSE,\n  last_login_at TIMESTAMPTZ,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS google_identities (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,\n  google_sub TEXT NOT NULL UNIQUE,\n  email TEXT NOT NULL,\n  email_verified BOOLEAN NOT NULL DEFAULT TRUE,\n  full_name TEXT NOT NULL DEFAULT '',\n  avatar_url TEXT,\n  scopes_granted TEXT NOT NULL DEFAULT 'openid email profile',\n  last_authenticated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS roles (\n  id SERIAL PRIMARY KEY,\n  slug TEXT NOT NULL UNIQUE,\n  name TEXT NOT NULL,\n  description TEXT NOT NULL,\n  permission_tier TEXT NOT NULL DEFAULT 'creator' CHECK (permission_tier IN ('creator', 'pod_leader', 'admin_moderator', 'community_admin', 'founder')),\n  is_system_role BOOLEAN NOT NULL DEFAULT FALSE,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS user_roles (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,\n  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (user_id, role_id)\n);\n\n-- 2. Profiles (with encrypted WhatsApp + optional Alternative phone & NDPA compliance)\nCREATE TABLE IF NOT EXISTS profiles (\n  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,\n  full_name TEXT NOT NULL,\n  display_name TEXT NOT NULL,\n  avatar_url TEXT,\n  country TEXT NOT NULL DEFAULT 'Nigeria',\n  city TEXT NOT NULL DEFAULT 'Lagos',\n  timezone TEXT NOT NULL DEFAULT 'Africa/Lagos',\n  bio TEXT DEFAULT '',\n  phone_encrypted TEXT,\n  phone_hash TEXT,\n  alt_phone_encrypted TEXT,\n  referred_by_phone TEXT,\n  date_of_birth DATE,\n  adult_confirmed BOOLEAN NOT NULL DEFAULT FALSE,\n  ndpa_consent BOOLEAN NOT NULL DEFAULT FALSE,\n  ndpa_consent_at TIMESTAMPTZ,\n  terms_accepted BOOLEAN NOT NULL DEFAULT FALSE,\n  terms_accepted_at TIMESTAMPTZ,\n  onboarding_step INTEGER NOT NULL DEFAULT 1,\n  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- 3. Tracks, Niches & Sub-Niches\nCREATE TABLE IF NOT EXISTS tracks (\n  id SERIAL PRIMARY KEY,\n  slug TEXT NOT NULL UNIQUE,\n  name TEXT NOT NULL,\n  description TEXT NOT NULL,\n  min_uploads_per_month INTEGER NOT NULL DEFAULT 4,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS niches (\n  id SERIAL PRIMARY KEY,\n  name TEXT NOT NULL UNIQUE,\n  slug TEXT NOT NULL UNIQUE,\n  category_group TEXT NOT NULL DEFAULT 'General',\n  is_active BOOLEAN NOT NULL DEFAULT TRUE,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS sub_niches (\n  id SERIAL PRIMARY KEY,\n  niche_id INTEGER NOT NULL REFERENCES niches(id) ON DELETE CASCADE,\n  name TEXT NOT NULL,\n  slug TEXT NOT NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (niche_id, slug)\n);\n\n-- 4. Creator Profiles, Niches, Skills, Goals & YouTube Channels\nCREATE TABLE IF NOT EXISTS creator_profiles (\n  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,\n  track_id INTEGER REFERENCES tracks(id) ON DELETE SET NULL,\n  primary_niche_id INTEGER REFERENCES niches(id) ON DELETE SET NULL,\n  posting_frequency_monthly INTEGER NOT NULL DEFAULT 4 CHECK (posting_frequency_monthly >= 1),\n  member_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (member_status IN ('ACTIVE', 'WARNING', 'PAUSED', 'SUSPENDED', 'EVICTED')),\n  warning_started_at TIMESTAMPTZ,\n  paused_at TIMESTAMPTZ,\n  pause_reason TEXT,\n  warnings_90d_count INTEGER NOT NULL DEFAULT 0,\n  current_streak INTEGER NOT NULL DEFAULT 0,\n  longest_streak INTEGER NOT NULL DEFAULT 0,\n  reciprocity_balance INTEGER NOT NULL DEFAULT 0,\n  referral_value_earned INTEGER NOT NULL DEFAULT 0,\n  current_rank TEXT NOT NULL DEFAULT 'New' CHECK (current_rank IN ('New', 'Spark', 'Riser', 'Builder', 'Trailblazer', 'Icon')),\n  membership_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION' CHECK (membership_status IN ('PENDING', 'PENDING_VERIFICATION', 'REJECTED', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'WAIVED', 'IN_PROGRESS')),\n  subscription_plan TEXT NOT NULL DEFAULT 'MONTHLY',\n  subscription_expires_at TIMESTAMPTZ,\n  membership_approved_at TIMESTAMPTZ,\n  target_completion_date DATE DEFAULT (CURRENT_DATE + INTERVAL '360 days'),\n  open_to_collab BOOLEAN NOT NULL DEFAULT TRUE,\n  open_to_mentor BOOLEAN NOT NULL DEFAULT FALSE,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS creator_niches (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  niche_id INTEGER NOT NULL REFERENCES niches(id) ON DELETE CASCADE,\n  sub_niche_id INTEGER REFERENCES sub_niches(id) ON DELETE SET NULL,\n  is_primary BOOLEAN NOT NULL DEFAULT FALSE,\n  UNIQUE (user_id, niche_id)\n);\n\nCREATE TABLE IF NOT EXISTS creator_skills (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  skill_name TEXT NOT NULL,\n  proficiency TEXT NOT NULL DEFAULT 'Intermediate',\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS creator_goals (\n  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,\n  baseline_subscribers INTEGER NOT NULL DEFAULT 0,\n  target_subscribers INTEGER NOT NULL DEFAULT 1000,\n  genv_subscribers_acquired INTEGER NOT NULL DEFAULT 0,\n  baseline_watch_hours INTEGER NOT NULL DEFAULT 0,\n  target_watch_hours INTEGER NOT NULL DEFAULT 4000,\n  baseline_shorts_views INTEGER NOT NULL DEFAULT 0,\n  baseline_videos_count INTEGER NOT NULL DEFAULT 0,\n  monthly_upload_goal INTEGER NOT NULL DEFAULT 4,\n  target_date DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '360 days'),\n  personal_why TEXT DEFAULT '',\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS youtube_channels (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,\n  channel_id TEXT,\n  channel_url TEXT NOT NULL,\n  channel_name TEXT NOT NULL,\n  channel_handle TEXT,\n  description TEXT DEFAULT '',\n  category TEXT DEFAULT 'Entertainment',\n  thumbnail_url TEXT,\n  verification_mode TEXT NOT NULL DEFAULT 'OAUTH_API' CHECK (verification_mode IN ('OAUTH_API', 'PUBLIC_API', 'MANUAL_ADMIN')),\n  verification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED')),\n  google_oauth_verified BOOLEAN NOT NULL DEFAULT FALSE,\n  oauth_token_encrypted TEXT,\n  verified_at TIMESTAMPTZ,\n  subscribers_count INTEGER NOT NULL DEFAULT 0,\n  baseline_subscribers INTEGER NOT NULL DEFAULT 0,\n  baseline_at TIMESTAMPTZ,\n  watch_hours INTEGER NOT NULL DEFAULT 0,\n  shorts_views INTEGER NOT NULL DEFAULT 0,\n  videos_count INTEGER NOT NULL DEFAULT 0,\n  last_synced_at TIMESTAMPTZ DEFAULT NOW(),\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- 5. Pods (with Quarterly Policy Audit Scheduling), Pod Members & Weekly Commitments\nCREATE TABLE IF NOT EXISTS pods (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  pod_number INTEGER NOT NULL UNIQUE,\n  name TEXT NOT NULL,\n  description TEXT NOT NULL DEFAULT '',\n  capacity INTEGER NOT NULL DEFAULT 40,\n  leader_user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  supervising_admin_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  whatsapp_link TEXT DEFAULT '',\n  focus_niches JSONB NOT NULL DEFAULT '[]'::jsonb,\n  cohort_cycle TEXT NOT NULL DEFAULT 'Cohort 1 \u2014 360-Day Cycle',\n  last_policy_audit_at TIMESTAMPTZ,\n  next_policy_audit_due_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '90 days'),\n  last_policy_audit_notes TEXT,\n  is_active BOOLEAN NOT NULL DEFAULT TRUE,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS pod_members (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  pod_id UUID NOT NULL REFERENCES pods(id) ON DELETE CASCADE,\n  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,\n  role_in_pod TEXT NOT NULL DEFAULT 'MEMBER' CHECK (role_in_pod IN ('MEMBER', 'POD_LEADER')),\n  flagged_inactive BOOLEAN NOT NULL DEFAULT FALSE,\n  flag_note TEXT,\n  flagged_at TIMESTAMPTZ,\n  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS commitments (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  week_start DATE NOT NULL,\n  daily_actions_target INTEGER NOT NULL DEFAULT 21,\n  daily_actions_completed INTEGER NOT NULL DEFAULT 0,\n  videos_target INTEGER NOT NULL DEFAULT 1,\n  videos_published INTEGER NOT NULL DEFAULT 0,\n  completion_pct NUMERIC(5,2) NOT NULL DEFAULT 0,\n  status TEXT NOT NULL DEFAULT 'ON_TRACK' CHECK (status IN ('ON_TRACK', 'AT_RISK', 'COMPLETED', 'MISSED')),\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (user_id, week_start)\n);\n\n-- 6. Daily Action Engine, Central Verification & Reciprocity Ledger\nCREATE TABLE IF NOT EXISTS assignments (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  cycle_date DATE NOT NULL DEFAULT CURRENT_DATE,\n  slot_number INTEGER NOT NULL DEFAULT 1 CHECK (slot_number BETWEEN 1 AND 10),\n  subscriber_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  target_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  target_channel_id UUID REFERENCES youtube_channels(id) ON DELETE SET NULL,\n  match_reason TEXT NOT NULL DEFAULT 'NICHE_ADJACENT' CHECK (match_reason IN ('NICHE_ADJACENT', 'POD_CROSS_POLLINATION', 'FAIR_ROTATION', 'MANUAL_ADMIN')),\n  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUBMITTED_PROOF', 'VERIFIED', 'FAILED', 'EXPIRED', 'CANCELLED')),\n  opened_channel BOOLEAN NOT NULL DEFAULT FALSE,\n  watched_sample BOOLEAN NOT NULL DEFAULT FALSE,\n  left_comment BOOLEAN NOT NULL DEFAULT FALSE,\n  deadline_utc TIMESTAMPTZ NOT NULL,\n  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,\n  completed_at TIMESTAMPTZ,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  CHECK (subscriber_user_id <> target_user_id)\n);\n\nCREATE TABLE IF NOT EXISTS assignment_actions (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,\n  actor_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  action_type TEXT NOT NULL,\n  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS verification_records (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  assignment_id UUID NOT NULL UNIQUE REFERENCES assignments(id) ON DELETE CASCADE,\n  method TEXT NOT NULL CHECK (method IN ('YOUTUBE_OAUTH_API', 'YOUTUBE_PUBLIC_API', 'CENTRAL_SYSTEM_VERIFIED', 'SCREENSHOT_PROOF', 'ADMIN_OVERRIDE')),\n  proof_reference TEXT DEFAULT '',\n  watched_video_title TEXT DEFAULT '',\n  comment_excerpt TEXT DEFAULT '',\n  screenshot_data_url TEXT,\n  status TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED')),\n  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,\n  reviewed_at TIMESTAMPTZ,\n  rejection_reason TEXT,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS reciprocity_ledger (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  assignment_id UUID REFERENCES assignments(id) ON DELETE SET NULL,\n  delta INTEGER NOT NULL,\n  balance_after INTEGER NOT NULL,\n  entry_type TEXT NOT NULL CHECK (entry_type IN ('OUTBOUND_COMPLETED', 'INBOUND_ASSIGNED', 'ADMIN_ADJUSTMENT', 'INITIAL_SEED')),\n  description TEXT NOT NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- 7. Member Status Timeline, Leave of Absence & Appeals\nCREATE TABLE IF NOT EXISTS member_status_history (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  previous_status TEXT NOT NULL,\n  new_status TEXT NOT NULL,\n  reason TEXT NOT NULL,\n  triggered_by TEXT NOT NULL CHECK (triggered_by IN ('AUTOMATION_ENGINE', 'ADMIN', 'MODERATOR', 'FOUNDER', 'POD_LEADER_FLAG', 'LEAVE_OF_ABSENCE', 'AUTO_RECOVERY')),\n  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS leave_requests (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  reason_category TEXT NOT NULL CHECK (reason_category IN ('ILLNESS', 'TRAVEL', 'EXAMS', 'FAMILY', 'PRODUCTION_BREAK', 'OTHER')),\n  reason_detail TEXT NOT NULL,\n  days_requested INTEGER NOT NULL CHECK (days_requested BETWEEN 1 AND 3),\n  start_date DATE NOT NULL,\n  end_date DATE NOT NULL,\n  status TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('PENDING', 'APPROVED', 'COMPLETED', 'REJECTED')),\n  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS appeals (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  status_at_appeal TEXT NOT NULL,\n  appeal_reason TEXT NOT NULL,\n  supporting_evidence TEXT DEFAULT '',\n  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'APPROVED', 'DENIED')),\n  decided_by UUID REFERENCES users(id) ON DELETE SET NULL,\n  decision_note TEXT,\n  decided_at TIMESTAMPTZ,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- 8. Analytics, Snapshots, Milestones, Achievements & Consistency Ranking\nCREATE TABLE IF NOT EXISTS analytics (\n  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,\n  current_subscribers INTEGER NOT NULL DEFAULT 0,\n  subscribers_gained_30d INTEGER NOT NULL DEFAULT 0,\n  subscribers_gained_total INTEGER NOT NULL DEFAULT 0,\n  watch_hours_total INTEGER NOT NULL DEFAULT 0,\n  watch_hours_30d INTEGER NOT NULL DEFAULT 0,\n  shorts_views_total INTEGER NOT NULL DEFAULT 0,\n  videos_published_total INTEGER NOT NULL DEFAULT 0,\n  videos_published_30d INTEGER NOT NULL DEFAULT 0,\n  completion_rate_pct NUMERIC(5,2) NOT NULL DEFAULT 100.0,\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS analytics_snapshots (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  snapshot_date DATE NOT NULL,\n  subscribers INTEGER NOT NULL DEFAULT 0,\n  watch_hours INTEGER NOT NULL DEFAULT 0,\n  shorts_views INTEGER NOT NULL DEFAULT 0,\n  videos_count INTEGER NOT NULL DEFAULT 0,\n  daily_actions_completed INTEGER NOT NULL DEFAULT 0,\n  UNIQUE (user_id, snapshot_date)\n);\n\nCREATE TABLE IF NOT EXISTS milestones (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  threshold INTEGER NOT NULL CHECK (threshold IN (100, 250, 500, 750, 1000)),\n  rank_name TEXT NOT NULL CHECK (rank_name IN ('Spark', 'Riser', 'Builder', 'Trailblazer', 'Icon')),\n  achieved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (user_id, threshold)\n);\n\nCREATE TABLE IF NOT EXISTS achievements (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  badge_slug TEXT NOT NULL,\n  badge_name TEXT NOT NULL,\n  badge_description TEXT NOT NULL,\n  awarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (user_id, badge_slug)\n);\n\nCREATE TABLE IF NOT EXISTS ranking (\n  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,\n  pod_id UUID REFERENCES pods(id) ON DELETE SET NULL,\n  consistency_score NUMERIC(6,2) NOT NULL DEFAULT 0,\n  community_rank_pos INTEGER NOT NULL DEFAULT 1,\n  pod_rank_pos INTEGER NOT NULL DEFAULT 1,\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- 9. Membership Subscriptions & Manual Bank Transfer Payment Submissions (4 Plans + Multi-Account Discount Support)\nCREATE TABLE IF NOT EXISTS subscription_payments (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  plan_code TEXT NOT NULL DEFAULT 'MONTHLY' CHECK (plan_code IN ('MONTHLY', 'QUARTERLY', 'SIX_MONTHS', 'ANNUAL')),\n  duration_days INTEGER NOT NULL DEFAULT 30,\n  base_amount_ngn INTEGER NOT NULL DEFAULT 1000,\n  savings_ngn INTEGER NOT NULL DEFAULT 0,\n  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0,\n  discount_amount_ngn INTEGER NOT NULL DEFAULT 0,\n  amount_ngn INTEGER NOT NULL DEFAULT 1000,\n  currency TEXT NOT NULL DEFAULT 'NGN',\n  provider TEXT NOT NULL DEFAULT 'MANUAL_BANK_TRANSFER' CHECK (provider IN ('MANUAL_BANK_TRANSFER', 'MANUAL_ADMIN')),\n  reference TEXT NOT NULL UNIQUE,\n  billing_period_start DATE NOT NULL DEFAULT CURRENT_DATE,\n  billing_period_end DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '30 days'),\n  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUCCESSFUL', 'PAID', 'FAILED', 'EXPIRED')),\n  verified_at TIMESTAMPTZ,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS payment_submissions (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  user_email TEXT NOT NULL,\n  plan_code TEXT NOT NULL CHECK (plan_code IN ('MONTHLY', 'QUARTERLY', 'SIX_MONTHS', 'ANNUAL')),\n  plan_label TEXT NOT NULL,\n  duration_days INTEGER NOT NULL DEFAULT 30 CHECK (duration_days > 0),\n  base_amount_ngn INTEGER NOT NULL DEFAULT 1000,\n  savings_ngn INTEGER NOT NULL DEFAULT 0,\n  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0,\n  discount_amount_ngn INTEGER NOT NULL DEFAULT 0,\n  amount_ngn INTEGER NOT NULL CHECK (amount_ngn >= 0),\n  currency TEXT NOT NULL DEFAULT 'NGN',\n  bank_name_snapshot TEXT NOT NULL,\n  bank_account_name_snapshot TEXT NOT NULL,\n  bank_account_number_snapshot TEXT NOT NULL,\n  receipt_storage_bucket TEXT NOT NULL DEFAULT 'payment-receipts',\n  receipt_storage_path TEXT NOT NULL,\n  receipt_file_name TEXT NOT NULL,\n  receipt_mime_type TEXT NOT NULL CHECK (receipt_mime_type IN ('image/jpeg', 'image/png', 'image/webp')),\n  receipt_size_bytes INTEGER NOT NULL CHECK (receipt_size_bytes > 0 AND receipt_size_bytes <= 5242880),\n  verification_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION' CHECK (verification_status IN ('PENDING_VERIFICATION', 'APPROVED', 'REJECTED')),\n  rejection_reason TEXT,\n  reviewed_by_founder_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  reviewed_at TIMESTAMPTZ,\n  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  CHECK ((verification_status <> 'REJECTED') OR (rejection_reason IS NOT NULL AND length(btrim(rejection_reason)) > 0)),\n  CHECK ((verification_status = 'PENDING_VERIFICATION') OR (reviewed_by_founder_id IS NOT NULL AND reviewed_at IS NOT NULL))\n);\n\nCREATE TABLE IF NOT EXISTS payment_verification_history (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  payment_submission_id UUID NOT NULL REFERENCES payment_submissions(id) ON DELETE CASCADE,\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  action TEXT NOT NULL CHECK (action IN ('SUBMITTED', 'RESUBMITTED', 'APPROVED', 'REJECTED')),\n  previous_status TEXT,\n  new_status TEXT NOT NULL CHECK (new_status IN ('PENDING_VERIFICATION', 'APPROVED', 'REJECTED')),\n  note TEXT NOT NULL DEFAULT '',\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS payment_receipt_blobs (\n  payment_submission_id UUID PRIMARY KEY REFERENCES payment_submissions(id) ON DELETE CASCADE,\n  encrypted_base64 TEXT NOT NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- 10. Academy, Events, Collaborations, Challenges & Discussions Tables (Preserved)\nCREATE TABLE IF NOT EXISTS training_programs (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  title TEXT NOT NULL,\n  category TEXT NOT NULL,\n  level TEXT NOT NULL DEFAULT 'All Creators',\n  duration_minutes INTEGER NOT NULL DEFAULT 45,\n  instructor_name TEXT NOT NULL,\n  instructor_role TEXT NOT NULL,\n  summary TEXT NOT NULL,\n  modules_json JSONB NOT NULL DEFAULT '[]'::jsonb,\n  enrolled_count INTEGER NOT NULL DEFAULT 0,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS program_enrollments (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  program_id UUID NOT NULL REFERENCES training_programs(id) ON DELETE CASCADE,\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  completed_modules JSONB NOT NULL DEFAULT '[]'::jsonb,\n  progress_pct INTEGER NOT NULL DEFAULT 0,\n  completed_at TIMESTAMPTZ,\n  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (program_id, user_id)\n);\n\nCREATE TABLE IF NOT EXISTS events (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  title TEXT NOT NULL,\n  event_type TEXT NOT NULL CHECK (event_type IN ('VIRTUAL_CONFERENCE', 'PHYSICAL_CONFERENCE', 'WORKSHOP', 'MASTERCLASS', 'POD_SYNC')),\n  location_or_link TEXT NOT NULL,\n  city TEXT NOT NULL DEFAULT 'Virtual / Pan-African',\n  starts_at TIMESTAMPTZ NOT NULL,\n  ends_at TIMESTAMPTZ NOT NULL,\n  host_name TEXT NOT NULL,\n  capacity INTEGER NOT NULL DEFAULT 500,\n  rsvp_count INTEGER NOT NULL DEFAULT 0,\n  description TEXT NOT NULL,\n  is_featured BOOLEAN NOT NULL DEFAULT FALSE,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS event_rsvps (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  status TEXT NOT NULL DEFAULT 'GOING' CHECK (status IN ('GOING', 'INTERESTED')),\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (event_id, user_id)\n);\n\nCREATE TABLE IF NOT EXISTS collaborations (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  creator_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  collab_type TEXT NOT NULL CHECK (collab_type IN ('COLLAB_REQUEST', 'MENTORSHIP_OFFER', 'MENTORSHIP_REQUEST', 'CREW_SWAP')),\n  title TEXT NOT NULL,\n  niche_id INTEGER REFERENCES niches(id) ON DELETE SET NULL,\n  location TEXT NOT NULL DEFAULT 'Remote / Any City',\n  description TEXT NOT NULL,\n  spots_available INTEGER NOT NULL DEFAULT 2,\n  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'MATCHED', 'CLOSED')),\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS collaboration_responses (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  collaboration_id UUID NOT NULL REFERENCES collaborations(id) ON DELETE CASCADE,\n  responder_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  pitch_message TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED')),\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (collaboration_id, responder_user_id)\n);\n\nCREATE TABLE IF NOT EXISTS challenges (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  title TEXT NOT NULL,\n  challenge_type TEXT NOT NULL,\n  description TEXT NOT NULL,\n  reward_description TEXT NOT NULL,\n  starts_at TIMESTAMPTZ NOT NULL,\n  ends_at TIMESTAMPTZ NOT NULL,\n  entries_count INTEGER NOT NULL DEFAULT 0,\n  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'UPCOMING', 'COMPLETED')),\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS challenge_entries (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  challenge_id UUID NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  video_or_asset_url TEXT NOT NULL,\n  submission_note TEXT NOT NULL,\n  votes_count INTEGER NOT NULL DEFAULT 1,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (challenge_id, user_id)\n);\n\nCREATE TABLE IF NOT EXISTS community_threads (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  author_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  category TEXT NOT NULL DEFAULT 'General',\n  title TEXT NOT NULL,\n  body TEXT NOT NULL,\n  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,\n  likes_count INTEGER NOT NULL DEFAULT 0,\n  replies_count INTEGER NOT NULL DEFAULT 0,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS community_replies (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  thread_id UUID NOT NULL REFERENCES community_threads(id) ON DELETE CASCADE,\n  author_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  body TEXT NOT NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- 11. Governance, Rules, Reports, Notifications, Broadcasts, Town Halls, Settings & Logs\nCREATE TABLE IF NOT EXISTS community_rules (\n  id SERIAL PRIMARY KEY,\n  version TEXT NOT NULL DEFAULT 'v1.0',\n  section_code TEXT NOT NULL UNIQUE,\n  title TEXT NOT NULL,\n  body TEXT NOT NULL,\n  is_active BOOLEAN NOT NULL DEFAULT TRUE,\n  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS rule_acceptances (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  rule_version TEXT NOT NULL DEFAULT 'v1.0',\n  accepted_username TEXT NOT NULL,\n  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (user_id, rule_version)\n);\n\nCREATE TABLE IF NOT EXISTS reports (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  reporter_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  target_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  category TEXT NOT NULL CHECK (category IN ('SPAM', 'HARASSMENT', 'FAKE_ACTIVITY', 'INAPPROPRIATE_CONTENT', 'IP_VIOLATION', 'RULE_VIOLATION', 'SYSTEM_ABUSE', 'POD_AUDIT_FLAG', 'OTHER')),\n  description TEXT NOT NULL,\n  evidence_url TEXT DEFAULT '',\n  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'DEFERRED', 'ESCALATED_TO_POD_LEADER', 'RESOLVED', 'DISMISSED')),\n  assigned_moderator_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  tagged_pod_leader_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  tagged_pod_id UUID REFERENCES pods(id) ON DELETE SET NULL,\n  tagged_at TIMESTAMPTZ,\n  tagged_by_admin_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  contacted_pod_leader_at TIMESTAMPTZ,\n  deferred_at TIMESTAMPTZ,\n  pod_leader_response TEXT,\n  pod_leader_responded_at TIMESTAMPTZ,\n  resolution_note TEXT,\n  sla_due_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '72 hours'),\n  resolved_at TIMESTAMPTZ,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS report_audit_logs (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  report_id UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,\n  reporter_user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  reported_user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  admin_user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  tagged_pod_leader_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  action_type TEXT NOT NULL,\n  previous_status TEXT,\n  new_status TEXT NOT NULL,\n  note TEXT DEFAULT '',\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS notifications (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  notif_type TEXT NOT NULL CHECK (notif_type IN ('DAILY_ASSIGNMENTS', 'DEADLINE_APPROACHING', 'MILESTONE_REACHED', 'WEEKLY_COMMITMENT', 'ACCOUNT_STATUS', 'ADMIN_MESSAGE', 'POD_ALERT', 'POD_ROTATION', 'REPORT_TAGGED', 'BROADCAST_APPROVAL', 'REFERRAL_REWARD', 'EVENT_REMINDER', 'LEADER_ALERT')),\n  title TEXT NOT NULL,\n  body TEXT NOT NULL,\n  action_tab TEXT DEFAULT 'dashboard',\n  is_read BOOLEAN NOT NULL DEFAULT FALSE,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS messages (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  sender_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  recipient_scope TEXT NOT NULL CHECK (recipient_scope IN ('INDIVIDUAL', 'INDIVIDUAL_CREATOR', 'INDIVIDUAL_POD_LEADER', 'POD', 'ALL_CREATORS', 'POD_LEADERS', 'ALL_POD_LEADERS', 'ADMINS')),\n  recipient_user_id UUID REFERENCES users(id) ON DELETE CASCADE,\n  recipient_pod_id UUID REFERENCES pods(id) ON DELETE CASCADE,\n  subject TEXT NOT NULL,\n  body TEXT NOT NULL,\n  message_type TEXT NOT NULL DEFAULT 'BROADCAST' CHECK (message_type IN ('QUERY', 'FLAG', 'BROADCAST', 'ENCOURAGEMENT')),\n  approval_status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (approval_status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED')),\n  approved_by_founder_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  approved_at TIMESTAMPTZ,\n  rejection_reason TEXT,\n  dispatched_at TIMESTAMPTZ,\n  recipient_count INTEGER NOT NULL DEFAULT 0,\n  email_delivery TEXT NOT NULL DEFAULT 'in_app' CHECK (email_delivery IN ('in_app', 'email', 'both')),\n  email_dispatched_at TIMESTAMPTZ,\n  email_dispatch_status TEXT,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- 12. Video Logs, Weekly Video Reviews, Referrals & Quarterly Pod Rotations\nCREATE TABLE IF NOT EXISTS video_logs (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  video_title TEXT NOT NULL,\n  video_url TEXT DEFAULT '',\n  published_at DATE NOT NULL DEFAULT CURRENT_DATE,\n  notes TEXT DEFAULT '',\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS weekly_video_reviews (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  week_start DATE NOT NULL,\n  review_slot INTEGER NOT NULL CHECK (review_slot IN (1, 2)),\n  scheduled_day_of_week INTEGER NOT NULL CHECK (scheduled_day_of_week BETWEEN 1 AND 7),\n  reviewer_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  target_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  target_channel_id UUID REFERENCES youtube_channels(id) ON DELETE SET NULL,\n  target_video_id UUID REFERENCES video_logs(id) ON DELETE SET NULL,\n  watched_video_title TEXT DEFAULT '',\n  constructive_feedback TEXT DEFAULT '',\n  key_takeaway TEXT DEFAULT '',\n  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'COMPLETED')),\n  completed_at TIMESTAMPTZ,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (reviewer_user_id, week_start, review_slot),\n  CHECK (reviewer_user_id <> target_user_id)\n);\n\nCREATE TABLE IF NOT EXISTS monthly_assignment_schedules (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  cycle_month TEXT NOT NULL,\n  cycle_start DATE NOT NULL,\n  cycle_end DATE NOT NULL,\n  total_target INTEGER NOT NULL DEFAULT 90 CHECK (total_target = 90),\n  fingerprint TEXT NOT NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (user_id, cycle_month),\n  UNIQUE (cycle_month, fingerprint)\n);\n\nCREATE TABLE IF NOT EXISTS schedule_day_targets (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  schedule_id UUID NOT NULL REFERENCES monthly_assignment_schedules(id) ON DELETE CASCADE,\n  day_date DATE NOT NULL,\n  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),\n  week_number INTEGER NOT NULL,\n  is_complete_week_day BOOLEAN NOT NULL DEFAULT TRUE,\n  subscriber_target INTEGER NOT NULL CHECK (subscriber_target BETWEEN 0 AND 5),\n  is_off_day BOOLEAN NOT NULL DEFAULT FALSE,\n  is_video_day BOOLEAN NOT NULL DEFAULT FALSE,\n  video_slot INTEGER CHECK (video_slot IN (1, 2)),\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  UNIQUE (schedule_id, day_date),\n  CHECK ((is_off_day AND subscriber_target = 0 AND is_video_day = FALSE)\n      OR (NOT is_off_day AND subscriber_target BETWEEN 1 AND 5)),\n  CHECK ((is_video_day AND video_slot IN (1, 2)) OR (NOT is_video_day AND video_slot IS NULL))\n);\n\nCREATE TABLE IF NOT EXISTS referrals (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  referrer_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  referred_user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,\n  referrer_phone_entered TEXT NOT NULL,\n  placed_in_referrer_pod BOOLEAN NOT NULL DEFAULT FALSE,\n  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUCCESSFUL', 'REJECTED')),\n  value_awarded INTEGER NOT NULL DEFAULT 0,\n  qualified_at TIMESTAMPTZ,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  CHECK (referrer_user_id <> referred_user_id)\n);\n\nCREATE TABLE IF NOT EXISTS pod_rotations (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  rotation_cycle_number INTEGER NOT NULL DEFAULT 1,\n  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  next_scheduled_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '90 days'),\n  triggered_by TEXT NOT NULL DEFAULT 'AUTOMATION_SCHEDULE',\n  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  members_rotated_count INTEGER NOT NULL DEFAULT 0,\n  pods_used_count INTEGER NOT NULL DEFAULT 0,\n  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb\n);\n\nCREATE TABLE IF NOT EXISTS pod_rotation_history (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  rotation_id UUID NOT NULL REFERENCES pod_rotations(id) ON DELETE CASCADE,\n  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  previous_pod_id UUID REFERENCES pods(id) ON DELETE SET NULL,\n  new_pod_id UUID NOT NULL REFERENCES pods(id) ON DELETE CASCADE,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS town_halls (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  title TEXT NOT NULL,\n  scheduled_at TIMESTAMPTZ NOT NULL,\n  summary TEXT NOT NULL,\n  defaulter_count INTEGER NOT NULL DEFAULT 0,\n  defaulters_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,\n  published_by UUID REFERENCES users(id) ON DELETE SET NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS admin_actions (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  admin_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  action_type TEXT NOT NULL,\n  target_user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  target_entity TEXT NOT NULL,\n  reason TEXT NOT NULL DEFAULT '',\n  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS system_settings (\n  key TEXT PRIMARY KEY,\n  value_json JSONB NOT NULL,\n  description TEXT NOT NULL,\n  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE TABLE IF NOT EXISTS activity_logs (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  event_type TEXT NOT NULL,\n  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- Waitlist Signups: prospective members who join before being invited to create an account\nCREATE TABLE IF NOT EXISTS waitlist_submissions (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  full_name TEXT NOT NULL,\n  email TEXT NOT NULL UNIQUE,\n  whatsapp_number TEXT NOT NULL,\n  referral_source TEXT NOT NULL CHECK (referral_source IN (\n    'Friends and Family',\n    'Social Media',\n    'WhatsApp Groups',\n    'Google Search',\n    'Online Advertisements',\n    'Blog or Online Articles',\n    'Events or Conferences',\n    'Influencer or Content Creator Referral',\n    'Other'\n  )),\n  -- Pay-now path: 'SKIP' just joins the waitlist; 'PAY_NOW' funnels the user into\n  -- account creation + payment immediately (waitlist details are always saved).\n  payment_intent TEXT NOT NULL DEFAULT 'SKIP' CHECK (payment_intent IN ('SKIP', 'PAY_NOW')),\n  -- Linked to the user account created from this waitlist entry (by email) when\n  -- the PAY_NOW path completes account creation.\n  linked_user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\n-- Email Dispatch Log: tracks every outbound email for idempotency, delivery status, and auditing\nCREATE TABLE IF NOT EXISTS email_logs (\n  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n  idempotency_key TEXT NOT NULL UNIQUE,\n  recipient_email TEXT NOT NULL,\n  recipient_user_id UUID REFERENCES users(id) ON DELETE SET NULL,\n  email_type TEXT NOT NULL,\n  related_entity_type TEXT,\n  related_entity_id TEXT,\n  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SENT', 'CAPTURED_MEMORY', 'SKIPPED_DISABLED', 'SKIPPED_UNCONFIGURED', 'SKIPPED_DUPLICATE', 'FAILED')),\n  provider TEXT,\n  message_id TEXT,\n  failure_reason TEXT,\n  attempts INTEGER NOT NULL DEFAULT 0,\n  retry_count INTEGER NOT NULL DEFAULT 0,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),\n  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n\nCREATE INDEX IF NOT EXISTS idx_email_logs_recipient ON email_logs(recipient_email, created_at DESC);\nCREATE INDEX IF NOT EXISTS idx_email_logs_type ON email_logs(email_type, status);\nCREATE INDEX IF NOT EXISTS idx_email_logs_user ON email_logs(recipient_user_id);\n\n-- Performance Indexes\nCREATE INDEX IF NOT EXISTS idx_assignments_subscriber_date ON assignments(subscriber_user_id, cycle_date);\nCREATE INDEX IF NOT EXISTS idx_assignments_target_date ON assignments(target_user_id, cycle_date);\nCREATE INDEX IF NOT EXISTS idx_assignments_status ON assignments(status);\nCREATE INDEX IF NOT EXISTS idx_pod_members_pod ON pod_members(pod_id);\nCREATE INDEX IF NOT EXISTS idx_creator_profiles_status ON creator_profiles(member_status);\nCREATE INDEX IF NOT EXISTS idx_creator_profiles_niche ON creator_profiles(primary_niche_id);\nCREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, is_read, created_at DESC);\nCREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, sla_due_at);\nCREATE INDEX IF NOT EXISTS idx_ledger_user ON reciprocity_ledger(user_id, created_at DESC);\nCREATE INDEX IF NOT EXISTS idx_activity_logs_user ON activity_logs(user_id, created_at DESC);\nCREATE INDEX IF NOT EXISTS idx_video_logs_user ON video_logs(user_id, published_at DESC);\nCREATE INDEX IF NOT EXISTS idx_weekly_reviews_reviewer ON weekly_video_reviews(reviewer_user_id, week_start);\nCREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_user_id, status);\nCREATE INDEX IF NOT EXISTS idx_profiles_phone_hash ON profiles(phone_hash);\nCREATE UNIQUE INDEX IF NOT EXISTS idx_youtube_channels_channel_id ON youtube_channels(channel_id) WHERE channel_id IS NOT NULL;\nCREATE UNIQUE INDEX IF NOT EXISTS idx_one_pending_payment_submission_per_user ON payment_submissions(user_id) WHERE verification_status = 'PENDING_VERIFICATION';\nCREATE INDEX IF NOT EXISTS idx_payment_submissions_status_submitted ON payment_submissions(verification_status, submitted_at DESC);\nCREATE INDEX IF NOT EXISTS idx_payment_submissions_user ON payment_submissions(user_id, submitted_at DESC);\nCREATE INDEX IF NOT EXISTS idx_payment_verification_history_submission ON payment_verification_history(payment_submission_id, created_at DESC);\nCREATE INDEX IF NOT EXISTS idx_users_primary_account ON users(primary_account_id);\nCREATE INDEX IF NOT EXISTS idx_monthly_schedules_user_cycle ON monthly_assignment_schedules(user_id, cycle_month);\nCREATE INDEX IF NOT EXISTS idx_schedule_day_targets_schedule ON schedule_day_targets(schedule_id, day_date);\nCREATE INDEX IF NOT EXISTS idx_schedule_day_targets_schedule_week ON schedule_day_targets(schedule_id, week_number);\n";
var RLS_SQL = "-- ============================================================================\n-- GEN V \u2014 Production PostgreSQL & Supabase Row Level Security (RLS) Policies\n-- Supports both server-side session context (app.current_user_id / app.current_user_role)\n-- and Supabase JWT claims (request.jwt.claim.sub / request.jwt.claims).\n-- ============================================================================\n\nDO $$\nBEGIN\n  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'genv_app') THEN\n    CREATE ROLE genv_app NOLOGIN;\n  END IF;\nEND\n$$;\n\nGRANT USAGE ON SCHEMA public TO genv_app;\nGRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO genv_app;\nGRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO genv_app;\n\n-- Helper functions for unified server + Supabase Auth RLS predicates\nCREATE OR REPLACE FUNCTION app_uid() RETURNS UUID AS $$\nDECLARE\n  raw_app TEXT;\n  raw_sub TEXT;\n  claims_json TEXT;\n  resolved_auth UUID;\n  mapped_uid UUID;\nBEGIN\n  raw_app := NULLIF(current_setting('app.current_user_id', true), '');\n  IF raw_app IS NOT NULL THEN\n    RETURN raw_app::UUID;\n  END IF;\n\n  raw_sub := NULLIF(current_setting('request.jwt.claim.sub', true), '');\n  IF raw_sub IS NULL THEN\n    claims_json := NULLIF(current_setting('request.jwt.claims', true), '');\n    IF claims_json IS NOT NULL THEN\n      raw_sub := NULLIF((claims_json::jsonb ->> 'sub'), '');\n    END IF;\n  END IF;\n\n  IF raw_sub IS NULL THEN\n    RETURN NULL;\n  END IF;\n\n  resolved_auth := raw_sub::UUID;\n  SELECT id INTO mapped_uid FROM users WHERE id = resolved_auth OR supabase_auth_id = resolved_auth LIMIT 1;\n  RETURN COALESCE(mapped_uid, resolved_auth);\nEXCEPTION WHEN OTHERS THEN\n  RETURN NULL;\nEND;\n$$ LANGUAGE plpgsql STABLE;\n\nCREATE OR REPLACE FUNCTION app_role() RETURNS TEXT AS $$\nDECLARE\n  explicit_role TEXT;\n  uid UUID;\n  has_founder BOOLEAN;\n  has_admin BOOLEAN;\n  has_leader BOOLEAN;\nBEGIN\n  explicit_role := NULLIF(current_setting('app.current_user_role', true), '');\n  IF explicit_role IS NOT NULL THEN\n    RETURN explicit_role;\n  END IF;\n\n  uid := app_uid();\n  IF uid IS NULL THEN\n    RETURN 'anonymous';\n  END IF;\n\n  SELECT\n    BOOL_OR(r.slug = 'founder'),\n    BOOL_OR(r.permission_tier IN ('community_admin', 'admin_moderator')),\n    BOOL_OR(r.slug = 'pod_leader')\n  INTO has_founder, has_admin, has_leader\n  FROM user_roles ur\n  JOIN roles r ON r.id = ur.role_id\n  WHERE ur.user_id = uid;\n\n  IF COALESCE(has_founder, FALSE) THEN RETURN 'founder'; END IF;\n  IF COALESCE(has_admin, FALSE) THEN RETURN 'community_admin'; END IF;\n  IF COALESCE(has_leader, FALSE) THEN RETURN 'pod_leader'; END IF;\n  RETURN 'creator';\nEND;\n$$ LANGUAGE plpgsql STABLE;\n\nCREATE OR REPLACE FUNCTION app_is_founder() RETURNS BOOLEAN AS $$\n  SELECT app_role() = 'founder';\n$$ LANGUAGE SQL STABLE;\n\nCREATE OR REPLACE FUNCTION app_is_admin() RETURNS BOOLEAN AS $$\n  SELECT app_role() IN ('admin_moderator', 'community_admin', 'founder');\n$$ LANGUAGE SQL STABLE;\n\n-- Enable RLS on sensitive tables\nALTER TABLE profiles ENABLE ROW LEVEL SECURITY;\nALTER TABLE google_identities ENABLE ROW LEVEL SECURITY;\nALTER TABLE youtube_channels ENABLE ROW LEVEL SECURITY;\nALTER TABLE creator_profiles ENABLE ROW LEVEL SECURITY;\nALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;\nALTER TABLE payment_submissions ENABLE ROW LEVEL SECURITY;\nALTER TABLE payment_verification_history ENABLE ROW LEVEL SECURITY;\nALTER TABLE payment_receipt_blobs ENABLE ROW LEVEL SECURITY;\nALTER TABLE subscription_payments ENABLE ROW LEVEL SECURITY;\nALTER TABLE reciprocity_ledger ENABLE ROW LEVEL SECURITY;\nALTER TABLE assignments ENABLE ROW LEVEL SECURITY;\nALTER TABLE verification_records ENABLE ROW LEVEL SECURITY;\nALTER TABLE reports ENABLE ROW LEVEL SECURITY;\nALTER TABLE admin_actions ENABLE ROW LEVEL SECURITY;\nALTER TABLE notifications ENABLE ROW LEVEL SECURITY;\n\n-- 1. Profiles\nDROP POLICY IF EXISTS profiles_select_policy ON profiles;\nCREATE POLICY profiles_select_policy ON profiles\n  FOR SELECT USING (app_uid() IS NOT NULL);\n\nDROP POLICY IF EXISTS profiles_modify_policy ON profiles;\nCREATE POLICY profiles_modify_policy ON profiles\n  FOR UPDATE USING (user_id = app_uid() OR app_is_admin())\n  WITH CHECK (user_id = app_uid() OR app_is_admin());\n\nDROP POLICY IF EXISTS profiles_insert_policy ON profiles;\nCREATE POLICY profiles_insert_policy ON profiles\n  FOR INSERT WITH CHECK (user_id = app_uid() OR app_is_admin());\n\n-- 2. Google Identities (strictly owner or Founder)\nDROP POLICY IF EXISTS google_identities_select_policy ON google_identities;\nCREATE POLICY google_identities_select_policy ON google_identities\n  FOR SELECT USING (user_id = app_uid() OR app_is_founder());\n\nDROP POLICY IF EXISTS google_identities_write_policy ON google_identities;\nCREATE POLICY google_identities_write_policy ON google_identities\n  FOR ALL USING (user_id = app_uid() OR app_is_founder())\n  WITH CHECK (user_id = app_uid() OR app_is_founder());\n\n-- 3. YouTube Channels\nDROP POLICY IF EXISTS youtube_channels_select_policy ON youtube_channels;\nCREATE POLICY youtube_channels_select_policy ON youtube_channels\n  FOR SELECT USING (app_uid() IS NOT NULL);\n\nDROP POLICY IF EXISTS youtube_channels_write_policy ON youtube_channels;\nCREATE POLICY youtube_channels_write_policy ON youtube_channels\n  FOR ALL USING (user_id = app_uid() OR app_is_founder())\n  WITH CHECK (user_id = app_uid() OR app_is_founder());\n\n-- 4. Creator Profiles & User Roles\nDROP POLICY IF EXISTS creator_profiles_select_policy ON creator_profiles;\nCREATE POLICY creator_profiles_select_policy ON creator_profiles\n  FOR SELECT USING (app_uid() IS NOT NULL);\n\nDROP POLICY IF EXISTS creator_profiles_modify_policy ON creator_profiles;\nCREATE POLICY creator_profiles_modify_policy ON creator_profiles\n  FOR UPDATE USING (user_id = app_uid() OR app_is_admin())\n  WITH CHECK (user_id = app_uid() OR app_is_admin());\n\nDROP POLICY IF EXISTS creator_profiles_insert_policy ON creator_profiles;\nCREATE POLICY creator_profiles_insert_policy ON creator_profiles\n  FOR INSERT WITH CHECK (user_id = app_uid() OR app_is_admin());\n\nDROP POLICY IF EXISTS user_roles_select_policy ON user_roles;\nCREATE POLICY user_roles_select_policy ON user_roles\n  FOR SELECT USING (user_id = app_uid() OR app_is_admin());\n\nDROP POLICY IF EXISTS user_roles_founder_write_policy ON user_roles;\nCREATE POLICY user_roles_founder_write_policy ON user_roles\n  FOR ALL USING (app_is_founder())\n  WITH CHECK (app_is_founder());\n\n-- 5. Payment Submissions, Verification History & Receipt Blobs\n--    STRICT RULE: Members can upload & view ONLY their own receipts.\n--    ONLY Founders can view all payment submissions and approve/reject payments.\n--    Admins and Pod Leaders CANNOT view other users' receipts or approve payments.\nDROP POLICY IF EXISTS payment_submissions_select_policy ON payment_submissions;\nCREATE POLICY payment_submissions_select_policy ON payment_submissions\n  FOR SELECT USING (user_id = app_uid() OR app_is_founder());\n\nDROP POLICY IF EXISTS payment_submissions_insert_policy ON payment_submissions;\nCREATE POLICY payment_submissions_insert_policy ON payment_submissions\n  FOR INSERT WITH CHECK (user_id = app_uid() AND verification_status = 'PENDING_VERIFICATION');\n\nDROP POLICY IF EXISTS payment_submissions_founder_update_policy ON payment_submissions;\nCREATE POLICY payment_submissions_founder_update_policy ON payment_submissions\n  FOR UPDATE USING (app_is_founder())\n  WITH CHECK (app_is_founder());\n\nDROP POLICY IF EXISTS payment_history_select_policy ON payment_verification_history;\nCREATE POLICY payment_history_select_policy ON payment_verification_history\n  FOR SELECT USING (user_id = app_uid() OR app_is_founder());\n\nDROP POLICY IF EXISTS payment_history_insert_policy ON payment_verification_history;\nCREATE POLICY payment_history_insert_policy ON payment_verification_history\n  FOR INSERT WITH CHECK (user_id = app_uid() OR app_is_founder());\n\nDROP POLICY IF EXISTS payment_blobs_select_policy ON payment_receipt_blobs;\nCREATE POLICY payment_blobs_select_policy ON payment_receipt_blobs\n  FOR SELECT USING (\n    app_is_founder()\n    OR EXISTS (\n      SELECT 1 FROM payment_submissions ps\n      WHERE ps.id = payment_receipt_blobs.payment_submission_id\n        AND ps.user_id = app_uid()\n    )\n  );\n\nDROP POLICY IF EXISTS payment_blobs_insert_policy ON payment_receipt_blobs;\nCREATE POLICY payment_blobs_insert_policy ON payment_receipt_blobs\n  FOR INSERT WITH CHECK (\n    app_is_founder()\n    OR EXISTS (\n      SELECT 1 FROM payment_submissions ps\n      WHERE ps.id = payment_receipt_blobs.payment_submission_id\n        AND ps.user_id = app_uid()\n    )\n  );\n\nDROP POLICY IF EXISTS subscription_payments_select_policy ON subscription_payments;\nCREATE POLICY subscription_payments_select_policy ON subscription_payments\n  FOR SELECT USING (user_id = app_uid() OR app_is_founder());\n\nDROP POLICY IF EXISTS subscription_payments_founder_write_policy ON subscription_payments;\nCREATE POLICY subscription_payments_founder_write_policy ON subscription_payments\n  FOR ALL USING (app_is_founder())\n  WITH CHECK (app_is_founder());\n\n-- 6. Reciprocity Ledger\nDROP POLICY IF EXISTS ledger_select_policy ON reciprocity_ledger;\nCREATE POLICY ledger_select_policy ON reciprocity_ledger\n  FOR SELECT USING (user_id = app_uid() OR app_is_admin());\n\nDROP POLICY IF EXISTS ledger_write_policy ON reciprocity_ledger;\nCREATE POLICY ledger_write_policy ON reciprocity_ledger\n  FOR ALL USING (app_is_admin())\n  WITH CHECK (app_is_admin());\n\n-- 7. Assignments\nDROP POLICY IF EXISTS assignments_select_policy ON assignments;\nCREATE POLICY assignments_select_policy ON assignments\n  FOR SELECT USING (\n    subscriber_user_id = app_uid()\n    OR target_user_id = app_uid()\n    OR app_is_admin()\n    OR (\n      app_role() = 'pod_leader'\n      AND EXISTS (\n        SELECT 1 FROM pods p\n        JOIN pod_members pm ON pm.pod_id = p.id\n        WHERE p.leader_user_id = app_uid()\n          AND pm.user_id = assignments.subscriber_user_id\n      )\n    )\n  );\n\n-- 8. Verification Records\nDROP POLICY IF EXISTS verification_select_policy ON verification_records;\nCREATE POLICY verification_select_policy ON verification_records\n  FOR SELECT USING (\n    app_is_admin()\n    OR EXISTS (\n      SELECT 1 FROM assignments a\n      WHERE a.id = verification_records.assignment_id\n        AND (\n          a.subscriber_user_id = app_uid()\n          OR EXISTS (\n            SELECT 1 FROM pods p\n            JOIN pod_members pm ON pm.pod_id = p.id\n            WHERE p.leader_user_id = app_uid() AND pm.user_id = a.subscriber_user_id\n          )\n        )\n    )\n  );\n\n-- 9. Reports\nDROP POLICY IF EXISTS reports_select_policy ON reports;\nCREATE POLICY reports_select_policy ON reports\n  FOR SELECT USING (\n    reporter_user_id = app_uid()\n    OR tagged_pod_leader_id = app_uid()\n    OR app_is_admin()\n  );\n\nDROP POLICY IF EXISTS reports_insert_policy ON reports;\nCREATE POLICY reports_insert_policy ON reports\n  FOR INSERT WITH CHECK (reporter_user_id = app_uid() OR app_is_admin());\n\n-- 10. Admin Actions (ONLY Founders can read audit trail)\nDROP POLICY IF EXISTS admin_actions_policy ON admin_actions;\nDROP POLICY IF EXISTS admin_actions_insert_policy ON admin_actions;\nDROP POLICY IF EXISTS admin_actions_founder_read_policy ON admin_actions;\nCREATE POLICY admin_actions_insert_policy ON admin_actions\n  FOR INSERT WITH CHECK (app_is_admin());\nCREATE POLICY admin_actions_founder_read_policy ON admin_actions\n  FOR SELECT USING (app_is_founder());\n\n-- 11. Notifications\nDROP POLICY IF EXISTS notifications_policy ON notifications;\nCREATE POLICY notifications_policy ON notifications\n  FOR ALL USING (user_id = app_uid() OR app_is_admin())\n  WITH CHECK (user_id = app_uid() OR app_is_admin());\n";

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
  const url = process.env.DATABASE_URL?.trim() || process.env.SUPABASE_DB_URL?.trim() || process.env.POSTGRES_URL?.trim() || process.env.POSTGRES_URL_NON_POOLING?.trim();
  return url || void 0;
}
function isExternalDatabaseConfigured() {
  return Boolean(resolveExternalDbUrl());
}
function getDbEngineName() {
  if (resolveExternalDbUrl()) {
    return "Supabase PostgreSQL (Production Cloud Pool)";
  }
  return process.env.VERCEL ? "PostgreSQL 19 (Ephemeral Serverless PGlite \u2014 Set DATABASE_URL for Supabase Persistence)" : "PostgreSQL 19 (Local Persistent PGlite)";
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
async function withTransaction(fn) {
  await ensureRawEngine();
  if (pgPool) {
    const client = await pgPool.connect();
    try {
      await client.query("BEGIN");
      const txQuery = async (sql, p = []) => {
        const res = await client.query(sql, p);
        return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
      };
      const result = await fn(txQuery);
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
    const txQuery = async (sql, p = []) => {
      const res = await tx.query(sql, p);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    };
    return fn(txQuery);
  });
}
var SAFE_MIGRATIONS_SQL = `
ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_slug_check;
ALTER TABLE roles ADD COLUMN IF NOT EXISTS permission_tier TEXT NOT NULL DEFAULT 'creator';
ALTER TABLE roles ADD COLUMN IF NOT EXISTS is_system_role BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE roles ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE users ADD COLUMN IF NOT EXISTS primary_account_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_sequence INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN IF NOT EXISTS supabase_auth_id UUID UNIQUE;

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

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS alt_phone_encrypted TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS phone_hash TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS referred_by_phone TEXT;

ALTER TABLE creator_profiles ADD COLUMN IF NOT EXISTS referral_value_earned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE creator_profiles ADD COLUMN IF NOT EXISTS subscription_plan TEXT NOT NULL DEFAULT 'MONTHLY';
ALTER TABLE creator_profiles ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ;
ALTER TABLE creator_profiles ALTER COLUMN membership_status SET DEFAULT 'PENDING_VERIFICATION';
ALTER TABLE creator_profiles DROP CONSTRAINT IF EXISTS creator_profiles_membership_status_check;
ALTER TABLE creator_profiles ADD CONSTRAINT creator_profiles_membership_status_check
  CHECK (membership_status IN ('PENDING', 'PENDING_VERIFICATION', 'REJECTED', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'WAIVED', 'IN_PROGRESS'));

ALTER TABLE youtube_channels ADD COLUMN IF NOT EXISTS google_oauth_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE youtube_channels ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE youtube_channels ADD COLUMN IF NOT EXISTS baseline_subscribers INTEGER NOT NULL DEFAULT 0;
ALTER TABLE youtube_channels ADD COLUMN IF NOT EXISTS baseline_at TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS idx_youtube_channels_channel_id ON youtube_channels(channel_id) WHERE channel_id IS NOT NULL;

-- GEN V programme progress: track verified GEN V-attributed subscriber acquisitions separately
-- from the creator's total YouTube channel subscriber count.
ALTER TABLE creator_goals ADD COLUMN IF NOT EXISTS genv_subscribers_acquired INTEGER NOT NULL DEFAULT 0;

-- Migrate existing accounts to the fixed 1,000-subscriber GEN V programme milestone.
-- Existing YouTube subscriber counts must NOT be credited towards GEN V progress.
UPDATE creator_goals SET target_subscribers = 1000 WHERE target_subscribers <> 1000;
UPDATE creator_goals SET genv_subscribers_acquired = 0;

-- Capture the initial YouTube subscriber baseline for existing connected channels
-- (using the current stored count as the baseline for channels that never had one).
UPDATE youtube_channels
SET baseline_subscribers = subscribers_count,
    baseline_at = COALESCE(baseline_at, verified_at, created_at, NOW())
WHERE baseline_subscribers = 0;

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
ALTER TABLE subscription_payments ALTER COLUMN provider SET DEFAULT 'MANUAL_BANK_TRANSFER';
ALTER TABLE subscription_payments DROP CONSTRAINT IF EXISTS subscription_payments_provider_check;
ALTER TABLE subscription_payments ADD CONSTRAINT subscription_payments_provider_check
  CHECK (provider IN ('MANUAL_BANK_TRANSFER', 'MANUAL_ADMIN'));
ALTER TABLE subscription_payments DROP CONSTRAINT IF EXISTS subscription_payments_status_check;
ALTER TABLE subscription_payments ADD CONSTRAINT subscription_payments_status_check
  CHECK (status IN ('PENDING', 'SUCCESSFUL', 'PAID', 'FAILED', 'EXPIRED'));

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

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_pending_payment_submission_per_user ON payment_submissions(user_id) WHERE verification_status = 'PENDING_VERIFICATION';
CREATE INDEX IF NOT EXISTS idx_payment_submissions_status_submitted ON payment_submissions(verification_status, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_submissions_user ON payment_submissions(user_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_verification_history_submission ON payment_verification_history(payment_submission_id, created_at DESC);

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
  CHECK (notif_type IN ('DAILY_ASSIGNMENTS', 'DEADLINE_APPROACHING', 'MILESTONE_REACHED', 'WEEKLY_COMMITMENT', 'ACCOUNT_STATUS', 'ADMIN_MESSAGE', 'POD_ALERT', 'POD_ROTATION', 'REPORT_TAGGED', 'BROADCAST_APPROVAL', 'REFERRAL_REWARD', 'EVENT_REMINDER', 'LEADER_ALERT'));

ALTER TABLE messages ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL';
ALTER TABLE messages ADD COLUMN IF NOT EXISTS approved_by_founder_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS dispatched_at TIMESTAMPTZ;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS recipient_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS email_delivery TEXT NOT NULL DEFAULT 'in_app' CHECK (email_delivery IN ('in_app', 'email', 'both'));
ALTER TABLE messages ADD COLUMN IF NOT EXISTS email_dispatched_at TIMESTAMPTZ;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS email_dispatch_status TEXT;
ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_recipient_scope_check;
ALTER TABLE messages ADD CONSTRAINT messages_recipient_scope_check
  CHECK (recipient_scope IN ('INDIVIDUAL', 'INDIVIDUAL_CREATOR', 'INDIVIDUAL_POD_LEADER', 'POD', 'ALL_CREATORS', 'POD_LEADERS', 'ALL_POD_LEADERS', 'ADMINS'));

ALTER TABLE verification_records DROP CONSTRAINT IF EXISTS verification_records_method_check;
ALTER TABLE verification_records ADD CONSTRAINT verification_records_method_check
  CHECK (method IN ('YOUTUBE_OAUTH_API', 'YOUTUBE_PUBLIC_API', 'CENTRAL_SYSTEM_VERIFIED', 'SCREENSHOT_PROOF', 'ADMIN_OVERRIDE'));
ALTER TABLE member_status_history DROP CONSTRAINT IF EXISTS member_status_history_triggered_by_check;
ALTER TABLE member_status_history ADD CONSTRAINT member_status_history_triggered_by_check
  CHECK (triggered_by IN ('AUTOMATION_ENGINE', 'ADMIN', 'MODERATOR', 'FOUNDER', 'POD_LEADER_FLAG', 'LEAVE_OF_ABSENCE', 'AUTO_RECOVERY'));

-- Waitlist payment-intent + account linking (pay-now flow)
ALTER TABLE waitlist_submissions ADD COLUMN IF NOT EXISTS payment_intent TEXT NOT NULL DEFAULT 'SKIP' CHECK (payment_intent IN ('SKIP', 'PAY_NOW'));
ALTER TABLE waitlist_submissions ADD COLUMN IF NOT EXISTS linked_user_id UUID REFERENCES users(id) ON DELETE SET NULL;

-- Launch-hold flag (founder-controlled activity freeze) + early-access payment cap
INSERT INTO system_settings (key, value_json, description)
VALUES ('activities_frozen', '{"value":true}', 'Founder-controlled launch hold. When TRUE, no daily assignments are generated and no member activity can be submitted until activities launch.')
ON CONFLICT (key) DO NOTHING;
INSERT INTO system_settings (key, value_json, description)
VALUES ('early_access_payment_limit', '{"value":50}', 'Maximum number of early-access creators allowed to pay before the waitlist payment window closes.')
ON CONFLICT (key) DO NOTHING;

-- Financial Records Archive (NDPA retention: payment/financial records retained
-- for 6 years after account deletion, with personal identifiers minimized).
-- This table intentionally has NO foreign key to users(id), so it survives the
-- account-deletion cascade. Directly-identifying fields (email, bank account
-- name/number, user_id) are NOT stored here \u2014 only the financial facts and the
-- storage reference to the receipt image (the audit proof).
CREATE TABLE IF NOT EXISTS financial_records_archive (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  record_kind TEXT NOT NULL CHECK (record_kind IN ('PAYMENT_SUBMISSION', 'SUBSCRIPTION_PAYMENT')),
  source_table TEXT NOT NULL,
  source_id UUID NOT NULL,
  archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  plan_code TEXT,
  plan_label TEXT,
  duration_days INTEGER,
  amount_ngn INTEGER,
  currency TEXT,
  provider TEXT,
  reference TEXT,
  verification_status TEXT,
  rejection_reason TEXT,
  submitted_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  billing_period_start DATE,
  billing_period_end DATE,
  receipt_storage_bucket TEXT,
  receipt_storage_path TEXT,
  receipt_file_name TEXT,
  receipt_mime_type TEXT,
  receipt_size_bytes INTEGER
);
CREATE INDEX IF NOT EXISTS idx_financial_records_archive_archived_at ON financial_records_archive (archived_at);

-- Monthly Randomized Daily Assignment System
-- Relax fixed video-review day constraint so video days can be derived from the subscriber calendar.
ALTER TABLE weekly_video_reviews DROP CONSTRAINT IF EXISTS weekly_video_reviews_scheduled_day_of_week_check;
ALTER TABLE weekly_video_reviews ADD CONSTRAINT weekly_video_reviews_scheduled_day_of_week_check
  CHECK (scheduled_day_of_week BETWEEN 1 AND 7);

CREATE TABLE IF NOT EXISTS monthly_assignment_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cycle_month TEXT NOT NULL,
  cycle_start DATE NOT NULL,
  cycle_end DATE NOT NULL,
  total_target INTEGER NOT NULL DEFAULT 90 CHECK (total_target = 90),
  fingerprint TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, cycle_month),
  UNIQUE (cycle_month, fingerprint)
);

CREATE TABLE IF NOT EXISTS schedule_day_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL REFERENCES monthly_assignment_schedules(id) ON DELETE CASCADE,
  day_date DATE NOT NULL,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  week_number INTEGER NOT NULL,
  is_complete_week_day BOOLEAN NOT NULL DEFAULT TRUE,
  subscriber_target INTEGER NOT NULL CHECK (subscriber_target BETWEEN 0 AND 5),
  is_off_day BOOLEAN NOT NULL DEFAULT FALSE,
  is_video_day BOOLEAN NOT NULL DEFAULT FALSE,
  video_slot INTEGER CHECK (video_slot IN (1, 2)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (schedule_id, day_date),
  CHECK ((is_off_day AND subscriber_target = 0 AND is_video_day = FALSE)
      OR (NOT is_off_day AND subscriber_target BETWEEN 1 AND 5)),
  CHECK ((is_video_day AND video_slot IN (1, 2)) OR (NOT is_video_day AND video_slot IS NULL))
);

CREATE INDEX IF NOT EXISTS idx_monthly_schedules_user_cycle ON monthly_assignment_schedules(user_id, cycle_month);
CREATE INDEX IF NOT EXISTS idx_schedule_day_targets_schedule ON schedule_day_targets(schedule_id, day_date);
CREATE INDEX IF NOT EXISTS idx_schedule_day_targets_schedule_week ON schedule_day_targets(schedule_id, week_number);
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
function generatePkcePair() {
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  return { codeVerifier, codeChallenge };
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

// server/services/scheduleService.ts
var MONTHLY_TOTAL_TARGET = 90;
var MIN_DAILY_TARGET = 0;
var MAX_DAILY_TARGET = 5;
var VIDEO_SLOTS_PER_WEEK = 2;
function mulberry32(seed) {
  let a = seed >>> 0;
  return function() {
    a |= 0;
    a = a + 1831565813 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function pad2(n) {
  return n < 10 ? `0${n}` : `${n}`;
}
function toDateStr(d) {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}
function isoDayOfWeek(dateStr) {
  const d = /* @__PURE__ */ new Date(`${dateStr}T00:00:00Z`);
  const dow = d.getUTCDay();
  return dow === 0 ? 7 : dow;
}
function getCycleBounds(date) {
  const d = date || /* @__PURE__ */ new Date();
  const cycle_month = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
  const cycle_start = `${cycle_month}-01`;
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  const cycle_end = `${cycle_month}-${pad2(lastDay)}`;
  return { cycle_month, cycle_start, cycle_end };
}
function addDays(dateStr, days) {
  const d = /* @__PURE__ */ new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return toDateStr(d);
}
function partitionIntoWeeks(cycleStart, cycleEnd) {
  const weeks = [];
  let current = null;
  let cursor = cycleStart;
  while (cursor <= cycleEnd) {
    const dow = isoDayOfWeek(cursor);
    if (dow === 1 || !current) {
      if (current) weeks.push(current);
      current = { weekStart: cursor, days: [], complete: false };
    }
    current.days.push(cursor);
    cursor = addDays(cursor, 1);
  }
  if (current) weeks.push(current);
  for (const w of weeks) {
    w.complete = w.days.length === 7;
  }
  return weeks;
}
function generateSchedulePattern(cycleBounds, seed) {
  const rand = mulberry32(seed);
  const weeks = partitionIntoWeeks(cycleBounds.cycle_start, cycleBounds.cycle_end);
  const dayRecords = [];
  const activeDays = [];
  for (let wi = 0; wi < weeks.length; wi++) {
    const week = weeks[wi];
    const isComplete = week.complete;
    if (isComplete) {
      const offIndex = Math.floor(rand() * 7);
      for (let di = 0; di < 7; di++) {
        const dateStr = week.days[di];
        const isOff = di === offIndex;
        const rec = {
          day_date: dateStr,
          day_of_week: isoDayOfWeek(dateStr),
          week_number: 0,
          // assigned below
          is_complete_week_day: true,
          subscriber_target: isOff ? 0 : 1,
          // provisional; distributed later
          is_off_day: isOff,
          is_video_day: false,
          video_slot: null
        };
        dayRecords.push(rec);
        if (!isOff) activeDays.push(rec);
      }
    } else {
      for (const dateStr of week.days) {
        const rec = {
          day_date: dateStr,
          day_of_week: isoDayOfWeek(dateStr),
          week_number: 0,
          is_complete_week_day: false,
          subscriber_target: 1,
          // provisional
          is_off_day: false,
          is_video_day: false,
          video_slot: null
        };
        dayRecords.push(rec);
        activeDays.push(rec);
      }
    }
  }
  let cw = 0;
  for (const rec of dayRecords) {
    if (rec.is_complete_week_day && rec.day_of_week === 1) {
      cw++;
    }
    if (rec.is_complete_week_day) {
      rec.week_number = cw;
    }
  }
  const A = activeDays.length;
  const total = MONTHLY_TOTAL_TARGET;
  if (A === 0 || total < A || total > MAX_DAILY_TARGET * A) {
    throw new Error(
      `Cannot generate schedule: active days ${A} cannot sum to ${total} within [1,${MAX_DAILY_TARGET}].`
    );
  }
  const remainder = total - A;
  const slots = [];
  for (let d = 0; d < A; d++) {
    for (let s = 0; s < 4; s++) slots.push({ dayIdx: d });
  }
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  const extras = new Array(A).fill(0);
  for (let k = 0; k < remainder; k++) {
    extras[slots[k].dayIdx]++;
  }
  for (let d = 0; d < A; d++) {
    activeDays[d].subscriber_target = 1 + extras[d];
  }
  const completeWeeks = /* @__PURE__ */ new Map();
  for (const rec of dayRecords) {
    if (rec.is_complete_week_day && !rec.is_off_day) {
      const arr = completeWeeks.get(rec.week_number) || [];
      arr.push(rec);
      completeWeeks.set(rec.week_number, arr);
    }
  }
  for (const [, arr] of completeWeeks) {
    const tiebreak = /* @__PURE__ */ new Map();
    for (const rec of arr) tiebreak.set(rec.day_date, rand());
    const sorted = [...arr].sort((a, b) => {
      if (a.subscriber_target !== b.subscriber_target) {
        return a.subscriber_target - b.subscriber_target;
      }
      return (tiebreak.get(a.day_date) ?? 0) - (tiebreak.get(b.day_date) ?? 0);
    });
    const chosen = sorted.slice(0, VIDEO_SLOTS_PER_WEEK);
    chosen[0].is_video_day = true;
    chosen[0].video_slot = 1;
    if (chosen[1]) {
      chosen[1].is_video_day = true;
      chosen[1].video_slot = 2;
    }
  }
  const fingerprint = [
    cycleBounds.cycle_month,
    ...dayRecords.map(
      (d) => `${d.day_of_week}:${d.subscriber_target}:${d.is_off_day ? 1 : 0}:${d.is_video_day ? d.video_slot : 0}`
    )
  ].join("|");
  const pattern = {
    cycle_month: cycleBounds.cycle_month,
    cycle_start: cycleBounds.cycle_start,
    cycle_end: cycleBounds.cycle_end,
    total_target: total,
    fingerprint,
    days: dayRecords
  };
  if (!validateSchedulePattern(pattern)) {
    throw new Error("Generated schedule failed validation \u2014 not saved.");
  }
  return pattern;
}
function validateSchedulePattern(pattern) {
  if (pattern.total_target !== MONTHLY_TOTAL_TARGET) return false;
  const total = pattern.days.reduce((s, d) => s + d.subscriber_target, 0);
  if (total !== MONTHLY_TOTAL_TARGET) {
    return false;
  }
  let prev = "";
  for (const d of pattern.days) {
    if (d.subscriber_target < MIN_DAILY_TARGET || d.subscriber_target > MAX_DAILY_TARGET) {
      return false;
    }
    if (d.day_date < pattern.cycle_start || d.day_date > pattern.cycle_end) return false;
    if (prev && d.day_date <= prev) return false;
    prev = d.day_date;
    if (d.is_off_day && d.subscriber_target !== 0) {
      return false;
    }
    if (!d.is_off_day && (d.subscriber_target < 1 || d.subscriber_target > MAX_DAILY_TARGET)) {
      return false;
    }
    if (d.is_off_day && d.is_video_day) {
      return false;
    }
    if (d.is_video_day && (d.video_slot === null || d.video_slot !== 1 && d.video_slot !== 2)) {
      return false;
    }
    if (!d.is_video_day && d.video_slot !== null) {
      return false;
    }
  }
  const weeks = /* @__PURE__ */ new Map();
  for (const d of pattern.days) {
    if (d.is_complete_week_day) {
      const arr = weeks.get(d.week_number) || [];
      arr.push(d);
      weeks.set(d.week_number, arr);
    }
  }
  for (const [, arr] of weeks) {
    if (arr.length !== 7) {
      return false;
    }
    const offDays = arr.filter((d) => d.is_off_day);
    if (offDays.length !== 1) {
      return false;
    }
    const active = arr.filter((d) => !d.is_off_day);
    if (active.length !== 6) {
      return false;
    }
    for (const a of active) {
      if (a.subscriber_target < 1 || a.subscriber_target > MAX_DAILY_TARGET) return false;
    }
    const videoDays = arr.filter((d) => d.is_video_day);
    if (videoDays.length !== VIDEO_SLOTS_PER_WEEK) {
      return false;
    }
    if (videoDays.some((d) => d.is_off_day)) {
      return false;
    }
    const sortedActive = [...active].sort((a, b) => a.subscriber_target - b.subscriber_target);
    const v1 = sortedActive[0].subscriber_target;
    const v1Days = active.filter((d) => d.subscriber_target === v1);
    let validVideoDates;
    if (v1Days.length >= VIDEO_SLOTS_PER_WEEK) {
      validVideoDates = new Set(v1Days.map((d) => d.day_date));
    } else {
      const v2 = sortedActive[1].subscriber_target;
      validVideoDates = new Set(
        active.filter((d) => d.subscriber_target === v1 || d.subscriber_target === v2).map((d) => d.day_date)
      );
      if (!videoDays.some((v) => v.day_date === v1Days[0].day_date)) {
        return false;
      }
    }
    for (const v of videoDays) {
      if (!validVideoDates.has(v.day_date)) {
        return false;
      }
    }
  }
  return true;
}
async function ensureMonthlySchedule(userId, cycleBounds) {
  const bounds = cycleBounds || await getCycleBounds();
  const existing = await query(
    `SELECT id FROM monthly_assignment_schedules
     WHERE user_id = $1 AND cycle_month = $2`,
    [userId, bounds.cycle_month]
  );
  if (existing.rows.length > 0) {
    return await getMonthlySchedule(userId, bounds.cycle_month);
  }
  const maxAttempts = 12;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const seed = hashString(`${userId}|${bounds.cycle_month}|${attempt}`);
    const pattern = generateSchedulePattern(bounds, seed);
    try {
      return await withTransaction(async (tx) => {
        const schedRes = await tx(
          `INSERT INTO monthly_assignment_schedules
             (user_id, cycle_month, cycle_start, cycle_end, total_target, fingerprint)
           VALUES ($1, $2, $3::date, $4::date, $5, $6)
           RETURNING id`,
          [userId, bounds.cycle_month, bounds.cycle_start, bounds.cycle_end, pattern.total_target, pattern.fingerprint]
        );
        const scheduleId = schedRes.rows[0].id;
        for (const d of pattern.days) {
          await tx(
            `INSERT INTO schedule_day_targets
               (schedule_id, day_date, day_of_week, week_number, is_complete_week_day,
                subscriber_target, is_off_day, is_video_day, video_slot)
             VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8, $9)`,
            [
              scheduleId,
              d.day_date,
              d.day_of_week,
              d.week_number,
              d.is_complete_week_day,
              d.subscriber_target,
              d.is_off_day,
              d.is_video_day,
              d.video_slot
            ]
          );
        }
        return {
          id: scheduleId,
          user_id: userId,
          cycle_month: bounds.cycle_month,
          cycle_start: bounds.cycle_start,
          cycle_end: bounds.cycle_end,
          total_target: pattern.total_target,
          fingerprint: pattern.fingerprint,
          days: pattern.days
        };
      });
    } catch (err) {
      const msg = String(err?.message || "");
      if (msg.includes("fingerprint") && attempt < maxAttempts - 1) {
        continue;
      }
      throw err;
    }
  }
  throw new Error("Failed to generate a unique monthly schedule after repeated attempts.");
}
async function getMonthlySchedule(userId, cycleMonth) {
  const bounds = cycleMonth ? { cycle_month: cycleMonth, cycle_start: "", cycle_end: "" } : getCycleBounds();
  const month = cycleMonth || bounds.cycle_month;
  const schedRes = await query(
    `SELECT id, cycle_month, cycle_start::text, cycle_end::text, total_target, fingerprint
     FROM monthly_assignment_schedules
     WHERE user_id = $1 AND cycle_month = $2`,
    [userId, month]
  );
  if (schedRes.rows.length === 0) return null;
  const sched = schedRes.rows[0];
  const daysRes = await query(
    `SELECT day_date::text, day_of_week, week_number, is_complete_week_day,
            subscriber_target, is_off_day, is_video_day, video_slot
     FROM schedule_day_targets
     WHERE schedule_id = $1
     ORDER BY day_date ASC`,
    [sched.id]
  );
  return {
    id: sched.id,
    user_id: userId,
    cycle_month: sched.cycle_month,
    cycle_start: sched.cycle_start,
    cycle_end: sched.cycle_end,
    total_target: sched.total_target,
    fingerprint: sched.fingerprint,
    days: daysRes.rows.map((d) => ({
      day_date: d.day_date,
      day_of_week: Number(d.day_of_week),
      week_number: Number(d.week_number),
      is_complete_week_day: Boolean(d.is_complete_week_day),
      subscriber_target: Number(d.subscriber_target),
      is_off_day: Boolean(d.is_off_day),
      is_video_day: Boolean(d.is_video_day),
      video_slot: d.video_slot === null ? null : Number(d.video_slot)
    }))
  };
}
async function getDaySubscriberTarget(userId, dateStr) {
  const bounds = getCycleBounds(/* @__PURE__ */ new Date(`${dateStr}T00:00:00Z`));
  const res = await query(
    `SELECT d.subscriber_target
     FROM schedule_day_targets d
     JOIN monthly_assignment_schedules s ON s.id = d.schedule_id
     WHERE s.user_id = $1 AND s.cycle_month = $2 AND d.day_date = $3::date`,
    [userId, bounds.cycle_month, dateStr]
  );
  if (res.rows.length === 0) return null;
  return Number(res.rows[0].subscriber_target);
}
async function getWeekVideoDays(userId, weekStart) {
  const bounds = getCycleBounds(/* @__PURE__ */ new Date(`${weekStart}T00:00:00Z`));
  const res = await query(
    `SELECT d.day_of_week, d.video_slot
     FROM schedule_day_targets d
     JOIN monthly_assignment_schedules s ON s.id = d.schedule_id
     WHERE s.user_id = $1 AND s.cycle_month = $2
       AND d.is_complete_week_day = TRUE
       AND d.is_video_day = TRUE
       AND d.day_date >= $3::date AND d.day_date <= ($3::date + INTERVAL '6 days')
     ORDER BY d.video_slot ASC`,
    [userId, bounds.cycle_month, weekStart]
  );
  if (res.rows.length === 0) return null;
  return res.rows.map((r) => ({ day_of_week: Number(r.day_of_week), video_slot: Number(r.video_slot) }));
}
async function getMonthlyProgress(userId, cycleMonth) {
  const bounds = getCycleBounds();
  const month = cycleMonth || bounds.cycle_month;
  const schedRes = await query(
    `SELECT s.cycle_start::text, s.cycle_end::text, s.total_target,
            (SELECT COUNT(DISTINCT d.week_number) FROM schedule_day_targets d
              WHERE d.schedule_id = s.id AND d.is_complete_week_day = TRUE AND d.week_number > 0) AS complete_weeks
     FROM monthly_assignment_schedules s
     WHERE s.user_id = $1 AND s.cycle_month = $2`,
    [userId, month]
  );
  if (schedRes.rows.length === 0) return null;
  const sched = schedRes.rows[0];
  const completeWeeks = Number(sched.complete_weeks || 0);
  const subRes = await query(
    `SELECT COUNT(*)::int AS cnt FROM assignments
     WHERE subscriber_user_id = $1
       AND cycle_date >= $2::date AND cycle_date <= $3::date
       AND status = 'VERIFIED'`,
    [userId, sched.cycle_start, sched.cycle_end]
  );
  const vidRes = await query(
    `SELECT COUNT(*)::int AS cnt FROM weekly_video_reviews
     WHERE reviewer_user_id = $1
       AND week_start >= $2::date AND week_start <= $3::date
       AND status = 'COMPLETED'`,
    [userId, sched.cycle_start, sched.cycle_end]
  );
  return {
    cycle_month: month,
    subscriber_target: Number(sched.total_target),
    subscriber_verified: subRes.rows[0]?.cnt || 0,
    complete_weeks: completeWeeks,
    videos_target: completeWeeks * VIDEO_SLOTS_PER_WEEK,
    videos_completed: vidRes.rows[0]?.cnt || 0
  };
}

// server/lib/supabase.ts
import { createClient } from "@supabase/supabase-js";
import ws from "ws";
var cachedAdminClient = null;
var cachedAnonClient = null;
function buildClientOptions() {
  return {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    },
    realtime: { transport: ws }
  };
}
function getSupabaseUrl() {
  return process.env.SUPABASE_URL?.trim() || process.env.VITE_SUPABASE_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
}
function getSupabaseAnonKey() {
  return process.env.SUPABASE_ANON_KEY?.trim() || process.env.VITE_SUPABASE_ANON_KEY?.trim() || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
}
function getSupabaseServiceRoleKey() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
}
function isSupabaseAuthConfigured() {
  return Boolean(getSupabaseUrl() && getSupabaseAnonKey());
}
function isSupabaseStorageConfigured() {
  return Boolean(getSupabaseUrl() && getSupabaseServiceRoleKey());
}
function getSupabaseAdminClient() {
  const url = getSupabaseUrl();
  const serviceKey = getSupabaseServiceRoleKey();
  if (!url || !serviceKey) return null;
  if (!cachedAdminClient) {
    cachedAdminClient = createClient(url, serviceKey, buildClientOptions());
  }
  return cachedAdminClient;
}
function getSupabaseAnonClient() {
  const url = getSupabaseUrl();
  const anonKey = getSupabaseAnonKey();
  if (!url || !anonKey) return null;
  if (!cachedAnonClient) {
    cachedAnonClient = createClient(url, anonKey, buildClientOptions());
  }
  return cachedAnonClient;
}
function getSupabaseInfrastructureStatus() {
  return {
    databaseConnected: isExternalDatabaseConfigured(),
    supabaseUrlConfigured: Boolean(getSupabaseUrl()),
    supabaseAuthConfigured: isSupabaseAuthConfigured(),
    supabasePrivateStorageConfigured: isSupabaseStorageConfigured(),
    receiptBucket: "payment-receipts"
  };
}

// server/services/youtube.ts
function isGoogleOAuthConfigured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}
function resolveProductionOrigin(requestOrigin) {
  const configured = process.env.PUBLIC_APP_URL?.trim() || process.env.APP_URL?.trim() || process.env.VITE_PUBLIC_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  if (requestOrigin && requestOrigin.trim()) {
    return requestOrigin.trim().replace(/\/+$/, "");
  }
  if (process.env.VERCEL_URL?.trim()) {
    return `https://${process.env.VERCEL_URL.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  return "http://localhost:3000";
}
function resolveGoogleRedirectUri(requestOrigin) {
  if (process.env.GOOGLE_REDIRECT_URI?.trim()) {
    return process.env.GOOGLE_REDIRECT_URI.trim();
  }
  const base = resolveProductionOrigin(requestOrigin);
  return `${base}/api/auth/google/callback`;
}
function getYouTubeIntegrationStatus() {
  const hasApiKey = Boolean(process.env.YOUTUBE_API_KEY?.trim());
  const hasDirectOAuth = isGoogleOAuthConfigured();
  const hasSupabaseOAuth = isSupabaseAuthConfigured();
  const oauthReady = hasDirectOAuth || hasSupabaseOAuth;
  return {
    youtubeDataApiConfigured: hasApiKey,
    googleOAuthConfigured: hasDirectOAuth,
    supabaseGoogleAuthConfigured: hasSupabaseOAuth,
    activeMode: hasDirectOAuth ? "GOOGLE_OIDC_PKCE" : hasSupabaseOAuth ? "SUPABASE_GOOGLE_OAUTH" : "UNCONFIGURED",
    summary: oauthReady ? "Real Google OAuth 2.0 (OpenID Connect + PKCE) and YouTube Data API v3 channel verification active." : "Awaiting production GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (or SUPABASE_URL + SUPABASE_ANON_KEY with Google provider enabled)."
  };
}
function buildGoogleOAuthUrl(params) {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId || !process.env.GOOGLE_CLIENT_SECRET?.trim()) {
    return null;
  }
  const redirectUri = resolveGoogleRedirectUri(params.requestOrigin);
  const isYouTubeStep = params.intent === "verify_youtube";
  const scopes = isYouTubeStep ? ["openid", "email", "profile", "https://www.googleapis.com/auth/youtube.readonly"] : ["openid", "email", "profile"];
  const search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: scopes.join(" "),
    state: params.state,
    nonce: params.nonce,
    code_challenge: params.codeChallenge,
    code_challenge_method: "S256",
    include_granted_scopes: "true"
  });
  if (isYouTubeStep) {
    search.set("access_type", "offline");
    search.set("prompt", "consent");
    if (params.loginHintEmail) {
      search.set("login_hint", params.loginHintEmail);
    }
  } else {
    search.set("prompt", "select_account");
  }
  return `https://accounts.google.com/o/oauth2/v2/auth?${search.toString()}`;
}
function decodeJwtPayloadUnsafe(jwtStr) {
  try {
    const parts = jwtStr.split(".");
    if (parts.length !== 3) return null;
    const raw = Buffer.from(parts[1], "base64url").toString("utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
async function fetchAuthenticatedYouTubeChannel(accessToken) {
  const ytUrl = new URL("https://www.googleapis.com/youtube/v3/channels");
  ytUrl.searchParams.set("part", "id,snippet,statistics,status");
  ytUrl.searchParams.set("mine", "true");
  if (process.env.YOUTUBE_API_KEY?.trim()) {
    ytUrl.searchParams.set("key", process.env.YOUTUBE_API_KEY.trim());
  }
  const ytResp = await fetch(ytUrl.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(1e4)
  });
  if (!ytResp.ok) {
    const errBody = await ytResp.text().catch(() => "");
    throw new Error(
      `YouTube Data API v3 channel verification failed (HTTP ${ytResp.status}). Ensure YouTube Data API v3 is enabled in Google Cloud Console and youtube.readonly permission was granted.${errBody ? "" : ""}`
    );
  }
  const ytJson = await ytResp.json();
  const ch = ytJson.items?.[0];
  if (!ch?.id) {
    throw new Error(
      "No accessible YouTube channel was found on the selected Google account. Please create a YouTube channel first or authorize the Google account that owns your channel."
    );
  }
  const rawCustom = String(ch.snippet?.customUrl || "").trim();
  const handle = rawCustom ? rawCustom.startsWith("@") ? rawCustom : `@${rawCustom}` : `@channel-${String(ch.id).slice(-6)}`;
  return {
    channelId: String(ch.id),
    channelUrl: rawCustom ? `https://www.youtube.com/${handle}` : `https://www.youtube.com/channel/${ch.id}`,
    channelName: String(ch.snippet?.title || "YouTube Channel").trim(),
    channelHandle: handle,
    description: String(ch.snippet?.description || "").trim(),
    thumbnailUrl: ch.snippet?.thumbnails?.medium?.url || ch.snippet?.thumbnails?.default?.url || void 0,
    subscribersCount: Math.max(0, Number(ch.statistics?.subscriberCount || 0)),
    videosCount: Math.max(0, Number(ch.statistics?.videoCount || 0)),
    viewsCount: Math.max(0, Number(ch.statistics?.viewCount || 0))
  };
}
async function refreshYouTubeChannelStats(params) {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth client credentials are not configured on the server.");
  }
  const refreshToken = decryptAtRest(params.refreshTokenEncrypted);
  if (!refreshToken) {
    throw new Error("No stored YouTube refresh token to re-sync from.");
  }
  const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken
    }).toString(),
    signal: AbortSignal.timeout(1e4)
  });
  if (!tokenResp.ok) {
    const errBody = await tokenResp.text().catch(() => "");
    throw new Error(`YouTube token refresh failed (${tokenResp.status}). ${errBody}`.trim());
  }
  const tokenData = await tokenResp.json();
  const accessToken = String(tokenData.access_token || "");
  if (!accessToken) {
    throw new Error("YouTube token refresh did not return an access token.");
  }
  const statsUrl = `https://www.googleapis.com/youtube/v3/channels?part=statistics&id=${encodeURIComponent(params.channelId)}`;
  const statsResp = await fetch(statsUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(8e3)
  });
  if (!statsResp.ok) {
    const errBody = await statsResp.text().catch(() => "");
    throw new Error(`YouTube channel stats fetch failed (${statsResp.status}). ${errBody}`.trim());
  }
  const statsJson = await statsResp.json();
  const item = statsJson.items?.[0];
  if (!item?.id) {
    throw new Error("YouTube channel not found or not accessible during re-sync.");
  }
  return {
    channelId: String(item.id),
    subscribersCount: Math.max(0, Number(item.statistics?.subscriberCount || 0)),
    videosCount: Math.max(0, Number(item.statistics?.videoCount || 0))
  };
}
async function fetchYouTubeChannelStatsByApiKey(channelId) {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("YouTube Data API v3 key (YOUTUBE_API_KEY) is not configured.");
  }
  const url = new URL("https://www.googleapis.com/youtube/v3/channels");
  url.searchParams.set("part", "statistics");
  url.searchParams.set("id", channelId);
  url.searchParams.set("key", apiKey);
  const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(8e3) });
  if (!resp.ok) {
    const errBody = await resp.text().catch(() => "");
    throw new Error(
      `YouTube channel stats fetch failed (${resp.status}). ${errBody}`.trim()
    );
  }
  const json = await resp.json();
  const item = json.items?.[0];
  if (!item?.id) {
    throw new Error("YouTube channel not found or not accessible via API key.");
  }
  return {
    channelId: String(item.id),
    subscribersCount: Math.max(0, Number(item.statistics?.subscriberCount || 0)),
    videosCount: Math.max(0, Number(item.statistics?.videoCount || 0))
  };
}
async function exchangeGoogleOAuthCode(params) {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth client credentials are not configured on the server.");
  }
  const redirectUri = resolveGoogleRedirectUri(params.requestOrigin);
  const body = new URLSearchParams({
    code: params.code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
    code_verifier: params.codeVerifier
  });
  const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(1e4)
  });
  if (!tokenResp.ok) {
    throw new Error(
      "Google OAuth authorization code exchange failed. Please initiate Google sign-in again."
    );
  }
  const tokenData = await tokenResp.json();
  const accessToken = String(tokenData.access_token || "");
  const idToken = String(tokenData.id_token || "");
  const refreshToken = String(tokenData.refresh_token || "");
  const grantedScope = String(tokenData.scope || "openid email profile");
  if (!accessToken || !idToken) {
    throw new Error("Google OAuth response did not include required OpenID Connect tokens.");
  }
  const idClaims = decodeJwtPayloadUnsafe(idToken);
  if (!idClaims) {
    throw new Error("Invalid OpenID Connect ID token format.");
  }
  const validIssuers = ["https://accounts.google.com", "accounts.google.com"];
  if (!validIssuers.includes(String(idClaims.iss || ""))) {
    throw new Error("OpenID Connect token issuer mismatch.");
  }
  if (String(idClaims.aud || "") !== clientId) {
    throw new Error("OpenID Connect token audience mismatch.");
  }
  if (Number(idClaims.exp || 0) * 1e3 < Date.now() - 3e4) {
    throw new Error("OpenID Connect ID token has expired.");
  }
  if (params.expectedNonce && String(idClaims.nonce || "") !== params.expectedNonce) {
    throw new Error("OpenID Connect nonce verification failed.");
  }
  const userResp = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(8e3)
  });
  if (!userResp.ok) {
    throw new Error("Could not retrieve verified Google OpenID profile.");
  }
  const profile = await userResp.json();
  const googleId = String(profile.sub || idClaims.sub || "").trim();
  const email = String(profile.email || idClaims.email || "").trim().toLowerCase();
  const emailVerified = Boolean(profile.email_verified ?? idClaims.email_verified ?? false);
  const fullName = String(profile.name || email.split("@")[0] || "Creator").trim();
  if (!googleId || !email) {
    throw new Error("Google account did not return a verified subject ID and email address.");
  }
  if (!emailVerified) {
    throw new Error("Your Google account email address must be verified before signing in.");
  }
  let youtubeChannel;
  if (params.requireYouTubeChannel) {
    if (!grantedScope.includes("youtube")) {
      throw new Error(
        "YouTube read-only permission was not granted. Please approve YouTube channel access on the Google consent screen to verify your channel."
      );
    }
    youtubeChannel = await fetchAuthenticatedYouTubeChannel(accessToken);
  }
  return {
    googleId,
    email,
    emailVerified,
    fullName,
    avatarUrl: profile.picture || idClaims.picture || void 0,
    scopesGranted: grantedScope,
    oauthTokenEncrypted: encryptAtRest(accessToken),
    refreshTokenEncrypted: refreshToken ? encryptAtRest(refreshToken) : null,
    youtubeChannel
  };
}
function parseChannelInput(raw) {
  const trimmed = raw.trim();
  const handleMatch = trimmed.match(/@([a-zA-Z0-9_.-]+)/);
  const channelIdMatch = trimmed.match(/channel\/(UC[a-zA-Z0-9_-]{20,})/);
  if (channelIdMatch) {
    return { channelId: channelIdMatch[1] };
  }
  if (handleMatch) {
    return { handle: `@${handleMatch[1]}` };
  }
  if (/^UC[a-zA-Z0-9_-]{20,}$/.test(trimmed)) {
    return { channelId: trimmed };
  }
  const slug = trimmed.replace(/^https?:\/\/(www\.)?youtube\.com\/?/i, "").replace(/\s+/g, "");
  return { handle: slug.startsWith("@") ? slug : `@${slug}` };
}
async function lookupYouTubeChannel(rawInput) {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "YouTube Data API v3 key (YOUTUBE_API_KEY) is not configured on the server."
    );
  }
  const parsed = parseChannelInput(rawInput);
  const url = new URL("https://www.googleapis.com/youtube/v3/channels");
  url.searchParams.set("part", "id,snippet,statistics");
  url.searchParams.set("key", apiKey);
  if (parsed.channelId) {
    url.searchParams.set("id", parsed.channelId);
  } else if (parsed.handle) {
    url.searchParams.set("forHandle", parsed.handle);
  }
  const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(8e3) });
  if (!resp.ok) {
    throw new Error("YouTube Data API v3 channel lookup request failed.");
  }
  const json = await resp.json();
  const item = json.items?.[0];
  if (!item?.id) {
    throw new Error("No public YouTube channel matched that URL or handle.");
  }
  const customUrl = String(item.snippet?.customUrl || "");
  const handle = customUrl ? customUrl.startsWith("@") ? customUrl : `@${customUrl}` : parsed.handle || `@channel-${String(item.id).slice(-6)}`;
  return {
    found: true,
    source: "YOUTUBE_DATA_API_V3",
    channelId: String(item.id),
    channelUrl: customUrl ? `https://www.youtube.com/${handle}` : `https://www.youtube.com/channel/${item.id}`,
    channelName: String(item.snippet?.title || handle),
    channelHandle: handle,
    description: String(item.snippet?.description || ""),
    thumbnailUrl: item.snippet?.thumbnails?.medium?.url,
    subscribersCount: Number(item.statistics?.subscriberCount || 0),
    videosCount: Number(item.statistics?.videoCount || 0),
    viewsCount: Number(item.statistics?.viewCount || 0),
    note: "Fetched live via YouTube Data API v3."
  };
}
async function verifyCentralYouTubeSubscription(params) {
  if (!params.openedChannel) {
    return {
      verified: false,
      method: "CENTRAL_SYSTEM_VERIFIED",
      auditNote: "Channel link not opened yet.",
      errorMessage: "Please open the assigned YouTube channel first before confirming your discovery check-in."
    };
  }
  return {
    verified: true,
    method: "CENTRAL_SYSTEM_VERIFIED",
    auditNote: "Verified centrally via GEN V Discovery Engine."
  };
}

// server/services/engine.ts
async function getRootPrimaryAccountId(userId) {
  const res = await query(
    `SELECT COALESCE(primary_account_id, id)::text AS root_id FROM users WHERE id = $1`,
    [userId]
  );
  return res.rows[0]?.root_id || userId;
}
var MILESTONE_TIERS = [
  { threshold: 100, rank: "Spark" },
  { threshold: 250, rank: "Riser" },
  { threshold: 500, rank: "Builder" },
  { threshold: 750, rank: "Trailblazer" },
  { threshold: 1e3, rank: "Icon" }
];
var DEFAULT_BANK_TRANSFER_CONFIG = {
  accountName: "House Of Creations Business Network",
  bankName: "Moniepoint",
  accountNumber: "6289509752",
  instructions: "Make payment to the bank account displayed above. After completing your transfer, upload a screenshot of your successful payment for verification."
};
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
  return "New";
}
async function getSystemConfig() {
  const res = await query("SELECT key, value_json FROM system_settings");
  const map = {};
  for (const r of res.rows) {
    map[r.key] = r.value_json;
  }
  const rawPodCap = Number(map.pod_capacity?.value ?? MAX_POD_CAPACITY);
  const activitiesFrozen = map.activities_frozen?.value === void 0 ? true : Boolean(map.activities_frozen.value);
  return {
    dailyAssignmentsCount: Number(map.daily_assignments_count?.value ?? 1),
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
    cycleDays: Number(map.cycle_days?.value ?? 365),
    auditIntervalDays: Number(map.audit_interval_days?.value ?? 90),
    activitiesFrozen,
    earlyAccessPaymentLimit: Number(map.early_access_payment_limit?.value ?? 50)
  };
}
async function isActivitiesFrozen() {
  const cfg = await getSystemConfig();
  return cfg.activitiesFrozen === true;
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
async function getBankTransferConfig() {
  const res = await query(
    `SELECT value_json FROM system_settings WHERE key = 'bank_transfer_config'`
  );
  const stored = res.rows[0]?.value_json || {};
  return {
    accountName: String(stored.accountName || "").trim() || process.env.BANK_ACCOUNT_NAME?.trim() || DEFAULT_BANK_TRANSFER_CONFIG.accountName,
    bankName: String(stored.bankName || "").trim() || process.env.BANK_NAME?.trim() || DEFAULT_BANK_TRANSFER_CONFIG.bankName,
    accountNumber: String(stored.accountNumber || "").trim() || process.env.BANK_ACCOUNT_NUMBER?.trim() || DEFAULT_BANK_TRANSFER_CONFIG.accountNumber,
    instructions: String(stored.instructions || "").trim() || process.env.BANK_TRANSFER_INSTRUCTIONS?.trim() || DEFAULT_BANK_TRANSFER_CONFIG.instructions
  };
}
async function updateBankTransferConfig(patch, updatedByUserId) {
  const current = await getBankTransferConfig();
  const next = {
    accountName: String(patch.accountName ?? current.accountName).trim() || DEFAULT_BANK_TRANSFER_CONFIG.accountName,
    bankName: String(patch.bankName ?? current.bankName).trim() || DEFAULT_BANK_TRANSFER_CONFIG.bankName,
    accountNumber: String(patch.accountNumber ?? current.accountNumber).trim() || DEFAULT_BANK_TRANSFER_CONFIG.accountNumber,
    instructions: String(patch.instructions ?? current.instructions).trim() || DEFAULT_BANK_TRANSFER_CONFIG.instructions
  };
  await query(
    `INSERT INTO system_settings (key, value_json, description, updated_by, updated_at)
     VALUES ('bank_transfer_config', $1::jsonb, 'Configurable manual bank transfer destination account details', $2, NOW())
     ON CONFLICT (key) DO UPDATE SET
       value_json = EXCLUDED.value_json,
       updated_by = $2,
       updated_at = NOW()`,
    [JSON.stringify(next), updatedByUserId || null]
  );
  return next;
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
async function syncGenVProgress(userId) {
  const res = await query(
    `SELECT genv_subscribers_acquired, target_subscribers FROM creator_goals WHERE user_id = $1`,
    [userId]
  );
  const acquired = Math.max(0, Number(res.rows[0]?.genv_subscribers_acquired ?? 0));
  await query(
    `UPDATE creator_goals SET target_subscribers = 1000 WHERE user_id = $1 AND target_subscribers <> 1000`,
    [userId]
  );
  return acquired;
}
async function recordGenVAcquiredSubscribers(userId, count = 1) {
  const added = Math.max(0, Math.floor(count) || 1);
  const res = await query(
    `UPDATE creator_goals
       SET genv_subscribers_acquired = GREATEST(0, COALESCE(genv_subscribers_acquired, 0) + $2),
           target_subscribers = 1000,
           updated_at = NOW()
     WHERE user_id = $1
     RETURNING genv_subscribers_acquired, target_subscribers`,
    [userId, added]
  );
  const row = res.rows[0];
  const genvAcquired = Math.max(0, Number(row?.genv_subscribers_acquired ?? 0));
  const targetSubs = Math.max(0, Number(row?.target_subscribers ?? 1e3));
  await syncMilestonesAndRank(userId, genvAcquired);
  return { genvAcquired, targetSubs };
}
var YOUTUBE_RESYNC_INTERVAL_MS = 24 * 60 * 60 * 1e3;
var YOUTUBE_RESYNC_SETTING_KEY = "youtube_stats_last_resync_at";
async function resyncYouTubeChannelStats(force = false) {
  const lastRunRes = await query(
    `SELECT value_json FROM system_settings WHERE key = $1`,
    [YOUTUBE_RESYNC_SETTING_KEY]
  );
  const lastRunIso = lastRunRes.rows[0]?.value_json?.value;
  const lastRunMs = lastRunIso ? Date.parse(String(lastRunIso)) : 0;
  if (!force && lastRunMs > 0 && Date.now() - lastRunMs < YOUTUBE_RESYNC_INTERVAL_MS) {
    return { synced: 0, failed: 0, skipped: true };
  }
  const channels = await query(
    `SELECT id, channel_id, oauth_token_encrypted
     FROM youtube_channels
     WHERE google_oauth_verified = TRUE
       AND channel_id IS NOT NULL
     ORDER BY id ASC`
  );
  const apiKeyConfigured = Boolean(process.env.YOUTUBE_API_KEY?.trim());
  let synced = 0;
  let failed = 0;
  for (const ch of channels.rows) {
    try {
      let stats;
      if (apiKeyConfigured) {
        stats = await fetchYouTubeChannelStatsByApiKey(ch.channel_id);
      } else if (ch.oauth_token_encrypted) {
        stats = await refreshYouTubeChannelStats({
          channelId: ch.channel_id,
          refreshTokenEncrypted: ch.oauth_token_encrypted
        });
      } else {
        failed++;
        continue;
      }
      await query(
        `UPDATE youtube_channels
         SET subscribers_count = $2, videos_count = $3, last_synced_at = NOW()
         WHERE id = $1`,
        [ch.id, stats.subscribersCount, stats.videosCount]
      );
      synced++;
    } catch (err) {
      console.error(
        `[YouTube Resync] channel ${ch.channel_id} re-sync failed:`,
        err?.message || err
      );
      failed++;
    }
  }
  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ($1, $2::jsonb, 'Last successful YouTube channel statistics re-sync timestamp')
     ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_at = NOW()`,
    [YOUTUBE_RESYNC_SETTING_KEY, JSON.stringify({ value: (/* @__PURE__ */ new Date()).toISOString() })]
  );
  if (synced > 0) {
    console.log(`[YouTube Resync] synced ${synced} channel(s), ${failed} failed.`);
  }
  return { synced, failed, skipped: false };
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
       AND cp.membership_status IN ('ACTIVE', 'WAIVED')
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
  if (cfg.activitiesFrozen) return 0;
  const todayStr = cycleDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const memberRes = await query(
    `SELECT cp.user_id, cp.member_status, cp.membership_status, cp.primary_niche_id, p.timezone, p.onboarding_completed
     FROM creator_profiles cp
     JOIN profiles p ON p.user_id = cp.user_id
     WHERE cp.user_id = $1`,
    [subscriberUserId]
  );
  if (memberRes.rows.length === 0) return 0;
  const member = memberRes.rows[0];
  if (!member.onboarding_completed) return 0;
  if (!["ACTIVE", "WAIVED"].includes(member.membership_status)) return 0;
  if (member.member_status === "SUSPENDED" || member.member_status === "EVICTED") return 0;
  const dayTarget = await getDaySubscriberTarget(subscriberUserId, todayStr);
  const dailyTarget = dayTarget === null ? cfg.dailyAssignmentsCount : dayTarget;
  if (dailyTarget === 0) return 0;
  const existingRes = await query(
    `SELECT COUNT(*)::int AS cnt FROM assignments
     WHERE subscriber_user_id = $1 AND cycle_date = $2::date AND status <> 'CANCELLED'`,
    [subscriberUserId, todayStr]
  );
  const existingCount = existingRes.rows[0]?.cnt || 0;
  const needed = Math.max(0, dailyTarget - existingCount);
  if (needed === 0) return 0;
  const rootPrimaryId = await getRootPrimaryAccountId(subscriberUserId);
  const candidatesRes = await query(
    `SELECT
       cp.user_id,
       yc.id AS channel_id,
       cp.primary_niche_id,
       (SELECT COUNT(*)::int FROM assignments a2
        WHERE a2.target_user_id = cp.user_id AND a2.cycle_date = $2::date) AS inbound_today
     FROM creator_profiles cp
     JOIN youtube_channels yc ON yc.user_id = cp.user_id
     JOIN users u ON u.id = cp.user_id
     WHERE cp.user_id <> $1
       AND cp.member_status = 'ACTIVE'
       AND cp.membership_status IN ('ACTIVE', 'WAIVED')
       AND yc.google_oauth_verified = TRUE
       -- Pairing restriction: never pair with an account under the same primary account.
       AND COALESCE(u.primary_account_id, u.id) <> $6::uuid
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
    [subscriberUserId, todayStr, cfg.cooldownDays, member.primary_niche_id, needed, rootPrimaryId]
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
  if (await isActivitiesFrozen()) {
    return { weekStart: "", currentDayOfWeek: 1, reviews: [] };
  }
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
    const scheduleVideoDays = await getWeekVideoDays(reviewerUserId, weekStart);
    const slotSpecs = scheduleVideoDays ? [
      { slot: 1, day: scheduleVideoDays[0]?.day_of_week ?? 1 },
      { slot: 2, day: scheduleVideoDays[1]?.day_of_week ?? 4 }
    ] : [
      { slot: 1, day: 1 },
      { slot: 2, day: 4 }
    ];
    for (const slotSpec of slotSpecs) {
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
async function ensureMonthlyScheduleForMember(userId) {
  const profCheck = await query(
    `SELECT p.onboarding_completed, cp.member_status, cp.membership_status
     FROM profiles p
     JOIN creator_profiles cp ON cp.user_id = p.user_id
     WHERE p.user_id = $1`,
    [userId]
  );
  if (profCheck.rows.length === 0) return;
  const m = profCheck.rows[0];
  if (!m.onboarding_completed) return;
  if (!["ACTIVE", "WAIVED"].includes(m.membership_status)) return;
  if (["SUSPENDED", "EVICTED"].includes(m.member_status)) return;
  await ensureMonthlySchedule(userId);
}
async function runDailyAssignmentCycleForAll(cycleDate) {
  if (await isActivitiesFrozen()) {
    return { membersProcessed: 0, assignmentsCreated: 0 };
  }
  const eligible = await query(
    `SELECT cp.user_id
     FROM creator_profiles cp
     JOIN profiles p ON p.user_id = cp.user_id
     WHERE p.onboarding_completed = TRUE
       AND cp.member_status IN ('ACTIVE', 'WARNING', 'PAUSED')`
  );
  let totalCreated = 0;
  for (const row of eligible.rows) {
    await ensureMonthlyScheduleForMember(row.user_id);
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
  await recordGenVAcquiredSubscribers(assignment.target_user_id, 1);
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
      if (await isActivitiesFrozen()) {
        resultSummary = { skipped: true, reason: "activities_frozen" };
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
  const coreRoles = [
    {
      slug: "creator",
      name: "Member",
      tier: "creator",
      desc: "Active GEN V YouTube creator member participating in daily growth and Pod accountability."
    },
    {
      slug: "pod_leader",
      name: "Pod Leader",
      tier: "pod_leader",
      desc: "Coordinates a 40-member Pod, manages 20 direct-Pod referral slots, reviews tagged reports, and conducts quarterly audits."
    },
    {
      slug: "admin_moderator",
      name: "Admin",
      tier: "community_admin",
      desc: "Admin role (migrated from legacy Moderator) supervising Pods, reports, and broadcast drafts."
    },
    {
      slug: "community_admin",
      name: "Admin",
      tier: "community_admin",
      desc: "Supervises assigned Pods, manages reports, tags Pod Leaders, and drafts broadcasts for Founder approval."
    },
    {
      slug: "founder",
      name: "Founder",
      tier: "founder",
      desc: "Highest executive authority across GEN V with full control over payment verification, Admins, Pods, and platform settings."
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
  const tracksData = [
    { slug: "long-form-builder", name: "Long-Form Builder", description: "8\u201320 min narrative, educational, or documentary videos engineered for deep watch hours.", min: 4 },
    { slug: "hybrid-accelerator", name: "Hybrid Accelerator", description: "Weekly flagship long-form upload paired with 2\u20133 high-discovery YouTube Shorts.", min: 6 },
    { slug: "shorts-craft", name: "Shorts Velocity", description: "High-retention 45\u201360s vertical storytelling with rapid publishing cadence.", min: 8 },
    { slug: "podcast-essay", name: "Podcast & Video Essay", description: "Conversational episodes, interviews, and deep-dive commentary.", min: 4 }
  ];
  for (const t of tracksData) {
    await query(
      `INSERT INTO tracks (slug, name, description, min_uploads_per_month)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (slug) DO NOTHING`,
      [t.slug, t.name, t.description, t.min]
    );
  }
  for (const n of ALL_MVP_NICHES) {
    const nRes = await query(
      `INSERT INTO niches (name, slug, category_group)
       VALUES ($1, $2, $3)
       ON CONFLICT (slug) DO UPDATE SET category_group = EXCLUDED.category_group
       RETURNING id`,
      [n.name, slugify(n.name), n.group]
    );
    const nid = nRes.rows[0]?.id;
    if (nid && n.subs) {
      for (const s of n.subs) {
        await query(
          `INSERT INTO sub_niches (niche_id, name, slug) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
          [nid, s, slugify(s)]
        );
      }
    }
  }
  const existingPods = await query("SELECT COUNT(*)::int AS cnt FROM pods");
  if ((existingPods.rows[0]?.cnt ?? 0) === 0) {
    const namedPods = [
      {
        num: 1,
        name: "Pod 01 \u2014 Lagos Vanguard",
        desc: "Cohort 1 pod uniting Tech, Finance, Nollywood, Skits & Beauty creators.",
        niches: ["Technology", "Finance", "Nollywood & film", "Comedy & skits", "Beauty"]
      },
      {
        num: 2,
        name: "Pod 02 \u2014 Ibadan Signal",
        desc: "Builders focused on Storytelling, Agriculture, Home DIY, Music Production & STEM.",
        niches: ["Storytelling & podcasts", "Agriculture", "Home & DIY", "Music", "Education"]
      },
      {
        num: 3,
        name: "Pod 03 \u2014 Abuja Storycraft",
        desc: "Narrative-first pod across Documentaries, Filmmaking, Spoken Word, Career & Web3.",
        niches: ["Documentaries", "Photography & videography", "Spoken word & poetry", "Career & jobs", "Crypto & web3"]
      },
      {
        num: 4,
        name: "Pod 04 \u2014 Pan-African Builders",
        desc: "Cross-border creators spanning Entrepreneurship, Tech Reviews, Diaspora, Sports & Hustle.",
        niches: ["Entrepreneurship", "Reviews & unboxing", "Diaspora life", "Sports", "Hustle & side income"]
      }
    ];
    for (const pd of namedPods) {
      await query(
        `INSERT INTO pods (pod_number, name, description, capacity, whatsapp_link, focus_niches, is_active)
         VALUES ($1, $2, $3, 40, '', $4::jsonb, TRUE)
         ON CONFLICT (pod_number) DO NOTHING`,
        [pd.num, pd.name, pd.desc, JSON.stringify(pd.niches)]
      );
    }
    for (let pNum = 5; pNum <= 30; pNum++) {
      const label = `Pod ${String(pNum).padStart(2, "0")} \u2014 Cohort Wave ${pNum <= 15 ? "A" : "B"}`;
      await query(
        `INSERT INTO pods (pod_number, name, description, capacity, whatsapp_link, focus_niches, is_active)
         VALUES ($1, $2, 'Cohort 1 creator pod (40-member capacity).', 40, '', $3::jsonb, $4)
         ON CONFLICT (pod_number) DO NOTHING`,
        [
          pNum,
          label,
          JSON.stringify(["Technology", "Education", "Entertainment", "Business", "Lifestyle vlogs"]),
          pNum <= 6
        ]
      );
    }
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
      `INSERT INTO community_rules (version, section_code, title, body)
       VALUES ('v1.0', $1, $2, $3)
       ON CONFLICT (section_code) DO NOTHING`,
      [r.code, r.title, r.body]
    );
  }
  const progCount = await query("SELECT COUNT(*)::int AS cnt FROM training_programs");
  if ((progCount.rows[0]?.cnt ?? 0) === 0) {
    const programs = [
      {
        title: "The First 30 Seconds: High-Retention Hook & Storytelling Architecture",
        category: "Storytelling & Retention",
        level: "Core Curriculum",
        mins: 65,
        instructor: "GEN V Academy",
        role: "Narrative & Retention Faculty",
        summary: "Align your title promise, visual cold-open, and 3-act story tension for sustained viewer retention.",
        modules: [
          "Packaging Before Filming: Writing 3 Title + Thumbnail Hypotheses",
          "The 15-Second Visual Proof Hook",
          "Mid-Video Pattern Interrupts & Open Loops",
          "End-Screen Bridge: Session Watch-Time Design"
        ]
      },
      {
        title: "Naira-Smart Production: Crisp Audio & Studio Lighting on a Tight Budget",
        category: "Production & Gear",
        level: "Practical Studio",
        mins: 50,
        instructor: "GEN V Production Lab",
        role: "Cinematography & Audio",
        summary: "Build a rechargeable LED + clean wireless mic workflow engineered for consistent creator production.",
        modules: [
          "Window + Rechargeable Cob Light Key/Rim Setup",
          "Treating Room Echo with Everyday Materials",
          "Smartphone 24fps Manual Exposure & White Balance Lock",
          "Battery-First Shooting Workflow"
        ]
      },
      {
        title: "CTR Thumbnail Lab: Psychology of Clicks Without Clickbait",
        category: "Packaging & Design",
        level: "All Creators",
        mins: 45,
        instructor: "GEN V Packaging Lab",
        role: "Packaging & Visual Strategy",
        summary: "Master the 3-element rule, mobile squint test, and curiosity-gap contrast.",
        modules: [
          "Designing for YouTube Mobile Home",
          "3 Focal Points Max: Subject, Context, Curiosity Gap",
          "Running A/B Thumbnail Tests Inside YouTube Studio"
        ]
      }
    ];
    for (const pr of programs) {
      await query(
        `INSERT INTO training_programs (title, category, level, duration_minutes, instructor_name, instructor_role, summary, modules_json, enrolled_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 0)`,
        [pr.title, pr.category, pr.level, pr.mins, pr.instructor, pr.role, pr.summary, JSON.stringify(pr.modules)]
      );
    }
  }
}
async function ensureUpgradesAndFounderAccounts() {
  await query(`DELETE FROM users WHERE is_demo = TRUE`);
  await query(
    `DELETE FROM users
     WHERE email IN ('paul.founder@genv.africa', 'korede.founder@genv.africa')`
  );
  const adminRoleRes = await query(`SELECT id FROM roles WHERE slug = 'community_admin'`);
  const modRoleRes = await query(`SELECT id FROM roles WHERE slug = 'admin_moderator'`);
  if (adminRoleRes.rows[0]?.id && modRoleRes.rows[0]?.id) {
    const adminRoleId = adminRoleRes.rows[0].id;
    const modRoleId = modRoleRes.rows[0].id;
    await query(
      `INSERT INTO user_roles (user_id, role_id)
       SELECT user_id, $1 FROM user_roles WHERE role_id = $2
       ON CONFLICT DO NOTHING`,
      [adminRoleId, modRoleId]
    );
    await query(`DELETE FROM user_roles WHERE role_id = $1`, [modRoleId]);
  }
  await query(`UPDATE roles SET name = 'Founder' WHERE slug = 'founder'`);
  await query(`UPDATE roles SET name = 'Admin', permission_tier = 'community_admin' WHERE slug IN ('community_admin', 'admin_moderator')`);
  await query(`UPDATE roles SET name = 'Pod Leader' WHERE slug = 'pod_leader'`);
  await query(`UPDATE roles SET name = 'Member' WHERE slug = 'creator'`);
  const todayIso = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const nextRotIso = new Date(Date.now() + 90 * 24 * 3600 * 1e3).toISOString();
  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('bank_transfer_config', $1::jsonb, 'Configurable manual bank transfer destination account details')
     ON CONFLICT (key) DO NOTHING`,
    [JSON.stringify(DEFAULT_BANK_TRANSFER_CONFIG)]
  );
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
     ON CONFLICT (key) DO NOTHING`
  );
  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('subscription_plans_config', $1::jsonb, 'Four GEN V subscription plans (Monthly, Quarterly, Six Months, Annual)')
     ON CONFLICT (key) DO NOTHING`,
    [JSON.stringify({ plans: DEFAULT_SUBSCRIPTION_PLANS })]
  );
  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('multi_account_discount_config', $1::jsonb, 'Founder-configurable multi-account discount tiers')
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
  await query(
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('pod_rotation_config', $1::jsonb, 'Automatic Quarterly Pod Rotation configuration (90 days, 40 members/Pod)')
     ON CONFLICT (key) DO UPDATE SET
       value_json = jsonb_set(system_settings.value_json, '{maxPodCapacity}', '40'::jsonb, true)`,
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
    `INSERT INTO system_settings (key, value_json, description)
     VALUES ('automation_controller', $1::jsonb, 'Autonomous Assignment & Accountability Engine supervisor state')
     ON CONFLICT (key) DO NOTHING`,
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
  await recalculateLeaderboards();
}

// server/services/sessionSnapshot.ts
var IS_PROD = process.env.NODE_ENV === "production";
function setSessionCookie(res, token) {
  res.cookie("genv_session", token, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    maxAge: 14 * 24 * 60 * 60 * 1e3,
    path: "/"
  });
}
function setFoundersSessionCookie(res, token) {
  res.cookie("genv_founders_session", token, {
    httpOnly: true,
    secure: IS_PROD,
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
       COALESCE(
         ARRAY(
           SELECT r.slug FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
           WHERE ur.user_id = u.id
         ),
         ARRAY['creator']::text[]
       ) AS roles
     FROM users u
     WHERE u.id = $1`,
    [userId]
  );
  const row = resRow.rows[0];
  if (!row) {
    throw new Error("User not found while issuing session token");
  }
  const token = signAuthToken({
    userId: row.id,
    email: row.email,
    roles: row.roles,
    portalScope: "REGULAR"
  });
  setSessionCookie(res, token);
  return token;
}
async function rehydrateServerlessUserIfMissing(decoded) {
  if (!decoded.userId) return false;
  const existing = await query(`SELECT id FROM users WHERE id = $1`, [
    decoded.userId
  ]);
  return existing.rows.length > 0;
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
  if (roles.includes("community_admin") || roles.includes("admin_moderator")) return "community_admin";
  if (roles.includes("pod_leader")) return "pod_leader";
  return "creator";
}
var USER_LOOKUP_SQL = `SELECT
   u.id,
   u.email,
   u.is_demo,
   cp.member_status,
   cp.membership_status,
   cp.subscription_expires_at,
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
      const rehydrated = await rehydrateServerlessUserIfMissing(decoded);
      if (rehydrated) {
        userRes = await query(USER_LOOKUP_SQL, [decoded.userId]);
      }
    }
    if (userRes.rows.length > 0) {
      const row = userRes.rows[0];
      req.user = {
        id: row.id,
        email: row.email,
        isDemo: Boolean(row.is_demo),
        roles: row.roles,
        permissionTiers: row.permission_tiers || row.roles,
        memberStatus: row.member_status || "ACTIVE",
        membershipStatus: row.membership_status || "PENDING_VERIFICATION",
        subscriptionExpiresAt: row.subscription_expires_at || null,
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
    res.status(403).json({
      error: "This account has been removed from GEN V by Platform Administration."
    });
    return;
  }
  next();
}
function requireActiveSubscription(req, res, next) {
  if (!req.user) {
    res.status(401).json({ error: "Please sign in to access your GEN V workspace." });
    return;
  }
  if (req.user.memberStatus === "EVICTED") {
    res.status(403).json({
      error: "This account has been removed from GEN V by Platform Administration."
    });
    return;
  }
  const effective = /* @__PURE__ */ new Set([...req.user.roles, ...req.user.permissionTiers || []]);
  if (effective.has("founder") || req.user.membershipStatus === "WAIVED") {
    next();
    return;
  }
  if (!req.user.onboardingCompleted) {
    res.status(403).json({
      code: "ONBOARDING_INCOMPLETE",
      error: "Please complete your account onboarding steps first."
    });
    return;
  }
  const memStatus = req.user.membershipStatus;
  if (memStatus === "PENDING_VERIFICATION" || memStatus === "PENDING") {
    res.status(403).json({
      code: "PAYMENT_PENDING_VERIFICATION",
      error: "Your payment is currently awaiting verification. You will receive an email once your payment has been confirmed."
    });
    return;
  }
  if (memStatus === "REJECTED") {
    res.status(403).json({
      code: "PAYMENT_REJECTED",
      error: "Your payment receipt was not approved. Please review the rejection reason and submit a corrected payment screenshot."
    });
    return;
  }
  if (memStatus !== "ACTIVE") {
    res.status(403).json({
      code: "SUBSCRIPTION_INACTIVE",
      error: "An active verified subscription is required to access GEN V member features."
    });
    return;
  }
  if (req.user.subscriptionExpiresAt) {
    const expMs = Date.parse(req.user.subscriptionExpiresAt);
    if (expMs > 0 && expMs < Date.now() - 24 * 3600 * 1e3) {
      res.status(403).json({
        code: "SUBSCRIPTION_EXPIRED",
        error: "Your GEN V subscription has expired. Please submit a renewal bank transfer receipt to continue."
      });
      return;
    }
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
      res.status(401).json({ error: "Founder authentication required." });
      return;
    }
    const decoded = verifyAuthToken(token);
    if (!decoded?.userId || decoded.portalScope !== "FOUNDERS_ISOLATED") {
      res.status(403).json({
        error: "Access denied. Isolated Founder Portal credentials are required for this resource."
      });
      return;
    }
    const userRes = await query(USER_LOOKUP_SQL, [decoded.userId]);
    const row = userRes.rows[0];
    if (!row || !row.roles.includes("founder")) {
      res.status(403).json({
        error: "Access denied. Only verified Founders may access the Founder Portal."
      });
      return;
    }
    req.founderUser = {
      id: row.id,
      email: row.email,
      isDemo: Boolean(row.is_demo),
      roles: row.roles,
      permissionTiers: row.permission_tiers || row.roles,
      memberStatus: row.member_status || "ACTIVE",
      membershipStatus: "WAIVED",
      subscriptionExpiresAt: null,
      onboardingCompleted: Boolean(row.onboarding_completed),
      displayName: row.display_name || row.email,
      portalScope: "FOUNDERS_ISOLATED"
    };
    next();
  } catch {
    res.status(403).json({ error: "Founder session verification failed." });
  }
}

// server/routes/auth.ts
import { Router } from "express";
import crypto2 from "node:crypto";
import bcrypt from "bcryptjs";

// server/services/email.ts
import nodemailer from "nodemailer";
var capturedEmails = [];
function escapeHtml(raw) {
  return String(raw || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
async function readStoredEmailConfig() {
  try {
    const res = await query(
      `SELECT value_json FROM system_settings WHERE key = 'email_notification_config'`
    );
    return res.rows[0]?.value_json || {};
  } catch {
    return {};
  }
}
async function resolveEmailTransport() {
  const stored = await readStoredEmailConfig();
  const enabled = stored.enabled !== false;
  const dbSmtpPass = stored.smtpPassEncrypted ? decryptAtRest(stored.smtpPassEncrypted) : "";
  const dbResendKey = stored.resendApiKeyEncrypted ? decryptAtRest(stored.resendApiKeyEncrypted) : "";
  if (stored.provider === "RESEND_API" && dbResendKey && stored.fromEmail) {
    return {
      enabled,
      configured: true,
      source: "database",
      provider: "RESEND_API",
      fromName: (stored.fromName || "GEN V").trim(),
      fromEmail: stored.fromEmail.trim(),
      smtpHost: "smtp.gmail.com",
      smtpPort: 465,
      smtpSecure: true,
      smtpUser: "",
      secret: dbResendKey.trim(),
      updatedAt: stored.updatedAt || null
    };
  }
  if ((stored.provider === "GMAIL_SMTP" || !stored.provider) && stored.smtpUser && dbSmtpPass) {
    const cleanUser = stored.smtpUser.trim();
    const cleanAppPassword = dbSmtpPass.replace(/\s+/g, "");
    return {
      enabled,
      configured: true,
      source: "database",
      provider: "GMAIL_SMTP",
      fromName: (stored.fromName || "GEN V").trim(),
      fromEmail: (stored.fromEmail || cleanUser).trim(),
      smtpHost: "smtp.gmail.com",
      smtpPort: 465,
      smtpSecure: true,
      smtpUser: cleanUser,
      secret: cleanAppPassword,
      updatedAt: stored.updatedAt || null
    };
  }
  if (stored.provider === "CUSTOM_SMTP" && stored.smtpHost && stored.smtpUser && dbSmtpPass) {
    const port = Number(stored.smtpPort || 465);
    return {
      enabled,
      configured: true,
      source: "database",
      provider: "CUSTOM_SMTP",
      fromName: (stored.fromName || "GEN V").trim(),
      fromEmail: (stored.fromEmail || stored.smtpUser).trim(),
      smtpHost: stored.smtpHost.trim(),
      smtpPort: port,
      smtpSecure: stored.smtpSecure ?? port === 465,
      smtpUser: stored.smtpUser.trim(),
      secret: dbSmtpPass,
      updatedAt: stored.updatedAt || null
    };
  }
  const envGmailUser = process.env.GMAIL_USER?.trim() || "";
  const envGmailPass = (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
  if (envGmailUser && envGmailPass) {
    return {
      enabled,
      configured: true,
      source: "environment",
      provider: "GMAIL_SMTP",
      fromName: (process.env.EMAIL_FROM_NAME || "GEN V").trim(),
      fromEmail: (process.env.EMAIL_FROM || envGmailUser).trim(),
      smtpHost: "smtp.gmail.com",
      smtpPort: 465,
      smtpSecure: true,
      smtpUser: envGmailUser,
      secret: envGmailPass,
      updatedAt: stored.updatedAt || null
    };
  }
  const envSmtpHost = process.env.SMTP_HOST?.trim() || "";
  const envSmtpUser = process.env.SMTP_USER?.trim() || "";
  const envSmtpPass = process.env.SMTP_PASS?.trim() || "";
  if (envSmtpHost && envSmtpUser && envSmtpPass) {
    const port = Number(process.env.SMTP_PORT || 465);
    return {
      enabled,
      configured: true,
      source: "environment",
      provider: "CUSTOM_SMTP",
      fromName: (process.env.EMAIL_FROM_NAME || "GEN V").trim(),
      fromEmail: (process.env.EMAIL_FROM || envSmtpUser).trim(),
      smtpHost: envSmtpHost,
      smtpPort: port,
      smtpSecure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465,
      smtpUser: envSmtpUser,
      secret: envSmtpPass,
      updatedAt: stored.updatedAt || null
    };
  }
  const envResendKey = process.env.RESEND_API_KEY?.trim() || "";
  const envFromEmail = process.env.EMAIL_FROM?.trim() || "";
  if (envResendKey && envFromEmail) {
    return {
      enabled,
      configured: true,
      source: "environment",
      provider: "RESEND_API",
      fromName: (process.env.EMAIL_FROM_NAME || "GEN V").trim(),
      fromEmail: envFromEmail,
      smtpHost: "smtp.gmail.com",
      smtpPort: 465,
      smtpSecure: true,
      smtpUser: "",
      secret: envResendKey,
      updatedAt: stored.updatedAt || null
    };
  }
  return {
    enabled,
    configured: false,
    source: "unconfigured",
    provider: stored.provider || "GMAIL_SMTP",
    fromName: (stored.fromName || "GEN V").trim(),
    fromEmail: (stored.fromEmail || stored.smtpUser || "").trim(),
    smtpHost: (stored.smtpHost || "smtp.gmail.com").trim(),
    smtpPort: Number(stored.smtpPort || 465),
    smtpSecure: stored.smtpSecure ?? true,
    smtpUser: (stored.smtpUser || "").trim(),
    secret: "",
    updatedAt: stored.updatedAt || null
  };
}
async function getEmailNotificationConfigStatus() {
  const resolved = await resolveEmailTransport();
  return {
    enabled: resolved.enabled,
    configured: resolved.configured,
    source: resolved.source,
    provider: resolved.provider,
    fromName: resolved.fromName,
    fromEmail: resolved.fromEmail,
    smtpHost: resolved.smtpHost,
    smtpPort: resolved.smtpPort,
    smtpSecure: resolved.smtpSecure,
    smtpUser: resolved.smtpUser,
    hasSecretConfigured: Boolean(resolved.secret),
    updatedAt: resolved.updatedAt
  };
}
async function updateEmailNotificationConfig(patch, founderUserId) {
  const existing = await readStoredEmailConfig();
  const provider = patch.provider && ["GMAIL_SMTP", "CUSTOM_SMTP", "RESEND_API"].includes(patch.provider) ? patch.provider : existing.provider || "GMAIL_SMTP";
  const cleanUser = patch.smtpUser !== void 0 ? String(patch.smtpUser).trim() : existing.smtpUser || "";
  const cleanFromEmail = patch.fromEmail !== void 0 ? String(patch.fromEmail).trim() : existing.fromEmail || cleanUser;
  let smtpPassEncrypted = existing.smtpPassEncrypted || null;
  if (typeof patch.smtpPassword === "string" && patch.smtpPassword.trim().length > 0) {
    const rawPass = provider === "GMAIL_SMTP" ? patch.smtpPassword.replace(/\s+/g, "") : patch.smtpPassword.trim();
    smtpPassEncrypted = encryptAtRest(rawPass);
  }
  let resendApiKeyEncrypted = existing.resendApiKeyEncrypted || null;
  if (typeof patch.resendApiKey === "string" && patch.resendApiKey.trim().length > 0) {
    resendApiKeyEncrypted = encryptAtRest(patch.resendApiKey.trim());
  }
  const next = {
    enabled: patch.enabled !== void 0 ? Boolean(patch.enabled) : existing.enabled !== false,
    provider,
    fromName: String(patch.fromName ?? existing.fromName ?? "GEN V").trim() || "GEN V",
    fromEmail: cleanFromEmail || cleanUser,
    smtpHost: provider === "GMAIL_SMTP" ? "smtp.gmail.com" : String(patch.smtpHost ?? existing.smtpHost ?? "smtp.gmail.com").trim(),
    smtpPort: provider === "GMAIL_SMTP" ? 465 : Number(patch.smtpPort ?? existing.smtpPort ?? 465),
    smtpSecure: provider === "GMAIL_SMTP" ? true : patch.smtpSecure !== void 0 ? Boolean(patch.smtpSecure) : existing.smtpSecure ?? true,
    smtpUser: cleanUser,
    smtpPassEncrypted,
    resendApiKeyEncrypted,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    updatedByFounderId: founderUserId
  };
  await query(
    `INSERT INTO system_settings (key, value_json, description, updated_by, updated_at)
     VALUES ('email_notification_config', $1::jsonb, 'Outbound transactional email sender configuration (encrypted credentials)', $2, NOW())
     ON CONFLICT (key) DO UPDATE SET
       value_json = EXCLUDED.value_json,
       updated_by = $2,
       updated_at = NOW()`,
    [JSON.stringify(next), founderUserId]
  );
  return getEmailNotificationConfigStatus();
}
async function sendEmail(params) {
  const toClean = String(params.to || "").trim();
  if (!toClean) {
    return { sent: false, status: "FAILED", error: "Recipient email address is empty." };
  }
  if (process.env.EMAIL_CAPTURE_MODE === "memory") {
    capturedEmails.push({
      to: toClean,
      subject: params.subject,
      text: params.text,
      html: params.html,
      template: params.template,
      sentAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    return {
      sent: true,
      status: "CAPTURED_MEMORY",
      provider: "MEMORY_TEST",
      messageId: `mem-${capturedEmails.length}`
    };
  }
  const transportCfg = await resolveEmailTransport();
  if (!transportCfg.enabled) {
    return { sent: false, status: "SKIPPED_DISABLED" };
  }
  if (!transportCfg.configured) {
    if (params.userId) {
      await logActivity(params.userId, "EMAIL_DISPATCH_SKIPPED_UNCONFIGURED", {
        to: toClean,
        template: params.template
      }).catch(() => {
      });
    }
    return {
      sent: false,
      status: "SKIPPED_UNCONFIGURED",
      error: "Email sender is not configured yet. Configure Gmail App Password or SMTP in the Founders Portal (/founders)."
    };
  }
  const formattedFrom = transportCfg.fromName ? `"${transportCfg.fromName.replace(/"/g, "")}" <${transportCfg.fromEmail}>` : transportCfg.fromEmail;
  try {
    if (transportCfg.provider === "RESEND_API") {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${transportCfg.secret}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from: formattedFrom,
          to: [toClean],
          subject: params.subject,
          html: params.html,
          text: params.text
        })
      });
      const payload = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(payload?.message || `Resend API HTTP ${resp.status}`);
      }
      if (params.userId) {
        await logActivity(params.userId, "EMAIL_DISPATCH_SENT", {
          to: toClean,
          template: params.template,
          provider: "RESEND_API",
          messageId: payload?.id
        }).catch(() => {
        });
      }
      return {
        sent: true,
        status: "SENT",
        provider: "RESEND_API",
        messageId: payload?.id
      };
    }
    const transporter = nodemailer.createTransport({
      host: transportCfg.smtpHost,
      port: transportCfg.smtpPort,
      secure: transportCfg.smtpSecure,
      auth: {
        user: transportCfg.smtpUser,
        pass: transportCfg.secret
      }
    });
    const info = await transporter.sendMail({
      from: formattedFrom,
      to: toClean,
      subject: params.subject,
      text: params.text,
      html: params.html
    });
    if (params.userId) {
      await logActivity(params.userId, "EMAIL_DISPATCH_SENT", {
        to: toClean,
        template: params.template,
        provider: transportCfg.provider,
        messageId: info.messageId
      }).catch(() => {
      });
    }
    return {
      sent: true,
      status: "SENT",
      provider: transportCfg.provider,
      messageId: info.messageId
    };
  } catch (err) {
    const errMsg = err?.message || "Failed to send email.";
    if (params.userId) {
      await logActivity(params.userId, "EMAIL_DISPATCH_FAILED", {
        to: toClean,
        template: params.template,
        provider: transportCfg.provider,
        error: errMsg
      }).catch(() => {
      });
    }
    return {
      sent: false,
      status: "FAILED",
      provider: transportCfg.provider,
      error: errMsg
    };
  }
}
function wrapGenVEmailHtml(params) {
  const ctaBlock = params.ctaLabel && params.ctaUrl ? `<div style="margin:28px 0 8px;">
           <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;padding:13px 26px;border-radius:12px;background:linear-gradient(90deg,#e11d48,#ef4444);color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;">
             ${escapeHtml(params.ctaLabel)}
           </a>
         </div>` : "";
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:24px 12px;background-color:#090A0F;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f1f5f9;">
  <div style="max-width:560px;margin:0 auto;background-color:#11131C;border:1px solid #1e293b;border-radius:20px;padding:32px 28px;">
    <div style="margin-bottom:20px;">
      <span style="font-size:22px;font-weight:900;letter-spacing:-0.5px;color:#ffffff;">GEN <span style="color:#f43f5e;">V</span></span>
      <span style="display:inline-block;margin-left:10px;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;background:${params.badgeColor};color:#ffffff;vertical-align:middle;">
        ${escapeHtml(params.badgeText)}
      </span>
    </div>
    <h1 style="margin:0 0 16px;font-size:21px;line-height:1.35;font-weight:800;color:#ffffff;">
      ${escapeHtml(params.heading)}
    </h1>
    <div style="font-size:14px;line-height:1.68;color:#cbd5e1;">
      ${params.bodyHtml}
    </div>
    ${ctaBlock}
    <hr style="border:none;border-top:1px solid #1e293b;margin:28px 0 16px;" />
    <div style="font-size:12px;color:#64748b;line-height:1.5;">
      GEN V (Generation Value) \xB7 3 New YouTube Subscribers Every Day \xB7 1,000 in 360 Days
    </div>
    <div style="font-size:12px;color:#64748b;line-height:1.5;margin-top:8px;">
      Need assistance? Contact us at
      <a href="mailto:hello@joingenv.com" style="color:#94a3b8;text-decoration:underline;">hello@joingenv.com</a>.
    </div>
  </div>
</body>
</html>`;
}
async function sendWelcomeAwaitingApprovalEmail(params) {
  const name = params.creatorName?.trim() || "Creator";
  const origin = resolveProductionOrigin(params.appOrigin || "https://joingenv.com");
  const planSummary = params.planLabel && params.amountNgn ? `${params.planLabel} (\u20A6${Number(params.amountNgn).toLocaleString()})` : params.planLabel || "GEN V Membership";
  const subject = "Welcome to Gen V \u2014 Your Payment Is Awaiting Verification";
  const text = [
    `Welcome to GEN V, ${name}!`,
    "",
    "We are thrilled to welcome you to GEN V (Generation Value) \u2014 our collaborative creator community built to help you stay consistent and grow by 3 new YouTube subscribers every day toward 1,000 subscribers in 360 days.",
    "",
    "Your account setup steps and payment receipt have been received.",
    "",
    `Payment Status (${planSummary}): Awaiting Verification`,
    "Your payment is currently awaiting verification by our team. You will be able to sign in and enter your GEN V dashboard as soon as this verification is completed, and you will be notified via this email address.",
    "",
    `Platform URL: ${origin}`,
    "",
    "\u2014 The GEN V Team"
  ].join("\n");
  const bodyHtml = `
    <p style="margin:0 0 14px;">Hello <strong style="color:#ffffff;">${escapeHtml(name)}</strong>,</p>
    <p style="margin:0 0 14px;">
      <strong>Welcome to GEN V (Generation Value)!</strong> We are excited to have you join a disciplined community of YouTube creators committed to consistent publishing, authentic reciprocity, and landing <strong>3 new subscribers every day \u2014 1,000 in 360 days</strong>.
    </p>
    <p style="margin:0 0 16px;">
      You have completed your account creation setup, and your payment receipt for <strong style="color:#ffffff;">${escapeHtml(planSummary)}</strong> has been received.
    </p>
    <div style="padding:16px 18px;border-radius:14px;background-color:#1c1917;border:1px solid #f59e0b55;margin:18px 0;">
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#fbbf24;margin-bottom:6px;">
        Payment Awaiting Verification
      </div>
      <div style="color:#fde68a;font-size:13.5px;line-height:1.6;">
        Your payment is currently awaiting verification by our team. You will be able to sign in and enter your GEN V dashboard as soon as verification is completed, and you will be notified at this email address (<strong>${escapeHtml(params.toEmail)}</strong>).
      </div>
    </div>
    <p style="margin:14px 0 0;">
      Keep an eye on your inbox \u2014 as soon as a Founder completes verification of your payment, we will email you right away so you can sign in and start growing!
    </p>
  `;
  return sendEmail({
    userId: params.userId,
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: "Awaiting Verification",
      badgeColor: "#d97706",
      heading: `Welcome to Gen V, ${name}!`,
      bodyHtml
    }),
    template: "WELCOME_PAYMENT_AWAITING_APPROVAL"
  });
}
async function sendPaymentApprovedEmail(params) {
  const name = params.creatorName?.trim() || "Creator";
  const origin = resolveProductionOrigin(params.appOrigin || "https://joingenv.com");
  const formattedAmount = `\u20A6${Number(params.amountNgn || 0).toLocaleString()}`;
  const subject = "Your Gen V Payment Has Been Verified \u2014 You're In!";
  const text = [
    `Hello ${name},`,
    "",
    `Great news! Your GEN V payment for ${params.planLabel} (${formattedAmount}) is now approved.`,
    "",
    "Your login access has been activated \u2014 you can now proceed to sign in and access your GEN V creator dashboard, Pod placement, and Daily Actions:",
    origin,
    "",
    "Welcome aboard, and let\u2019s grow together!",
    "\u2014 The GEN V Team"
  ].join("\n");
  const bodyHtml = `
    <p style="margin:0 0 14px;">Hello <strong style="color:#ffffff;">${escapeHtml(name)}</strong>,</p>
    <div style="padding:16px 18px;border-radius:14px;background-color:#052e16;border:1px solid #10b98166;margin:14px 0 18px;">
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#34d399;margin-bottom:6px;">
        Payment Approved \u2014 Access Granted
      </div>
      <div style="color:#d1fae5;font-size:13.5px;line-height:1.6;">
        Your payment for <strong>${escapeHtml(params.planLabel)} (${escapeHtml(formattedAmount)})</strong> is now approved! You can now proceed to sign in and access your GEN V creator dashboard.
      </div>
    </div>
    <p style="margin:0 0 8px;">
      Click the button below to sign in with your Google account and access your Pod, Daily Actions, and 360-day growth tracker.
    </p>
  `;
  return sendEmail({
    userId: params.userId,
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: "Payment Approved",
      badgeColor: "#059669",
      heading: "Your Payment Is Approved \u2014 Welcome In!",
      bodyHtml,
      ctaLabel: "Sign In & Access Your Dashboard",
      ctaUrl: origin
    }),
    template: "PAYMENT_APPROVED_ACCESS_GRANTED"
  });
}
async function sendFounderTestEmail(params) {
  const origin = resolveProductionOrigin(params.appOrigin || "https://joingenv.com");
  const subject = "GEN V Email Notification Test \u2014 Connected Successfully";
  const text = `Your GEN V outbound email notifications are live and working properly on ${origin}. Creators will now automatically receive Welcome + Awaiting Approval and Payment Approved emails.`;
  const bodyHtml = `
    <p style="margin:0 0 12px;">
      Your <strong>GEN V</strong> outbound email sender is properly configured and delivering emails to creator inboxes.
    </p>
    <p style="margin:0;">
      Creators will automatically receive:
      <br />\u2022 <strong>Welcome + Payment Awaiting Approval</strong> emails when completing account setup
      <br />\u2022 <strong>Payment Approved \u2014 Sign In to Dashboard</strong> emails as soon as a Founder approves their payment
    </p>
  `;
  return sendEmail({
    userId: params.founderUserId,
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: "Test Passed",
      badgeColor: "#059669",
      heading: "GEN V Email Notifications Connected!",
      bodyHtml,
      ctaLabel: "Open GEN V",
      ctaUrl: origin
    }),
    template: "FOUNDER_TEST_EMAIL"
  });
}
function buildIdempotencyKey(prefix, parts) {
  const cleaned = parts.map((p) => p === null || p === void 0 ? "" : String(p).trim().toLowerCase()).filter(Boolean);
  return `${prefix}:${cleaned.join("|")}`;
}
async function isDuplicateEmail(idempotencyKey) {
  try {
    const res = await query(
      `SELECT status FROM email_logs WHERE idempotency_key = $1`,
      [idempotencyKey]
    );
    const row = res.rows[0];
    if (!row) return false;
    return ["SENT", "CAPTURED_MEMORY"].includes(row.status);
  } catch {
    return false;
  }
}
async function recordEmailOutcome(params) {
  await query(
    `INSERT INTO email_logs (
       idempotency_key, recipient_email, recipient_user_id, email_type,
       related_entity_type, related_entity_id, status, provider, message_id,
       failure_reason, attempts, retry_count, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 0, NOW())
     ON CONFLICT (idempotency_key) DO UPDATE SET
       status = EXCLUDED.status,
       provider = EXCLUDED.provider,
       message_id = EXCLUDED.message_id,
       failure_reason = EXCLUDED.failure_reason,
       attempts = email_logs.attempts + 1,
       updated_at = NOW()`,
    [
      params.idempotencyKey,
      params.recipientEmail,
      params.recipientUserId || null,
      params.emailType,
      params.relatedEntityType || null,
      params.relatedEntityId || null,
      params.status,
      params.provider || null,
      params.messageId || null,
      params.failureReason || null,
      params.attempts ?? 1
    ]
  ).catch(() => {
  });
}
async function sendTrackedEmail(params) {
  if (await isDuplicateEmail(params.idempotencyKey)) {
    return {
      sent: false,
      status: "SKIPPED_DUPLICATE",
      error: "An email for this event was already sent."
    };
  }
  const result = await sendEmail({
    userId: params.userId,
    to: params.to,
    subject: params.subject,
    text: params.text,
    html: params.html,
    template: params.template
  });
  await recordEmailOutcome({
    idempotencyKey: params.idempotencyKey,
    recipientEmail: params.to,
    recipientUserId: params.userId,
    emailType: params.template,
    relatedEntityType: params.relatedEntityType,
    relatedEntityId: params.relatedEntityId,
    status: result.status,
    provider: result.provider,
    messageId: result.messageId,
    failureReason: result.error,
    attempts: 1
  });
  return result;
}

// server/services/emailTemplates.ts
function escapeHtml2(raw) {
  return String(raw || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
var DEFAULT_ORIGIN = "https://joingenv.com";
async function sendAccountWelcomeEmail(params) {
  const name = params.creatorName?.trim() || "Creator";
  const origin = resolveProductionOrigin(params.appOrigin || DEFAULT_ORIGIN);
  const subject = "Welcome to Gen V \u2014 Your Account Is Created";
  const text = [
    `Hi ${name},`,
    "",
    "Welcome to Gen V! Your account has been created successfully and you are now part of the community.",
    "",
    "You can now sign in and complete your onboarding to explore your Gen V workspace, set up your creator profile, and connect your YouTube channel.",
    "",
    "Please note: Gen V activities \u2014 including daily subscriber assignments and the 360-day growth system \u2014 will be fully operational by January. Until then, your account is set up and ready, but assignments will not begin.",
    "",
    `Platform URL: ${origin}`,
    "",
    "We are excited to have you with us as we build toward launch.",
    "\u2014 The Gen V Team"
  ].join("\n");
  const bodyHtml = `
    <p style="margin:0 0 14px;">Hi <strong style="color:#ffffff;">${escapeHtml2(name)}</strong>,</p>
    <p style="margin:0 0 14px;">
      <strong>Welcome to Gen V!</strong> Your account has been created successfully and you are now part of the community.
    </p>
    <p style="margin:0 0 14px;">
      You can now sign in and complete your onboarding to explore your Gen V workspace, set up your creator
      profile, and connect your YouTube channel.
    </p>
    <div style="padding:16px 18px;border-radius:14px;background-color:#1c1917;border:1px solid #f59e0b55;margin:18px 0;">
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#fbbf24;margin-bottom:6px;">
        Gen V Activities Launch in January
      </div>
      <div style="color:#fde68a;font-size:13.5px;line-height:1.6;">
        Gen V activities \u2014 including daily subscriber assignments and the 360-day growth system \u2014 will be
        <strong>fully operational by January</strong>. Until then, your account is set up and ready, but assignments
        will not begin.
      </div>
    </div>
    <p style="margin:0;">
      We are excited to have you with us as we build toward launch.
    </p>
  `;
  return sendTrackedEmail({
    userId: params.userId,
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: "Account Created",
      badgeColor: "#059669",
      heading: `Welcome to Gen V, ${name}!`,
      bodyHtml,
      ctaLabel: "Sign In to Gen V",
      ctaUrl: origin
    }),
    template: "ACCOUNT_WELCOME",
    idempotencyKey: buildIdempotencyKey("account_welcome", [params.userId]),
    relatedEntityType: "users",
    relatedEntityId: params.userId
  });
}
async function sendPaymentRejectedEmail(params) {
  const name = params.creatorName?.trim() || "Creator";
  const origin = resolveProductionOrigin(params.appOrigin || DEFAULT_ORIGIN);
  const subject = "Action Required: Your Gen V Payment Verification";
  const text = [
    `Hi ${name},`,
    "",
    `Your submitted payment proof for the ${params.planLabel} plan could not be verified.`,
    "",
    `Reason provided: ${params.rejectionReason}`,
    "",
    "Please sign in to your Gen V account and upload a corrected payment screenshot so our leadership team can complete the verification.",
    "",
    `Platform URL: ${origin}`,
    "",
    "\u2014 The Gen V Team"
  ].join("\n");
  const bodyHtml = `
    <p style="margin:0 0 14px;">Hi <strong style="color:#ffffff;">${escapeHtml2(name)}</strong>,</p>
    <div style="padding:16px 18px;border-radius:14px;background-color:#2a1414;border:1px solid #ef444466;margin:14px 0 18px;">
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#f87171;margin-bottom:6px;">
        Payment Verification \u2014 Action Required
      </div>
      <div style="color:#fecaca;font-size:13.5px;line-height:1.6;">
        Your submitted payment proof for the <strong>${escapeHtml2(params.planLabel)}</strong> plan could not be verified.
      </div>
    </div>
    <p style="margin:0 0 8px;">
      <strong>Reason provided:</strong> ${escapeHtml2(params.rejectionReason)}
    </p>
    <p style="margin:0 0 14px;">
      Please sign in to your Gen V account and upload a corrected payment screenshot so our leadership team can complete the verification. Your account remains restricted until verification is complete.
    </p>
  `;
  return sendTrackedEmail({
    userId: params.userId,
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: "Action Required",
      badgeColor: "#b91c1c",
      heading: "Your Gen V Payment Needs Correction",
      bodyHtml,
      ctaLabel: "Sign In & Resubmit Payment",
      ctaUrl: origin
    }),
    template: "PAYMENT_REJECTED",
    idempotencyKey: buildIdempotencyKey("payment_rejected", [params.userId, params.planLabel, params.rejectionReason]),
    relatedEntityType: "payment_submissions",
    relatedEntityId: params.userId
  });
}
async function sendPasswordResetEmail(params) {
  const origin = resolveProductionOrigin(params.appOrigin || DEFAULT_ORIGIN);
  const subject = "Reset Your Gen V Password";
  const text = [
    "We received a request to reset the password for your Gen V account.",
    "",
    "Click the button below to choose a new password. This link is secure and time-limited, and can be used only once.",
    params.resetUrl,
    "",
    "If you did not request a password reset, you can safely ignore this email \u2014 your account will remain unchanged.",
    "",
    "\u2014 The Gen V Team"
  ].join("\n");
  const bodyHtml = `
    <p style="margin:0 0 14px;">
      We received a request to reset the password for your Gen V account.
    </p>
    <p style="margin:0 0 18px;">
      Click the button below to choose a new password. This link is secure, time-limited, and can be used only once.
    </p>
  `;
  return sendTrackedEmail({
    userId: params.userId,
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: "Password Reset",
      badgeColor: "#d97706",
      heading: "Reset Your Gen V Password",
      bodyHtml,
      ctaLabel: "Reset My Password",
      ctaUrl: params.resetUrl
    }),
    template: "PASSWORD_RESET",
    idempotencyKey: buildIdempotencyKey("password_reset", [params.userId, params.resetUrl]),
    relatedEntityType: "users",
    relatedEntityId: params.userId
  });
}
async function sendBroadcastEmail(params) {
  const name = params.recipientName?.trim() || "Creator";
  const subject = `[GEN V Broadcast] ${params.subject}`;
  const text = [
    `Hi ${name},`,
    "",
    `A new GEN V broadcast has been delivered to you:`,
    "",
    `${params.subject}`,
    "",
    params.body,
    "",
    "\u2014 The Gen V Team"
  ].join("\n");
  const bodyHtml = `
    <p style="margin:0 0 14px;">Hi <strong style="color:#ffffff;">${escapeHtml2(name)}</strong>,</p>
    <div style="padding:16px 18px;border-radius:14px;background-color:#11131C;border:1px solid #1e293b;margin:14px 0 18px;">
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#f43f5e;margin-bottom:8px;">
        GEN V Broadcast
      </div>
      <div style="color:#e2e8f0;font-size:14px;font-weight:700;margin-bottom:10px;">
        ${escapeHtml2(params.subject)}
      </div>
      <div style="color:#cbd5e1;font-size:14px;line-height:1.7;white-space:pre-wrap;">
        ${escapeHtml2(params.body)}
      </div>
    </div>
  `;
  return sendTrackedEmail({
    userId: params.userId,
    to: params.toEmail,
    subject,
    text,
    html: wrapGenVEmailHtml({
      badgeText: "Broadcast",
      badgeColor: "#e11d48",
      heading: `GEN V Broadcast: ${params.subject}`,
      bodyHtml
    }),
    template: "BROADCAST_EMAIL",
    idempotencyKey: buildIdempotencyKey("broadcast_email", [params.userId, params.subject, params.body]),
    relatedEntityType: "messages",
    relatedEntityId: params.relatedEntityId || null
  });
}

// server/lib/phone.ts
import { parsePhoneNumberFromString, AsYouType, getCountryCallingCode } from "libphonenumber-js";
var COUNTRY_OPTIONS = [
  // Africa
  { code: "NG", name: "Nigeria", dialCode: "+234" },
  { code: "GH", name: "Ghana", dialCode: "+233" },
  { code: "ZA", name: "South Africa", dialCode: "+27" },
  { code: "KE", name: "Kenya", dialCode: "+254" },
  { code: "UG", name: "Uganda", dialCode: "+256" },
  { code: "TZ", name: "Tanzania", dialCode: "+255" },
  { code: "RW", name: "Rwanda", dialCode: "+250" },
  { code: "ET", name: "Ethiopia", dialCode: "+251" },
  { code: "CI", name: "C\xF4te d\u2019Ivoire", dialCode: "+225" },
  { code: "CM", name: "Cameroon", dialCode: "+237" },
  { code: "MA", name: "Morocco", dialCode: "+212" },
  { code: "EG", name: "Egypt", dialCode: "+20" },
  { code: "TN", name: "Tunisia", dialCode: "+216" },
  { code: "DZ", name: "Algeria", dialCode: "+213" },
  { code: "SN", name: "Senegal", dialCode: "+221" },
  { code: "MG", name: "Madagascar", dialCode: "+261" },
  { code: "ZW", name: "Zimbabwe", dialCode: "+263" },
  { code: "ZM", name: "Zambia", dialCode: "+260" },
  { code: "MZ", name: "Mozambique", dialCode: "+258" },
  { code: "NA", name: "Namibia", dialCode: "+264" },
  { code: "BF", name: "Burkina Faso", dialCode: "+226" },
  { code: "ML", name: "Mali", dialCode: "+223" },
  { code: "BJ", name: "Benin", dialCode: "+229" },
  { code: "TG", name: "Togo", dialCode: "+228" },
  { code: "NE", name: "Niger", dialCode: "+227" },
  { code: "ML", name: "Mali", dialCode: "+223" },
  { code: "CV", name: "Cape Verde", dialCode: "+238" },
  { code: "GM", name: "Gambia", dialCode: "+220" },
  { code: "SL", name: "Sierra Leone", dialCode: "+232" },
  { code: "LR", name: "Liberia", dialCode: "+231" },
  { code: "GW", name: "Guinea-Bissau", dialCode: "+245" },
  { code: "GA", name: "Gabon", dialCode: "+241" },
  { code: "CG", name: "Congo", dialCode: "+242" },
  { code: "CD", name: "DR Congo", dialCode: "+243" },
  { code: "AO", name: "Angola", dialCode: "+244" },
  { code: "RW", name: "Rwanda", dialCode: "+250" },
  { code: "MW", name: "Malawi", dialCode: "+265" },
  // Europe
  { code: "GB", name: "United Kingdom", dialCode: "+44" },
  { code: "IE", name: "Ireland", dialCode: "+353" },
  { code: "DE", name: "Germany", dialCode: "+49" },
  { code: "FR", name: "France", dialCode: "+33" },
  { code: "IT", name: "Italy", dialCode: "+39" },
  { code: "ES", name: "Spain", dialCode: "+34" },
  { code: "PT", name: "Portugal", dialCode: "+351" },
  { code: "NL", name: "Netherlands", dialCode: "+31" },
  { code: "BE", name: "Belgium", dialCode: "+32" },
  { code: "SE", name: "Sweden", dialCode: "+46" },
  { code: "NO", name: "Norway", dialCode: "+47" },
  { code: "DK", name: "Denmark", dialCode: "+45" },
  { code: "FI", name: "Finland", dialCode: "+358" },
  { code: "PL", name: "Poland", dialCode: "+48" },
  { code: "CZ", name: "Czechia", dialCode: "+420" },
  { code: "AT", name: "Austria", dialCode: "+43" },
  { code: "CH", name: "Switzerland", dialCode: "+41" },
  { code: "GR", name: "Greece", dialCode: "+30" },
  { code: "RO", name: "Romania", dialCode: "+40" },
  { code: "HU", name: "Hungary", dialCode: "+36" },
  { code: "UA", name: "Ukraine", dialCode: "+380" },
  { code: "RU", name: "Russia", dialCode: "+7" },
  { code: "TR", name: "Turkey", dialCode: "+90" },
  // Middle East
  { code: "AE", name: "United Arab Emirates", dialCode: "+971" },
  { code: "SA", name: "Saudi Arabia", dialCode: "+966" },
  { code: "QA", name: "Qatar", dialCode: "+974" },
  { code: "KW", name: "Kuwait", dialCode: "+965" },
  { code: "BH", name: "Bahrain", dialCode: "+973" },
  { code: "OM", name: "Oman", dialCode: "+968" },
  { code: "IL", name: "Israel", dialCode: "+972" },
  { code: "JO", name: "Jordan", dialCode: "+962" },
  { code: "LB", name: "Lebanon", dialCode: "+961" },
  // Asia
  { code: "IN", name: "India", dialCode: "+91" },
  { code: "PK", name: "Pakistan", dialCode: "+92" },
  { code: "BD", name: "Bangladesh", dialCode: "+880" },
  { code: "SG", name: "Singapore", dialCode: "+65" },
  { code: "MY", name: "Malaysia", dialCode: "+60" },
  { code: "ID", name: "Indonesia", dialCode: "+62" },
  { code: "PH", name: "Philippines", dialCode: "+63" },
  { code: "VN", name: "Vietnam", dialCode: "+84" },
  { code: "TH", name: "Thailand", dialCode: "+66" },
  { code: "JP", name: "Japan", dialCode: "+81" },
  { code: "KR", name: "South Korea", dialCode: "+82" },
  { code: "CN", name: "China", dialCode: "+86" },
  { code: "HK", name: "Hong Kong", dialCode: "+852" },
  { code: "TW", name: "Taiwan", dialCode: "+886" },
  // Americas
  { code: "US", name: "United States", dialCode: "+1" },
  { code: "CA", name: "Canada", dialCode: "+1" },
  { code: "MX", name: "Mexico", dialCode: "+52" },
  { code: "BR", name: "Brazil", dialCode: "+55" },
  { code: "AR", name: "Argentina", dialCode: "+54" },
  { code: "CO", name: "Colombia", dialCode: "+57" },
  { code: "CL", name: "Chile", dialCode: "+56" },
  { code: "PE", name: "Peru", dialCode: "+51" },
  { code: "VE", name: "Venezuela", dialCode: "+58" },
  { code: "EC", name: "Ecuador", dialCode: "+593" },
  { code: "CR", name: "Costa Rica", dialCode: "+506" },
  { code: "PA", name: "Panama", dialCode: "+507" },
  { code: "DO", name: "Dominican Republic", dialCode: "+1" },
  { code: "CU", name: "Cuba", dialCode: "+53" },
  // Oceania
  { code: "AU", name: "Australia", dialCode: "+61" },
  { code: "NZ", name: "New Zealand", dialCode: "+64" },
  { code: "FJ", name: "Fiji", dialCode: "+679" }
];
var COUNTRY_OPTIONS_UNIQUE = Array.from(
  new Map(COUNTRY_OPTIONS.map((c) => [c.code, c])).values()
);
function getCountryByCode(code) {
  return COUNTRY_OPTIONS_UNIQUE.find((c) => c.code.toLowerCase() === String(code || "").toLowerCase());
}
function normalizePhoneToE164(raw, countryCode) {
  const str = typeof raw === "string" ? raw.trim() : "";
  if (!str) {
    return { valid: false, formatted: "", error: "Phone number is required." };
  }
  if (!/^[+]?[\d\s\-()]+$/.test(str)) {
    return {
      valid: false,
      formatted: "",
      error: "Phone number may only contain numbers, spaces, dashes and an optional leading +."
    };
  }
  const country = getCountryByCode(countryCode);
  if (!country) {
    return { valid: false, formatted: "", error: "Select a valid country." };
  }
  let digits = str.replace(/[^\d]/g, "");
  const hadPlus = str.startsWith("+");
  try {
    const countryCodeTyped = country.code;
    const formatter = new AsYouType(countryCodeTyped);
    let entered = "";
    if (hadPlus) {
      const parsed2 = parsePhoneNumberFromString(str, countryCodeTyped);
      if (parsed2 && parsed2.isValid()) {
        return { valid: true, formatted: parsed2.number };
      }
      entered = str;
    } else {
      entered = `${country.dialCode}${digits}`;
    }
    const formatted = formatter.input(entered);
    const parsed = parsePhoneNumberFromString(formatted || entered, countryCodeTyped);
    if (!parsed || !parsed.isValid()) {
      return {
        valid: false,
        formatted: "",
        error: `Please enter a valid ${country.name} phone number.`
      };
    }
    return { valid: true, formatted: parsed.number };
  } catch {
    return {
      valid: false,
      formatted: "",
      error: `Please check the number of digits for ${country.name}.`
    };
  }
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
  if (options.countryCode) {
    return normalizePhoneToE164(str, options.countryCode);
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
var OAUTH_TX_COOKIE = "genv_oauth_tx";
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
       u.supabase_auth_id,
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
       yc.channel_id AS youtube_channel_id,
       yc.channel_url,
       yc.channel_name,
       yc.channel_handle,
       yc.verification_mode,
       yc.verification_status,
       yc.google_oauth_verified,
       yc.verified_at AS youtube_verified_at,
       yc.subscribers_count,
       yc.baseline_subscribers AS yt_baseline_subscribers,
       yc.baseline_at AS yt_baseline_at,
       yc.videos_count,
       cg.baseline_subscribers,
       cg.baseline_videos_count,
       cg.target_subscribers,
       cg.genv_subscribers_acquired,
       cg.monthly_upload_goal,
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
           SELECT cn.niche_id FROM creator_niches cn WHERE cn.user_id = u.id AND cn.is_primary = FALSE ORDER BY cn.niche_id ASC
         ),
         ARRAY[]::int[]
       ) AS additional_niche_ids,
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
     LEFT JOIN creator_goals cg ON cg.user_id = u.id
     LEFT JOIN pod_members pm ON pm.user_id = u.id
     LEFT JOIN pods ON pods.id = pm.pod_id
     WHERE u.id = $1`,
    [userId]
  );
  const row = userRes.rows[0];
  if (!row) return null;
  const latestSubmissionRes = await query(
    `SELECT
       id,
       plan_code,
       plan_label,
       duration_days,
       amount_ngn,
       currency,
       receipt_file_name,
       verification_status,
       rejection_reason,
       submitted_at,
       reviewed_at
     FROM payment_submissions
     WHERE user_id = $1
     ORDER BY submitted_at DESC
     LIMIT 1`,
    [userId]
  );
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
    latest_payment_submission: latestSubmissionRes.rows[0] || null,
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
  if (!check.valid) {
    return {
      provided: true,
      valid: false,
      error: check.error || "Enter a valid Referrer's Phone Number."
    };
  }
  const targetHash = hashPhoneForLookup(check.formatted);
  if (!targetHash) {
    return {
      provided: true,
      valid: false,
      error: "Enter a valid Referrer's Phone Number."
    };
  }
  for (const ownPh of ownPhonesFormatted) {
    if (ownPh && hashPhoneForLookup(ownPh) === targetHash) {
      return {
        provided: true,
        valid: false,
        error: "You cannot refer yourself using your own phone number."
      };
    }
  }
  const matchRes = await query(
    `SELECT p.user_id
     FROM profiles p
     JOIN users u ON u.id = p.user_id
     WHERE p.phone_hash = $1
       AND u.is_demo = FALSE
     LIMIT 1`,
    [targetHash]
  );
  if (matchRes.rows.length === 0) {
    return {
      provided: true,
      valid: false,
      error: "That Referrer's Phone Number is not registered to an active GEN V member. Check the number or leave it blank."
    };
  }
  const refUid = matchRes.rows[0].user_id;
  if (excludeUserId && refUid === excludeUserId) {
    return {
      provided: true,
      valid: false,
      error: "You cannot refer your own account."
    };
  }
  return {
    provided: true,
    valid: true,
    formattedPhone: check.formatted,
    referrerUserId: refUid
  };
}
authRouter.get("/public/overview", async (_req, res) => {
  const [statsRes, nichesRes, plans, discountCfg, bankConfig, cfg] = await Promise.all([
    query(
      `SELECT
         (SELECT COUNT(*)::int FROM creator_profiles WHERE membership_status IN ('ACTIVE', 'WAIVED') AND member_status <> 'EVICTED') AS active_creators,
         (SELECT COUNT(*)::int FROM pods WHERE is_active = TRUE) AS active_pods,
         (SELECT COUNT(*)::int FROM pods) AS total_pods,
         (SELECT COALESCE(SUM(subscribers_count), 0)::int FROM youtube_channels) AS collective_subscribers`
    ),
    query(
      `SELECT
         n.id,
         n.name,
         n.slug,
         n.category_group,
         COALESCE(
           json_agg(
             json_build_object('id', sn.id, 'name', sn.name, 'slug', sn.slug)
             ORDER BY sn.name
           ) FILTER (WHERE sn.id IS NOT NULL),
           '[]'::json
         ) AS sub_niches
       FROM niches n
       LEFT JOIN sub_niches sn ON sn.niche_id = n.id
       WHERE n.is_active = TRUE
       GROUP BY n.id
       ORDER BY n.name ASC`
    ),
    getSubscriptionPlansConfig(),
    getMultiAccountDiscountConfig(),
    getBankTransferConfig(),
    getSystemConfig()
  ]);
  res.json({
    stats: statsRes.rows[0] || {
      active_creators: 0,
      active_pods: 6,
      total_pods: 30,
      collective_subscribers: 0
    },
    niches: nichesRes.rows,
    subscriptionPlans: plans,
    multiAccountDiscounts: discountCfg,
    bankTransferDetails: {
      accountName: bankConfig.accountName,
      bankName: bankConfig.bankName,
      accountNumber: bankConfig.accountNumber
    },
    supportedTimezones: SUPPORTED_TIMEZONES,
    config: cfg,
    oauthStatus: getYouTubeIntegrationStatus()
  });
});
authRouter.post("/auth/register", (_req, res) => {
  res.status(403).json({
    error: 'GEN V requires genuine Google OAuth 2.0 authentication. Click "Continue with Google".'
  });
});
authRouter.post("/auth/validate-referrer", async (req, res) => {
  const { referrerPhone } = req.body || {};
  const result = await resolveAndValidateReferrerPhone(referrerPhone, req.user?.id || null);
  if (!result.valid) {
    res.status(400).json({ valid: false, error: result.error });
    return;
  }
  res.json({ valid: true, provided: result.provided, formattedPhone: result.formattedPhone });
});
async function provisionOrAuthenticateGoogleUser(params) {
  const {
    googleId,
    supabaseAuthId,
    email,
    emailVerified,
    fullName,
    avatarUrl,
    scopesGranted,
    oauthTokenEncrypted,
    youtubeChannel,
    statePayload
  } = params;
  const normalizedEmail = email.trim().toLowerCase();
  if (statePayload.intent === "verify_youtube" && statePayload.currentUserId) {
    const uid = statePayload.currentUserId;
    if (!youtubeChannel?.channelId) {
      throw new Error(
        "YouTube channel verification could not be completed because no accessible YouTube channel was confirmed by YouTube Data API v3."
      );
    }
    const dupCh = await query(
      `SELECT user_id FROM youtube_channels WHERE channel_id = $1 AND user_id <> $2`,
      [youtubeChannel.channelId, uid]
    );
    if (dupCh.rows.length > 0) {
      throw new Error(
        "This YouTube channel is already verified and linked to another GEN V account."
      );
    }
    const regIdentity = await query(
      `SELECT u.google_id, gi.google_sub
       FROM users u
       LEFT JOIN google_identities gi ON gi.user_id = u.id
       WHERE u.id = $1`,
      [uid]
    );
    const regRow = regIdentity.rows[0];
    const registeredGoogleSub = regRow?.google_sub || regRow?.google_id || null;
    if (registeredGoogleSub && googleId !== registeredGoogleSub) {
      throw new Error(
        "Google Account Mismatch: You selected a different Google account from the one used to create your Gen V account. Please switch to the same Google account you used during registration to connect and verify your YouTube channel."
      );
    }
    await query(
      `UPDATE users
       SET google_id = COALESCE(google_id, $2),
           supabase_auth_id = COALESCE(supabase_auth_id, $3),
           email_verified = TRUE,
           updated_at = NOW()
       WHERE id = $1`,
      [uid, googleId, supabaseAuthId || null]
    );
    await query(
      `INSERT INTO google_identities (user_id, google_sub, email, email_verified, full_name, avatar_url, scopes_granted, last_authenticated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         google_sub = EXCLUDED.google_sub,
         email = EXCLUDED.email,
         email_verified = EXCLUDED.email_verified,
         scopes_granted = EXCLUDED.scopes_granted,
         last_authenticated_at = NOW()`,
      [uid, googleId, normalizedEmail, emailVerified, fullName, avatarUrl || null, scopesGranted]
    );
    await query(
      `INSERT INTO youtube_channels (
         user_id, channel_id, channel_url, channel_name, channel_handle,
         description, thumbnail_url, verification_mode, verification_status,
         google_oauth_verified, oauth_token_encrypted, verified_at,
         subscribers_count, videos_count, last_synced_at
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, 'OAUTH_API', 'VERIFIED',
         TRUE, $8, NOW(),
         $9, $10, NOW()
       )
       ON CONFLICT (user_id) DO UPDATE SET
         channel_id = EXCLUDED.channel_id,
         channel_url = EXCLUDED.channel_url,
         channel_name = EXCLUDED.channel_name,
         channel_handle = EXCLUDED.channel_handle,
         description = CASE WHEN length(EXCLUDED.description) > 0 THEN EXCLUDED.description ELSE youtube_channels.description END,
         thumbnail_url = COALESCE(EXCLUDED.thumbnail_url, youtube_channels.thumbnail_url),
         verification_mode = 'OAUTH_API',
         verification_status = 'VERIFIED',
         google_oauth_verified = TRUE,
         oauth_token_encrypted = COALESCE(EXCLUDED.oauth_token_encrypted, youtube_channels.oauth_token_encrypted),
         verified_at = NOW(),
         subscribers_count = EXCLUDED.subscribers_count,
         videos_count = EXCLUDED.videos_count,
         last_synced_at = NOW()`,
      [
        uid,
        youtubeChannel.channelId,
        youtubeChannel.channelUrl,
        youtubeChannel.channelName,
        youtubeChannel.channelHandle,
        youtubeChannel.description,
        youtubeChannel.thumbnailUrl || null,
        oauthTokenEncrypted,
        youtubeChannel.subscribersCount,
        youtubeChannel.videosCount
      ]
    );
    await query(
      `INSERT INTO creator_goals (user_id, baseline_subscribers, baseline_videos_count, target_subscribers, genv_subscribers_acquired)
       VALUES ($1, $2, $3, 1000, 0)
       ON CONFLICT (user_id) DO UPDATE SET
         baseline_subscribers = EXCLUDED.baseline_subscribers,
         baseline_videos_count = EXCLUDED.baseline_videos_count,
         target_subscribers = 1000,
         genv_subscribers_acquired = 0`,
      [uid, youtubeChannel.subscribersCount, youtubeChannel.videosCount]
    );
    await query(
      `UPDATE youtube_channels
       SET baseline_subscribers = CASE
             WHEN baseline_subscribers = 0 THEN subscribers_count
             ELSE youtube_channels.baseline_subscribers
           END,
           baseline_at = COALESCE(baseline_at, NOW())
       WHERE user_id = $1`,
      [uid]
    );
    await query(
      `UPDATE profiles
       SET onboarding_step = CASE WHEN onboarding_step >= 3 THEN GREATEST(onboarding_step, 4) ELSE onboarding_step END,
           updated_at = NOW()
       WHERE user_id = $1`,
      [uid]
    );
    await logActivity(uid, "YOUTUBE_CHANNEL_VERIFIED_OAUTH", {
      channelId: youtubeChannel.channelId,
      channelHandle: youtubeChannel.channelHandle,
      subscribersCount: youtubeChannel.subscribersCount
    });
    return { userId: uid, isNewUser: false };
  }
  const existingRes = await query(
    `SELECT
       u.id,
       EXISTS (
         SELECT 1 FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id
         WHERE ur.user_id = u.id AND r.slug = 'founder'
       ) AS is_founder
     FROM users u
     WHERE u.google_id = $1
        OR ($2::uuid IS NOT NULL AND u.supabase_auth_id = $2)
        OR u.email = $3
     LIMIT 1`,
    [googleId, supabaseAuthId || null, normalizedEmail]
  );
  if (existingRes.rows.length > 0) {
    const existing = existingRes.rows[0];
    if (existing.is_founder) {
      throw new Error(
        "Founder accounts are isolated from member Google login. Please sign in through the dedicated Founder Portal."
      );
    }
    await query(
      `UPDATE users
       SET google_id = COALESCE(google_id, $2),
           supabase_auth_id = COALESCE(supabase_auth_id, $3),
           email_verified = TRUE,
           last_login_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [existing.id, googleId, supabaseAuthId || null]
    );
    await query(
      `INSERT INTO google_identities (user_id, google_sub, email, email_verified, full_name, avatar_url, scopes_granted, last_authenticated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         google_sub = EXCLUDED.google_sub,
         email = EXCLUDED.email,
         email_verified = EXCLUDED.email_verified,
         avatar_url = COALESCE(EXCLUDED.avatar_url, google_identities.avatar_url),
         last_authenticated_at = NOW()`,
      [existing.id, googleId, normalizedEmail, emailVerified, fullName, avatarUrl || null, scopesGranted]
    );
    if (avatarUrl) {
      await query(
        `UPDATE profiles SET avatar_url = COALESCE(avatar_url, $2) WHERE user_id = $1`,
        [existing.id, avatarUrl]
      );
    }
    await logActivity(existing.id, "USER_LOGIN", { method: "google_oidc" });
    return { userId: existing.id, isNewUser: false };
  }
  const oauthPlaceholderHash = await bcrypt.hash(
    `oauth-only:${crypto2.randomBytes(32).toString("hex")}`,
    10
  );
  let primaryAccountId = null;
  let accountSequence = 1;
  if (statePayload.intent === "add_account" && statePayload.primaryAccountUserId) {
    const rootRes = await query(
      `SELECT id, primary_account_id FROM users WHERE id = $1`,
      [statePayload.primaryAccountUserId]
    );
    if (rootRes.rows.length > 0) {
      primaryAccountId = rootRes.rows[0].primary_account_id || rootRes.rows[0].id;
      const cntRes = await query(
        `SELECT COALESCE(MAX(account_sequence), 1)::int AS max_seq
         FROM users
         WHERE id = $1 OR primary_account_id = $1`,
        [primaryAccountId]
      );
      accountSequence = Number(cntRes.rows[0]?.max_seq || 1) + 1;
    }
  }
  const insUser = await query(
    `INSERT INTO users (
       email, password_hash, google_id, supabase_auth_id,
       primary_account_id, account_sequence, email_verified, is_demo, last_login_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, TRUE, FALSE, NOW())
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [
      normalizedEmail,
      oauthPlaceholderHash,
      googleId,
      supabaseAuthId || null,
      primaryAccountId,
      accountSequence
    ]
  );
  if (insUser.rows.length === 0) {
    const raced = await query(
      `SELECT id FROM users
       WHERE google_id = $1
          OR ($2::uuid IS NOT NULL AND supabase_auth_id = $2)
          OR email = $3
       LIMIT 1`,
      [googleId, supabaseAuthId || null, normalizedEmail]
    );
    const existingId = raced.rows[0]?.id;
    if (existingId) {
      await query(
        `UPDATE users
         SET google_id = COALESCE(google_id, $2),
             supabase_auth_id = COALESCE(supabase_auth_id, $3),
             email_verified = TRUE,
             last_login_at = NOW(),
             updated_at = NOW()
         WHERE id = $1`,
        [existingId, googleId, supabaseAuthId || null]
      );
      await query(
        `INSERT INTO google_identities (user_id, google_sub, email, email_verified, full_name, avatar_url, scopes_granted, last_authenticated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           google_sub = EXCLUDED.google_sub,
           email = EXCLUDED.email,
           email_verified = EXCLUDED.email_verified,
           avatar_url = COALESCE(EXCLUDED.avatar_url, google_identities.avatar_url),
           last_authenticated_at = NOW()`,
        [existingId, googleId, normalizedEmail, emailVerified, fullName, avatarUrl || null, scopesGranted]
      );
      if (avatarUrl) {
        await query(
          `UPDATE profiles SET avatar_url = COALESCE(avatar_url, $2) WHERE user_id = $1`,
          [existingId, avatarUrl]
        );
      }
      await logActivity(existingId, "USER_LOGIN", { method: "google_oidc" });
      return { userId: existingId, isNewUser: false };
    }
    throw new Error("Unable to provision your account. Please try signing in again.");
  }
  const newUserId = insUser.rows[0].id;
  const memberRoleRes = await query(`SELECT id FROM roles WHERE slug = 'creator'`);
  if (memberRoleRes.rows[0]?.id) {
    await query(
      `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [newUserId, memberRoleRes.rows[0].id]
    );
  }
  let validatedRefPhone = null;
  let referrerUserId = null;
  if (statePayload.referrerPhone) {
    const refCheck = await resolveAndValidateReferrerPhone(statePayload.referrerPhone, newUserId);
    if (refCheck.valid && refCheck.referrerUserId) {
      validatedRefPhone = refCheck.formattedPhone || null;
      referrerUserId = refCheck.referrerUserId;
    }
  }
  await query(
    `INSERT INTO google_identities (user_id, google_sub, email, email_verified, full_name, avatar_url, scopes_granted)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (user_id) DO NOTHING`,
    [newUserId, googleId, normalizedEmail, emailVerified, fullName, avatarUrl || null, scopesGranted]
  );
  await query(
    `INSERT INTO profiles (
       user_id, full_name, display_name, avatar_url, phone_encrypted, phone_hash,
       referred_by_phone, onboarding_step, onboarding_completed
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, 1, FALSE)`,
    [
      newUserId,
      fullName,
      fullName,
      avatarUrl || null,
      null,
      null,
      validatedRefPhone
    ]
  );
  await query(
    `INSERT INTO creator_profiles (
       user_id, member_status, membership_status, subscription_plan, current_rank
     ) VALUES ($1, 'ACTIVE', 'PENDING_VERIFICATION', 'MONTHLY', 'New')`,
    [newUserId]
  );
  await query(
    `INSERT INTO creator_goals (user_id, baseline_subscribers, target_subscribers, baseline_videos_count)
     VALUES ($1, 0, 1000, 0)
     ON CONFLICT (user_id) DO NOTHING`,
    [newUserId]
  );
  if (referrerUserId && validatedRefPhone) {
    await query(
      `INSERT INTO referrals (referrer_user_id, referred_user_id, referrer_phone_entered, status, value_awarded)
       VALUES ($1, $2, $3, 'PENDING', 0)
       ON CONFLICT (referred_user_id) DO NOTHING`,
      [referrerUserId, newUserId, validatedRefPhone]
    );
  }
  await logActivity(newUserId, "USER_REGISTERED_GOOGLE_OIDC", {
    accountSequence,
    hasReferrer: Boolean(referrerUserId)
  });
  return { userId: newUserId, isNewUser: true };
}
function getRequestOrigin(req) {
  const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "http").split(",")[0].trim();
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "localhost:3000").split(",")[0].trim();
  return resolveProductionOrigin(`${proto}://${host}`);
}
authRouter.post("/auth/google/init", async (req, res) => {
  const {
    intent = "register",
    referrerPhone = "",
    primaryAccountUserId
  } = req.body || {};
  const validIntents = ["register", "login", "verify_youtube", "add_account"];
  const cleanIntent = validIntents.includes(String(intent)) ? String(intent) : "register";
  if (cleanIntent === "verify_youtube" && !req.user) {
    res.status(401).json({ error: "Sign in with Google before verifying your YouTube channel." });
    return;
  }
  if (cleanIntent === "add_account") {
    if (!req.user) {
      res.status(401).json({ error: "You must be signed in to add a linked account." });
      return;
    }
    if (!primaryAccountUserId) {
      const selfRes = await query(
        `SELECT id, primary_account_id FROM users WHERE id = $1`,
        [req.user.id]
      );
      if (selfRes.rows.length === 0) {
        res.status(401).json({ error: "Signed-in account not found." });
        return;
      }
    } else {
      const ownedRes = await query(
        `SELECT id, primary_account_id FROM users WHERE id = $1`,
        [String(primaryAccountUserId)]
      );
      if (ownedRes.rows.length === 0) {
        res.status(400).json({ error: "Invalid primary account reference." });
        return;
      }
      const requestedRoot = ownedRes.rows[0].primary_account_id || ownedRes.rows[0].id;
      const callerRes = await query(
        `SELECT id, primary_account_id FROM users WHERE id = $1`,
        [req.user.id]
      );
      if (callerRes.rows.length === 0) {
        res.status(401).json({ error: "Signed-in account not found." });
        return;
      }
      const callerRoot = callerRes.rows[0].primary_account_id || callerRes.rows[0].id;
      if (requestedRoot !== callerRoot) {
        res.status(403).json({ error: "You can only add accounts under your own primary account." });
        return;
      }
    }
  }
  let cleanRefPhone;
  if (cleanIntent === "register" && String(referrerPhone || "").trim()) {
    const refCheck = await resolveAndValidateReferrerPhone(referrerPhone);
    if (!refCheck.valid) {
      res.status(400).json({ error: refCheck.error });
      return;
    }
    cleanRefPhone = refCheck.formattedPhone;
  }
  const origin = getRequestOrigin(req);
  const nonce = crypto2.randomBytes(18).toString("base64url");
  const csrf = crypto2.randomBytes(18).toString("base64url");
  const { codeVerifier, codeChallenge } = generatePkcePair();
  const stateToken = signOAuthState({
    nonce,
    csrf,
    codeVerifier,
    intent: cleanIntent,
    referrerPhone: cleanRefPhone,
    primaryAccountUserId: primaryAccountUserId ? String(primaryAccountUserId) : void 0,
    currentUserId: req.user?.id,
    redirectOrigin: origin
  });
  const isSecure = origin.startsWith("https://");
  res.cookie(OAUTH_TX_COOKIE, csrf, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecure,
    maxAge: 20 * 60 * 1e3,
    path: "/"
  });
  if (isGoogleOAuthConfigured()) {
    const authUrl = buildGoogleOAuthUrl({
      state: stateToken,
      nonce,
      codeChallenge,
      intent: cleanIntent,
      loginHintEmail: req.user?.email,
      requestOrigin: origin
    });
    if (authUrl) {
      res.json({
        configured: true,
        mode: "GOOGLE_OIDC",
        authUrl,
        state: stateToken
      });
      return;
    }
  }
  if (isSupabaseAuthConfigured()) {
    res.json({
      configured: true,
      mode: "SUPABASE_OAUTH",
      state: stateToken,
      scopes: cleanIntent === "verify_youtube" ? "openid email profile https://www.googleapis.com/auth/youtube.readonly" : "openid email profile",
      redirectTo: `${origin}/?oauth_state=${encodeURIComponent(stateToken)}`
    });
    return;
  }
  res.status(503).json({
    configured: false,
    code: "GOOGLE_OAUTH_NOT_CONFIGURED",
    error: "Google OAuth 2.0 credentials are not configured yet on this deployment. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (or SUPABASE_URL and VITE_SUPABASE_ANON_KEY with Google Auth enabled) in your production environment variables."
  });
});
function formatPaymentAwaitingApprovalMessage(email) {
  return `Your payment is awaiting approval. You can proceed to Step 3 and complete the rest of your setup while your payment awaits verification.`;
}
async function checkPendingApprovalLoginGate(userId) {
  const gateRes = await query(
    `SELECT
       u.email,
       COALESCE(p.onboarding_completed, FALSE) AS onboarding_completed,
       COALESCE(cp.membership_status, 'PENDING_VERIFICATION') AS membership_status,
       cp.subscription_expires_at,
       EXISTS (
         SELECT 1 FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id
         WHERE ur.user_id = u.id
           AND r.slug IN ('founder', 'community_admin', 'admin_moderator')
       ) AS is_staff,
       (
         SELECT ps.verification_status
         FROM payment_submissions ps
         WHERE ps.user_id = u.id
         ORDER BY ps.submitted_at DESC
         LIMIT 1
       ) AS latest_payment_status
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN creator_profiles cp ON cp.user_id = u.id
     WHERE u.id = $1`,
    [userId]
  );
  const row = gateRes.rows[0];
  if (!row) {
    return { blocked: false, email: "", message: "" };
  }
  const isSubscriptionActive = row.is_staff || row.membership_status === "WAIVED" || row.membership_status === "ACTIVE" && (!row.subscription_expires_at || Date.parse(row.subscription_expires_at) > Date.now());
  if (row.onboarding_completed && !isSubscriptionActive && row.latest_payment_status !== "REJECTED" && row.membership_status !== "REJECTED") {
    return {
      blocked: true,
      email: row.email,
      message: formatPaymentAwaitingApprovalMessage(row.email)
    };
  }
  return { blocked: false, email: row.email, message: "" };
}
authRouter.get("/auth/google/callback", async (req, res) => {
  const oauthError = String(req.query.error || "").trim();
  const code = String(req.query.code || "").trim();
  const state = String(req.query.state || "").trim();
  const cookieCsrf = String(req.cookies?.[OAUTH_TX_COOKIE] || "").trim();
  res.clearCookie(OAUTH_TX_COOKIE, { path: "/" });
  if (oauthError) {
    const friendly = oauthError === "access_denied" ? "Google sign-in was cancelled. Click Sign in with Google or Continue with Google to try again." : `Google authentication error: ${oauthError}`;
    res.redirect(`/?oauth_error=${encodeURIComponent(friendly)}`);
    return;
  }
  const statePayload = verifyOAuthState(state);
  if (!code || !statePayload) {
    res.redirect(
      "/?oauth_error=" + encodeURIComponent("Invalid or expired Google OAuth session. Please try again.")
    );
    return;
  }
  if (cookieCsrf && statePayload.csrf && cookieCsrf !== statePayload.csrf) {
    res.redirect(
      "/?oauth_error=" + encodeURIComponent("Google OAuth state verification failed (CSRF mismatch). Please retry.")
    );
    return;
  }
  try {
    const origin = statePayload.redirectOrigin || getRequestOrigin(req);
    const exchanged = await exchangeGoogleOAuthCode({
      code,
      codeVerifier: statePayload.codeVerifier,
      expectedNonce: statePayload.nonce,
      requireYouTubeChannel: statePayload.intent === "verify_youtube",
      requestOrigin: origin
    });
    const { userId } = await provisionOrAuthenticateGoogleUser({
      googleId: exchanged.googleId,
      email: exchanged.email,
      emailVerified: exchanged.emailVerified,
      fullName: exchanged.fullName,
      avatarUrl: exchanged.avatarUrl,
      scopesGranted: exchanged.scopesGranted,
      oauthTokenEncrypted: exchanged.oauthTokenEncrypted,
      youtubeChannel: exchanged.youtubeChannel,
      statePayload
    });
    if (statePayload.intent !== "verify_youtube") {
      const gate = await checkPendingApprovalLoginGate(userId);
      if (gate.blocked) {
        res.clearCookie("genv_session", { path: "/" });
        res.redirect(
          `/?payment_awaiting_approval=1&pending_email=${encodeURIComponent(gate.email)}`
        );
        return;
      }
    }
    const token = await issueFreshSessionToken(res, userId);
    const extra = statePayload.intent === "verify_youtube" ? "&youtube_verified=1" : "";
    res.redirect(`/?oauth_token=${encodeURIComponent(token)}${extra}`);
  } catch (err) {
    res.redirect(
      `/?oauth_error=${encodeURIComponent(err.message || "Google authentication failed.")}`
    );
  }
});
authRouter.post("/auth/supabase/exchange", async (req, res) => {
  const { accessToken, providerToken, state } = req.body || {};
  if (!accessToken || typeof accessToken !== "string") {
    res.status(400).json({ error: "Missing Supabase authentication access token." });
    return;
  }
  const statePayload = state ? verifyOAuthState(String(state)) : {
    nonce: "",
    csrf: "",
    codeVerifier: "",
    intent: "login"
  };
  if (!statePayload) {
    res.status(400).json({ error: "Invalid or expired OAuth state token." });
    return;
  }
  const verifierClient = getSupabaseAdminClient() || getSupabaseAnonClient();
  if (!verifierClient) {
    res.status(503).json({ error: "Supabase Auth is not configured on the server." });
    return;
  }
  let userData = null;
  try {
    const result = await verifierClient.auth.getUser(accessToken);
    userData = result.data;
    if (result.error || !userData?.user) {
      res.status(401).json({ error: "Failed to verify Supabase Google authentication token." });
      return;
    }
  } catch {
    res.status(503).json({
      error: "Sign-in service is temporarily unavailable. Please try again in a moment."
    });
    return;
  }
  const sbUser = userData.user;
  const email = String(sbUser.email || "").trim().toLowerCase();
  const googleIdentity = (sbUser.identities || []).find((i) => i.provider === "google");
  const googleSub = String(
    googleIdentity?.id || sbUser.user_metadata?.provider_id || sbUser.user_metadata?.sub || sbUser.id
  );
  const fullName = String(
    sbUser.user_metadata?.full_name || sbUser.user_metadata?.name || email.split("@")[0] || "Creator"
  );
  const avatarUrl = sbUser.user_metadata?.avatar_url || sbUser.user_metadata?.picture || void 0;
  if (!email) {
    res.status(400).json({ error: "Google account did not return a verified email address." });
    return;
  }
  try {
    let youtubeChannel;
    if (statePayload.intent === "verify_youtube") {
      if (!providerToken || typeof providerToken !== "string") {
        res.status(400).json({
          error: "Google YouTube access token was not returned. Please approve YouTube read-only access on the Google consent screen."
        });
        return;
      }
      youtubeChannel = await fetchAuthenticatedYouTubeChannel(providerToken);
    }
    const { userId } = await provisionOrAuthenticateGoogleUser({
      googleId: googleSub,
      supabaseAuthId: sbUser.id,
      email,
      emailVerified: Boolean(sbUser.email_confirmed_at || sbUser.user_metadata?.email_verified),
      fullName,
      avatarUrl,
      scopesGranted: statePayload.intent === "verify_youtube" ? "openid email profile https://www.googleapis.com/auth/youtube.readonly" : "openid email profile",
      oauthTokenEncrypted: providerToken ? encryptAtRest(String(providerToken)) : null,
      youtubeChannel,
      statePayload: {
        ...statePayload,
        currentUserId: statePayload.currentUserId || req.user?.id
      }
    });
    if (statePayload.intent !== "verify_youtube") {
      const gate = await checkPendingApprovalLoginGate(userId);
      if (gate.blocked) {
        res.clearCookie("genv_session", { path: "/" });
        res.status(403).json({
          code: "PAYMENT_AWAITING_APPROVAL",
          awaitingPaymentApproval: true,
          email: gate.email,
          error: gate.message
        });
        return;
      }
    }
    const token = await issueFreshSessionToken(res, userId);
    const sessionUser = await buildSessionPayload(userId);
    res.json({ token, user: sessionUser });
  } catch (err) {
    res.status(400).json({ error: err.message || "YouTube verification failed." });
  }
});
var RESET_TOKEN_TTL_MS = 60 * 60 * 1e3;
function hashResetToken(token) {
  return crypto2.createHash("sha256").update(token).digest("hex");
}
function resolveAppOrigin(req) {
  const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "joingenv.com").split(",")[0].trim();
  return `${proto}://${host}`;
}
authRouter.post("/auth/password/forgot", async (req, res) => {
  const emailCheck = validateEmail(req.body?.email);
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }
  const cleanEmail = emailCheck.normalized;
  try {
    const userRes = await query(
      `SELECT u.id, u.email, p.display_name
       FROM users u LEFT JOIN profiles p ON p.user_id = u.id
       WHERE lower(u.email) = lower($1)`,
      [cleanEmail]
    );
    const genericOk = {
      success: true,
      message: "If an account exists for that email address, a password reset link has been sent."
    };
    if (userRes.rows.length === 0) {
      res.json(genericOk);
      return;
    }
    const user = userRes.rows[0];
    const rawToken = crypto2.randomBytes(32).toString("hex");
    const tokenHash = hashResetToken(rawToken);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
    await query(
      `UPDATE users SET reset_token = $2, reset_token_expires = $3, updated_at = NOW() WHERE id = $1`,
      [user.id, tokenHash, expiresAt]
    );
    const origin = resolveAppOrigin(req);
    const resetUrl = `${origin}/#reset-password=${rawToken}`;
    try {
      await sendPasswordResetEmail({
        userId: user.id,
        toEmail: user.email,
        resetUrl,
        appOrigin: origin
      });
    } catch (emailErr) {
      console.error("[auth] password reset email failed:", emailErr?.message || emailErr);
    }
    res.json(genericOk);
  } catch (err) {
    console.error("[auth] forgot password failed:", err?.message || err);
    res.status(500).json({ error: "Could not process the password reset request." });
  }
});
authRouter.post("/auth/password/reset", async (req, res) => {
  const rawToken = typeof req.body?.token === "string" ? req.body.token.trim() : "";
  const newPassword = typeof req.body?.password === "string" ? req.body.password : "";
  if (!rawToken) {
    res.status(400).json({ error: "Reset token is required." });
    return;
  }
  if (newPassword.length < 8) {
    res.status(400).json({ error: "Password must be at least 8 characters." });
    return;
  }
  try {
    const tokenHash = hashResetToken(rawToken);
    const userRes = await query(
      `SELECT id, email, reset_token, reset_token_expires FROM users
       WHERE reset_token = $1`,
      [tokenHash]
    );
    if (userRes.rows.length === 0) {
      res.status(400).json({ error: "Invalid or expired reset token." });
      return;
    }
    const user = userRes.rows[0];
    const expiresMs = user.reset_token_expires ? Date.parse(user.reset_token_expires) : 0;
    if (expiresMs <= Date.now()) {
      await query(`UPDATE users SET reset_token = NULL, reset_token_expires = NULL WHERE id = $1`, [user.id]);
      res.status(400).json({ error: "This reset link has expired. Please request a new one." });
      return;
    }
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await query(
      `UPDATE users SET password_hash = $2, reset_token = NULL, reset_token_expires = NULL, updated_at = NOW() WHERE id = $1`,
      [user.id, passwordHash]
    );
    res.json({ success: true, message: "Your password has been reset. You can now sign in." });
  } catch (err) {
    console.error("[auth] password reset failed:", err?.message || err);
    res.status(500).json({ error: "Could not reset the password. Please try again." });
  }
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
  const targetId = req.body?.targetAccountId || req.body?.targetUserId;
  if (!targetId) {
    res.status(400).json({ error: "Select a linked account to switch to." });
    return;
  }
  const group = await getLinkedAccountGroup(req.user.id);
  const allowed = group.accounts.some((a) => a.id === String(targetId));
  if (!allowed) {
    res.status(403).json({
      error: "You can only switch between accounts linked under your Primary Account."
    });
    return;
  }
  await query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [String(targetId)]);
  await logActivity(String(targetId), "LINKED_ACCOUNT_SWITCHED", {
    fromUserId: req.user.id,
    primaryAccountId: group.rootPrimaryId
  });
  const token = await issueFreshSessionToken(res, String(targetId));
  const sessionUser = await buildSessionPayload(String(targetId));
  res.json({ token, user: sessionUser });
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
import crypto4 from "node:crypto";

// server/services/storage.ts
import crypto3 from "node:crypto";
var RECEIPTS_BUCKET = "payment-receipts";
var MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
var bucketReadyPromise = null;
function detectImageMagicBytes(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 255 && buf[1] === 216 && buf[2] === 255) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }
  if (buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71 && buf[4] === 13 && buf[5] === 10 && buf[6] === 26 && buf[7] === 10) {
    return { mimeType: "image/png", extension: "png" };
  }
  if (buf[0] === 82 && buf[1] === 73 && buf[2] === 70 && buf[3] === 70 && buf[8] === 87 && buf[9] === 69 && buf[10] === 66 && buf[11] === 80) {
    return { mimeType: "image/webp", extension: "webp" };
  }
  return null;
}
function parseAndValidateReceiptDataUrl(rawDataUrl, rawFileName) {
  if (typeof rawDataUrl !== "string" || !rawDataUrl.trim()) {
    throw new Error("Please select a payment screenshot image (JPG, JPEG, PNG, or WebP) to upload.");
  }
  const trimmed = rawDataUrl.trim();
  const match = trimmed.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new Error("Unsupported file format. Upload a valid JPG, JPEG, PNG, or WebP screenshot.");
  }
  const base64Payload = match[2].replace(/\s+/g, "");
  const buffer = Buffer.from(base64Payload, "base64");
  if (buffer.length === 0) {
    throw new Error("Uploaded payment screenshot is empty.");
  }
  if (buffer.length > MAX_RECEIPT_BYTES) {
    throw new Error("Payment screenshot exceeds the 5 MB maximum size limit.");
  }
  const detected = detectImageMagicBytes(buffer);
  if (!detected) {
    throw new Error("File content is not a valid JPG, PNG, or WebP image.");
  }
  const baseName = typeof rawFileName === "string" && rawFileName.trim() ? rawFileName.trim().replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/\.[^.]+$/, "").slice(0, 60) : "receipt";
  return {
    buffer,
    mimeType: detected.mimeType,
    extension: detected.extension,
    sizeBytes: buffer.length,
    safeFileName: `${baseName || "receipt"}.${detected.extension}`
  };
}
async function ensurePrivateReceiptsBucket() {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return;
  if (!bucketReadyPromise) {
    bucketReadyPromise = (async () => {
      const { data: existing, error: getErr } = await supabase.storage.getBucket(RECEIPTS_BUCKET);
      if (getErr || !existing) {
        await supabase.storage.createBucket(RECEIPTS_BUCKET, {
          public: false,
          fileSizeLimit: MAX_RECEIPT_BYTES,
          allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"]
        });
      } else if (existing.public) {
        await supabase.storage.updateBucket(RECEIPTS_BUCKET, {
          public: false,
          fileSizeLimit: MAX_RECEIPT_BYTES,
          allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"]
        });
      }
    })().catch((err) => {
      bucketReadyPromise = null;
      throw err;
    });
  }
  await bucketReadyPromise;
}
async function storePrivatePaymentReceipt(params) {
  const { submissionId, userId, parsed } = params;
  const nonce = crypto3.randomBytes(6).toString("hex");
  const storagePath = `${userId}/${submissionId}-${nonce}.${parsed.extension}`;
  if (isSupabaseStorageConfigured()) {
    const supabase = getSupabaseAdminClient();
    await ensurePrivateReceiptsBucket();
    const { error } = await supabase.storage.from(RECEIPTS_BUCKET).upload(storagePath, parsed.buffer, {
      contentType: parsed.mimeType,
      cacheControl: "3600",
      upsert: false
    });
    if (error) {
      throw new Error(`Failed to store receipt in Supabase Storage: ${error.message}`);
    }
    return {
      bucket: RECEIPTS_BUCKET,
      storagePath,
      backend: "SUPABASE_STORAGE"
    };
  }
  const encrypted = encryptAtRest(parsed.buffer.toString("base64"));
  if (!encrypted) {
    throw new Error("Failed to encrypt receipt payload.");
  }
  await query(
    `INSERT INTO payment_receipt_blobs (payment_submission_id, encrypted_base64)
     VALUES ($1, $2)
     ON CONFLICT (payment_submission_id) DO UPDATE SET encrypted_base64 = EXCLUDED.encrypted_base64`,
    [submissionId, encrypted]
  );
  return {
    bucket: RECEIPTS_BUCKET,
    storagePath,
    backend: "ENCRYPTED_PG"
  };
}
async function readPrivatePaymentReceipt(params) {
  const { submissionId, bucket, storagePath, mimeType } = params;
  if (isSupabaseStorageConfigured()) {
    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase.storage.from(bucket || RECEIPTS_BUCKET).download(storagePath);
    if (!error && data) {
      const ab = await data.arrayBuffer();
      return { buffer: Buffer.from(ab), mimeType };
    }
  }
  const blobRes = await query(
    `SELECT encrypted_base64 FROM payment_receipt_blobs WHERE payment_submission_id = $1`,
    [submissionId]
  );
  if (blobRes.rows.length === 0) {
    throw new Error("Payment receipt file could not be located in private storage.");
  }
  const plainB64 = decryptAtRest(blobRes.rows[0].encrypted_base64);
  if (!plainB64) {
    throw new Error("Failed to decrypt stored payment receipt.");
  }
  return {
    buffer: Buffer.from(plainB64, "base64"),
    mimeType
  };
}

// server/services/leaderNotifications.ts
var DEFAULT_CONFIG = { eventTypes: [], recipientUserIds: [] };
var CONFIG_KEY = "leader_notification_config";
async function readConfig() {
  try {
    const res = await query(
      `SELECT value_json FROM system_settings WHERE key = $1`,
      [CONFIG_KEY]
    );
    const v = res.rows[0]?.value_json;
    if (!v) return { ...DEFAULT_CONFIG };
    return {
      eventTypes: Array.isArray(v.eventTypes) ? v.eventTypes : [],
      recipientUserIds: Array.isArray(v.recipientUserIds) ? v.recipientUserIds : []
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}
async function updateLeaderNotificationConfig(patch, founderUserId) {
  const existing = await readConfig();
  const next = {
    eventTypes: patch.eventTypes !== void 0 ? patch.eventTypes : existing.eventTypes,
    recipientUserIds: patch.recipientUserIds !== void 0 ? patch.recipientUserIds : existing.recipientUserIds
  };
  await query(
    `INSERT INTO system_settings (key, value_json, description, updated_by, updated_at)
     VALUES ($1, $2::jsonb, 'Configurable leadership in-app notification recipients and event types', $3, NOW())
     ON CONFLICT (key) DO UPDATE SET
       value_json = EXCLUDED.value_json,
       updated_by = $3,
       updated_at = NOW()`,
    [CONFIG_KEY, JSON.stringify(next), founderUserId]
  );
  return next;
}
async function getLeaderNotificationConfig() {
  return readConfig();
}
async function resolveLeaderRecipients(eventType) {
  const config = await readConfig();
  if (config.recipientUserIds.length > 0) {
    const res2 = await query(
      `SELECT u.id AS user_id, u.email, p.display_name
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id = ANY($1::uuid[])`,
      [config.recipientUserIds]
    );
    return res2.rows;
  }
  const res = await query(
    `SELECT DISTINCT u.id AS user_id, u.email, p.display_name
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     JOIN users u ON u.id = ur.user_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE r.slug IN ('founder', 'community_admin', 'admin_moderator')
       AND u.email IS NOT NULL
       AND u.email <> ''`
  );
  return res.rows;
}
async function notifyLeaders(params) {
  const config = await readConfig();
  if (config.eventTypes.length > 0 && !config.eventTypes.includes(params.eventType)) {
    return [];
  }
  const recipients = await resolveLeaderRecipients(params.eventType);
  const results = [];
  for (const r of recipients) {
    const actionTab = params.eventType.startsWith("payment") ? "payments" : "dashboard";
    await query(
      `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
       VALUES ($1, 'LEADER_ALERT', $2, $3, $4)`,
      [r.user_id, params.eventLabel, params.details, actionTab]
    );
    results.push({ to: r.email, status: "IN_APP_NOTIFICATION" });
  }
  return results;
}

// server/services/retention.ts
async function archiveFinancialRecords(userId) {
  let archived = 0;
  const psResult = await query(
    `INSERT INTO financial_records_archive
       (record_kind, source_table, source_id, plan_code, plan_label, duration_days,
        amount_ngn, currency, verification_status, rejection_reason, submitted_at,
        reviewed_at, receipt_storage_bucket, receipt_storage_path, receipt_file_name,
        receipt_mime_type, receipt_size_bytes)
     SELECT
       'PAYMENT_SUBMISSION', 'payment_submissions', id, plan_code, plan_label, duration_days,
        amount_ngn, currency, verification_status, rejection_reason, submitted_at,
        reviewed_at, receipt_storage_bucket, receipt_storage_path, receipt_file_name,
        receipt_mime_type, receipt_size_bytes
     FROM payment_submissions
     WHERE user_id = $1`,
    [userId]
  );
  archived += psResult.rowCount || 0;
  const spResult = await query(
    `INSERT INTO financial_records_archive
       (record_kind, source_table, source_id, plan_code, duration_days,
        amount_ngn, currency, provider, reference, billing_period_start, billing_period_end)
     SELECT
       'SUBSCRIPTION_PAYMENT', 'subscription_payments', id, plan_code, duration_days,
        amount_ngn, currency, provider, reference, billing_period_start, billing_period_end
     FROM subscription_payments
     WHERE user_id = $1`,
    [userId]
  );
  archived += spResult.rowCount || 0;
  return archived;
}

// server/routes/onboarding.ts
var onboardingRouter = Router2();
async function computePlanQuote(userId, planCode) {
  const [plans, discountCfg, userRes] = await Promise.all([
    getSubscriptionPlansConfig(),
    getMultiAccountDiscountConfig(),
    query(
      `SELECT account_sequence, primary_account_id FROM users WHERE id = $1`,
      [userId]
    )
  ]);
  const normalizedCode = String(planCode || "MONTHLY").toUpperCase();
  const plan = plans.find((p) => p.code === normalizedCode) || plans[0];
  const seq = Number(userRes.rows[0]?.account_sequence || 1);
  const isSecondary = Boolean(userRes.rows[0]?.primary_account_id) || seq > 1;
  let discountPct = 0;
  if (isSecondary && discountCfg.enabled) {
    const exactTier = discountCfg.tiers.find((t) => t.accountNumber === seq);
    const highestTier = [...discountCfg.tiers].filter((t) => t.accountNumber <= seq).sort((a, b) => b.accountNumber - a.accountNumber)[0];
    discountPct = Number((exactTier || highestTier)?.discountPct || 0);
  }
  const baseAmountNgn = Number(plan.amountNgn);
  const discountAmountNgn = Math.round(baseAmountNgn * discountPct / 100);
  const payableAmountNgn = Math.max(0, baseAmountNgn - discountAmountNgn);
  return {
    plan,
    accountSequence: seq,
    isSecondaryAccount: isSecondary,
    baseAmountNgn,
    regularMonthlyEquivalentNgn: plan.regularAmountNgn,
    planSavingsNgn: plan.savingsNgn,
    multiAccountDiscountPct: discountPct,
    multiAccountDiscountNgn: discountAmountNgn,
    payableAmountNgn
  };
}
onboardingRouter.post(["/youtube/lookup", "/onboarding/youtube/lookup"], requireAuth, async (req, res) => {
  const { channelInput } = req.body || {};
  if (!channelInput || typeof channelInput !== "string") {
    res.status(400).json({ error: "Provide your YouTube channel URL, @handle, or Channel ID." });
    return;
  }
  try {
    const result = await lookupYouTubeChannel(channelInput);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || "YouTube lookup failed." });
  }
});
onboardingRouter.get("/subscriptions/plans", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const [plans, bankAccount, cpRes, submissionsRes] = await Promise.all([
    getSubscriptionPlansConfig(),
    getBankTransferConfig(),
    query(
      `SELECT membership_status, subscription_plan, subscription_expires_at
       FROM creator_profiles
       WHERE user_id = $1`,
      [userId]
    ),
    query(
      `SELECT
         id,
         plan_code,
         plan_label,
         duration_days,
         base_amount_ngn,
         savings_ngn,
         discount_pct,
         discount_amount_ngn,
         amount_ngn,
         currency,
         bank_name_snapshot,
         bank_account_name_snapshot,
         bank_account_number_snapshot,
         receipt_file_name,
         receipt_mime_type,
         receipt_size_bytes,
         verification_status,
         rejection_reason,
         submitted_at,
         reviewed_at
       FROM payment_submissions
       WHERE user_id = $1
       ORDER BY submitted_at DESC
       LIMIT 15`,
      [userId]
    )
  ]);
  const quotes = await Promise.all(plans.map((p) => computePlanQuote(userId, p.code)));
  const cp = cpRes.rows[0];
  const submissions = submissionsRes.rows;
  const latestSubmission = submissions[0] || null;
  let currentPaymentStatus = "Not Submitted";
  if (cp?.membership_status === "ACTIVE" || cp?.membership_status === "WAIVED") {
    currentPaymentStatus = "Approved";
  } else if (latestSubmission?.verification_status === "PENDING_VERIFICATION") {
    currentPaymentStatus = "Pending Verification";
  } else if (latestSubmission?.verification_status === "REJECTED" || cp?.membership_status === "REJECTED") {
    currentPaymentStatus = "Rejected";
  } else if (latestSubmission?.verification_status === "APPROVED") {
    currentPaymentStatus = "Approved";
  }
  res.json({
    quotes,
    bankAccount,
    bankTransferConfig: bankAccount,
    membershipStatus: cp?.membership_status || "PENDING_VERIFICATION",
    currentPlanCode: cp?.subscription_plan || latestSubmission?.plan_code || "MONTHLY",
    subscriptionExpiresAt: cp?.subscription_expires_at || null,
    currentPaymentStatus,
    latestSubmission,
    submissions
  });
});
onboardingRouter.post("/payments/submit-receipt", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const userEmail = req.user.email;
  const {
    planCode = "MONTHLY",
    receiptDataUrl,
    imageDataUrl,
    receiptFileName,
    fileName
  } = req.body || {};
  const effectiveDataUrl = receiptDataUrl || imageDataUrl;
  const effectiveFileName = receiptFileName || fileName;
  let parsedReceipt;
  try {
    parsedReceipt = parseAndValidateReceiptDataUrl(effectiveDataUrl, effectiveFileName);
  } catch (err) {
    res.status(400).json({ error: err.message || "Invalid payment receipt image." });
    return;
  }
  const existingPending = await query(
    `SELECT id FROM payment_submissions
     WHERE user_id = $1 AND verification_status = 'PENDING_VERIFICATION'
     LIMIT 1`,
    [userId]
  );
  if (existingPending.rows.length > 0) {
    res.status(409).json({
      error: "You already have a payment screenshot under verification. Please wait for the Founder team to review your submission."
    });
    return;
  }
  const [quote, bankAccount, prevRejectedRes, curCpRes] = await Promise.all([
    computePlanQuote(userId, String(planCode)),
    getBankTransferConfig(),
    query(
      `SELECT id FROM payment_submissions
       WHERE user_id = $1 AND verification_status = 'REJECTED'
       ORDER BY submitted_at DESC LIMIT 1`,
      [userId]
    ),
    query(
      `SELECT cp.membership_status, p.onboarding_step, p.onboarding_completed
       FROM creator_profiles cp
       JOIN profiles p ON p.user_id = cp.user_id
       WHERE cp.user_id = $1`,
      [userId]
    )
  ]);
  const curOnboardingStep = Number(curCpRes.rows[0]?.onboarding_step || 1);
  const curOnboardingCompleted = Boolean(curCpRes.rows[0]?.onboarding_completed);
  if (!curOnboardingCompleted && curOnboardingStep < 2) {
    res.status(403).json({
      error: "Please complete Step 1 (Creator Profile & Content Niches) before submitting your payment receipt in Step 2."
    });
    return;
  }
  const submissionId = crypto4.randomUUID();
  const isResubmission = prevRejectedRes.rows.length > 0;
  const curMembership = curCpRes.rows[0]?.membership_status || "PENDING_VERIFICATION";
  const isCurrentlyActive = curMembership === "ACTIVE" || curMembership === "WAIVED";
  try {
    const storedSubmission = await withTransaction(async (txQuery) => {
      const placeholderPath = `${userId}/${submissionId}.${parsedReceipt.extension}`;
      const ins = await txQuery(
        `INSERT INTO payment_submissions (
           id, user_id, user_email, plan_code, plan_label, duration_days,
           base_amount_ngn, savings_ngn, discount_pct, discount_amount_ngn,
           amount_ngn, currency,
           bank_name_snapshot, bank_account_name_snapshot, bank_account_number_snapshot,
           receipt_storage_bucket, receipt_storage_path,
           receipt_file_name, receipt_mime_type, receipt_size_bytes,
           verification_status
         ) VALUES (
           $1, $2, $3, $4, $5, $6,
           $7, $8, $9, $10,
           $11, 'NGN',
           $12, $13, $14,
           'payment-receipts', $15,
           $16, $17, $18,
           'PENDING_VERIFICATION'
         )
         RETURNING *`,
        [
          submissionId,
          userId,
          userEmail,
          quote.plan.code,
          quote.plan.label,
          quote.plan.durationDays,
          quote.baseAmountNgn,
          quote.planSavingsNgn,
          quote.multiAccountDiscountPct,
          quote.multiAccountDiscountNgn,
          quote.payableAmountNgn,
          bankAccount.bankName,
          bankAccount.accountName,
          bankAccount.accountNumber,
          placeholderPath,
          parsedReceipt.safeFileName,
          parsedReceipt.mimeType,
          parsedReceipt.sizeBytes
        ]
      );
      await txQuery(
        `INSERT INTO payment_verification_history (
           payment_submission_id, user_id, actor_user_id, action, previous_status, new_status, note
         ) VALUES ($1, $2, $2, $3, $4, 'PENDING_VERIFICATION', $5)`,
        [
          submissionId,
          userId,
          isResubmission ? "RESUBMITTED" : "SUBMITTED",
          isResubmission ? "REJECTED" : null,
          `${quote.plan.label} (\u20A6${quote.payableAmountNgn.toLocaleString()}) bank transfer receipt uploaded.`
        ]
      );
      if (!isCurrentlyActive) {
        await txQuery(
          `UPDATE creator_profiles
           SET membership_status = 'PENDING_VERIFICATION',
               subscription_plan = $2,
               updated_at = NOW()
           WHERE user_id = $1`,
          [userId, quote.plan.code]
        );
      }
      await txQuery(
        `UPDATE profiles
         SET onboarding_step = GREATEST(onboarding_step, 3),
             updated_at = NOW()
         WHERE user_id = $1`,
        [userId]
      );
      return ins.rows[0];
    });
    const storageResult = await storePrivatePaymentReceipt({
      submissionId,
      userId,
      parsed: parsedReceipt
    });
    await query(
      `UPDATE payment_submissions
       SET receipt_storage_bucket = $2, receipt_storage_path = $3
       WHERE id = $1`,
      [submissionId, storageResult.bucket, storageResult.storagePath]
    );
    await logActivity(userId, isResubmission ? "PAYMENT_RECEIPT_RESUBMITTED" : "PAYMENT_RECEIPT_SUBMITTED", {
      submissionId,
      planCode: quote.plan.code,
      amountNgn: quote.payableAmountNgn,
      storageBackend: storageResult.backend
    });
    const token = await issueFreshSessionToken(res, userId);
    const updatedUser = await buildSessionPayload(userId);
    res.status(201).json({
      token,
      user: updatedUser,
      submission: {
        ...storedSubmission,
        receipt_storage_bucket: storageResult.bucket,
        receipt_storage_path: storageResult.storagePath
      },
      message: "Your payment receipt has been submitted and is awaiting approval. Upon approval, you will be able to sign in and access your dashboard. Please proceed to Step 3 to continue your account setup."
    });
  } catch (err) {
    await query(`DELETE FROM payment_submissions WHERE id = $1`, [submissionId]).catch(() => {
    });
    res.status(500).json({
      error: err.message || "Could not upload your payment receipt. Please try again."
    });
  }
});
onboardingRouter.get("/payments/:submissionId/receipt", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const { submissionId } = req.params;
  const subRes = await query(
    `SELECT id, user_id, receipt_storage_bucket, receipt_storage_path, receipt_mime_type
     FROM payment_submissions
     WHERE id = $1`,
    [submissionId]
  );
  if (subRes.rows.length === 0) {
    res.status(404).json({ error: "Payment receipt not found." });
    return;
  }
  const row = subRes.rows[0];
  if (row.user_id !== userId) {
    res.status(403).json({ error: "You are only permitted to view your own payment receipts." });
    return;
  }
  try {
    const file = await readPrivatePaymentReceipt({
      submissionId: row.id,
      bucket: row.receipt_storage_bucket,
      storagePath: row.receipt_storage_path,
      mimeType: row.receipt_mime_type
    });
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.send(file.buffer);
  } catch (err) {
    res.status(404).json({ error: err.message || "Could not load payment receipt." });
  }
});
onboardingRouter.post("/onboarding/step", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const { step, data } = req.body || {};
  const stepPayload = data && typeof data === "object" ? data : req.body || {};
  const stepNum = Number(step);
  if (![1, 2, 3, 4, 5].includes(stepNum)) {
    res.status(400).json({ error: "Invalid onboarding step." });
    return;
  }
  const curRes = await query(
    `SELECT
       u.email,
       u.google_id,
       p.full_name,
       p.display_name,
       p.phone_encrypted,
       p.ndpa_consent,
       p.terms_accepted,
       p.onboarding_step,
       p.onboarding_completed,
       cp.membership_status,
       cp.primary_niche_id,
       COALESCE(yc.google_oauth_verified, FALSE) AS google_oauth_verified,
       yc.channel_id,
       yc.channel_url,
       yc.channel_name,
       yc.channel_handle,
       (SELECT COUNT(*)::int FROM creator_niches cn WHERE cn.user_id = u.id) AS niche_count
     FROM users u
     JOIN profiles p ON p.user_id = u.id
     JOIN creator_profiles cp ON cp.user_id = u.id
     LEFT JOIN youtube_channels yc ON yc.user_id = u.id
     WHERE u.id = $1`,
    [userId]
  );
  const cur = curRes.rows[0];
  if (!cur) {
    res.status(404).json({ error: "Account record not found." });
    return;
  }
  const subRes = await query(
    `SELECT plan_label, amount_ngn, verification_status
     FROM payment_submissions
     WHERE user_id = $1
       AND verification_status IN ('PENDING_VERIFICATION', 'APPROVED')
     ORDER BY submitted_at DESC
     LIMIT 1`,
    [userId]
  );
  const activeOrPendingSubmission = subRes.rows[0] || null;
  const isApprovedOrWaived = ["ACTIVE", "WAIVED"].includes(cur.membership_status);
  const hasSubmittedPayment = Boolean(activeOrPendingSubmission) || isApprovedOrWaived;
  const hasNicheSelection = cur.primary_niche_id !== null || cur.niche_count >= 1;
  const isStep1Verified = Boolean(cur.full_name && cur.display_name && cur.phone_encrypted) && hasNicheSelection && Boolean(cur.ndpa_consent && cur.terms_accepted);
  const isYouTubeVerified = Boolean(cur.google_id && cur.google_oauth_verified && cur.channel_id);
  if (stepNum === 1) {
    const {
      email: stepEmail,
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
      selectedNicheIds,
      primaryNicheId,
      additionalNicheIds,
      ndpaConsent,
      termsAccepted,
      countryCode
    } = stepPayload;
    const cleanEmail = typeof stepEmail === "string" ? stepEmail.trim().toLowerCase() : "";
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    const emailOwnership = await query(
      `SELECT id FROM users WHERE lower(email) = $1 AND id <> $2`,
      [cleanEmail, userId]
    );
    if (emailOwnership.rows.length > 0) {
      res.status(400).json({ error: "That email address is already in use by another account." });
      return;
    }
    const cleanFullName = typeof fullName === "string" ? fullName.trim() : "";
    const cleanDisplayName = typeof displayName === "string" ? displayName.trim() : "";
    const cleanCountry = typeof country === "string" ? country.trim() : "";
    const cleanCity = typeof city === "string" ? city.trim() : "";
    const cleanTimezone = typeof timezone === "string" ? timezone.trim() : "";
    const cleanBio = typeof bio === "string" ? bio.trim() : "";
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
      fieldLabel: "WhatsApp Phone Number",
      countryCode: countryCode ? String(countryCode) : void 0
    });
    if (!wpCheck.valid) {
      res.status(400).json({ error: wpCheck.error });
      return;
    }
    const altCheck = validatePhoneNumber(altPhone, {
      required: false,
      fieldLabel: "Alternative Phone Number",
      countryCode: countryCode ? String(countryCode) : void 0
    });
    if (!altCheck.valid) {
      res.status(400).json({ error: altCheck.error });
      return;
    }
    if (!cleanBio || cleanBio.length < 10) {
      res.status(400).json({
        error: "Please describe your YouTube channel (at least 10 characters)."
      });
      return;
    }
    let primaryNiche = null;
    let additionalNiches = [];
    if (primaryNicheId !== void 0 && primaryNicheId !== null && Number(primaryNicheId) > 0) {
      primaryNiche = Number(primaryNicheId);
      additionalNiches = Array.isArray(additionalNicheIds) ? Array.from(
        new Set(
          additionalNicheIds.map((x) => Number(x)).filter((x) => x > 0 && x !== primaryNiche)
        )
      ) : [];
    } else if (Array.isArray(selectedNicheIds) && selectedNicheIds.length > 0) {
      const legacy = Array.from(
        new Set(selectedNicheIds.map((x) => Number(x)).filter((x) => x > 0))
      );
      primaryNiche = legacy[0];
      additionalNiches = legacy.slice(1);
    }
    if (!primaryNiche) {
      res.status(400).json({ error: "Please select a primary content niche (exactly one required)." });
      return;
    }
    if (additionalNiches.length > 4) {
      res.status(400).json({
        error: "You may select a maximum of 4 additional content niches."
      });
      return;
    }
    if (!ndpaConsent || !termsAccepted) {
      res.status(400).json({
        error: "NDPA data consent and GEN V Community Rules confirmations are required."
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
    await query(`UPDATE users SET email = $2, updated_at = NOW() WHERE id = $1`, [
      userId,
      cleanEmail
    ]);
    await query(`UPDATE google_identities SET email = $2 WHERE user_id = $1`, [
      userId,
      cleanEmail
    ]);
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
       ON CONFLICT (user_id, rule_version) DO UPDATE SET
         accepted_username = EXCLUDED.accepted_username,
         accepted_at = NOW()`,
      [userId, cleanDisplayName]
    );
    await query(
      `UPDATE creator_profiles SET primary_niche_id = $2, updated_at = NOW() WHERE user_id = $1`,
      [userId, primaryNiche]
    );
    await query(`DELETE FROM creator_niches WHERE user_id = $1`, [userId]);
    for (const nicheId of additionalNiches) {
      await query(
        `INSERT INTO creator_niches (user_id, niche_id, is_primary)
         VALUES ($1, $2, FALSE)
         ON CONFLICT DO NOTHING`,
        [userId, nicheId]
      );
    }
    if (validRefUserId && validRefUserId !== userId && validRefPhone) {
      await query(
        `INSERT INTO referrals (referrer_user_id, referred_user_id, referrer_phone_entered, status, value_awarded)
         VALUES ($1, $2, $3, 'PENDING', 0)
         ON CONFLICT (referred_user_id) DO NOTHING`,
        [validRefUserId, userId, validRefPhone]
      );
    }
  } else if (stepNum === 2) {
    if (!isStep1Verified) {
      res.status(403).json({
        error: "Please complete Step 1 (Creator Profile & Content Niches) before Step 2."
      });
      return;
    }
    if (!hasSubmittedPayment) {
      res.status(400).json({
        error: "You cannot proceed to Step 3 without completing payment. Please transfer to the displayed bank account and upload your payment receipt first."
      });
      return;
    }
    await query(
      `UPDATE profiles SET onboarding_step = GREATEST(onboarding_step, 3), updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  } else if (stepNum === 3) {
    if (!isStep1Verified) {
      res.status(403).json({
        error: "Complete Step 1 (Creator Profile & Content Niches) first."
      });
      return;
    }
    if (!hasSubmittedPayment) {
      res.status(403).json({
        error: "Complete Step 2 (Payment & Receipt Upload) before proceeding to Step 3."
      });
      return;
    }
    if (!cur.google_id) {
      res.status(403).json({
        error: "Google OAuth 2.0 authentication is required before proceeding."
      });
      return;
    }
    if (!isYouTubeVerified) {
      res.status(403).json({
        error: 'YouTube channel verification is incomplete. Click "Verify YouTube Channel with Google" so GEN V can confirm your YouTube Channel ID before proceeding to Step 4.'
      });
      return;
    }
    const cleanUrl = typeof stepPayload.channelUrl === "string" ? stepPayload.channelUrl.trim() : "";
    const cleanName = typeof stepPayload.channelName === "string" ? stepPayload.channelName.trim() : "";
    const cleanHandle = typeof stepPayload.channelHandle === "string" ? stepPayload.channelHandle.trim() : "";
    if (cleanUrl || cleanName || cleanHandle) {
      await query(
        `UPDATE youtube_channels
         SET channel_url = COALESCE(NULLIF($2, ''), channel_url),
             channel_name = COALESCE(NULLIF($3, ''), channel_name),
             channel_handle = COALESCE(NULLIF($4, ''), channel_handle)
         WHERE user_id = $1`,
        [userId, cleanUrl, cleanName, cleanHandle]
      );
    }
    await query(
      `UPDATE profiles SET onboarding_step = GREATEST(onboarding_step, 4), updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  } else if (stepNum === 4) {
    if (!isStep1Verified || !hasSubmittedPayment || !isYouTubeVerified) {
      res.status(403).json({
        error: "Complete Creator Profile (Step 1), Payment Receipt (Step 2), and YouTube Channel Verification (Step 3) before Step 4."
      });
      return;
    }
    const { baselineSubscribers = 0, baselineVideosCount = 0 } = stepPayload;
    const cleanSubs = Math.max(0, Math.floor(Number(baselineSubscribers) || 0));
    const cleanVids = Math.max(0, Math.floor(Number(baselineVideosCount) || 0));
    await query(
      `INSERT INTO creator_goals (
         user_id, baseline_subscribers, target_subscribers,
         baseline_videos_count, genv_subscribers_acquired,
         monthly_upload_goal, target_date, updated_at
       )
       VALUES ($1, $2, 1000, $3, 0, 4, CURRENT_DATE + INTERVAL '365 days', NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         baseline_subscribers = EXCLUDED.baseline_subscribers,
         baseline_videos_count = EXCLUDED.baseline_videos_count,
         target_subscribers = 1000,
         genv_subscribers_acquired = 0,
         updated_at = NOW()`,
      [userId, cleanSubs, cleanVids]
    );
    await query(
      `UPDATE youtube_channels
       SET baseline_subscribers = CASE
             WHEN baseline_subscribers = 0 THEN COALESCE(NULLIF(subscribers_count, 0), $2)
             ELSE baseline_subscribers
           END,
           baseline_at = COALESCE(baseline_at, NOW())
       WHERE user_id = $1`,
      [userId, cleanSubs]
    );
    await query(
      `UPDATE profiles SET onboarding_step = GREATEST(onboarding_step, 5), updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
  } else if (stepNum === 5) {
    if (!isStep1Verified) {
      res.status(403).json({
        error: "Complete Step 1 (Creator Profile & Content Niches) before finishing account setup."
      });
      return;
    }
    if (!hasSubmittedPayment) {
      res.status(403).json({
        error: "A submitted payment receipt is required before completing account setup."
      });
      return;
    }
    if (!isYouTubeVerified) {
      res.status(403).json({
        error: "Google OAuth & YouTube channel verification must be completed before finishing account setup."
      });
      return;
    }
    if (Number(cur.onboarding_step || 1) < 5) {
      res.status(403).json({
        error: "Please save your Starting Baseline (Step 4) before completing Step 5."
      });
      return;
    }
    const { postingFrequencyMonthly = 4, targetSubscribers = 1e3 } = stepPayload;
    const freq = Math.floor(Number(postingFrequencyMonthly) || 4);
    if (freq < 4) {
      res.status(400).json({ error: "Minimum upload commitment is 4 videos per month." });
      return;
    }
    const requestedTarget = Math.floor(Number(targetSubscribers) || 1e3);
    if (requestedTarget !== 1e3) {
      res.status(400).json({
        error: "The 1,000-subscriber goal is a fixed GEN V programme milestone and cannot be changed."
      });
      return;
    }
    await query(
      `UPDATE creator_goals
       SET target_subscribers = 1000,
           monthly_upload_goal = $2,
           target_date = CURRENT_DATE + INTERVAL '365 days',
           updated_at = NOW()
       WHERE user_id = $1`,
      [userId, freq]
    );
    await query(
      `UPDATE creator_profiles
       SET posting_frequency_monthly = $2,
           target_completion_date = CURRENT_DATE + INTERVAL '365 days',
           updated_at = NOW()
       WHERE user_id = $1`,
      [userId, freq]
    );
    await query(
      `UPDATE profiles
       SET onboarding_step = 5,
           onboarding_completed = TRUE,
           updated_at = NOW()
       WHERE user_id = $1`,
      [userId]
    );
    const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || "joingenv.com").split(",")[0].trim();
    const appOrigin = resolveProductionOrigin(`${proto}://${host}`);
    const activitiesFrozen = await isActivitiesFrozen();
    const welcomeDispatch = await sendAccountWelcomeEmail({
      userId,
      toEmail: cur.email,
      creatorName: cur.full_name || cur.display_name || "Creator",
      appOrigin
    });
    if (isApprovedOrWaived) {
      const assignedPodId = await assignCreatorToOptimalPod(userId);
      let assignmentsGenerated = 0;
      if (!activitiesFrozen) {
        assignmentsGenerated = await generateDailyAssignmentsForMember(userId);
        await ensureWeeklyVideoReviewsForMember(userId);
      }
      await finalizeReferralIfEligible(userId);
      await recalculateLeaderboards();
      await logActivity(userId, "ONBOARDING_COMPLETED_ACTIVE", {
        assignedPodId,
        assignmentsGenerated,
        activitiesFrozen,
        welcomeEmailStatus: welcomeDispatch.status
      });
    } else {
      const emailDispatch = await sendWelcomeAwaitingApprovalEmail({
        userId,
        toEmail: cur.email,
        creatorName: cur.full_name || cur.display_name || "Creator",
        planLabel: activeOrPendingSubmission?.plan_label || null,
        amountNgn: activeOrPendingSubmission?.amount_ngn || null,
        appOrigin
      });
      await logActivity(userId, "ONBOARDING_COMPLETED_PENDING_PAYMENT_VERIFICATION", {
        membershipStatus: cur.membership_status,
        welcomeEmailStatus: emailDispatch.status
      });
      try {
        await notifyLeaders({
          eventType: "payment_awaiting_verification",
          eventLabel: "Payment Awaiting Verification",
          details: `${cur.full_name || cur.display_name || cur.email} (${cur.email}) submitted payment proof for ${activeOrPendingSubmission?.plan_label || "GEN V"} and is awaiting verification.`,
          appOrigin
        });
      } catch (leaderErr) {
        console.error("[onboarding] leader notification failed:", leaderErr?.message || leaderErr);
      }
      res.clearCookie("genv_session", { path: "/" });
      res.json({
        stepCompleted: 5,
        awaitingPaymentApproval: true,
        email: cur.email,
        emailDispatch,
        welcomeEmailDispatch: welcomeDispatch,
        message: `Your payment is awaiting approval. Access to login will be granted as soon as your payment is approved, and you will be notified via the email provided (${cur.email}).`
      });
      return;
    }
  }
  const freshToken = await issueFreshSessionToken(res, userId);
  const updatedUser = await buildSessionPayload(userId);
  res.json({
    stepCompleted: stepNum,
    awaitingPaymentApproval: false,
    token: freshToken,
    user: updatedUser
  });
});
onboardingRouter.put("/profile", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const {
    displayName,
    country,
    city,
    timezone,
    bio,
    whatsappPhone,
    phone,
    altPhone,
    postingFrequencyMonthly,
    countryCode,
    primaryNicheId,
    additionalNicheIds
  } = req.body || {};
  if (!displayName || String(displayName).trim().length < 2) {
    res.status(400).json({ error: "Display name must be at least 2 characters." });
    return;
  }
  if (timezone && !isValidTimezone(String(timezone))) {
    res.status(400).json({ error: "Invalid timezone selected." });
    return;
  }
  const primaryRaw = whatsappPhone !== void 0 ? whatsappPhone : phone;
  let encryptedWp = void 0;
  let wpHash = void 0;
  if (primaryRaw !== void 0) {
    const wpCheck = validatePhoneNumber(primaryRaw, {
      required: true,
      fieldLabel: "WhatsApp Phone Number",
      countryCode: countryCode ? String(countryCode) : void 0
    });
    if (!wpCheck.valid) {
      res.status(400).json({ error: wpCheck.error });
      return;
    }
    encryptedWp = encryptAtRest(wpCheck.formatted);
    wpHash = hashPhoneForLookup(wpCheck.formatted);
  }
  let encryptedAlt = void 0;
  if (altPhone !== void 0) {
    const altCheck = validatePhoneNumber(altPhone, {
      required: false,
      fieldLabel: "Alternative Phone Number",
      countryCode: countryCode ? String(countryCode) : void 0
    });
    if (!altCheck.valid) {
      res.status(400).json({ error: altCheck.error });
      return;
    }
    encryptedAlt = altCheck.formatted ? encryptAtRest(altCheck.formatted) : null;
  }
  await query(
    `UPDATE profiles
     SET display_name = $2,
         country = COALESCE($3, country),
         city = COALESCE($4, city),
         timezone = COALESCE($5, timezone),
         bio = COALESCE($6, bio),
         phone_encrypted = COALESCE($7, phone_encrypted),
         phone_hash = COALESCE($8, phone_hash),
         alt_phone_encrypted = CASE WHEN $9::boolean THEN $10 ELSE alt_phone_encrypted END,
         updated_at = NOW()
     WHERE user_id = $1`,
    [
      userId,
      String(displayName).trim(),
      country ? String(country).trim() : null,
      city ? String(city).trim() : null,
      timezone ? String(timezone).trim() : null,
      bio !== void 0 ? String(bio).trim() : null,
      encryptedWp ?? null,
      wpHash ?? null,
      altPhone !== void 0,
      encryptedAlt ?? null
    ]
  );
  if (postingFrequencyMonthly !== void 0) {
    const freq = Math.max(4, Math.floor(Number(postingFrequencyMonthly) || 4));
    await query(
      `UPDATE creator_profiles SET posting_frequency_monthly = $2, updated_at = NOW() WHERE user_id = $1`,
      [userId, freq]
    );
  }
  if (primaryNicheId !== void 0 || additionalNicheIds !== void 0) {
    const newPrimary = primaryNicheId !== void 0 && primaryNicheId !== null && Number(primaryNicheId) > 0 ? Number(primaryNicheId) : null;
    if (primaryNicheId !== void 0 && !newPrimary) {
      res.status(400).json({ error: "A valid primary content niche is required." });
      return;
    }
    let newAdditional = [];
    if (additionalNicheIds !== void 0) {
      if (!Array.isArray(additionalNicheIds)) {
        res.status(400).json({ error: "Additional niches must be a list of niche IDs." });
        return;
      }
      newAdditional = Array.from(
        new Set(
          additionalNicheIds.map((x) => Number(x)).filter((x) => x > 0 && x !== newPrimary)
        )
      );
      if (newAdditional.length > 4) {
        res.status(400).json({ error: "You may select a maximum of 4 additional content niches." });
        return;
      }
    }
    if (newPrimary !== null) {
      await query(
        `UPDATE creator_profiles SET primary_niche_id = $2, updated_at = NOW() WHERE user_id = $1`,
        [userId, newPrimary]
      );
    }
    if (primaryNicheId !== void 0 && additionalNicheIds !== void 0) {
      await query(`DELETE FROM creator_niches WHERE user_id = $1`, [userId]);
      for (const nicheId of newAdditional) {
        await query(
          `INSERT INTO creator_niches (user_id, niche_id, is_primary)
           VALUES ($1, $2, FALSE)
           ON CONFLICT DO NOTHING`,
          [userId, nicheId]
        );
      }
    }
  }
  const freshToken = await issueFreshSessionToken(res, userId);
  const updatedUser = await buildSessionPayload(userId);
  res.json({
    token: freshToken,
    user: updatedUser,
    message: "Profile settings saved."
  });
});
onboardingRouter.get("/profile/account-details", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const pRes = await query(
    `SELECT phone_encrypted, alt_phone_encrypted, referred_by_phone, ndpa_consent, ndpa_consent_at
     FROM profiles
     WHERE user_id = $1`,
    [userId]
  );
  const row = pRes.rows[0];
  res.json({
    whatsappPhone: decryptAtRest(row?.phone_encrypted) || "",
    altPhone: decryptAtRest(row?.alt_phone_encrypted) || "",
    referredByPhone: row?.referred_by_phone || "",
    ndpaConsent: Boolean(row?.ndpa_consent),
    ndpaConsentAt: row?.ndpa_consent_at || null
  });
});
onboardingRouter.get("/profile/privacy-export", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const [profile, payments, videos, referrals] = await Promise.all([
    buildSessionPayload(userId),
    query(
      `SELECT id, plan_code, plan_label, amount_ngn, currency, verification_status, rejection_reason, submitted_at, reviewed_at
       FROM payment_submissions WHERE user_id = $1 ORDER BY submitted_at DESC`,
      [userId]
    ),
    query(`SELECT * FROM video_logs WHERE user_id = $1 ORDER BY published_at DESC`, [userId]),
    query(`SELECT * FROM referrals WHERE referrer_user_id = $1`, [userId])
  ]);
  res.json({
    exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
    compliance: "Nigeria Data Protection Act (NDPA)",
    profile,
    paymentSubmissions: payments.rows,
    videoLogs: videos.rows,
    referrals: referrals.rows
  });
});
onboardingRouter.delete("/profile/account", requireAuth, async (req, res) => {
  const userId = req.user.id;
  try {
    await archiveFinancialRecords(userId);
  } catch (e) {
    console.error("[Account Deletion] Financial record archival failed:", e);
  }
  await query(`DELETE FROM users WHERE id = $1`, [userId]);
  res.clearCookie("genv_session", { path: "/" });
  res.json({
    message: "Your GEN V account and personal data have been permanently deleted. Payment and financial records have been retained for legal and accounting purposes in line with our retention policy."
  });
});
onboardingRouter.post("/profile/correct-account-type", requireAuth, async (req, res) => {
  const actorId = req.user.id;
  const { targetUserId, newPrimaryUserId } = req.body || {};
  if (!targetUserId || !newPrimaryUserId) {
    res.status(400).json({ error: "Both target user and new primary user are required." });
    return;
  }
  const actorRoles = req.user.roles || [];
  if (!actorRoles.includes("founder")) {
    res.status(403).json({ error: "Only Founders can correct account types." });
    return;
  }
  const newPrimaryRes = await query(
    `SELECT id, primary_account_id FROM users WHERE id = $1`,
    [String(newPrimaryUserId)]
  );
  if (newPrimaryRes.rows.length === 0) {
    res.status(404).json({ error: "Target primary account not found." });
    return;
  }
  const newPrimary = newPrimaryRes.rows[0];
  const newPrimaryRoot = newPrimary.primary_account_id || newPrimary.id;
  const targetRes = await query(
    `SELECT id, primary_account_id FROM users WHERE id = $1`,
    [String(targetUserId)]
  );
  if (targetRes.rows.length === 0) {
    res.status(404).json({ error: "Target user not found." });
    return;
  }
  const target = targetRes.rows[0];
  const targetRoot = target.primary_account_id || target.id;
  if (targetRoot === newPrimaryRoot) {
    res.status(400).json({ error: "Target user is already correctly linked to this primary account." });
    return;
  }
  await query(
    `UPDATE users
     SET primary_account_id = $2, updated_at = NOW()
     WHERE id = $1`,
    [String(targetUserId), newPrimaryRoot]
  );
  await query(
    `UPDATE users
     SET account_sequence = (
       SELECT COUNT(*)::int FROM users WHERE primary_account_id = $2
     )
     WHERE id = $1 AND primary_account_id = $2`,
    [String(targetUserId), newPrimaryRoot]
  );
  await logActivity(actorId, "ACCOUNT_TYPE_CORRECTED", {
    target_user_id: String(targetUserId),
    new_primary_user_id: String(newPrimaryUserId)
  });
  res.json({
    message: "Account type corrected. The target user is now properly linked as a secondary account."
  });
});

// server/routes/creator.ts
import { Router as Router3 } from "express";
var creatorRouter = Router3();
creatorRouter.get("/dashboard", requireActiveSubscription, async (req, res) => {
  const userId = req.user.id;
  const rlsRole = getHighestRoleForRls(req.user.roles);
  await ensureAutonomousEngineTick(false);
  resyncYouTubeChannelStats().catch(
    (e) => console.error("[GEN V YouTube Resync Error]:", e?.message || e)
  );
  if (req.user.onboardingCompleted) {
    await assignCreatorToOptimalPod(userId);
    await ensureMonthlyScheduleForMember(userId);
    await generateDailyAssignmentsForMember(userId);
    await syncCreatorVideoCount(userId);
  }
  const weeklyVideoReviews = await ensureWeeklyVideoReviewsForMember(userId);
  const todayStr = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const monthlySchedule = await getMonthlySchedule(userId);
  const monthlyProgress = await getMonthlyProgress(userId);
  await syncGenVProgress(userId);
  const activitiesFrozen = await isActivitiesFrozen();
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
           yc.baseline_subscribers AS yt_baseline_subscribers,
           yc.baseline_at AS yt_baseline_at,
           yc.videos_count,
           cg.baseline_subscribers,
           cg.baseline_videos_count,
           cg.target_subscribers,
           cg.genv_subscribers_acquired,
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
      activitiesFrozen,
      assignments: assignmentsRes.rows,
      weeklyVideoReviews,
      monthlySchedule,
      monthlyProgress,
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
creatorRouter.post("/assignments/:id/engage", requireActiveSubscription, async (req, res) => {
  const userId = req.user.id;
  const assignmentId = String(req.params.id);
  const { step, actionType, metadata } = req.body || {};
  const action = String(step || actionType || "WATCHED_SAMPLE");
  if (await isActivitiesFrozen()) {
    res.status(403).json({
      code: "ACTIVITIES_FROZEN",
      error: "GEN V activities are currently on hold and will be fully operational by January. Assignment engagement is paused until launch."
    });
    return;
  }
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
creatorRouter.post("/assignments/:id/complete", requireActiveSubscription, async (req, res) => {
  const userId = req.user.id;
  const assignmentId = String(req.params.id);
  const { discoveryNote = "", watchedVideoTitle = "" } = req.body || {};
  if (await isActivitiesFrozen()) {
    res.status(403).json({
      code: "ACTIVITIES_FROZEN",
      error: "GEN V activities are currently on hold and will be fully operational by January. Assignment completion is paused until launch."
    });
    return;
  }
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
    res.json({ status: "VERIFIED", message: "This subscribe assignment is already completed." });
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
    message: "Subscribe assignment recorded."
  });
});
creatorRouter.post("/watch-reviews/:id/complete", requireActiveSubscription, async (req, res) => {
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
creatorRouter.post("/daily-actions/submit", requireActiveSubscription, async (req, res) => {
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
      `Subscribe Assignments (${pendingDiscoveryCount} of ${todayAssigns.rows.length} incomplete)`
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
creatorRouter.get("/videos", requireActiveSubscription, async (req, res) => {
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
creatorRouter.post("/videos", requireActiveSubscription, async (req, res) => {
  if (await isActivitiesFrozen()) {
    res.status(403).json({
      code: "ACTIVITIES_FROZEN",
      error: "GEN V activities are currently on hold and will be fully operational by January. Video logging is paused until launch."
    });
    return;
  }
  const result = await handleCreateVideoLog(req.user.id, req.body);
  if ("error" in result) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.status(201).json(result);
});
creatorRouter.post("/uploads/log", requireActiveSubscription, async (req, res) => {
  if (await isActivitiesFrozen()) {
    res.status(403).json({
      code: "ACTIVITIES_FROZEN",
      error: "GEN V activities are currently on hold and will be fully operational by January. Video logging is paused until launch."
    });
    return;
  }
  const result = await handleCreateVideoLog(req.user.id, req.body);
  if ("error" in result) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json(result);
});
creatorRouter.put("/videos/:id", requireActiveSubscription, async (req, res) => {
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
creatorRouter.delete("/videos/:id", requireActiveSubscription, async (req, res) => {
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
creatorRouter.get("/growth", requireActiveSubscription, async (req, res) => {
  const userId = req.user.id;
  await syncCreatorVideoCount(userId);
  await syncGenVProgress(userId);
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
              yc.baseline_subscribers AS yt_baseline_subscribers,
              yc.baseline_at AS yt_baseline_at,
              cg.baseline_subscribers, cg.baseline_videos_count, cg.target_subscribers,
              cg.genv_subscribers_acquired, cg.target_date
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
creatorRouter.get("/pod/my", requireActiveSubscription, async (req, res) => {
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
creatorRouter.get("/discovery", requireActiveSubscription, async (req, res) => {
  const { niche, rank, search, filter = "all" } = req.query;
  const viewerRootId = await getRootPrimaryAccountId(req.user.id);
  const isViewerPodLeader = req.user.roles.includes("pod_leader") || req.user.roles.includes("admin_moderator") || req.user.roles.includes("community_admin") || req.user.roles.includes("founder");
  const params = [];
  const clauses = [
    `cp.member_status <> 'EVICTED'`,
    `p.onboarding_completed = TRUE`,
    // Pairing restriction: never recommend accounts under the same primary account.
    `COALESCE(u.primary_account_id, u.id) <> $1`,
    `NOT EXISTS (
       SELECT 1 FROM user_roles urf JOIN roles rf ON rf.id = urf.role_id
       WHERE urf.user_id = cp.user_id AND rf.slug = 'founder'
     )`
  ];
  params.push(viewerRootId);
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
     LEFT JOIN youtube_channels yc ON yc.user_id = cp.user_id
     LEFT JOIN niches n ON n.id = cp.primary_niche_id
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
creatorRouter.post("/status/leave-request", requireActiveSubscription, async (req, res) => {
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
creatorRouter.post("/status/appeal", requireActiveSubscription, async (req, res) => {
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
creatorRouter.post("/reports", requireActiveSubscription, async (req, res) => {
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
creatorRouter.get("/notifications", requireActiveSubscription, async (req, res) => {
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
creatorRouter.post("/notifications/read-all", requireActiveSubscription, async (req, res) => {
  await query(`UPDATE notifications SET is_read = TRUE WHERE user_id = $1`, [req.user.id]);
  res.json({ ok: true });
});
creatorRouter.post("/notifications/:id/read", requireActiveSubscription, async (req, res) => {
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
communityRouter.get("/messages", requireActiveSubscription, async (req, res) => {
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
communityRouter.get("/community/hub", requireActiveSubscription, async (req, res) => {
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
communityRouter.post("/community/challenges/:id/enter", requireActiveSubscription, async (req, res) => {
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
communityRouter.post("/community/challenges/entries/:entryId/vote", requireActiveSubscription, async (req, res) => {
  await query(`UPDATE challenge_entries SET votes_count = votes_count + 1 WHERE id = $1`, [
    req.params.entryId
  ]);
  res.json({ ok: true });
});
communityRouter.post("/community/threads", requireActiveSubscription, async (req, res) => {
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
communityRouter.post("/community/threads/:id/reply", requireActiveSubscription, async (req, res) => {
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
communityRouter.post("/community/threads/:id/like", requireActiveSubscription, async (req, res) => {
  await query(`UPDATE community_threads SET likes_count = likes_count + 1 WHERE id = $1`, [
    req.params.id
  ]);
  res.json({ ok: true });
});
communityRouter.get("/public/terms", async (_req, res) => {
  try {
    const rulesRes = await query(
      `SELECT id, version, section_code, title, body, published_at
       FROM community_rules
       WHERE is_active = TRUE
       ORDER BY section_code ASC`
    );
    const rules = rulesRes.rows;
    const versions = Array.from(new Set(rules.map((r) => r.version)));
    res.json({
      rules,
      version: versions[0] || "v1.0",
      lastUpdated: rules[0]?.published_at || null
    });
  } catch (err) {
    res.status(500).json({ error: "Could not load Terms of Service content." });
  }
});

// server/routes/podLeader.ts
import { Router as Router5 } from "express";
var podLeaderRouter = Router5();
podLeaderRouter.use("/pod-leader", requireActiveSubscription, requireRole("pod_leader", "admin_moderator", "community_admin", "founder"));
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
adminRouter.use("/admin", requireAuth, requireRole("admin_moderator", "community_admin", "founder"));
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
    body,
    emailDelivery = "in_app"
  } = req.body || {};
  const validEmailDelivery = ["in_app", "email", "both"];
  const cleanEmailDelivery = validEmailDelivery.includes(String(emailDelivery)) ? String(emailDelivery) : "in_app";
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
       message_type, approval_status, recipient_count, email_delivery
     ) VALUES ($1, $2, $3, $4, $5, $6, 'PENDING_APPROVAL', 0, $7)
     RETURNING id`,
    [
      req.user.id,
      recipientScope,
      recipientUserId || null,
      cleanTitle,
      cleanBody,
      messageType === "WARNING" || messageType === "DIRECT" ? messageType : "BROADCAST",
      cleanEmailDelivery
    ]
  );
  await recordAdminAction(
    req.user.id,
    "SUBMIT_BROADCAST_FOR_APPROVAL",
    recipientUserId || null,
    "messages",
    `${recipientScope}: "${cleanTitle}" submitted for Founder approval (email delivery: ${cleanEmailDelivery})`,
    { messageId: ins.rows[0].id, recipientScope, emailDelivery: cleanEmailDelivery }
  );
  res.status(201).json({
    id: ins.rows[0].id,
    approvalStatus: "PENDING_APPROVAL",
    emailDelivery: cleanEmailDelivery,
    message: "Broadcast submitted for Founder approval. It will ONLY be delivered to recipients once approved by a Founder."
  });
});

// server/routes/founders.ts
import { Router as Router7 } from "express";
import crypto5 from "node:crypto";
import bcrypt2 from "bcryptjs";
import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
var MAX_POD_CAPACITY2 = 40;
var MAX_FOUNDERS_COUNT = 2;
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
async function buildUserProfile(userId) {
  const base = await query(
    `SELECT
       u.id AS user_id,
       u.email,
       u.google_id,
       u.primary_account_id,
       u.account_sequence,
       u.created_at AS account_created_at,
       p.full_name,
       p.display_name,
       p.country,
       p.city,
       p.timezone,
       p.bio,
       p.phone_encrypted,
       p.alt_phone_encrypted,
       p.referred_by_phone,
       p.date_of_birth,
       p.adult_confirmed,
       p.ndpa_consent,
       p.ndpa_consent_at,
       p.terms_accepted,
       p.terms_accepted_at,
       p.onboarding_step,
       p.onboarding_completed,
       cp.member_status,
       cp.current_rank,
       cp.membership_status,
       cp.subscription_plan,
       cp.subscription_expires_at,
       cp.membership_approved_at,
       cp.reciprocity_balance,
       cp.referral_value_earned,
       cp.posting_frequency_monthly,
       yc.channel_id,
       yc.channel_url,
       yc.channel_name,
       yc.channel_handle,
       yc.description AS channel_description,
       yc.category AS channel_category,
       yc.verification_status,
       yc.verification_mode,
       yc.google_oauth_verified,
       yc.verified_at,
       yc.subscribers_count,
       yc.videos_count,
       pm.pod_id,
       pods.pod_number,
       pods.name AS pod_name
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN creator_profiles cp ON cp.user_id = u.id
     LEFT JOIN youtube_channels yc ON yc.user_id = u.id
     LEFT JOIN pod_members pm ON pm.user_id = u.id
     LEFT JOIN pods ON pods.id = pm.pod_id
     WHERE u.id = $1`,
    [userId]
  );
  if (base.rows.length === 0) return null;
  const r = base.rows[0];
  const rolesRes = await query(
    `SELECT r.slug, r.name
     FROM user_roles ur JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = $1 ORDER BY r.id ASC`,
    [userId]
  );
  const nichesRes = await query(
    `SELECT n.name, s.name AS sub_niche, cn.is_primary
     FROM creator_niches cn
     JOIN niches n ON n.id = cn.niche_id
     LEFT JOIN sub_niches s ON s.id = cn.sub_niche_id
     WHERE cn.user_id = $1
     ORDER BY cn.is_primary DESC, n.name ASC`,
    [userId]
  );
  const skillsRes = await query(
    `SELECT skill_name, proficiency FROM creator_skills WHERE user_id = $1 ORDER BY skill_name ASC`,
    [userId]
  );
  const goalsRes = await query(
    `SELECT target_subscribers, genv_subscribers_acquired, baseline_subscribers,
            monthly_upload_goal, target_date, personal_why
     FROM creator_goals WHERE user_id = $1`,
    [userId]
  );
  const paymentRes = await query(
    `SELECT plan_code, plan_label, amount_ngn, duration_days, verification_status,
            submitted_at, reviewed_at, rejection_reason, reviewed_by_founder_id
     FROM payment_submissions
     WHERE user_id = $1
     ORDER BY submitted_at DESC LIMIT 1`,
    [userId]
  );
  const isFounder = rolesRes.rows.some((role) => role.slug === "founder");
  const accountClassification = isFounder ? "PRIMARY" : cp_isComplete(r) ? r.primary_account_id == null ? "PRIMARY" : "SECONARY" : "IN_PROGRESS";
  return {
    // Personal information
    user_id: r.user_id,
    full_name: r.full_name || null,
    display_name: r.display_name || null,
    email: r.email,
    phone: decryptAtRest(r.phone_encrypted),
    alt_phone: decryptAtRest(r.alt_phone_encrypted),
    referred_by_phone: r.referred_by_phone || null,
    country: r.country || null,
    city: r.city || null,
    timezone: r.timezone || null,
    bio: r.bio || null,
    date_of_birth: r.date_of_birth || null,
    adult_confirmed: r.adult_confirmed ?? false,
    ndpa_consent: r.ndpa_consent ?? false,
    terms_accepted: r.terms_accepted ?? false,
    // Registration information
    onboarding_step: r.onboarding_step ?? null,
    onboarding_completed: r.onboarding_completed ?? false,
    account_created_at: r.account_created_at,
    niches: nichesRes.rows,
    skills: skillsRes.rows,
    goals: goalsRes.rows[0] || null,
    // YouTube information
    channel_name: r.channel_name || null,
    channel_url: r.channel_url || null,
    channel_handle: r.channel_handle || null,
    channel_id: r.channel_id || null,
    channel_description: r.channel_description || null,
    channel_category: r.channel_category || null,
    verification_status: r.verification_status || null,
    verification_mode: r.verification_mode || null,
    google_oauth_verified: r.google_oauth_verified ?? false,
    verified_at: r.verified_at || null,
    // Payment information
    payment: paymentRes.rows[0] || null,
    membership_status: r.membership_status || null,
    subscription_plan: r.subscription_plan || null,
    subscription_expires_at: r.subscription_expires_at || null,
    membership_approved_at: r.membership_approved_at || null,
    // Gen V account information
    account_classification: accountClassification,
    member_status: r.member_status || null,
    current_rank: r.current_rank || null,
    roles: rolesRes.rows.map((role) => role.slug),
    role_names: rolesRes.rows.map((role) => role.name),
    subscribers_count: r.subscribers_count ?? 0,
    videos_count: r.videos_count ?? 0,
    pod_assignment: r.pod_id ? { pod_id: r.pod_id, pod_number: r.pod_number, pod_name: r.pod_name } : null,
    reciprocity_balance: r.reciprocity_balance ?? 0,
    referral_value_earned: r.referral_value_earned ?? 0,
    primary_account_id: r.primary_account_id || null,
    account_sequence: r.account_sequence ?? 1
  };
}
function cp_isComplete(r) {
  return (r.membership_status === "ACTIVE" || r.membership_status === "WAIVED") && r.google_oauth_verified === true && r.channel_id != null && r.onboarding_completed === true;
}
foundersRouter.get("/founders/auth/setup-status", async (_req, res) => {
  const cntRes = await query(
    `SELECT COUNT(DISTINCT ur.user_id)::int AS cnt
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE r.slug = 'founder'`
  );
  const configuredFoundersCount = Number(cntRes.rows[0]?.cnt || 0);
  const setupKeyEnvConfigured = Boolean(process.env.FOUNDER_SETUP_KEY?.trim());
  res.json({
    configuredFoundersCount,
    maxFounders: MAX_FOUNDERS_COUNT,
    setupAvailable: configuredFoundersCount < MAX_FOUNDERS_COUNT,
    setupKeyEnvConfigured
  });
});
foundersRouter.post("/founders/auth/setup", async (req, res) => {
  const { setupKey, fullName, email, password } = req.body || {};
  const expectedKey = process.env.FOUNDER_SETUP_KEY?.trim() || "";
  if (!expectedKey) {
    res.status(503).json({
      error: "FOUNDER_SETUP_KEY is not configured in server environment variables. Add FOUNDER_SETUP_KEY in your hosting environment to configure the two Founder accounts."
    });
    return;
  }
  const providedKey = typeof setupKey === "string" ? setupKey.trim() : "";
  const keyBufA = Buffer.from(expectedKey, "utf8");
  const keyBufB = Buffer.from(providedKey, "utf8");
  if (keyBufA.length !== keyBufB.length || !crypto5.timingSafeEqual(keyBufA, keyBufB)) {
    res.status(403).json({ error: "Invalid Founder Setup Key." });
    return;
  }
  const cleanName = typeof fullName === "string" ? fullName.trim() : "";
  if (!cleanName || cleanName.length < 2) {
    res.status(400).json({ error: "Enter the Founder full name." });
    return;
  }
  const emailCheck = validateEmail(email);
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error || "Enter a valid Founder email address." });
    return;
  }
  const rawPass = typeof password === "string" ? password : "";
  if (rawPass.length < 10) {
    res.status(400).json({
      error: "Founder password must be at least 10 characters long."
    });
    return;
  }
  try {
    const createdFounder = await withTransaction(async (txQuery) => {
      const cntRes = await txQuery(
        `SELECT COUNT(DISTINCT ur.user_id)::int AS cnt
         FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id
         WHERE r.slug = 'founder'`
      );
      const currentCount = Number(cntRes.rows[0]?.cnt || 0);
      if (currentCount >= MAX_FOUNDERS_COUNT) {
        throw new Error("MAX_FOUNDERS_REACHED");
      }
      const dupEmail = await txQuery(
        `SELECT id FROM users WHERE email = $1`,
        [emailCheck.normalized]
      );
      if (dupEmail.rows.length > 0) {
        throw new Error("EMAIL_ALREADY_REGISTERED");
      }
      const founderRoleRes = await txQuery(
        `SELECT id FROM roles WHERE slug = 'founder'`
      );
      const memberRoleRes = await txQuery(
        `SELECT id FROM roles WHERE slug = 'creator'`
      );
      if (!founderRoleRes.rows[0]?.id) {
        throw new Error("Founder role missing in database.");
      }
      const passwordHash = await bcrypt2.hash(rawPass, 12);
      const insUser = await txQuery(
        `INSERT INTO users (email, password_hash, email_verified, is_demo, last_login_at)
         VALUES ($1, $2, TRUE, FALSE, NOW())
         RETURNING id`,
        [emailCheck.normalized, passwordHash]
      );
      const fUid = insUser.rows[0].id;
      await txQuery(
        `INSERT INTO profiles (
           user_id, full_name, display_name, country, city, timezone, bio,
           ndpa_consent, ndpa_consent_at, terms_accepted, terms_accepted_at,
           onboarding_step, onboarding_completed
         ) VALUES (
           $1, $2, $3, 'Nigeria', 'Lagos', 'Africa/Lagos', 'Founder at GEN V.',
           TRUE, NOW(), TRUE, NOW(), 4, TRUE
         )`,
        [fUid, cleanName, `${cleanName} (Founder)`]
      );
      await txQuery(
        `INSERT INTO creator_profiles (user_id, member_status, membership_status, current_rank, reciprocity_balance)
         VALUES ($1, 'ACTIVE', 'WAIVED', 'Icon', 0)`,
        [fUid]
      );
      if (memberRoleRes.rows[0]?.id) {
        await txQuery(
          `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [fUid, memberRoleRes.rows[0].id]
        );
      }
      await txQuery(
        `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [fUid, founderRoleRes.rows[0].id]
      );
      return {
        id: fUid,
        email: emailCheck.normalized,
        fullName: cleanName,
        displayName: `${cleanName} (Founder)`,
        slotNumber: currentCount + 1
      };
    });
    const sbAdmin = getSupabaseAdminClient();
    if (sbAdmin) {
      try {
        const { data: sbCreated } = await sbAdmin.auth.admin.createUser({
          email: createdFounder.email,
          password: rawPass,
          email_confirm: true,
          user_metadata: { full_name: createdFounder.fullName, role: "founder" }
        });
        if (sbCreated?.user?.id) {
          await query(`UPDATE users SET supabase_auth_id = $2 WHERE id = $1`, [
            createdFounder.id,
            sbCreated.user.id
          ]);
        }
      } catch {
      }
    }
    await recordFounderAction(
      createdFounder.id,
      "INITIAL_SETUP",
      createdFounder.id,
      "users",
      `Configured Founder account #${createdFounder.slotNumber} (${createdFounder.email})`
    );
    const token = await issueFoundersSessionToken(res, createdFounder.id);
    res.status(201).json({
      token,
      founder: {
        id: createdFounder.id,
        email: createdFounder.email,
        fullName: createdFounder.fullName,
        displayName: createdFounder.displayName,
        roles: ["founder", "creator"]
      },
      message: `Founder account #${createdFounder.slotNumber} of ${MAX_FOUNDERS_COUNT} configured successfully.`
    });
  } catch (err) {
    if (err.message === "MAX_FOUNDERS_REACHED") {
      res.status(403).json({
        error: "Both Founder accounts (2 of 2) have already been configured."
      });
      return;
    }
    if (err.message === "EMAIL_ALREADY_REGISTERED") {
      res.status(409).json({
        error: "That email address is already registered. Use a distinct Founder email address."
      });
      return;
    }
    res.status(500).json({ error: err.message || "Founder account setup failed." });
  }
});
foundersRouter.post("/founders/auth/login", async (req, res) => {
  const { email, password } = req.body || {};
  const emailCheck = validateEmail(email);
  if (!emailCheck.valid || !password) {
    res.status(400).json({ error: "Enter your Founder email and password." });
    return;
  }
  try {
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
    const validPass = await bcrypt2.compare(String(password), row.password_hash);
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
  } catch (err) {
    console.error("[Founders Login Error]:", err?.message || err);
    res.status(503).json({
      error: "Sign-in is temporarily unavailable. Please try again in a moment."
    });
  }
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
    podRotationConfig,
    bankTransferConfig,
    emailNotificationConfig,
    leaderNotificationConfig,
    paymentSubmissionsRes,
    paymentHistoryRes
  ] = await Promise.all([
    query(
      `SELECT
         (SELECT COUNT(*)::int FROM users WHERE is_demo = FALSE) AS total_users,
         (SELECT COUNT(*)::int
          FROM users u
          JOIN creator_profiles cp ON cp.user_id = u.id
          LEFT JOIN profiles p ON p.user_id = u.id
          LEFT JOIN youtube_channels yc ON yc.user_id = u.id
          WHERE NOT EXISTS (
            SELECT 1 FROM user_roles ur_f JOIN roles r_f ON r_f.id = ur_f.role_id
            WHERE ur_f.user_id = u.id AND r_f.slug = 'founder'
          )
          AND NOT (
            (cp.membership_status IN ('ACTIVE', 'WAIVED'))
            AND COALESCE(yc.google_oauth_verified, FALSE)
            AND yc.channel_id IS NOT NULL
            AND COALESCE(p.onboarding_completed, FALSE)
          )) AS in_progress_users,
         (SELECT COUNT(*)::int FROM creator_profiles WHERE member_status = 'ACTIVE' AND membership_status IN ('ACTIVE', 'WAIVED')) AS active_creators,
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
         (SELECT COALESCE(SUM(amount_ngn), 0)::int FROM payment_submissions WHERE verification_status = 'APPROVED') AS total_revenue_ngn,
         (SELECT COUNT(*)::int FROM payment_submissions WHERE verification_status = 'APPROVED') AS paid_subscriptions_count,
         (SELECT COUNT(*)::int FROM payment_submissions WHERE verification_status = 'PENDING_VERIFICATION') AS pending_payments_count,
         (SELECT COUNT(*)::int FROM payment_submissions WHERE verification_status = 'REJECTED') AS rejected_payments_count,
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
         -- Account classification is DERIVED from the user's actual registration,
         -- payment, YouTube verification and onboarding records \u2014 never from a stored
         -- flag that a background process can overwrite. Founders (platform owners)
         -- are always classified Primary. A creator is Primary/Secondary ONLY when
         -- EVERY mandatory requirement is satisfied; otherwise they remain In Progress:
         --   (1) payment verified & approved  -> cp.membership_status IN ('ACTIVE','WAIVED')
         --   (2) YouTube verification done    -> yc.google_oauth_verified
         --   (3) YouTube channel linked      -> yc.channel_id IS NOT NULL
         --   (4) onboarding complete         -> p.onboarding_completed
         CASE
           WHEN EXISTS (
             SELECT 1 FROM user_roles ur_f JOIN roles r_f ON r_f.id = ur_f.role_id
             WHERE ur_f.user_id = u.id AND r_f.slug = 'founder'
           ) THEN 'PRIMARY'
           WHEN (cp.membership_status IN ('ACTIVE', 'WAIVED'))
             AND COALESCE(yc.google_oauth_verified, FALSE)
             AND yc.channel_id IS NOT NULL
             AND COALESCE(p.onboarding_completed, FALSE) THEN
             CASE WHEN u.primary_account_id IS NULL THEN 'PRIMARY' ELSE 'SECONARY' END
           ELSE 'IN_PROGRESS'
         END AS account_classification,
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
    getPodRotationConfig(),
    getBankTransferConfig(),
    getEmailNotificationConfigStatus(),
    getLeaderNotificationConfig(),
    query(
      `SELECT
         ps.*,
         p.full_name,
         p.display_name,
         fp.display_name AS reviewed_by_founder_name,
         fu.email AS reviewed_by_founder_email
       FROM payment_submissions ps
       LEFT JOIN profiles p ON p.user_id = ps.user_id
       LEFT JOIN profiles fp ON fp.user_id = ps.reviewed_by_founder_id
       LEFT JOIN users fu ON fu.id = ps.reviewed_by_founder_id
       ORDER BY
         CASE WHEN ps.verification_status = 'PENDING_VERIFICATION' THEN 0 ELSE 1 END ASC,
         ps.submitted_at DESC
       LIMIT 200`
    ),
    query(
      `SELECT
         pvh.*,
         mp.full_name AS member_name,
         mu.email AS member_email,
         ap.display_name AS actor_name
       FROM payment_verification_history pvh
       LEFT JOIN users mu ON mu.id = pvh.user_id
       LEFT JOIN profiles mp ON mp.user_id = pvh.user_id
       LEFT JOIN profiles ap ON ap.user_id = pvh.actor_user_id
       ORDER BY pvh.created_at DESC
       LIMIT 150`
    )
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
    bankTransferConfig,
    emailNotificationConfig,
    leaderNotificationConfig,
    paymentSubmissions: paymentSubmissionsRes.rows,
    paymentVerificationHistory: paymentHistoryRes.rows,
    broadcastQueue: broadcastQueueRes.rows,
    reportAuditLogs: reportAuditLogsRes.rows,
    settings: settingsRes.rows,
    integration: getYouTubeIntegrationStatus(),
    supabaseInfrastructure: {
      ...getSupabaseInfrastructureStatus(),
      dbEngine: getDbEngineName()
    },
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
  res.status(403).json({
    error: "Manual subscriber count overrides are no longer permitted. Subscriber counts are managed automatically through YouTube verification and synchronization."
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
  const targetMembership = await query(
    `SELECT cp.membership_status
     FROM users u
     LEFT JOIN creator_profiles cp ON cp.user_id = u.id
     WHERE u.id = $1`,
    [targetUserId]
  );
  if (targetMembership.rows[0]?.membership_status === "IN_PROGRESS") {
    res.status(400).json({
      error: "This account is In Progress (registration not complete). It cannot be assigned to a Pod until registration and payment are verified."
    });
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
foundersRouter.get("/founders/users/:userId/profile", async (req, res) => {
  const userId = String(req.params.userId);
  const profile = await buildUserProfile(userId);
  if (!profile) {
    res.status(404).json({ error: "User not found." });
    return;
  }
  res.json({ user: profile });
});
var EXPORT_FORMATS = ["xlsx", "csv", "pdf"];
function buildExportRows(profiles) {
  return profiles.map((p) => {
    const fmt = (v) => v === null || v === void 0 || v === "" ? "Not provided" : String(v);
    const payment = p.payment;
    return {
      "Full Name": fmt(p.full_name),
      "Display Name": fmt(p.display_name),
      "Email": fmt(p.email),
      "Phone Number": fmt(p.phone),
      "Alt Phone": fmt(p.alt_phone),
      "Country": fmt(p.country),
      "City": fmt(p.city),
      "Timezone": fmt(p.timezone),
      "Bio": fmt(p.bio),
      "Date of Birth": fmt(p.date_of_birth),
      "Adult Confirmed": p.adult_confirmed ? "Yes" : "No",
      "NDPA Consent": p.ndpa_consent ? "Yes" : "No",
      "Terms Accepted": p.terms_accepted ? "Yes" : "No",
      "Account Created": p.account_created_at ? String(p.account_created_at) : "Not provided",
      "Registration Completed": p.onboarding_completed ? "Yes" : "No",
      "Onboarding Step": p.onboarding_step != null ? String(p.onboarding_step) : "Not provided",
      "YouTube Channel Name": fmt(p.channel_name),
      "YouTube Channel URL": fmt(p.channel_url),
      "YouTube Channel ID": fmt(p.channel_id),
      "YouTube Channel Handle": fmt(p.channel_handle),
      "YouTube Category": fmt(p.channel_category),
      "YouTube Verification Status": fmt(p.verification_status),
      "YouTube Verification Mode": fmt(p.verification_mode),
      "YouTube OAuth Verified": p.google_oauth_verified ? "Yes" : "No",
      "YouTube Verified At": p.verified_at ? String(p.verified_at) : "Not provided",
      "Subscribers Count": p.subscribers_count ?? 0,
      "Videos Count": p.videos_count ?? 0,
      "Payment Plan": fmt(payment?.plan_label || payment?.plan_code),
      "Payment Amount (NGN)": payment?.amount_ngn ?? "Not provided",
      "Payment Status": fmt(payment?.verification_status),
      "Payment Submitted At": payment?.submitted_at ? String(payment.submitted_at) : "Not provided",
      "Payment Reviewed At": payment?.reviewed_at ? String(payment.reviewed_at) : "Not provided",
      "Payment Rejection Reason": fmt(payment?.rejection_reason),
      "Membership Status": fmt(p.membership_status),
      "Subscription Plan": fmt(p.subscription_plan),
      "Subscription Expires At": p.subscription_expires_at ? String(p.subscription_expires_at) : "Not provided",
      "Membership Approved At": p.membership_approved_at ? String(p.membership_approved_at) : "Not provided",
      "Account Status": p.account_classification,
      "Member Status": fmt(p.member_status),
      "Current Rank": fmt(p.current_rank),
      "Roles": p.roles && p.roles.length ? p.roles.join(", ") : "Not provided",
      "Pod Assignment": p.pod_assignment ? `Pod ${p.pod_assignment.pod_number} (${p.pod_assignment.pod_name})` : "Not assigned",
      "Niches": p.niches && p.niches.length ? p.niches.map((n) => n.name).join(", ") : "Not provided",
      "Skills": p.skills && p.skills.length ? p.skills.map((s) => s.skill_name).join(", ") : "Not provided",
      "Target Subscribers": p.goals?.target_subscribers ?? "Not provided",
      "GEN V Subscribers Acquired": p.goals?.genv_subscribers_acquired ?? "Not provided",
      "Monthly Upload Goal": p.goals?.monthly_upload_goal ?? "Not provided",
      "Reciprocity Balance": p.reciprocity_balance ?? 0,
      "Referral Value Earned": p.referral_value_earned ?? 0
    };
  });
}
foundersRouter.get("/founders/users/export", async (req, res) => {
  const format = String(req.query.format || "").toLowerCase();
  if (!EXPORT_FORMATS.includes(format)) {
    res.status(400).json({
      error: `Invalid or missing format. Use one of: ${EXPORT_FORMATS.join(", ")}.`
    });
    return;
  }
  const userListRes = await query(
    `SELECT u.id AS user_id FROM users u ORDER BY u.created_at ASC`
  );
  const profiles = [];
  for (const { user_id } of userListRes.rows) {
    const p = await buildUserProfile(user_id);
    if (p) profiles.push(p);
  }
  const rows = buildExportRows(profiles);
  if (format === "csv") {
    const headers = Object.keys(rows[0] || {});
    const escape = (v) => {
      const s = v == null ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [headers.join(","), ...rows.map((r) => headers.map((h) => escape(r[h])).join(","))].join("\n");
    const buf = Buffer.from("\uFEFF" + csv, "utf8");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="GenV_Users_Export.csv"');
    res.send(buf);
    return;
  }
  if (format === "xlsx") {
    const ws2 = XLSX.utils.json_to_sheet(rows);
    ws2["!cols"] = Object.keys(rows[0] || {}).map((h) => ({ wch: Math.min(40, Math.max(14, h.length + 4)) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws2, "Users");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="GenV_Users_Export.xlsx"');
    res.send(buf);
    return;
  }
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  doc.setFontSize(14);
  doc.setTextColor(30, 41, 59);
  doc.text("GEN V \u2014 Users & Subscribers Export", 40, 36);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated ${(/* @__PURE__ */ new Date()).toISOString()} \xB7 ${profiles.length} user records`, 40, 50);
  const fmtVal = (v) => v === null || v === void 0 || v === "" ? "Not provided" : String(v);
  const pairsFor = (p) => {
    const pay = p.payment;
    return [
      ["FULL NAME", fmtVal(p.full_name)],
      ["DISPLAY NAME", fmtVal(p.display_name)],
      ["EMAIL", fmtVal(p.email)],
      ["PHONE NUMBER", fmtVal(p.phone)],
      ["ALTERNATIVE PHONE", fmtVal(p.alt_phone)],
      ["COUNTRY / CITY", `${fmtVal(p.country)} / ${fmtVal(p.city)}`],
      ["TIMEZONE", fmtVal(p.timezone)],
      ["BIO", fmtVal(p.bio)],
      ["DATE OF BIRTH", fmtVal(p.date_of_birth)],
      ["ADULT CONFIRMED", p.adult_confirmed ? "Yes" : "No"],
      ["NDPA CONSENT", p.ndpa_consent ? "Yes" : "No"],
      ["TERMS ACCEPTED", p.terms_accepted ? "Yes" : "No"],
      ["ACCOUNT CREATED", fmtVal(p.account_created_at)],
      ["REGISTRATION COMPLETED", p.onboarding_completed ? "Yes" : "No"],
      ["ONBOARDING STEP", p.onboarding_step != null ? String(p.onboarding_step) : "Not provided"],
      ["NICHES", p.niches?.length ? p.niches.map((n) => n.name).join(", ") : "Not provided"],
      ["SKILLS", p.skills?.length ? p.skills.map((s) => s.skill_name).join(", ") : "Not provided"],
      ["TARGET SUBSCRIBERS", fmtVal(p.goals?.target_subscribers)],
      ["MONTHLY UPLOAD GOAL", fmtVal(p.goals?.monthly_upload_goal)],
      ["PERSONAL WHY", fmtVal(p.goals?.personal_why)],
      ["YOUTUBE CHANNEL NAME", fmtVal(p.channel_name)],
      ["YOUTUBE CHANNEL URL", fmtVal(p.channel_url)],
      ["YOUTUBE CHANNEL ID", fmtVal(p.channel_id)],
      ["YOUTUBE CHANNEL HANDLE", fmtVal(p.channel_handle)],
      ["YOUTUBE CATEGORY", fmtVal(p.channel_category)],
      ["YOUTUBE VERIFICATION STATUS", fmtVal(p.verification_status)],
      ["YOUTUBE OAUTH VERIFIED", p.google_oauth_verified ? "Yes" : "No"],
      ["YOUTUBE VERIFIED AT", fmtVal(p.verified_at)],
      ["SUBSCRIBERS", String(p.subscribers_count ?? 0)],
      ["VIDEOS", String(p.videos_count ?? 0)],
      ["PAYMENT PLAN", fmtVal(pay?.plan_label || pay?.plan_code)],
      ["PAYMENT AMOUNT (NGN)", fmtVal(pay?.amount_ngn)],
      ["PAYMENT STATUS", fmtVal(pay?.verification_status)],
      ["PAYMENT SUBMITTED AT", fmtVal(pay?.submitted_at)],
      ["PAYMENT REVIEWED AT", fmtVal(pay?.reviewed_at)],
      ["MEMBERSHIP STATUS", fmtVal(p.membership_status)],
      ["SUBSCRIPTION PLAN", fmtVal(p.subscription_plan)],
      ["SUBSCRIPTION EXPIRES", fmtVal(p.subscription_expires_at)],
      ["ACCOUNT STATUS", fmtVal(p.account_classification)],
      ["MEMBER STATUS", fmtVal(p.member_status)],
      ["CURRENT RANK", fmtVal(p.current_rank)],
      ["ROLES", p.roles?.length ? p.roles.join(", ") : "Not provided"],
      ["POD ASSIGNMENT", p.pod_assignment ? `Pod ${p.pod_assignment.pod_number} (${p.pod_assignment.pod_name})` : "Not assigned"],
      ["RECIPROCITY BALANCE", String(p.reciprocity_balance ?? 0)],
      ["REFERRAL VALUE EARNED", String(p.referral_value_earned ?? 0)]
    ];
  };
  let y = 68;
  for (let i = 0; i < profiles.length; i++) {
    const p = profiles[i];
    doc.setFillColor(30, 41, 59);
    doc.rect(40, y, 515, 26, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.text(`${i + 1}. ${p.full_name || p.display_name || "User"} \u2014 ${p.email}`, 48, y + 16);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(148, 196, 255);
    doc.text(`Status: ${p.account_classification}`, 48, y + 24);
    y += 32;
    autoTable(doc, {
      startY: y,
      head: [["Field", "Value"]],
      body: pairsFor(p).map(([label, value]) => [label, value]),
      theme: "grid",
      styles: { fontSize: 7, cellPadding: 3 },
      headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255] },
      bodyStyles: { textColor: [15, 23, 42] },
      alternateRowStyles: { fillColor: [241, 245, 249] },
      columnStyles: { 0: { cellWidth: 160, fontStyle: "bold", textColor: [71, 85, 105] } },
      didParseCell: (data) => {
        if (data.section === "body" && data.cell.raw === "Not provided") {
          data.cell.styles.textColor = [148, 163, 184];
          data.cell.styles.fontStyle = "italic";
        }
      }
    });
    y = doc.lastAutoTable?.finalY ?? y;
    y += 10;
    if (y > 770) {
      doc.addPage();
      y = 40;
    }
  }
  const pdfBuf = doc.output("arraybuffer");
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", 'attachment; filename="GenV_Users_Export.pdf"');
  res.send(Buffer.from(pdfBuf));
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
  let broadcastEmailStatus = "SKIPPED_IN_APP";
  let broadcastEmailsSent = 0;
  let broadcastEmailsFailed = 0;
  if (msg.email_delivery === "email" || msg.email_delivery === "both") {
    const origin = resolveProductionOrigin(
      `${String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim()}://${String(req.headers["x-forwarded-host"] || req.headers.host || "joingenv.com").split(",")[0].trim()}`
    );
    const recipEmails = await query(
      `SELECT u.id AS user_id, u.email, p.display_name
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id = ANY($1::uuid[])
         AND u.email IS NOT NULL
         AND u.email <> ''`,
      [recipientIds]
    );
    for (const r of recipEmails.rows) {
      try {
        const dispatch = await sendBroadcastEmail({
          userId: r.user_id,
          toEmail: r.email,
          recipientName: r.display_name || r.email.split("@")[0],
          subject: msg.subject,
          body: msg.body,
          appOrigin: origin,
          relatedEntityId: messageId
        });
        if (dispatch.sent) broadcastEmailsSent += 1;
        else if (dispatch.status === "SKIPPED_DUPLICATE") broadcastEmailsSent += 1;
        else broadcastEmailsFailed += 1;
      } catch (emailErr) {
        console.error("[founders] broadcast email failed:", emailErr?.message || emailErr);
        broadcastEmailsFailed += 1;
      }
    }
    broadcastEmailStatus = `${broadcastEmailsSent} sent, ${broadcastEmailsFailed} failed`;
    await query(
      `UPDATE messages SET email_dispatched_at = NOW(), email_dispatch_status = $2 WHERE id = $1`,
      [messageId, broadcastEmailStatus]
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
    {
      messageId,
      recipientScope: msg.recipient_scope,
      recipientCount: recipientIds.length,
      emailDelivery: msg.email_delivery,
      emailStatus: broadcastEmailStatus
    }
  );
  res.json({
    approvalStatus: "APPROVED",
    recipientCount: recipientIds.length,
    emailDelivery: msg.email_delivery,
    emailDispatch: broadcastEmailStatus,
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
      if (typeof val === "boolean") {
        await query(
          `UPDATE system_settings
           SET value_json = $2::jsonb, updated_by = $3, updated_at = NOW()
           WHERE key = $1`,
          [key, JSON.stringify({ value: val }), founderId]
        );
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
foundersRouter.get("/founders/payments/:submissionId/receipt", async (req, res) => {
  const { submissionId } = req.params;
  const subRes = await query(
    `SELECT id, receipt_storage_bucket, receipt_storage_path, receipt_mime_type
     FROM payment_submissions
     WHERE id = $1`,
    [submissionId]
  );
  if (subRes.rows.length === 0) {
    res.status(404).json({ error: "Payment receipt submission not found." });
    return;
  }
  const row = subRes.rows[0];
  try {
    const file = await readPrivatePaymentReceipt({
      submissionId: row.id,
      bucket: row.receipt_storage_bucket,
      storagePath: row.receipt_storage_path,
      mimeType: row.receipt_mime_type
    });
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.send(file.buffer);
  } catch (err) {
    res.status(404).json({ error: err.message || "Could not retrieve payment screenshot." });
  }
});
foundersRouter.post("/founders/payments/:submissionId/approve", async (req, res) => {
  const founderId = req.founderUser.id;
  const founderName = req.founderUser.displayName;
  const { submissionId } = req.params;
  const { note = "" } = req.body || {};
  try {
    const outcome = await withTransaction(async (txQuery) => {
      const lockRes = await txQuery(
        `SELECT ps.*, p.onboarding_completed, p.full_name, p.display_name
         FROM payment_submissions ps
         LEFT JOIN profiles p ON p.user_id = ps.user_id
         WHERE ps.id = $1
         FOR UPDATE OF ps`,
        [submissionId]
      );
      if (lockRes.rows.length === 0) {
        throw new Error("SUBMISSION_NOT_FOUND");
      }
      const sub = lockRes.rows[0];
      if (sub.verification_status !== "PENDING_VERIFICATION") {
        throw new Error(`ALREADY_DECIDED:${sub.verification_status}`);
      }
      const updRes = await txQuery(
        `UPDATE payment_submissions
         SET verification_status = 'APPROVED',
             reviewed_by_founder_id = $2,
             reviewed_at = NOW(),
             updated_at = NOW()
         WHERE id = $1 AND verification_status = 'PENDING_VERIFICATION'
         RETURNING *`,
        [submissionId, founderId]
      );
      if (updRes.rows.length === 0) {
        throw new Error("ALREADY_DECIDED:CONFLICT");
      }
      const reference = `GENV-BANK-${sub.plan_code}-${sub.id.slice(0, 8).toUpperCase()}`;
      await txQuery(
        `INSERT INTO subscription_payments (
           user_id, plan_code, duration_days, base_amount_ngn, savings_ngn,
           discount_pct, discount_amount_ngn, amount_ngn, currency,
           provider, reference, billing_period_start, billing_period_end,
           status, verified_at
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, 'NGN',
           'MANUAL_BANK_TRANSFER', $9, CURRENT_DATE,
           (CURRENT_DATE + ($3::int || ' days')::interval)::date,
           'SUCCESSFUL', NOW()
         )
         ON CONFLICT (reference) DO NOTHING`,
        [
          sub.user_id,
          sub.plan_code,
          sub.duration_days,
          sub.base_amount_ngn,
          sub.savings_ngn,
          sub.discount_pct,
          sub.discount_amount_ngn,
          sub.amount_ngn,
          reference
        ]
      );
      await txQuery(
        `UPDATE creator_profiles
         SET membership_status = 'ACTIVE',
             subscription_plan = $2,
             membership_approved_at = NOW(),
             subscription_expires_at = GREATEST(COALESCE(subscription_expires_at, NOW()), NOW()) + ($3::int || ' days')::interval,
             updated_at = NOW()
         WHERE user_id = $1`,
        [sub.user_id, sub.plan_code, sub.duration_days]
      );
      const cleanNote = typeof note === "string" && note.trim() ? note.trim() : `Approved ${sub.plan_label} (\u20A6${Number(sub.amount_ngn).toLocaleString()}) by ${founderName}`;
      await txQuery(
        `INSERT INTO payment_verification_history (
           payment_submission_id, user_id, actor_user_id, action, previous_status, new_status, note
         ) VALUES ($1, $2, $3, 'APPROVED', 'PENDING_VERIFICATION', 'APPROVED', $4)`,
        [submissionId, sub.user_id, founderId, cleanNote]
      );
      await txQuery(
        `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
         VALUES ($1, 'ACCOUNT_STATUS', $2, $3, 'dashboard')`,
        [
          sub.user_id,
          "Payment Confirmed \u2014 Welcome to GEN V!",
          `Your ${sub.plan_label} payment of \u20A6${Number(sub.amount_ngn).toLocaleString()} has been verified and your GEN V account access is now active.`
        ]
      );
      return {
        submission: updRes.rows[0],
        onboardingCompleted: Boolean(sub.onboarding_completed),
        creatorName: String(sub.full_name || sub.display_name || "Creator")
      };
    });
    let assignedPodId = null;
    if (outcome.onboardingCompleted) {
      assignedPodId = await assignCreatorToOptimalPod(outcome.submission.user_id);
      await generateDailyAssignmentsForMember(outcome.submission.user_id);
      await ensureWeeklyVideoReviewsForMember(outcome.submission.user_id);
      await finalizeReferralIfEligible(outcome.submission.user_id);
      await recalculateLeaderboards();
    }
    const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || "joingenv.com").split(",")[0].trim();
    const appOrigin = resolveProductionOrigin(`${proto}://${host}`);
    const emailDispatch = await sendPaymentApprovedEmail({
      userId: outcome.submission.user_id,
      toEmail: outcome.submission.user_email,
      creatorName: outcome.creatorName,
      planLabel: outcome.submission.plan_label,
      amountNgn: Number(outcome.submission.amount_ngn || 0),
      appOrigin
    });
    await recordFounderAction(
      founderId,
      "APPROVE_PAYMENT",
      outcome.submission.user_id,
      "payment_submissions",
      `Approved ${outcome.submission.plan_label} (\u20A6${Number(outcome.submission.amount_ngn).toLocaleString()}) for ${outcome.submission.user_email}`,
      { submissionId, assignedPodId, emailStatus: emailDispatch.status }
    );
    try {
      await notifyLeaders({
        eventType: "payment_verified",
        eventLabel: "Payment Verified",
        details: `${outcome.submission.user_email}'s ${outcome.submission.plan_label} payment (\u20A6${Number(outcome.submission.amount_ngn || 0).toLocaleString()}) has been verified and access granted.`,
        appOrigin
      });
    } catch (leaderErr) {
      console.error("[founders] leader notification failed:", leaderErr?.message || leaderErr);
    }
    const emailSuffix = emailDispatch.sent ? " An approval email has been sent notifying them to sign in and access their dashboard." : "";
    res.json({
      submission: outcome.submission,
      assignedPodId,
      emailDispatch,
      message: `Payment approved for ${outcome.submission.user_email}. Subscription activated and account restriction removed.${emailSuffix}`
    });
  } catch (err) {
    if (err.message === "SUBMISSION_NOT_FOUND") {
      res.status(404).json({ error: "Payment submission not found." });
      return;
    }
    if (String(err.message).startsWith("ALREADY_DECIDED:")) {
      const st = String(err.message).split(":")[1];
      res.status(409).json({
        error: `This payment receipt was already marked as ${st} by a Founder and cannot be approved again.`
      });
      return;
    }
    res.status(500).json({ error: err.message || "Failed to approve payment." });
  }
});
foundersRouter.post("/founders/payments/:submissionId/reject", async (req, res) => {
  const founderId = req.founderUser.id;
  const { submissionId } = req.params;
  const { rejectionReason } = req.body || {};
  const cleanReason = typeof rejectionReason === "string" ? rejectionReason.trim() : "";
  if (!cleanReason || cleanReason.length < 3) {
    res.status(400).json({
      error: "A clear rejection reason is required when rejecting a payment receipt."
    });
    return;
  }
  try {
    const rejectedSub = await withTransaction(async (txQuery) => {
      const lockRes = await txQuery(
        `SELECT ps.*, cp.membership_status, cp.subscription_expires_at
         FROM payment_submissions ps
         LEFT JOIN creator_profiles cp ON cp.user_id = ps.user_id
         WHERE ps.id = $1
         FOR UPDATE OF ps`,
        [submissionId]
      );
      if (lockRes.rows.length === 0) {
        throw new Error("SUBMISSION_NOT_FOUND");
      }
      const sub = lockRes.rows[0];
      if (sub.verification_status !== "PENDING_VERIFICATION") {
        throw new Error(`ALREADY_DECIDED:${sub.verification_status}`);
      }
      const updRes = await txQuery(
        `UPDATE payment_submissions
         SET verification_status = 'REJECTED',
             rejection_reason = $3,
             reviewed_by_founder_id = $2,
             reviewed_at = NOW(),
             updated_at = NOW()
         WHERE id = $1 AND verification_status = 'PENDING_VERIFICATION'
         RETURNING *`,
        [submissionId, founderId, cleanReason]
      );
      if (updRes.rows.length === 0) {
        throw new Error("ALREADY_DECIDED:CONFLICT");
      }
      const hasUnexpiredActive = (sub.membership_status === "ACTIVE" || sub.membership_status === "WAIVED") && sub.subscription_expires_at && Date.parse(sub.subscription_expires_at) > Date.now();
      if (!hasUnexpiredActive) {
        await txQuery(
          `UPDATE creator_profiles
           SET membership_status = 'REJECTED',
               updated_at = NOW()
           WHERE user_id = $1`,
          [sub.user_id]
        );
      }
      await txQuery(
        `INSERT INTO payment_verification_history (
           payment_submission_id, user_id, actor_user_id, action, previous_status, new_status, note
         ) VALUES ($1, $2, $3, 'REJECTED', 'PENDING_VERIFICATION', 'REJECTED', $4)`,
        [submissionId, sub.user_id, founderId, cleanReason]
      );
      await txQuery(
        `INSERT INTO notifications (user_id, notif_type, title, body, action_tab)
         VALUES ($1, 'ACCOUNT_STATUS', $2, $3, 'profile')`,
        [
          sub.user_id,
          "Payment Receipt Requires Correction",
          `Your ${sub.plan_label} payment receipt could not be verified: "${cleanReason}". Please sign in to upload a corrected payment screenshot.`
        ]
      );
      return updRes.rows[0];
    });
    await recordFounderAction(
      founderId,
      "REJECT_PAYMENT",
      rejectedSub.user_id,
      "payment_submissions",
      `Rejected ${rejectedSub.plan_label} for ${rejectedSub.user_email}: ${cleanReason}`,
      { submissionId }
    );
    const rProto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
    const rHost = String(req.headers["x-forwarded-host"] || req.headers.host || "joingenv.com").split(",")[0].trim();
    const rOrigin = resolveProductionOrigin(`${rProto}://${rHost}`);
    let rejectEmailDispatch = { status: "SKIPPED" };
    try {
      rejectEmailDispatch = await sendPaymentRejectedEmail({
        userId: rejectedSub.user_id,
        toEmail: rejectedSub.user_email,
        creatorName: rejectedSub.full_name || rejectedSub.display_name || "Creator",
        planLabel: rejectedSub.plan_label,
        rejectionReason: cleanReason,
        appOrigin: rOrigin
      });
    } catch (emailErr) {
      console.error("[founders] payment rejection email failed:", emailErr?.message || emailErr);
      rejectEmailDispatch = { status: "FAILED", error: emailErr?.message || "Email dispatch error" };
    }
    try {
      await notifyLeaders({
        eventType: "payment_rejected",
        eventLabel: "Payment Rejected",
        details: `${rejectedSub.user_email}'s ${rejectedSub.plan_label} payment was rejected: ${cleanReason}`,
        appOrigin: rOrigin
      });
    } catch (leaderErr) {
      console.error("[founders] leader notification failed:", leaderErr?.message || leaderErr);
    }
    res.json({
      submission: rejectedSub,
      emailDispatch: rejectEmailDispatch,
      message: `Payment rejected for ${rejectedSub.user_email}. Account remains restricted and the user has been notified to resubmit.`
    });
  } catch (err) {
    if (err.message === "SUBMISSION_NOT_FOUND") {
      res.status(404).json({ error: "Payment submission not found." });
      return;
    }
    if (String(err.message).startsWith("ALREADY_DECIDED:")) {
      const st = String(err.message).split(":")[1];
      res.status(409).json({
        error: `This payment receipt was already marked as ${st} by a Founder.`
      });
      return;
    }
    res.status(500).json({ error: err.message || "Failed to reject payment." });
  }
});
foundersRouter.put("/founders/config/bank-account", async (req, res) => {
  const founderId = req.founderUser.id;
  const { accountName, bankName, accountNumber, instructions } = req.body || {};
  if (!accountName || !bankName || !accountNumber) {
    res.status(400).json({
      error: "Bank Name, Account Name, and Account Number are required."
    });
    return;
  }
  const updated = await updateBankTransferConfig(
    {
      accountName: String(accountName),
      bankName: String(bankName),
      accountNumber: String(accountNumber),
      instructions: instructions ? String(instructions) : void 0
    },
    founderId
  );
  await recordFounderAction(
    founderId,
    "UPDATE_BANK_TRANSFER_CONFIG",
    null,
    "system_settings",
    `Updated bank transfer details (${updated.bankName} \xB7 ${updated.accountNumber})`
  );
  res.json({
    bankTransferConfig: updated,
    message: "Bank transfer account details updated successfully."
  });
});
foundersRouter.put("/founders/config/email-notifications", async (req, res) => {
  const founderId = req.founderUser.id;
  const {
    enabled = true,
    provider = "GMAIL_SMTP",
    fromName = "GEN V",
    fromEmail = "",
    smtpHost = "smtp.gmail.com",
    smtpPort = 465,
    smtpSecure = true,
    smtpUser = "",
    smtpPassword = "",
    resendApiKey = ""
  } = req.body || {};
  const updated = await updateEmailNotificationConfig(
    {
      enabled: Boolean(enabled),
      provider: String(provider),
      fromName: String(fromName),
      fromEmail: String(fromEmail),
      smtpHost: String(smtpHost),
      smtpPort: Number(smtpPort || 465),
      smtpSecure: Boolean(smtpSecure),
      smtpUser: String(smtpUser),
      smtpPassword: smtpPassword ? String(smtpPassword) : void 0,
      resendApiKey: resendApiKey ? String(resendApiKey) : void 0
    },
    founderId
  );
  await recordFounderAction(
    founderId,
    "UPDATE_EMAIL_NOTIFICATION_CONFIG",
    null,
    "system_settings",
    `Updated outbound email notification settings (${updated.provider} \xB7 ${updated.fromEmail || updated.smtpUser})`
  );
  res.json({
    emailNotificationConfig: updated,
    message: updated.configured ? "Email notification sender settings saved and active." : "Email notification settings saved (enter your Gmail App Password or API key to activate sending)."
  });
});
foundersRouter.post("/founders/config/email-notifications/test", async (req, res) => {
  const founderId = req.founderUser.id;
  const targetEmail = String(req.body?.toEmail || req.founderUser.email || "").trim();
  if (!targetEmail) {
    res.status(400).json({ error: "Provide a recipient email address for the test email." });
    return;
  }
  const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "joingenv.com").split(",")[0].trim();
  const appOrigin = resolveProductionOrigin(`${proto}://${host}`);
  const dispatch = await sendFounderTestEmail({
    founderUserId: founderId,
    toEmail: targetEmail,
    appOrigin
  });
  if (!dispatch.sent) {
    res.status(400).json({
      error: dispatch.error || "Could not send test email. Double-check your Gmail address and 16-character Google App Password."
    });
    return;
  }
  res.json({
    dispatch,
    message: `Test email sent successfully to ${targetEmail}! Check your inbox.`
  });
});
foundersRouter.get("/founders/config/leader-notifications", async (_req, res) => {
  const config = await getLeaderNotificationConfig();
  const defaultRecipients = await query(
    `SELECT DISTINCT u.id AS user_id, u.email, p.display_name, r.slug AS role
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     JOIN users u ON u.id = ur.user_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE r.slug IN ('founder', 'community_admin', 'admin_moderator')
     ORDER BY u.email`
  );
  res.json({ config, defaultRecipients: defaultRecipients.rows });
});
foundersRouter.put("/founders/config/leader-notifications", async (req, res) => {
  const founderId = req.founderUser.id;
  const { eventTypes, recipientUserIds } = req.body || {};
  const next = await updateLeaderNotificationConfig(
    {
      eventTypes: Array.isArray(eventTypes) ? eventTypes : void 0,
      recipientUserIds: Array.isArray(recipientUserIds) ? recipientUserIds : void 0
    },
    founderId
  );
  await recordFounderAction(
    founderId,
    "UPDATE_LEADER_NOTIFICATION_CONFIG",
    null,
    "system_settings",
    `Updated leadership in-app notification settings (${next.recipientUserIds.length} explicit recipients, ${next.eventTypes.length} event types)`
  );
  res.json({
    config: next,
    message: "Leadership in-app notification settings saved."
  });
});
foundersRouter.get("/founders/notifications", async (req, res) => {
  const founderId = req.founderUser.id;
  const notifs = await query(
    `SELECT id, notif_type, title, body, action_tab, is_read, created_at
     FROM notifications
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [founderId]
  );
  const unread = await query(
    `SELECT COUNT(*)::text AS count FROM notifications WHERE user_id = $1 AND is_read = FALSE`,
    [founderId]
  );
  res.json({
    notifications: notifs.rows,
    unreadCount: Number(unread.rows[0]?.count || 0)
  });
});
foundersRouter.post("/founders/notifications/read-all", async (req, res) => {
  const founderId = req.founderUser.id;
  await query(`UPDATE notifications SET is_read = TRUE WHERE user_id = $1`, [founderId]);
  res.json({ ok: true });
});
foundersRouter.post("/founders/notifications/:id/read", async (req, res) => {
  const founderId = req.founderUser.id;
  await query(`UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2`, [
    req.params.id,
    founderId
  ]);
  res.json({ ok: true });
});
foundersRouter.post("/founders/admins/create", async (req, res) => {
  const founderId = req.founderUser.id;
  const { fullName, email } = req.body || {};
  const cleanName = typeof fullName === "string" ? fullName.trim() : "";
  const emailCheck = validateEmail(email);
  if (!cleanName || cleanName.length < 2 || !emailCheck.valid) {
    res.status(400).json({
      error: "Provide a valid Admin full name and Google email address."
    });
    return;
  }
  const adminRoleRes = await query(
    `SELECT id FROM roles WHERE slug = 'community_admin'`
  );
  const memberRoleRes = await query(
    `SELECT id FROM roles WHERE slug = 'creator'`
  );
  const adminRoleId = adminRoleRes.rows[0]?.id;
  if (!adminRoleId) {
    res.status(500).json({ error: "Admin role not found in database." });
    return;
  }
  const existing = await query(`SELECT id FROM users WHERE email = $1`, [
    emailCheck.normalized
  ]);
  let targetUid;
  if (existing.rows.length > 0) {
    targetUid = existing.rows[0].id;
    await query(
      `INSERT INTO user_roles (user_id, role_id, assigned_by)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, role_id) DO NOTHING`,
      [targetUid, adminRoleId, founderId]
    );
    await query(
      `UPDATE creator_profiles SET membership_status = 'WAIVED', updated_at = NOW() WHERE user_id = $1`,
      [targetUid]
    );
  } else {
    const placeholderHash = await bcrypt2.hash(
      `oauth-admin:${crypto5.randomBytes(24).toString("hex")}`,
      10
    );
    const ins = await query(
      `INSERT INTO users (email, password_hash, email_verified, is_demo)
       VALUES ($1, $2, TRUE, FALSE)
       RETURNING id`,
      [emailCheck.normalized, placeholderHash]
    );
    targetUid = ins.rows[0].id;
    await query(
      `INSERT INTO profiles (
         user_id, full_name, display_name, country, city, timezone,
         ndpa_consent, terms_accepted, onboarding_step, onboarding_completed
       ) VALUES ($1, $2, $3, 'Nigeria', 'Lagos', 'Africa/Lagos', TRUE, TRUE, 4, TRUE)`,
      [targetUid, cleanName, cleanName]
    );
    await query(
      `INSERT INTO creator_profiles (user_id, member_status, membership_status, current_rank)
       VALUES ($1, 'ACTIVE', 'WAIVED', 'Builder')`,
      [targetUid]
    );
    if (memberRoleRes.rows[0]?.id) {
      await query(`INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3)`, [
        targetUid,
        memberRoleRes.rows[0].id,
        founderId
      ]);
    }
    await query(`INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3)`, [
      targetUid,
      adminRoleId,
      founderId
    ]);
  }
  await recordFounderAction(
    founderId,
    "APPOINT_ADMIN",
    targetUid,
    "user_roles",
    `Appointed Admin account: ${cleanName} (${emailCheck.normalized})`
  );
  res.status(201).json({
    userId: targetUid,
    message: `Admin account appointed for ${cleanName} (${emailCheck.normalized}). They can sign in with Google using ${emailCheck.normalized} to access the Admin Workspace.`
  });
});
foundersRouter.put("/founders/account/credentials", async (req, res) => {
  const founderId = req.founderUser.id;
  const { currentPassword, newEmail, newPassword } = req.body || {};
  if (!currentPassword) {
    res.status(400).json({ error: "Enter your current Founder password to confirm changes." });
    return;
  }
  const uRes = await query(
    `SELECT email, password_hash FROM users WHERE id = $1`,
    [founderId]
  );
  if (uRes.rows.length === 0) {
    res.status(404).json({ error: "Founder account not found." });
    return;
  }
  const valid = await bcrypt2.compare(String(currentPassword), uRes.rows[0].password_hash);
  if (!valid) {
    res.status(401).json({ error: "Current password is incorrect." });
    return;
  }
  let updatedEmail = uRes.rows[0].email;
  if (newEmail && String(newEmail).trim()) {
    const chk = validateEmail(newEmail);
    if (!chk.valid) {
      res.status(400).json({ error: "Enter a valid new email address." });
      return;
    }
    updatedEmail = chk.normalized;
  }
  let updatedHash = uRes.rows[0].password_hash;
  if (newPassword && String(newPassword).length > 0) {
    if (String(newPassword).length < 10) {
      res.status(400).json({ error: "New Founder password must be at least 10 characters." });
      return;
    }
    updatedHash = await bcrypt2.hash(String(newPassword), 12);
  }
  await query(
    `UPDATE users SET email = $2, password_hash = $3, updated_at = NOW() WHERE id = $1`,
    [founderId, updatedEmail, updatedHash]
  );
  const freshToken = await issueFoundersSessionToken(res, founderId);
  await recordFounderAction(
    founderId,
    "UPDATE_OWN_CREDENTIALS",
    founderId,
    "users",
    `Updated Founder login credentials (${updatedEmail})`
  );
  res.json({
    token: freshToken,
    email: updatedEmail,
    message: "Founder login credentials updated."
  });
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
      await resyncYouTubeChannelStats();
    })();
    bootPromise.catch(() => {
      bootPromise = null;
    });
  }
  return bootPromise;
}
function createApiExpressApp() {
  const app2 = express();
  app2.set("trust proxy", 1);
  app2.use(express.json({ limit: "10mb" }));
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
  try {
    await ensureBackendReady();
  } catch (err) {
    console.error("[GEN V Boot Error]:", err?.message || err);
    if (!res.headersSent) {
      res.status(500).json({
        error: "We are having trouble loading the platform right now. Please try again in a moment."
      });
    }
    return;
  }
  if (req.url && !req.url.startsWith("/api")) {
    req.url = `/api${req.url.startsWith("/") ? "" : "/"}${req.url}`;
  }
  return app(req, res);
}
export {
  handler as default
};
