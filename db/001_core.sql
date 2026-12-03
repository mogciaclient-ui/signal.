CREATE TABLE IF NOT EXISTS workspaces (id uuid PRIMARY KEY, name text NOT NULL, approval_required boolean NOT NULL DEFAULT true);
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS strategies jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE TABLE IF NOT EXISTS memberships (workspace_id uuid NOT NULL REFERENCES workspaces(id), auth_subject text NOT NULL, role text NOT NULL CHECK(role IN ('owner','editor','approver','viewer')), PRIMARY KEY(workspace_id,auth_subject));
CREATE TABLE IF NOT EXISTS social_accounts (id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id), external_id text NOT NULL, payload jsonb NOT NULL, UNIQUE(workspace_id,external_id), UNIQUE(workspace_id,id));
CREATE TABLE IF NOT EXISTS posts (id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id), social_account_id uuid NOT NULL, status text NOT NULL CHECK(status IN ('draft','pending_approval','rejected','scheduled','publishing','published','failed')), scheduled_at timestamptz, external_id text, payload jsonb NOT NULL, FOREIGN KEY(workspace_id,social_account_id) REFERENCES social_accounts(workspace_id,id), UNIQUE(workspace_id,id));
CREATE INDEX IF NOT EXISTS posts_due ON posts(scheduled_at) WHERE status IN ('scheduled','publishing');
CREATE UNIQUE INDEX IF NOT EXISTS posts_external ON posts(social_account_id,external_id) WHERE external_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS post_events (id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id), post_id uuid NOT NULL, payload jsonb NOT NULL, FOREIGN KEY(workspace_id,post_id) REFERENCES posts(workspace_id,id));
CREATE TABLE IF NOT EXISTS metric_snapshots (id text PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id), social_account_id uuid NOT NULL, post_id uuid, metric_key text NOT NULL, period text NOT NULL CHECK(period IN ('day','lifetime')), measured_on date NOT NULL, value double precision NOT NULL, captured_at timestamptz NOT NULL, payload jsonb NOT NULL, FOREIGN KEY(workspace_id,social_account_id) REFERENCES social_accounts(workspace_id,id), FOREIGN KEY(workspace_id,post_id) REFERENCES posts(workspace_id,id));
CREATE INDEX IF NOT EXISTS metrics_range ON metric_snapshots(workspace_id,social_account_id,measured_on);
CREATE TABLE IF NOT EXISTS sync_runs (id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id), payload jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_states (digest text PRIMARY KEY, auth_subject text NOT NULL, workspace_id uuid NOT NULL REFERENCES workspaces(id), expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS media_uploads (id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id), storage_path text NOT NULL UNIQUE, payload jsonb NOT NULL);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['social_accounts','posts','post_events','metric_snapshots','sync_runs','media_uploads'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename=t AND policyname='workspace_isolation') THEN
   EXECUTE format('CREATE POLICY workspace_isolation ON %I USING (workspace_id::text = current_setting(''signal.workspace_id'',true)) WITH CHECK (workspace_id::text = current_setting(''signal.workspace_id'',true))',t);
  END IF;
 END LOOP;
END $$;
CREATE TABLE IF NOT EXISTS oauth_pending (workspace_id uuid PRIMARY KEY REFERENCES workspaces(id), auth_subject text NOT NULL, token_encrypted text NOT NULL, expires_at timestamptz NOT NULL);
