import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {identityAdminPrincipal} from '../lib/kagimo-identity-admin-auth';
const actor='11111111-1111-4111-8111-111111111111',target='22222222-2222-4222-8222-222222222222',org='33333333-3333-4333-8333-333333333333',workspace='44444444-4444-4444-8444-444444444444';
test('identity API refuses read keys, tampering, stale authentication and non-owner requests',()=>{
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048}),now=1800000000;
 const env={NODE_ENV:'test' as const,KAGIMO_IDENTITY_ADMIN_ENABLED:'1',KAGIMO_IDENTITY_ADMIN_KEY_ID:'write-test',KAGIMO_IDENTITY_ADMIN_PUBLIC_KEY:publicKey.export({format:'pem',type:'spki'}).toString()};
 const claims={iss:'https://www.kagimo.app',aud:'https://signal-tool.com/api/management/identities',sub:'kagimo-identity-admin',scope:'signal:identity:write',actor_subject:actor,actor_role:'owner',iat:now,exp:now+60,auth_time:now,body_sha256:createHash('sha256').update('body').digest('hex')};
 const token=(changes={})=>{const p=[{alg:'RS256',typ:'JWT',kid:'write-test'},{...claims,...changes}].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).join('.');return 'Bearer '+p+'.'+sign('RSA-SHA256',Buffer.from(p),privateKey).toString('base64url');};
 assert.equal(identityAdminPrincipal(token(),'body',env,now),actor);
 for(const c of [{scope:'signal:management:read'},{actor_role:'manager'},{auth_time:now-601},{aud:'https://signal-tool.com/api/management'},{exp:now+3600}])assert.throws(()=>identityAdminPrincipal(token(c),'body',env,now));
 assert.throws(()=>identityAdminPrincipal(token(),'tampered',env,now));
});
test('restricted writer can administer only through audited, replay-safe operations; runtime and API roles cannot',async()=>{
 const db=new PGlite();
 try{
 await db.exec('CREATE ROLE signal_v2_app NOBYPASSRLS; CREATE ROLE signal_v2_migrate NOLOGIN NOBYPASSRLS; CREATE ROLE signal_identity_writer NOBYPASSRLS; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;');
 for(const f of ['db/001_core.sql','db/002_private_api.sql','supabase/migrations/20261205222141_operator_support.sql','supabase/migrations/20261206023907_managed_settings_roles.sql','supabase/migrations/20261206041203_kagimo_management_readonly.sql','supabase/migrations/20261206061915_kagimo_login_pilot.sql','supabase/migrations/20261206064859_identity_management_api.sql'])await db.exec(await readFile(new URL('../'+f,import.meta.url),'utf8'));
 await db.exec('GRANT USAGE,CREATE ON SCHEMA signal_identity TO signal_v2_migrate;');
 for(const table of ['signal_identity.links','signal_identity.workspace_bindings','signal_identity.sessions','signal_identity.management_changes','signal_operator.operators'])await db.exec('ALTER TABLE '+table+' OWNER TO signal_v2_migrate');
 await db.exec('ALTER FUNCTION signal_identity.manage_login(text,text,uuid,jsonb) OWNER TO signal_v2_migrate');
 await db.query("INSERT INTO workspaces(id,name) VALUES($1,'Test')",[workspace]);
 await db.query("INSERT INTO signal_identity.workspace_bindings(issuer,organization_id,workspace_id) VALUES('https://www.kagimo.app',$1,$2)",[org,workspace]);
 await db.query("INSERT INTO signal_identity.links(issuer,subject,auth_subject,email,login_enabled) VALUES('https://www.kagimo.app',$1,'local-admin','admin@example.test',true)",[actor]);
 await db.exec("INSERT INTO signal_operator.operators(auth_subject,display_name,is_admin) VALUES('local-admin','Admin',true)");
 await db.exec('SET ROLE signal_identity_writer');
 await assert.rejects(()=>db.query('SELECT * FROM signal_identity.links'));
 const payload={subject:target,name:'Target',email:'target@example.test',enabled:true},op='55555555-5555-4555-8555-555555555555';
 const call=(a=actor,o=org,id=op,p=payload)=>db.query<{result:{signalSubject:string}}>('SELECT signal_identity.manage_login($1,$2,$3,$4) AS result',[a,o,id,JSON.stringify(p)]);
 const first=(await call()).rows[0].result;assert.equal(first.signalSubject,'kagimo_'+target);assert.deepEqual((await call()).rows[0].result,first);
 await assert.rejects(()=>call(actor,org,op,{...payload,enabled:false}));
 await assert.rejects(()=>call('77777777-7777-4777-8777-777777777777',org,'66666666-6666-4666-8666-666666666666',payload));
 await assert.rejects(()=>call(actor,workspace,'66666666-6666-4666-8666-666666666666',payload));
 await assert.rejects(()=>call(actor,org,'66666666-6666-4666-8666-666666666666',{...payload,subject:actor,enabled:false}));
 for(const role of ['signal_v2_app','anon','authenticated','service_role']){await db.exec('RESET ROLE; SET ROLE '+role);await assert.rejects(()=>call());}
 await db.exec('RESET ROLE');assert.equal((await db.query<{n:number}>('SELECT count(*)::int AS n FROM signal_identity.management_changes')).rows[0].n,1);
 }finally{await db.close();}
});
