import test from 'node:test';
import assert from 'node:assert/strict';
import {contractScope,validateContract,workspaceContract,requireContract,holdPreviousReservations,stampReservations,requireAccountLimit} from '../lib/kagimo-contract';
import {seed} from '../lib/seed';
const workspace='dbe68b09-a2f3-4d1d-82b1-400ddf0a4277',organization='f40dd8e6-3d55-4407-82e0-25b24817199a';
const scope={workspaceId:workspace,organizationId:organization};
const env={KAGIMO_CONTRACT_PILOT_ENABLED:'1',KAGIMO_CONTRACT_PILOT_SCOPE:JSON.stringify([scope]),KAGIMO_CONTRACT_CLIENT_ID:'fixture',KAGIMO_CONTRACT_CLIENT_SECRET:'fixture-secret'};
const contract={organization_id:organization,product_id:'signal' as const,subscription_id:'11111111-2222-4333-8444-555555555555',status:'active',can_login:true,revision:1,publication_epoch:'5',limits:{sns_accounts:1}};
test('contract pilot only targets explicitly bound workspace and fails closed on invalid or unavailable confirmation',async()=>{
 assert.equal(contractScope('other',env),null);assert.equal(contractScope(workspace,{}),null);assert.throws(()=>contractScope(workspace,{KAGIMO_CONTRACT_PILOT_ENABLED:'1'}));
 let calls=0;const db=()=>({query:async()=>({rowCount:1,rows:[{}]})}) as unknown as ReturnType<NonNullable<Parameters<typeof workspaceContract>[1]>["db"]>;
 const fetcher=(async(url:string)=>{calls++;return Response.json(url.endsWith('/token')?{access_token:'fixture-access',token_type:'Bearer'}:contract);}) as typeof fetch;
 assert.equal(await workspaceContract('other',{env,fetch:fetcher,db}),null);assert.equal(calls,0);
 assert.deepEqual(await workspaceContract(workspace,{env,fetch:fetcher,db}),contract);
 assert.deepEqual(await workspaceContract(workspace,{env,fetch:fetcher,db}),contract);assert.equal(calls,3); // only token is cached
 await assert.rejects(()=>workspaceContract(workspace,{env,fetch:fetcher,db:()=>({query:async()=>({rowCount:0,rows:[]})}) as unknown as ReturnType<NonNullable<Parameters<typeof workspaceContract>[1]>["db"]>}));
 await assert.rejects(()=>workspaceContract(workspace,{env,db,fetch:(async()=>{throw Error('Offline');}) as typeof fetch}));
 assert.throws(()=>validateContract({...contract,organization_id:'other'},scope));
 assert.throws(()=>requireContract({...contract,status:'suspended',can_login:false}));
 assert.throws(()=>requireContract({...contract,can_login:false}));requireContract(null);
});
test('resume never releases old reservations, while explicit reapproval receives the current epoch',()=>{
 const s=seed(),p=s.posts[0];p.status='scheduled';p.contractEpoch='4';p.approvedVersion=p.version;
 holdPreviousReservations(s,contract);assert.equal(p.status,'draft');assert.equal(p.approvedVersion,null);assert.equal(p.scheduledAt,null);
 const before=structuredClone(s);p.status='scheduled';stampReservations(before,s,contract);assert.equal(p.contractEpoch,'5');
 holdPreviousReservations(s,contract);assert.equal(p.status,'scheduled');
 const updated={...contract,revision:2};holdPreviousReservations(s,updated);assert.equal(p.status,'scheduled'); // ordinary limit change does not release or cancel a reservation
 holdPreviousReservations(s,{...updated,publication_epoch:'9'});assert.equal(p.status,'draft');
 p.status='publishing';p.publishRequestedAt=new Date().toISOString();holdPreviousReservations(s,{...contract,publication_epoch:'10'});assert.equal(p.status,'failed');assert.match(p.lastError||'',/照合/);
});
test('limits block only new account additions and preserve existing connections',()=>{
 const before=seed();const after=structuredClone(before);const limited={...contract,limits:{sns_accounts:before.accounts.length}};
 requireAccountLimit(before,after,limited);after.accounts.push({...after.accounts[0],id:'new-account'});assert.throws(()=>requireAccountLimit(before,after,limited));requireAccountLimit(before,after,{...limited,limits:{sns_accounts:null}});
});
