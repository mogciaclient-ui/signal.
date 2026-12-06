-- Private, narrowly callable identity administration; ordinary runtime keeps read-only bindings
ALTER TABLE signal_identity.links ADD COLUMN IF NOT EXISTS login_enabled boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS signal_identity.management_changes (
 operation_id uuid PRIMARY KEY, actor text NOT NULL, organization_id text NOT NULL, payload jsonb NOT NULL,
 result jsonb NOT NULL, before_value jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE signal_identity.management_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE signal_identity.management_changes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON signal_identity.management_changes FROM PUBLIC,anon,authenticated,service_role,signal_v2_app;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['links','workspace_bindings','management_changes'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS identity_migration_owner ON signal_identity.%I',t);
  EXECUTE format('CREATE POLICY identity_migration_owner ON signal_identity.%I TO signal_v2_migrate USING(true) WITH CHECK(true)',t);
 END LOOP;
END $$;
DROP POLICY IF EXISTS identity_migration_owner ON signal_operator.operators;
CREATE POLICY identity_migration_owner ON signal_operator.operators TO signal_v2_migrate USING(true) WITH CHECK(true);
DROP POLICY IF EXISTS identity_migration_owner ON signal_identity.sessions;
CREATE POLICY identity_migration_owner ON signal_identity.sessions TO signal_v2_migrate USING(true) WITH CHECK(true);
CREATE OR REPLACE FUNCTION signal_identity.manage_login(actor text, organization text, operation uuid, payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,signal_identity AS $$
DECLARE target text:=payload->>'subject'; target_uid text; enabled boolean; old signal_identity.links; cached signal_identity.management_changes; answer jsonb; BEGIN
 IF NOT EXISTS(SELECT 1 FROM signal_identity.links l JOIN signal_operator.operators o ON o.auth_subject=l.auth_subject
 WHERE l.issuer='https://www.kagimo.app' AND l.subject=actor AND l.revoked_at IS NULL AND l.login_enabled AND o.active AND o.is_admin)
 OR NOT EXISTS(SELECT 1 FROM signal_identity.workspace_bindings WHERE issuer='https://www.kagimo.app' AND organization_id=organization AND active)
 THEN RAISE EXCEPTION 'actor or organization not authorized' USING ERRCODE='42501'; END IF;
 IF target IS NULL OR target!~'^[a-f0-9-]{36}$' OR jsonb_typeof(payload->'enabled') IS DISTINCT FROM 'boolean'
 OR COALESCE(length(payload->>'name'),0) NOT BETWEEN 1 AND 100 OR COALESCE(length(payload->>'email'),0) NOT BETWEEN 3 AND 254
 OR (payload->>'email')!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
 THEN RAISE EXCEPTION 'invalid identity payload' USING ERRCODE='22023'; END IF;
 enabled:=(payload->>'enabled')::boolean;
 IF target=actor AND NOT enabled THEN RAISE EXCEPTION 'cannot disable own login' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(target,43829));
 SELECT * INTO cached FROM signal_identity.management_changes WHERE operation_id=operation;
 IF FOUND THEN
  IF cached.actor<>actor OR cached.organization_id<>organization OR cached.payload<>payload THEN RAISE EXCEPTION 'operation conflict' USING ERRCODE='23505'; END IF;
  RETURN cached.result;
 END IF;
 SELECT * INTO old FROM signal_identity.links WHERE issuer='https://www.kagimo.app' AND subject=target FOR UPDATE;
 target_uid:=COALESCE(NULLIF(payload->>'signalSubject',''),old.auth_subject,'kagimo_'||target);
 IF length(target_uid)>128 OR target_uid!~'^[A-Za-z0-9_-]+$' THEN RAISE EXCEPTION 'invalid Signal subject' USING ERRCODE='22023'; END IF;
 IF old.auth_subject IS NOT NULL AND old.auth_subject<>target_uid THEN RAISE EXCEPTION 'immutable identity binding' USING ERRCODE='23505'; END IF;
 IF NOT enabled AND old.auth_subject IS NULL THEN RAISE EXCEPTION 'binding not found' USING ERRCODE='22023'; END IF;
 INSERT INTO signal_identity.links(issuer,subject,auth_subject,email,login_enabled,revoked_at)
 VALUES('https://www.kagimo.app',target,target_uid,lower(payload->>'email'),enabled,CASE WHEN enabled THEN NULL ELSE now() END)
 ON CONFLICT(issuer,subject) DO UPDATE SET email=EXCLUDED.email,login_enabled=EXCLUDED.login_enabled,revoked_at=EXCLUDED.revoked_at;
 IF enabled THEN
  INSERT INTO signal_operator.operators(auth_subject,display_name,is_admin,can_manage_notices,active)
  VALUES(target_uid,payload->>'name',true,true,true)
  ON CONFLICT(auth_subject) DO UPDATE SET display_name=EXCLUDED.display_name,is_admin=true,can_manage_notices=true,active=true;
 ELSIF target_uid='kagimo_'||target THEN UPDATE signal_operator.operators SET active=false WHERE auth_subject=target_uid;
 END IF;
 UPDATE signal_identity.sessions SET revoked_at=now() WHERE issuer='https://www.kagimo.app' AND subject=target AND revoked_at IS NULL;
 answer:=jsonb_build_object('subject',target,'signalSubject',target_uid,'enabled',enabled);
 INSERT INTO signal_identity.management_changes(operation_id,actor,organization_id,payload,result,before_value) VALUES(operation,actor,organization,payload,answer,to_jsonb(old));
 RETURN answer;
END $$;
REVOKE ALL ON FUNCTION signal_identity.manage_login(text,text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role,signal_v2_app;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='signal_identity_writer') THEN
 GRANT USAGE ON SCHEMA signal_identity TO signal_identity_writer;
 GRANT EXECUTE ON FUNCTION signal_identity.manage_login(text,text,uuid,jsonb) TO signal_identity_writer;
END IF; END $$;
