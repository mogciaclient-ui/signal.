import test from 'node:test';import assert from 'node:assert/strict';
import {seed} from '../lib/seed';import {addPostPlan} from '../lib/quick-post-plan';import {dashboardBoard} from '../lib/dashboard-board';import {saveDraft} from '../lib/workflow';import {deleteDraft} from '../lib/delete-draft';import type {Actor} from '../lib/model';
const now=Date.parse('2026-12-12T00:00:00+09:00');
test('plan-free posting schedule appears in calendar and opens the same draft for production',()=>{
 const s=seed(),accountId=s.accounts[0].id,actor:Actor={subject:'owner',workspaceId:s.workspace.id,role:'owner'};s.posts=[];s.workspace.strategies=[];
 const input={accountId,requestId:crypto.randomUUID(),title:'社員インタビュー',date:'2026-12-18',time:'20:00',format:'image'};
 const p=addPostPlan(s,actor,input,now);assert.equal(p.status,'draft');assert.equal(p.calendarOnly,true);assert.equal(p.scheduledAt,'2026-12-18T11:00:00.000Z');assert.equal(p.media.length,0);assert.equal(s.workspace.strategies.length,0);
 assert.equal(addPostPlan(s,actor,input,now).id,p.id);assert.equal(s.posts.length,1);
 const board=dashboardBoard(s,accountId,now);assert.equal(board.next?.postId,p.id);assert.equal(board.next?.status,'uncreated');assert.equal(board.calendar.length,1);
 const draft=saveDraft(s,actor,{...p,caption:'原稿を作成'},p.version);assert.equal(draft.calendarOnly,false);assert.equal(draft.scheduledAt,p.scheduledAt);assert.equal(s.posts.length,1);
 deleteDraft(s,actor,draft.id,draft.version);assert.equal(dashboardBoard(s,accountId,now).calendar.length,0);
});
test('schedule validates roles, account ownership, time and idempotency',()=>{
 const s=seed(),actor:Actor={subject:'owner',workspaceId:s.workspace.id,role:'owner'},input={accountId:s.accounts[0].id,requestId:crypto.randomUUID(),title:'予定',date:'2026-12-18',time:'20:00',format:'video'};
 assert.throws(()=>addPostPlan(s,{...actor,role:'viewer'},input,now));assert.throws(()=>addPostPlan(s,actor,{...input,accountId:'foreign'},now));assert.throws(()=>addPostPlan(s,actor,{...input,date:'2026-02-30'},now));assert.throws(()=>addPostPlan(s,actor,{...input,date:'2026-12-01'},now));
 addPostPlan(s,actor,input,now);assert.throws(()=>addPostPlan(s,actor,{...input,title:'別の予定'},now),/同じ操作/);
});
test('next post can be planned across months without a monthly strategy',()=>{
 const s=seed(),accountId=s.accounts[0].id,actor:Actor={subject:'owner',workspaceId:s.workspace.id,role:'owner'};s.posts=[];s.workspace.strategies=[];
 const p=addPostPlan(s,actor,{accountId,requestId:crypto.randomUUID(),title:'年始の投稿',date:'2027-01-04',time:'12:00',format:'image'},now);
 const board=dashboardBoard(s,accountId,now);assert.equal(board.calendar.length,0);assert.equal(board.next?.postId,p.id);assert.equal(board.next?.date,'2027-01-04');
});
