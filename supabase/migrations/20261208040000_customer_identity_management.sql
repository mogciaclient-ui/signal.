-- Customer-only identity provisioning. No operator grants and no email-based linking.
CREATE TABLE IF NOT EXISTS signal_identity.customer_principals (
 issuer text NOT NULL, subject text NOT NULL, organization_id text NOT NULL,
 workspace_id uuid NOT NULL REFERENCES public.workspaces(id), auth_subject text NOT NULL UNIQUE,
 display_name text NOT NULL, last_operation uuid NOT NULL,
 PRIMARY KEY(issuer,subject), FOREIGN KEY(issuer,subject) REFERENCES signal_identity.links(issuer,subject)
);
CREATE TABLE IF NOT EXISTS signal_identity.customer_changes (
 operation_id uuid PRIMARY KEY, actor text NOT NULL, organization_id text NOT NULL,
 request_hash text NOT NULL, payload jsonb NOT NULL, result jsonb NOT NULL,
 before_value jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['customer_principals','customer_changes'] LOOP
  EXECUTE format('ALTER TABLE signal_identity.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE signal_identity.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON signal_identity.%I FROM PUBLIC,anon,authenticated,service_role,signal_v2_app,signal_identity_writer',t);
  EXECUTE format('DROP POLICY IF EXISTS identity_migration_owner ON signal_identity.%I',t);
  EXECUTE format('CREATE POLICY identity_migration_owner ON signal_identity.%I TO signal_v2_migrate USING(true) WITH CHECK(true)',t);
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION signal_identity.manage_customer_login(actor text, organization text, operation uuid, payload jsonb, body_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,signal_identity AS $$
DECLARE target text:=payload->>'subject'; uid text; allowed boolean; ws uuid; binding record; bindings integer:=0;
 previous signal_identity.customer_principals; old_link signal_identity.links; cached signal_identity.customer_changes; answer jsonb; BEGIN
 -- Recheck current authority inside the write transaction, not just the signed claim.
 PERFORM 1 FROM signal_identity.links l JOIN signal_operator.operators o ON o.auth_subject=l.auth_subject
 WHERE l.issuer='https://www.kagimo.app' AND l.subject=actor AND l.revoked_at IS NULL AND l.login_enabled AND o.active AND o.is_admin FOR SHARE OF l,o;
 IF NOT FOUND THEN RAISE EXCEPTION 'actor not authorized' USING ERRCODE='42501'; END IF;
 FOR binding IN SELECT workspace_id FROM signal_identity.workspace_bindings WHERE issuer='https://www.kagimo.app' AND organization_id=organization AND active FOR SHARE LOOP
  bindings:=bindings+1;ws:=binding.workspace_id;
 END LOOP;
 IF bindings<>1 THEN RAISE EXCEPTION 'organization binding missing or ambiguous' USING ERRCODE='42501'; END IF;
 IF target IS NULL OR target!~'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
 OR jsonb_typeof(payload->'enabled') IS DISTINCT FROM 'boolean' OR COALESCE(payload->>'role','') NOT IN ('viewer','editor','approver','owner')
 OR COALESCE(length(btrim(payload->>'name')),0) NOT BETWEEN 1 AND 100 OR COALESCE(length(payload->>'email'),0) NOT BETWEEN 3 AND 254
 OR (payload->>'email')!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' OR body_hash IS NULL OR body_hash!~'^[a-f0-9]{64}$'
 THEN RAISE EXCEPTION 'invalid customer payload' USING ERRCODE='22023'; END IF;
 allowed:=(payload->>'enabled')::boolean;uid:='kagimo_customer_'||target;
 -- Lock both replay key and target; concurrent retries cannot double-issue.
 PERFORM pg_advisory_xact_lock(hashtextextended(operation::text,78111));
 PERFORM pg_advisory_xact_lock(hashtextextended(target,43829));
 SELECT * INTO cached FROM signal_identity.customer_changes WHERE operation_id=operation;
 IF FOUND THEN
  IF cached.actor<>actor OR cached.organization_id<>organization OR cached.payload<>payload OR cached.request_hash<>body_hash THEN RAISE EXCEPTION 'operation conflict' USING ERRCODE='23505'; END IF;
  IF NOT EXISTS(SELECT 1 FROM signal_identity.customer_principals WHERE issuer='https://www.kagimo.app' AND subject=target AND last_operation=operation) THEN RAISE EXCEPTION 'operation superseded' USING ERRCODE='23505'; END IF;
  RETURN cached.result;
 END IF;
 SELECT * INTO previous FROM signal_identity.customer_principals WHERE issuer='https://www.kagimo.app' AND subject=target FOR UPDATE;
 SELECT * INTO old_link FROM signal_identity.links WHERE issuer='https://www.kagimo.app' AND subject=target FOR UPDATE;
 IF previous.subject IS NOT NULL THEN
  IF previous.organization_id<>organization OR previous.workspace_id<>ws OR previous.auth_subject<>uid OR old_link.auth_subject IS DISTINCT FROM uid
  THEN RAISE EXCEPTION 'immutable customer binding' USING ERRCODE='23505'; END IF;
 ELSE
  IF NOT allowed THEN RAISE EXCEPTION 'customer binding not found' USING ERRCODE='22023'; END IF;
  IF old_link.subject IS NOT NULL OR EXISTS(SELECT 1 FROM signal_identity.links WHERE auth_subject=uid)
  OR EXISTS(SELECT 1 FROM public.memberships WHERE auth_subject=uid)
  THEN RAISE EXCEPTION 'existing identity cannot be reused' USING ERRCODE='23505'; END IF;
 END IF;
 IF (payload ? 'signalSubject') AND (payload->>'signalSubject' IS DISTINCT FROM uid OR previous.subject IS NULL)
 THEN RAISE EXCEPTION 'invalid customer principal' USING ERRCODE='23505'; END IF;
 -- Never convert or share a staff/operator principal, even when currently inactive.
 IF EXISTS(SELECT 1 FROM signal_operator.operators WHERE auth_subject=uid)
 OR EXISTS(SELECT 1 FROM public.memberships WHERE auth_subject=uid AND workspace_id<>ws)
 THEN RAISE EXCEPTION 'customer principal has other privileges' USING ERRCODE='42501'; END IF;
 INSERT INTO signal_identity.links(issuer,subject,auth_subject,email,login_enabled,revoked_at)
 VALUES('https://www.kagimo.app',target,uid,lower(payload->>'email'),allowed,CASE WHEN allowed THEN NULL ELSE now() END)
 ON CONFLICT(issuer,subject) DO UPDATE SET email=EXCLUDED.email,login_enabled=EXCLUDED.login_enabled,revoked_at=EXCLUDED.revoked_at;
 IF allowed THEN
  INSERT INTO public.memberships(workspace_id,auth_subject,role) VALUES(ws,uid,payload->>'role')
  ON CONFLICT(workspace_id,auth_subject) DO UPDATE SET role=EXCLUDED.role;
 ELSE DELETE FROM public.memberships WHERE workspace_id=ws AND auth_subject=uid;
 END IF;
 UPDATE signal_identity.sessions SET revoked_at=now() WHERE issuer='https://www.kagimo.app' AND subject=target AND revoked_at IS NULL;
 INSERT INTO signal_identity.customer_principals(issuer,subject,organization_id,workspace_id,auth_subject,display_name,last_operation)
 VALUES('https://www.kagimo.app',target,organization,ws,uid,payload->>'name',operation)
 ON CONFLICT(issuer,subject) DO UPDATE SET display_name=EXCLUDED.display_name,last_operation=EXCLUDED.last_operation;
 answer:=jsonb_build_object('subject',target,'signalSubject',uid,'organizationId',organization,'enabled',allowed,'role',payload->>'role');
 INSERT INTO signal_identity.customer_changes(operation_id,actor,organization_id,request_hash,payload,result,before_value)
 VALUES(operation,actor,organization,body_hash,payload,answer,jsonb_build_object('link',to_jsonb(old_link),'binding',to_jsonb(previous)));
 RETURN answer;
END $$;
REVOKE ALL ON FUNCTION signal_identity.manage_customer_login(text,text,uuid,jsonb,text) FROM PUBLIC,anon,authenticated,service_role,signal_v2_app;
GRANT USAGE ON SCHEMA signal_identity TO signal_identity_writer;
GRANT EXECUTE ON FUNCTION signal_identity.manage_customer_login(text,text,uuid,jsonb,text) TO signal_identity_writer;
