-- Supabase may grant public-schema tables to its API roles by default.
-- Signal uses server-side PostgreSQL connections and its own membership checks;
-- its tables must never be reachable through the Supabase Data API roles.
DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'workspaces','memberships','social_accounts','posts','post_events',
    'metric_snapshots','sync_runs','oauth_states','oauth_pending','media_uploads'
  ] LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC',t);
    FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=r) THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I',t,r);
      END IF;
    END LOOP;
  END LOOP;
END $$;
