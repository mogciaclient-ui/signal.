-- Existing explicit identity/workspace bindings are preserved
CREATE TABLE IF NOT EXISTS signal_identity.login_flows (
 state_hash text PRIMARY KEY, browser_hash text UNIQUE NOT NULL, verifier_encrypted text NOT NULL, nonce text NOT NULL,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes'
);
CREATE TABLE IF NOT EXISTS signal_identity.sessions (
 token_hash text PRIMARY KEY, issuer text NOT NULL, subject text NOT NULL, auth_subject text NOT NULL, email text NOT NULL,
 workspaces jsonb NOT NULL, access_encrypted text NOT NULL, refresh_encrypted text NOT NULL,
 auth_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), last_seen_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL, access_expires_at timestamptz NOT NULL, check_after timestamptz NOT NULL, revoked_at timestamptz,
 FOREIGN KEY(issuer,subject) REFERENCES signal_identity.links(issuer,subject)
);
CREATE INDEX IF NOT EXISTS kagimo_sessions_subject ON signal_identity.sessions(issuer,subject);
CREATE INDEX IF NOT EXISTS kagimo_sessions_expires ON signal_identity.sessions(expires_at);
DO $$ DECLARE t text; r text; BEGIN
 FOREACH t IN ARRAY ARRAY['login_flows','sessions'] LOOP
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
   EXECUTE format('CREATE POLICY server_identity ON signal_identity.%I TO signal_v2_app USING(true) WITH CHECK(true)',t);
  END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='signal_v2_app') THEN
  GRANT USAGE ON SCHEMA signal_identity TO signal_v2_app;
  GRANT SELECT,INSERT,DELETE ON signal_identity.login_flows TO signal_v2_app;
  GRANT SELECT,INSERT,UPDATE ON signal_identity.sessions TO signal_v2_app;
 END IF;
END $$;
