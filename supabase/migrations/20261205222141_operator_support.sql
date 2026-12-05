CREATE SCHEMA IF NOT EXISTS signal_operator AUTHORIZATION signal_v2_migrate;
REVOKE ALL ON SCHEMA signal_operator FROM PUBLIC;
-- Server-side operators: no client/Data API grants and no superadmin bypass.
CREATE TABLE IF NOT EXISTS signal_operator.operators (
 auth_subject text PRIMARY KEY,
 active boolean NOT NULL DEFAULT true,
 can_manage_notices boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS signal_operator.operator_assignments (
 workspace_id uuid NOT NULL REFERENCES public.workspaces(id),
 auth_subject text NOT NULL REFERENCES signal_operator.operators(auth_subject),
 active boolean NOT NULL DEFAULT true,
 updated_by text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,auth_subject)
);
CREATE INDEX IF NOT EXISTS operator_assignments_subject ON signal_operator.operator_assignments(auth_subject,workspace_id);
CREATE TABLE IF NOT EXISTS signal_operator.operator_notices (
 scope text PRIMARY KEY CHECK (scope='global' OR scope ~ '^[0-9a-f-]{36}$'),
 message text NOT NULL CHECK (length(message)<=500),
 active boolean NOT NULL DEFAULT false,
 revision integer NOT NULL CHECK (revision>0),
 updated_by text NOT NULL REFERENCES signal_operator.operators(auth_subject),
 updated_at timestamptz NOT NULL DEFAULT now(),
 history jsonb NOT NULL DEFAULT '[]'::jsonb
);
CREATE TABLE IF NOT EXISTS signal_operator.operator_access_events (
 id uuid PRIMARY KEY,
 workspace_id uuid NOT NULL REFERENCES public.workspaces(id),
 auth_subject text NOT NULL,
 actor text NOT NULL,
 action text NOT NULL CHECK(action IN ('assign','revoke')),
 at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE signal_operator.operator_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE signal_operator.operator_assignments FORCE ROW LEVEL SECURITY;
ALTER TABLE signal_operator.operators ENABLE ROW LEVEL SECURITY;
ALTER TABLE signal_operator.operators FORCE ROW LEVEL SECURITY;
ALTER TABLE signal_operator.operator_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE signal_operator.operator_notices FORCE ROW LEVEL SECURITY;
ALTER TABLE signal_operator.operator_access_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE signal_operator.operator_access_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON signal_operator.operators,signal_operator.operator_assignments,signal_operator.operator_notices,signal_operator.operator_access_events FROM PUBLIC;
DO $$ DECLARE r text; BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=r) THEN
   EXECUTE format('REVOKE ALL ON SCHEMA signal_operator FROM %I',r);
   EXECUTE format('REVOKE ALL ON signal_operator.operators,signal_operator.operator_assignments,signal_operator.operator_notices,signal_operator.operator_access_events FROM %I',r);
  END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='signal_v2_app') THEN
  GRANT USAGE ON SCHEMA signal_operator TO signal_v2_app;
  GRANT SELECT ON signal_operator.operators TO signal_v2_app;
  GRANT SELECT,INSERT,UPDATE ON signal_operator.operator_notices TO signal_v2_app;
  GRANT SELECT,INSERT ON signal_operator.operator_access_events TO signal_v2_app;
  GRANT SELECT,INSERT,UPDATE ON signal_operator.operator_assignments TO signal_v2_app;
  DROP POLICY IF EXISTS assignment_read ON signal_operator.operator_assignments;
  CREATE POLICY assignment_read ON signal_operator.operator_assignments FOR SELECT TO signal_v2_app USING(auth_subject=current_setting('signal.auth_subject',true) OR workspace_id::text=current_setting('signal.workspace_id',true));
  DROP POLICY IF EXISTS assignment_owner_insert ON signal_operator.operator_assignments;
  CREATE POLICY assignment_owner_insert ON signal_operator.operator_assignments FOR INSERT TO signal_v2_app WITH CHECK(workspace_id::text=current_setting('signal.workspace_id',true) AND updated_by=current_setting('signal.auth_subject',true) AND EXISTS(SELECT 1 FROM public.memberships m WHERE m.workspace_id=operator_assignments.workspace_id AND m.auth_subject=current_setting('signal.auth_subject',true) AND m.role='owner'));
  DROP POLICY IF EXISTS assignment_owner_update ON signal_operator.operator_assignments;
  CREATE POLICY assignment_owner_update ON signal_operator.operator_assignments FOR UPDATE TO signal_v2_app USING(workspace_id::text=current_setting('signal.workspace_id',true) AND EXISTS(SELECT 1 FROM public.memberships m WHERE m.workspace_id=operator_assignments.workspace_id AND m.auth_subject=current_setting('signal.auth_subject',true) AND m.role='owner')) WITH CHECK(workspace_id::text=current_setting('signal.workspace_id',true) AND updated_by=current_setting('signal.auth_subject',true) AND EXISTS(SELECT 1 FROM public.memberships m WHERE m.workspace_id=operator_assignments.workspace_id AND m.auth_subject=current_setting('signal.auth_subject',true) AND m.role='owner'));
  DROP POLICY IF EXISTS operator_registry_read ON signal_operator.operators;
  CREATE POLICY operator_registry_read ON signal_operator.operators FOR SELECT TO signal_v2_app USING(true);
  DROP POLICY IF EXISTS notice_server_read ON signal_operator.operator_notices;
  CREATE POLICY notice_server_read ON signal_operator.operator_notices FOR SELECT TO signal_v2_app USING(true);
  DROP POLICY IF EXISTS notice_operator_insert ON signal_operator.operator_notices;
  CREATE POLICY notice_operator_insert ON signal_operator.operator_notices FOR INSERT TO signal_v2_app WITH CHECK(updated_by=current_setting('signal.auth_subject',true) AND EXISTS(SELECT 1 FROM signal_operator.operators o WHERE o.auth_subject=current_setting('signal.auth_subject',true) AND o.active AND o.can_manage_notices));
  DROP POLICY IF EXISTS notice_operator_update ON signal_operator.operator_notices;
  CREATE POLICY notice_operator_update ON signal_operator.operator_notices FOR UPDATE TO signal_v2_app USING(EXISTS(SELECT 1 FROM signal_operator.operators o WHERE o.auth_subject=current_setting('signal.auth_subject',true) AND o.active AND o.can_manage_notices)) WITH CHECK(updated_by=current_setting('signal.auth_subject',true) AND EXISTS(SELECT 1 FROM signal_operator.operators o WHERE o.auth_subject=current_setting('signal.auth_subject',true) AND o.active AND o.can_manage_notices));
  DROP POLICY IF EXISTS operator_event_workspace ON signal_operator.operator_access_events;
  CREATE POLICY operator_event_workspace ON signal_operator.operator_access_events TO signal_v2_app USING(workspace_id::text=current_setting('signal.workspace_id',true)) WITH CHECK(workspace_id::text=current_setting('signal.workspace_id',true));
 END IF;
END $$;
