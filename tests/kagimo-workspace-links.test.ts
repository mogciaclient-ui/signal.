import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {workspaceManagementPrincipal} from '../lib/kagimo-workspace-admin-auth';
import {customerIdentityPrincipal} from '../lib/kagimo-customer-admin-auth';
const actor='11111111-1111-4111-8111-111111111111',org='22222222-2222-4222-8222-222222222222',other='33333333-3333-4333-8333-333333333333',ws='44444444-4444-4444-8444-444444444444';
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const migration='supabase/migrations/20261208044102_workspace_link_management.sql';
test('workspace management tokens reject other endpoints, stale owners and changed raw bodies',()=>{
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048}),now=1800000000;
 const env={NODE_ENV:'test' as const,KAGIMO_IDENTITY_ADMIN_ENABLED:'1',KAGIMO_IDENTITY_ADMIN_KEY_ID:'test',KAGIMO_IDENTITY_ADMIN_PUBLIC_KEY:publicKey.export({type:'spki',format:'pem'}).toString()};
 const claims={iss:'https://www.kagimo.app',aud:'https://signal-tool.com/api/management/workspace-links',scope:'signal:workspace:manage',sub:'kagimo-identity-admin',actor_subject:actor,actor_role:'owner',iat:now,exp:now+60,auth_time:now,body_sha256:digest('body')};
 const jwt=(patch={})=>{const data=[{alg:'RS256',typ:'JWT',kid:'test'},{...claims,...patch}].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).join('.');return 'Bearer '+data+'.'+sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url')};
 assert.equal(workspaceManagementPrincipal(jwt(),'body',env,now),actor);
 assert.throws(()=>customerIdentityPrincipal(jwt(),'body',env,now));
 for(const p of [{aud:'https://signal-tool.com/api/management/identities',scope:'signal:identity:write'},{aud:'https://signal-tool.com/api/management/customer-identities',scope:'signal:customer-identity:write'},{auth_time:now-601},{exp:now+61},{actor_role:'editor'},{actor_subject:'------------------------------------'},{exp:now},{iat:now+6},{iss:'https://kagimo.app'}])assert.throws(()=>workspaceManagementPrincipal(jwt(p),'body',env,now));
 assert.throws(()=>workspaceManagementPrincipal(jwt(),'body ',env,now));
});
async function fixture(){
 const db=new PGlite();
 await db.exec('CREATE ROLE signal_v2_app NOBYPASSRLS;CREATE ROLE signal_v2_migrate NOLOGIN NOBYPASSRLS;CREATE ROLE signal_identity_writer NOBYPASSRLS;CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;');
 for(const f of ['db/001_core.sql','db/002_private_api.sql','supabase/migrations/20261205222141_operator_support.sql','supabase/migrations/20261206023907_managed_settings_roles.sql','supabase/migrations/20261206041203_kagimo_management_readonly.sql','supabase/migrations/20261206061915_kagimo_login_pilot.sql','supabase/migrations/20261206064859_identity_management_api.sql','supabase/migrations/20261208040000_customer_identity_management.sql',migration])await db.exec(await readFile(new URL('../'+f,import.meta.url),'utf8'));
 await db.exec('GRANT USAGE,CREATE ON SCHEMA signal_identity TO signal_v2_migrate;');
 for(const t of ['signal_identity.links','signal_identity.workspace_bindings','signal_identity.sessions','signal_identity.management_changes','signal_identity.customer_principals','signal_identity.customer_changes','signal_identity.workspace_changes','signal_operator.operators','public.memberships','public.workspaces'])await db.exec('ALTER TABLE '+t+' OWNER TO signal_v2_migrate');
 await db.exec('ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;ALTER TABLE public.workspaces FORCE ROW LEVEL SECURITY;CREATE POLICY migration_owner ON public.workspaces TO signal_v2_migrate USING(true) WITH CHECK(true);ALTER FUNCTION signal_identity.manage_workspace_link(text,jsonb,text) OWNER TO signal_v2_migrate;ALTER FUNCTION signal_identity.guard_management_operation() OWNER TO signal_v2_migrate;ALTER FUNCTION signal_identity.manage_customer_login(text,text,uuid,jsonb,text) OWNER TO signal_v2_migrate;');
 await db.query("INSERT INTO signal_identity.links(issuer,subject,auth_subject,email,login_enabled) VALUES('https://www.kagimo.app',$1,'test-admin','admin@example.invalid',true)",[actor]);
 await db.exec("INSERT INTO signal_operator.operators(auth_subject,display_name,is_admin) VALUES('test-admin','Test',true)");
 const call=async(payload:Record<string,unknown>,who=actor,hash=digest(JSON.stringify(payload)))=>{await db.exec('SET ROLE signal_identity_writer');try{return (await db.query<{result:{workspace:{id:string;name:string};current:{id:string;name:string}|null;items:{id:string;name:string}[];nextCursor:string|null}}>('SELECT signal_identity.manage_workspace_link($1,$2,$3) AS result',[who,JSON.stringify(payload),hash])).rows[0].result}finally{await db.exec('RESET ROLE')}};
 return {db,call};
}
test('workspace listing is bounded, sorted, searchable, excludes other companies and returns current separately',async()=>{
 const {db,call}=await fixture();try{
 await db.exec("INSERT INTO workspaces(id,name) SELECT ('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'候補 '||i FROM generate_series(1,53) i");
 await db.query("INSERT INTO signal_identity.workspace_bindings(issuer,organization_id,workspace_id) VALUES('https://www.kagimo.app',$1,'00000000-0000-4000-8000-000000000001')",[other]);
 const first=await call({action:'list',organizationId:org,search:''});assert.equal(first.items.length,50);assert.equal(first.current,null);assert.equal(first.items[0].id,'00000000-0000-4000-8000-000000000002');assert.equal(first.nextCursor,first.items[49].id);
 const next=await call({action:'list',organizationId:org,search:'',after:first.nextCursor});assert.equal(next.items.length,2);assert.equal(next.nextCursor,null);
 assert.equal((await call({action:'list',organizationId:org,search:'候補 53'})).items.length,1);
 const link={action:'link',organizationId:org,workspaceId:first.items[0].id,operationId:crypto.randomUUID(),reason:'Verified company'};
 await call(link);assert.equal((await call({action:'list',organizationId:org,search:'no match'})).current!.id,link.workspaceId);
 assert.equal((await call({action:'list',organizationId:other,search:''})).items.some((x:{id:string})=>x.id===link.workspaceId),false);
 }finally{await db.close()}
});
test('create/link are immutable, replay-safe, atomic and do not grant customer/global permissions',async()=>{
 const {db,call}=await fixture();try{
 const input={action:'create',organizationId:org,name:'新しい作業場所',operationId:crypto.randomUUID(),reason:'Confirmed company'};
 const first=await call(input);assert.equal(first.workspace.name,input.name);assert.deepEqual(await call(input),first);
 for(const attempt of [()=>call({...input,operationId:crypto.randomUUID()}),()=>call({...input,name:'Other'}),()=>call(input,actor,digest('changed raw bytes')),()=>call({...input,organizationId:other}),()=>call({...input,action:'link',workspaceId:ws})])await assert.rejects(attempt);
 await assert.rejects(()=>call({action:'link',organizationId:other,workspaceId:first.workspace.id,operationId:crypto.randomUUID(),reason:'No transfer'}));
 assert.equal((await db.query('SELECT * FROM workspaces')).rows.length,1);
 const initial=(await db.query<{approval_required:boolean;strategies:unknown}>('SELECT approval_required,strategies FROM workspaces')).rows[0];assert.equal(initial.approval_required,true);assert.deepEqual(initial.strategies,[]);
 assert.equal((await db.query('SELECT * FROM memberships')).rows.length,0);assert.equal((await db.query('SELECT * FROM signal_operator.operators')).rows.length,1);assert.equal((await db.query('SELECT * FROM social_accounts')).rows.length,0);
 // The new company binding can immediately be used by customer provisioning, without operator grants.
 await db.exec('SET ROLE signal_identity_writer');
 const customer={subject:crypto.randomUUID(),name:'Customer',email:'local-customer@example.invalid',enabled:true,role:'viewer'};
 const issued=(await db.query<{result:{signalSubject:string}}>('SELECT signal_identity.manage_customer_login($1,$2,$3,$4,$5) AS result',[actor,org,crypto.randomUUID(),JSON.stringify(customer),digest(JSON.stringify(customer))])).rows[0].result;
 await db.exec('RESET ROLE');
 assert.equal((await db.query('SELECT * FROM memberships WHERE workspace_id=$1 AND auth_subject=$2',[first.workspace.id,issued.signalSubject])).rows.length,1);
 assert.equal((await db.query('SELECT * FROM signal_operator.operators WHERE auth_subject=$1',[issued.signalSubject])).rows.length,0);
 // Failure after INSERT must roll back both workspace and binding.
 await db.exec("CREATE FUNCTION public.test_reject_audit() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'audit failure';END$$;CREATE TRIGGER reject_audit BEFORE INSERT ON signal_identity.workspace_changes FOR EACH ROW EXECUTE FUNCTION public.test_reject_audit();");
 await assert.rejects(()=>call({...input,organizationId:other,operationId:crypto.randomUUID()}));assert.equal((await db.query('SELECT * FROM workspaces')).rows.length,1);
 await db.exec('DROP TRIGGER reject_audit ON signal_identity.workspace_changes');
 // Reject UUID reuse by customer issuance as well as the reverse direction.
 await db.query("INSERT INTO signal_identity.management_changes(operation_id,actor,organization_id,payload,result) VALUES($1,$2,$3,'{}','{}')",[crypto.randomUUID(),actor,org]);
 const used=(await db.query<{operation_id:string}>('SELECT operation_id FROM signal_identity.management_changes')).rows[0].operation_id;
 await assert.rejects(()=>call({...input,organizationId:other,operationId:used}));
 await assert.rejects(()=>db.query("INSERT INTO signal_identity.management_changes(operation_id,actor,organization_id,payload,result) VALUES($1,$2,$3,'{}','{}')",[input.operationId,actor,org]));
 }finally{await db.close()}
});
test('current DB administrator status is required; writer cannot directly access data and runtime cannot execute',async()=>{
 const {db,call}=await fixture();try{
 await assert.rejects(()=>call({action:'list',organizationId:org,search:''},other));
 for(const role of ['anon','authenticated','service_role','signal_v2_app','signal_identity_writer']){
 await db.exec('SET ROLE '+role);await assert.rejects(()=>db.query('SELECT * FROM signal_identity.workspace_changes'));await assert.rejects(()=>db.query("INSERT INTO workspaces(id,name) VALUES($1,'Denied')",[ws]));
 if(role!=='signal_identity_writer')await assert.rejects(()=>db.query('SELECT signal_identity.manage_workspace_link($1,$2,$3)',[actor,JSON.stringify({action:'list',organizationId:org,search:''}),digest('body')]));await db.exec('RESET ROLE');
 }
 await db.exec("UPDATE signal_operator.operators SET active=false WHERE auth_subject='test-admin'");await assert.rejects(()=>call({action:'list',organizationId:org,search:''}));
 }finally{await db.close()}
});
