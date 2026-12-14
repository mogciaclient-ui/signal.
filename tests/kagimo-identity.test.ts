import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import type {PoolClient} from 'pg';
import {currentGrants} from '../lib/kagimo-identity';
const workspace='11111111-1111-4111-8111-111111111111';
test('OIDC grants require an explicit company binding and current Signal access, including registered admins',async()=>{
 const db=new PGlite();
 try{
  await db.exec('CREATE ROLE signal_v2_app NOBYPASSRLS; CREATE ROLE signal_v2_migrate NOLOGIN NOBYPASSRLS; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;');
  for(const file of ['db/001_core.sql','db/002_private_api.sql','supabase/migrations/20261205222141_operator_support.sql','supabase/migrations/20261206023907_managed_settings_roles.sql','supabase/migrations/20261206041203_kagimo_management_readonly.sql','supabase/migrations/20261206061915_kagimo_login_pilot.sql'])await db.exec(await readFile(new URL('../'+file,import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261206061915_kagimo_login_pilot.sql',import.meta.url),'utf8'));
  await db.query("INSERT INTO workspaces(id,name) VALUES($1,'Pilot')",[workspace]);
  await db.exec("INSERT INTO signal_operator.operators(auth_subject,display_name,is_admin) VALUES('registered-admin','Admin',true)");
  await db.query("INSERT INTO signal_identity.workspace_bindings(issuer,organization_id,workspace_id) VALUES('https://www.kagimo.app','company',$1)",[workspace]);
  // Match the existing production runtime grant (provisioned outside migrations)
  await db.exec('GRANT SELECT ON memberships,workspaces TO signal_v2_app; SET ROLE signal_v2_app');
  const client={query:db.query.bind(db)} as unknown as PoolClient;
  const claims=[{id:'company',name:'Company',role:'owner'}];
  assert.deepEqual(await currentGrants(client,'https://www.kagimo.app','registered-admin',claims),[{id:workspace,role:'owner'}]);
  await assert.rejects(()=>currentGrants(client,'https://www.kagimo.app','registered-admin',[...claims,{id:'other',name:'Other',role:'owner'}]));
  await assert.rejects(()=>currentGrants(client,'https://www.kagimo.app','unassigned-user',claims));
  await assert.rejects(()=>currentGrants(client,'https://www.kagimo.app','registered-admin',[{id:'other',name:'Other',role:'owner'}]));
  await db.exec('RESET ROLE');
  const other='22222222-2222-4222-8222-222222222222';
  await db.query("INSERT INTO workspaces(id,name) VALUES($1,'Client')",[other]);
  await db.exec('SET ROLE signal_v2_app');
  const old=process.env.KAGIMO_ADMIN_WORKSPACE_ID;process.env.KAGIMO_ADMIN_WORKSPACE_ID=workspace;
  try{
   const admin=await currentGrants(client,'https://www.kagimo.app','registered-admin',claims);
   assert.deepEqual(admin,[{id:workspace,role:'owner',adminScope:true},{id:other,role:'owner'}]);
   assert.deepEqual(await currentGrants(client,'https://www.kagimo.app','registered-admin',[{...claims[0],role:'viewer'}]),[{id:workspace,role:'viewer'}]);
   await db.exec('RESET ROLE');await db.query("UPDATE signal_operator.operators SET active=false WHERE auth_subject='registered-admin'");await db.exec('SET ROLE signal_v2_app');
   await assert.rejects(()=>currentGrants(client,'https://www.kagimo.app','registered-admin',claims));
  }finally{if(old===undefined)delete process.env.KAGIMO_ADMIN_WORKSPACE_ID;else process.env.KAGIMO_ADMIN_WORKSPACE_ID=old;}
  await assert.rejects(()=>db.query("UPDATE signal_identity.links SET email='attacker@example.test'"));
  await db.exec('RESET ROLE; SET ROLE anon');
  await assert.rejects(()=>db.query('SELECT * FROM signal_identity.sessions'));
 }finally{await db.close();}
});
