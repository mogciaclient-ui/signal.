-- Explicit identity/company bindings shared with the prepared kagimo integration.
-- This migration does not enable OIDC, contracts or login changes.
-- Existing schema owners can rerun without database-level CREATE permission.
DO $$ BEGIN
 IF to_regnamespace('signal_identity') IS NULL THEN
  EXECUTE 'CREATE SCHEMA signal_identity';
 END IF;
END $$;
REVOKE ALL ON SCHEMA signal_identity FROM PUBLIC;
CREATE TABLE IF NOT EXISTS signal_identity.links (
 issuer text NOT NULL, subject text NOT NULL, auth_subject text NOT NULL,
 email text NOT NULL CHECK(email=lower(email)), created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz,
 PRIMARY KEY(issuer,subject), UNIQUE(issuer,auth_subject), UNIQUE(issuer,email)
);
CREATE TABLE IF NOT EXISTS signal_identity.workspace_bindings (
 issuer text NOT NULL, organization_id text NOT NULL, workspace_id uuid NOT NULL REFERENCES public.workspaces(id),
 active boolean NOT NULL DEFAULT true, PRIMARY KEY(issuer,organization_id,workspace_id), UNIQUE(issuer,workspace_id)
);

DO $$ DECLARE t text; r text; BEGIN
 FOREACH t IN ARRAY ARRAY['links','workspace_bindings'] LOOP
  EXECUTE format('ALTER TABLE signal_identity.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE signal_identity.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON signal_identity.%I FROM PUBLIC',t);
  FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
   IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=r) THEN
    EXECUTE format('REVOKE ALL ON SCHEMA signal_identity FROM %I',r);
    EXECUTE format('REVOKE ALL ON signal_identity.%I FROM %I',t,r);
   END IF;
  END LOOP;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='signal_v2_app') THEN
   EXECUTE format('DROP POLICY IF EXISTS server_identity ON signal_identity.%I',t);
   EXECUTE format('CREATE POLICY server_identity ON signal_identity.%I FOR SELECT TO signal_v2_app USING(true)',t);
   EXECUTE format('GRANT SELECT ON signal_identity.%I TO signal_v2_app',t);
  END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='signal_v2_app') THEN
  GRANT USAGE ON SCHEMA signal_identity TO signal_v2_app;
 END IF;
END $$;
