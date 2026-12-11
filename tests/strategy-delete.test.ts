import test from 'node:test';import assert from 'node:assert/strict';
import {seed} from '../lib/seed';import {blankStrategy,deleteStrategy,saveStrategy} from '../lib/strategy';import {plansForAccount} from '../lib/accounts';import {relatedPost} from '../lib/editorial-plan';
import type {Actor} from '../lib/model';
const actor=(workspaceId:string,role:Actor['role']='owner'):Actor=>({subject:'test-user',workspaceId,role});
test('deleting a plan preserves posts, reservations, reports and AI usage; a new plan does not reset history',()=>{
 const state=seed(),accountId=state.accounts[0].id,a=actor(state.workspace.id);
 const plan=saveStrategy(state,a,{...blankStrategy('2026-12'),accountId,objective:'採用につなげる'});
 plan.aiRequests=[{id:'usage',key:'usage',at:new Date().toISOString(),status:'success',operation:'strategy',model:'test',reservedUsd:0.01}];
 const before=structuredClone({posts:state.posts,events:state.events,metrics:state.metrics,runs:state.runs});
 deleteStrategy(state,a,{accountId,month:plan.month,revision:plan.revision});
 assert.deepEqual({posts:state.posts,events:state.events,metrics:state.metrics,runs:state.runs},before);
 assert.equal(plansForAccount(state,accountId).length,0);assert.equal(state.workspace.strategies?.[0].aiRequests?.length,1);
 assert.throws(()=>saveStrategy(state,a,{...plan,revision:1}),/更新/);
 const fresh=saveStrategy(state,a,{...blankStrategy(plan.month),accountId});assert.equal(fresh.deletedAt,undefined);assert.equal(fresh.revision,3);assert.equal(fresh.aiRequests?.length,1);
});
test('plan deletion checks edit permission, account scope, revision and running generation',()=>{
 const state=seed(),accountId=state.accounts[0].id,a=actor(state.workspace.id),plan=saveStrategy(state,a,{...blankStrategy('2026-12'),accountId});
 const input={accountId,month:plan.month,revision:plan.revision};
 assert.throws(()=>deleteStrategy(state,actor(a.workspaceId,'viewer'),input),/権限/);
 assert.throws(()=>deleteStrategy(state,a,{...input,accountId:'foreign'}),/アクセス/);
 assert.throws(()=>deleteStrategy(state,a,{...input,revision:0}),/更新/);
 plan.generation={id:'job',accountId,month:plan.month,revision:plan.revision,actor:a,status:'running',percent:50,stage:'生成中',createdAt:new Date().toISOString()};
 assert.throws(()=>deleteStrategy(state,a,input),/生成/);
});
test('carried post remains linked when its originating plan is no longer visible',()=>{
 const s=seed(),post=s.posts[0];post.planRef={month:'2026-11',slotId:'source'};
 assert.equal(relatedPost([post],'2026-12',{id:'carry',date:'2026-12-11',theme:'test',title:'test',format:'image',note:'',carryFrom:{month:'2026-11',slotId:'source'}},[])?.id,post.id);
});
test('existing carry-over plans remain editable after deleting the source plan, without allowing new carry-over',()=>{
 const state=seed(),accountId=state.accounts[0].id,a=actor(state.workspace.id);
 const slot={id:crypto.randomUUID(),date:'2026-11-20',title:'イベント',theme:'紹介',format:'image',note:'',basis:'manual'};
 const source=saveStrategy(state,a,{...blankStrategy('2026-11'),accountId,slots:[slot]});
 const targetSlot={...slot,id:crypto.randomUUID(),date:'2026-12-11',basis:'carry',carryFrom:{month:source.month,slotId:slot.id}};
 const target=saveStrategy(state,a,{...blankStrategy('2026-12'),accountId,slots:[targetSlot]});
 deleteStrategy(state,a,{accountId,month:source.month,revision:source.revision});
 assert.doesNotThrow(()=>saveStrategy(state,a,{...target,notes:'メモを更新'}));
 assert.throws(()=>saveStrategy(state,a,{...blankStrategy('2027-01'),accountId,slots:[{...targetSlot,id:crypto.randomUUID(),date:'2027-01-08'}]}),/削除した計画/);
});
