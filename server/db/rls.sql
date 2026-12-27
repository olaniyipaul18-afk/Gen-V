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

-- 12. Monthly Randomized Daily Assignment System
ALTER TABLE monthly_assignment_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE schedule_day_targets ENABLE ROW LEVEL SECURITY;

-- Creators read their own schedule + day targets (dashboard display only).
DROP POLICY IF EXISTS monthly_schedule_select_policy ON monthly_assignment_schedules;
CREATE POLICY monthly_schedule_select_policy ON monthly_assignment_schedules
  FOR SELECT USING (user_id = app_uid());

DROP POLICY IF EXISTS schedule_day_targets_select_policy ON schedule_day_targets;
CREATE POLICY schedule_day_targets_select_policy ON schedule_day_targets
  FOR SELECT USING (
    schedule_id IN (
      SELECT id FROM monthly_assignment_schedules WHERE user_id = app_uid()
    )
  );

-- Founders / admins read all schedules (Founders Portal monitoring).
DROP POLICY IF EXISTS monthly_schedule_founder_select_policy ON monthly_assignment_schedules;
CREATE POLICY monthly_schedule_founder_select_policy ON monthly_assignment_schedules
  FOR SELECT USING (app_is_founder() OR app_is_admin());

DROP POLICY IF EXISTS schedule_day_targets_founder_select_policy ON schedule_day_targets;
CREATE POLICY schedule_day_targets_founder_select_policy ON schedule_day_targets
  FOR SELECT USING (app_is_founder() OR app_is_admin());
