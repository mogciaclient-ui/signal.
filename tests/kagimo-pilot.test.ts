import test from 'node:test';
import assert from 'node:assert/strict';
import {pilotSubjectAllowed} from '../lib/kagimo';
import {intersectRole} from '../lib/kagimo-policy';
test('email-only mode rejects kagimo even with enabled environment and binding',async()=>{
 const old={enabled:process.env.KAGIMO_PILOT_ENABLED,issuer:process.env.KAGIMO_ISSUER,app:process.env.APP_URL,client:process.env.KAGIMO_CLIENT_ID};
 process.env.KAGIMO_PILOT_ENABLED='1';process.env.KAGIMO_ISSUER='http://localhost:4000';process.env.APP_URL='http://localhost:3100';process.env.KAGIMO_CLIENT_ID='signal';
 try{
  const db={query:async (_sql:string,args:unknown[])=>({rows:args[1]==='pilot'?[{login_enabled:true,revoked_at:null}]:[]})} as unknown as NonNullable<Parameters<typeof pilotSubjectAllowed>[1]>;
  assert.equal(await pilotSubjectAllowed('pilot',db),false);assert.equal(await pilotSubjectAllowed('other',db),false);
  process.env.KAGIMO_PILOT_ENABLED='0';assert.equal(await pilotSubjectAllowed('pilot',db),false);
 }finally{for(const [key,value] of [['KAGIMO_PILOT_ENABLED',old.enabled],['KAGIMO_ISSUER',old.issuer],['APP_URL',old.app],['KAGIMO_CLIENT_ID',old.client]]){if(value===undefined)delete process.env[key!];else process.env[key!]=value;}}
});
test('company owner never upgrades a local user to MOGCIA admin',()=>{
 assert.equal(intersectRole('viewer','owner'),'viewer');assert.equal(intersectRole('owner','owner'),'owner');
 assert.equal(intersectRole('admin','owner'),'admin');assert.equal(intersectRole('admin','viewer'),'viewer');
});
