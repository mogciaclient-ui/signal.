-- Private company/workspace administration. No memberships, contracts or social data writes.
CREATE UNIQUE INDEX IF NOT EXISTS workspace_bindings_one_active_company
 ON signal_identity.workspace_bindings(issuer,organization_id) WHERE active;
CREATE TABLE signal_identity.workspace_changes (
 operation_id uuid PRIMARY KEY, actor text NOT NULL, organization_id text NOT NULL,
 request_hash text NOT NULL, payload jsonb NOT NULL, result jsonb NOT NULL,
 workspace_id uuid NOT NULL REFERENCES public.workspaces(id), reason text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE signal_identity.workspace_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE signal_identity.workspace_changes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON signal_identity.workspace_changes FROM PUBLIC,anon,authenticated,service_role,signal_v2_app,signal_identity_writer;
CREATE POLICY identity_migration_owner ON signal_identity.workspace_changes TO signal_v2_migrate USING(true) WITH CHECK(true);

-- Do not let an operation UUID be reused through another management endpoint.
CREATE FUNCTION signal_identity.guard_management_operation() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,signal_identity AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.operation_id::text,78111));
 IF (TG_TABLE_NAME<>'workspace_changes' AND EXISTS(SELECT 1 FROM signal_identity.workspace_changes WHERE operation_id=NEW.operation_id))
 OR (TG_TABLE_NAME<>'customer_changes' AND EXISTS(SELECT 1 FROM signal_identity.customer_changes WHERE operation_id=NEW.operation_id))
 OR (TG_TABLE_NAME<>'management_changes' AND EXISTS(SELECT 1 FROM signal_identity.management_changes WHERE operation_id=NEW.operation_id))
 THEN RAISE EXCEPTION 'operation namespace conflict' USING ERRCODE='23505'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION signal_identity.guard_management_operation() FROM PUBLIC,anon,authenticated,service_role,signal_v2_app,signal_identity_writer;
CREATE TRIGGER management_operation_namespace BEFORE INSERT ON signal_identity.workspace_changes FOR EACH ROW EXECUTE FUNCTION signal_identity.guard_management_operation();
CREATE TRIGGER management_operation_namespace BEFORE INSERT ON signal_identity.customer_changes FOR EACH ROW EXECUTE FUNCTION signal_identity.guard_management_operation();
CREATE TRIGGER management_operation_namespace BEFORE INSERT ON signal_identity.management_changes FOR EACH ROW EXECUTE FUNCTION signal_identity.guard_management_operation();

CREATE FUNCTION signal_identity.manage_workspace_link(actor text, payload jsonb, body_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,signal_identity AS $$
DECLARE
 organization text:=payload->>'organizationId'; action text:=payload->>'action';
 operation uuid; target uuid; current_workspace uuid; workspace_name text;
 cached signal_identity.workspace_changes; answer jsonb; items jsonb; cursor_value text;
 query_text text:=payload->>'search'; after_id uuid; count_bindings integer;
BEGIN
 PERFORM 1 FROM signal_identity.links l JOIN signal_operator.operators o ON o.auth_subject=l.auth_subject
 WHERE l.issuer='https://www.kagimo.app' AND l.subject=actor AND l.revoked_at IS NULL AND l.login_enabled AND o.active AND o.is_admin
 FOR SHARE OF l,o;
 IF NOT FOUND THEN RAISE EXCEPTION 'actor not authorized' USING ERRCODE='42501'; END IF;
 IF organization IS NULL OR organization!~'^[a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12}$'
 OR action IS NULL OR action NOT IN ('list','link','create') OR body_hash IS NULL OR body_hash!~'^[a-f0-9]{64}$'
 THEN RAISE EXCEPTION 'invalid request' USING ERRCODE='22023'; END IF;
 -- One company lock covers list, link and create. UUID uniqueness also protects different companies racing for one workspace.
 PERFORM pg_advisory_xact_lock(hashtextextended(organization,61983));
 SELECT count(*),min(workspace_id::text)::uuid INTO count_bindings,current_workspace
 FROM signal_identity.workspace_bindings WHERE issuer='https://www.kagimo.app' AND organization_id=organization AND active;
 IF count_bindings>1 THEN RAISE EXCEPTION 'ambiguous company binding' USING ERRCODE='23505'; END IF;
 IF action='list' THEN
  IF query_text IS NULL OR length(query_text)>200 THEN RAISE EXCEPTION 'invalid search' USING ERRCODE='22023'; END IF;
  IF payload ? 'after' THEN after_id:=(payload->>'after')::uuid; END IF;
  WITH candidates AS (
   SELECT w.id,w.name FROM public.workspaces w
   WHERE (after_id IS NULL OR w.id>after_id) AND strpos(lower(w.name),lower(query_text))>0
    AND length(w.name) BETWEEN 1 AND 200 AND btrim(w.name)<>''
    AND NOT EXISTS(SELECT 1 FROM signal_identity.workspace_bindings b WHERE b.workspace_id=w.id
     AND NOT (b.issuer='https://www.kagimo.app' AND b.organization_id=organization AND b.active))
   ORDER BY w.id LIMIT 51
  ), page AS (SELECT * FROM candidates ORDER BY id LIMIT 50)
  SELECT COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY id) FROM page),'[]'::jsonb),
   CASE WHEN (SELECT count(*) FROM candidates)>50 THEN (SELECT id::text FROM page ORDER BY id DESC LIMIT 1) END
  INTO items,cursor_value;
  RETURN jsonb_build_object('organizationId',organization,'current',
   (SELECT jsonb_build_object('id',w.id,'name',w.name) FROM public.workspaces w WHERE w.id=current_workspace),
   'items',items,'nextCursor',cursor_value);
 END IF;
 operation:=(payload->>'operationId')::uuid;
 IF operation IS NULL OR COALESCE(length(btrim(payload->>'reason')),0) NOT BETWEEN 1 AND 500
 OR length(payload->>'reason')>500 THEN RAISE EXCEPTION 'invalid operation' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(operation::text,78111));
 SELECT * INTO cached FROM signal_identity.workspace_changes WHERE operation_id=operation;
 IF FOUND THEN
  IF cached.actor<>actor OR cached.organization_id<>organization OR cached.payload<>payload OR cached.request_hash<>body_hash
  THEN RAISE EXCEPTION 'operation conflict' USING ERRCODE='23505'; END IF;
  RETURN cached.result;
 END IF;
 IF EXISTS(SELECT 1 FROM signal_identity.customer_changes WHERE operation_id=operation)
 OR EXISTS(SELECT 1 FROM signal_identity.management_changes WHERE operation_id=operation)
 THEN RAISE EXCEPTION 'operation namespace conflict' USING ERRCODE='23505'; END IF;
 -- An inactive historical binding must be reviewed separately, never silently overwritten/reactivated.
 IF current_workspace IS NOT NULL OR EXISTS(SELECT 1 FROM signal_identity.workspace_bindings WHERE issuer='https://www.kagimo.app' AND organization_id=organization)
 THEN RAISE EXCEPTION 'company already bound' USING ERRCODE='23505'; END IF;
 IF action='create' THEN
  workspace_name:=payload->>'name';
  IF workspace_name IS NULL OR length(workspace_name) NOT BETWEEN 1 AND 200 OR workspace_name<>btrim(workspace_name)
  THEN RAISE EXCEPTION 'invalid name' USING ERRCODE='22023'; END IF;
  target:=gen_random_uuid();
  INSERT INTO public.workspaces(id,name,approval_required,strategies) VALUES(target,workspace_name,true,'[]'::jsonb);
 ELSE
  target:=(payload->>'workspaceId')::uuid;
  SELECT w.name INTO workspace_name FROM public.workspaces w WHERE w.id=target FOR UPDATE;
  IF NOT FOUND OR length(workspace_name) NOT BETWEEN 1 AND 200 OR btrim(workspace_name)=''
  THEN RAISE EXCEPTION 'workspace unavailable' USING ERRCODE='23505'; END IF;
  IF EXISTS(SELECT 1 FROM signal_identity.workspace_bindings WHERE workspace_id=target)
  THEN RAISE EXCEPTION 'workspace already bound' USING ERRCODE='23505'; END IF;
 END IF;
 INSERT INTO signal_identity.workspace_bindings(issuer,organization_id,workspace_id) VALUES('https://www.kagimo.app',organization,target);
 answer:=jsonb_build_object('organizationId',organization,'operationId',operation,'workspace',jsonb_build_object('id',target,'name',workspace_name));
 INSERT INTO signal_identity.workspace_changes(operation_id,actor,organization_id,request_hash,payload,result,workspace_id,reason)
 VALUES(operation,actor,organization,body_hash,payload,answer,target,payload->>'reason');
 RETURN answer;
END $$;
REVOKE ALL ON FUNCTION signal_identity.manage_workspace_link(text,jsonb,text) FROM PUBLIC,anon,authenticated,service_role,signal_v2_app;
GRANT EXECUTE ON FUNCTION signal_identity.manage_workspace_link(text,jsonb,text) TO signal_identity_writer;
