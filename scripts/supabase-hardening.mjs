import pg from 'pg';
const c=new pg.Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:30000});
try {
await c.connect(); await c.query('BEGIN');
await c.query(`GRANT SELECT,INSERT,UPDATE ON public.workspaces,public.memberships,public.social_accounts,public.posts,public.post_events,public.metric_snapshots,public.sync_runs,public.media_uploads TO signal_v2_app;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.oauth_states,public.oauth_pending TO signal_v2_app;
DO $secure$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['workspaces','memberships','oauth_states','oauth_pending'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY signal_server_access ON public.%I TO signal_v2_app,signal_v2_migrate USING (true) WITH CHECK (true)',t);
 END LOOP;
END $secure$;`);
await c.query('COMMIT');console.log(JSON.stringify({runtimeGrants:true,serverOnlyRls:true}));
}catch(e){await c.query('ROLLBACK').catch(()=>{});console.error(JSON.stringify({failed:true,code:e.code||e.name}));process.exitCode=1;}finally{await c.end();}
