-- ============================================================================
-- GEN V — PostgreSQL Row Level Security (RLS) Policies (MVP.pdf §17)
-- Uses session context: current_setting('app.current_user_id', true)
--                       current_setting('app.current_user_role', true)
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

-- Helper functions for clean RLS policy predicates
CREATE OR REPLACE FUNCTION app_uid() RETURNS UUID AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::UUID;
$$ LANGUAGE SQL STABLE;

CREATE OR REPLACE FUNCTION app_role() RETURNS TEXT AS $$
  SELECT COALESCE(NULLIF(current_setting('app.current_user_role', true), ''), 'anonymous');
$$ LANGUAGE SQL STABLE;

CREATE OR REPLACE FUNCTION app_is_admin() RETURNS BOOLEAN AS $$
  SELECT app_role() IN ('admin_moderator', 'community_admin', 'founder');
$$ LANGUAGE SQL STABLE;

-- Enable RLS on sensitive tables per §17
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE reciprocity_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE verification_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- 1. Profiles: anyone authenticated can read public columns (phone decrypted only server-side for owner/pod_leader/admin),
--    only owner or admin can update their own profile.
DROP POLICY IF EXISTS profiles_select_policy ON profiles;
CREATE POLICY profiles_select_policy ON profiles
  FOR SELECT USING (true);

DROP POLICY IF EXISTS profiles_modify_policy ON profiles;
CREATE POLICY profiles_modify_policy ON profiles
  FOR UPDATE USING (user_id = app_uid() OR app_is_admin())
  WITH CHECK (user_id = app_uid() OR app_is_admin());

DROP POLICY IF EXISTS profiles_insert_policy ON profiles;
CREATE POLICY profiles_insert_policy ON profiles
  FOR INSERT WITH CHECK (user_id = app_uid() OR app_is_admin());

-- 2. Reciprocity Ledger: creators can read their own ledger; ONLY system/admin can insert/modify ledger rows (§17)
DROP POLICY IF EXISTS ledger_select_policy ON reciprocity_ledger;
CREATE POLICY ledger_select_policy ON reciprocity_ledger
  FOR SELECT USING (user_id = app_uid() OR app_is_admin());

DROP POLICY IF EXISTS ledger_write_policy ON reciprocity_ledger;
CREATE POLICY ledger_write_policy ON reciprocity_ledger
  FOR ALL USING (app_is_admin())
  WITH CHECK (app_is_admin());

-- 3. Assignments: creators can view assignments where they are subscriber or target, or pod_leader of their pod, or admin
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

-- 4. Verification Records: creators can submit for their own assignment; only Pod Leader (for pod) or Admin can approve/update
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

-- 5. Reports: reporter can see own submitted status; tagged Pod Leader can see tagged reports; target NEVER sees reporter identity; admins/founders see all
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

-- 6. Admin Actions: Admins/Founders can INSERT audit rows; ONLY Founders can SELECT/UPDATE/DELETE Admin Actions logs
DROP POLICY IF EXISTS admin_actions_policy ON admin_actions;
DROP POLICY IF EXISTS admin_actions_insert_policy ON admin_actions;
DROP POLICY IF EXISTS admin_actions_founder_read_policy ON admin_actions;
CREATE POLICY admin_actions_insert_policy ON admin_actions
  FOR INSERT WITH CHECK (app_is_admin());
CREATE POLICY admin_actions_founder_read_policy ON admin_actions
  FOR SELECT USING (app_role() = 'founder');

-- 7. Notifications: strictly scoped to recipient or admin
DROP POLICY IF EXISTS notifications_policy ON notifications;
CREATE POLICY notifications_policy ON notifications
  FOR ALL USING (user_id = app_uid() OR app_is_admin())
  WITH CHECK (user_id = app_uid() OR app_is_admin());
