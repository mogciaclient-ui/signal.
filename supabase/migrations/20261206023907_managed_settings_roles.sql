-- The application runtime can read but cannot change platform administrator status.
ALTER TABLE signal_operator.operators ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;
ALTER TABLE signal_operator.operators ADD COLUMN IF NOT EXISTS display_name text NOT NULL DEFAULT '運用代行';
-- Provision environment-specific administrator identities separately through the administrator connection.
DROP POLICY IF EXISTS assignment_owner_insert ON signal_operator.operator_assignments;
DROP POLICY IF EXISTS assignment_owner_update ON signal_operator.operator_assignments;
DROP POLICY IF EXISTS assignment_admin_insert ON signal_operator.operator_assignments;
DROP POLICY IF EXISTS assignment_admin_update ON signal_operator.operator_assignments;
CREATE POLICY assignment_admin_insert ON signal_operator.operator_assignments FOR INSERT TO signal_v2_app
 WITH CHECK(workspace_id::text=current_setting('signal.workspace_id',true) AND updated_by=current_setting('signal.auth_subject',true)
 AND EXISTS(SELECT 1 FROM signal_operator.operators o WHERE o.auth_subject=current_setting('signal.auth_subject',true) AND o.active AND o.is_admin));
CREATE POLICY assignment_admin_update ON signal_operator.operator_assignments FOR UPDATE TO signal_v2_app
 USING(workspace_id::text=current_setting('signal.workspace_id',true) AND EXISTS(SELECT 1 FROM signal_operator.operators o WHERE o.auth_subject=current_setting('signal.auth_subject',true) AND o.active AND o.is_admin))
 WITH CHECK(workspace_id::text=current_setting('signal.workspace_id',true) AND updated_by=current_setting('signal.auth_subject',true)
 AND EXISTS(SELECT 1 FROM signal_operator.operators o WHERE o.auth_subject=current_setting('signal.auth_subject',true) AND o.active AND o.is_admin));
