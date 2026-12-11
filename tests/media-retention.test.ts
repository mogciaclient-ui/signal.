import test from "node:test";
import assert from "node:assert/strict";
import {seed,DEMO_WORKSPACE} from "../lib/seed";
import type {Actor,State} from "../lib/model";
import {retentionCandidates,mediaExpiresAt} from "../lib/media-policy";
import {cleanupMedia} from "../lib/media-retention";
import {downloadMedia} from "../lib/media-download";
import {saveDraft} from "../lib/workflow";
const now=Date.parse("2026-12-20T01:00:00Z"),actor:Actor={subject:"scheduler",workspaceId:DEMO_WORKSPACE,role:"owner",system:true};
function fixture(){const s=seed(),p=structuredClone(s.posts[0]);p.id=crypto.randomUUID();p.status="published";p.externalId="published-confirmation";p.publishedAt="2026-12-13T01:00:00Z";p.publishRequestedAt="2026-12-13T00:59:00Z";p.media=[{...p.media[0],id:crypto.randomUUID(),path:`workspaces/${DEMO_WORKSPACE}/${crypto.randomUUID()}.jpg`}];s.posts=[p];return {s,p}}
const store=(s:State)=>(async(_a:Actor,_mutate:boolean,fn:(s:State)=>unknown)=>fn(s)) as typeof import("../lib/store").withState;
test("Only confirmed published local files expire, exactly seven days after publication",()=>{
 const {s,p}=fixture();assert.equal(mediaExpiresAt(p.publishedAt),new Date(now).toISOString());
 assert.deepEqual(retentionCandidates(s,now),[p.media[0].path]);assert.deepEqual(retentionCandidates(s,now-1),[]);
 for(const status of ["draft","pending_approval","rejected","scheduled","publishing","failed"] as const){p.status=status;assert.deepEqual(retentionCandidates(s,now),[])}
 p.status="published";p.externalId=null;assert.deepEqual(retentionCandidates(s,now),[]);p.externalId="ok";
 p.publishedAt="invalid";assert.deepEqual(retentionCandidates(s,now),[]);p.publishedAt="2026-12-01T01:00:00Z";
 p.media[0].path="external/instagram";assert.deepEqual(retentionCandidates(s,now),[]);
 p.media[0].path=`workspaces/${crypto.randomUUID()}/${crypto.randomUUID()}.jpg`;assert.deepEqual(retentionCandidates(s,now),[]);
});
test("Shared files survive until every referencing post is published and expired, even with an inactive account",()=>{
 const {s,p}=fixture(),copy=structuredClone(p);copy.id=crypto.randomUUID();copy.status="draft";s.posts.push(copy);
 assert.deepEqual(retentionCandidates(s,now),[]);copy.status="published";copy.publishedAt="2026-12-19T01:00:00Z";assert.deepEqual(retentionCandidates(s,now),[]);
 copy.publishedAt=p.publishedAt; s.accounts[0].status="disconnected";assert.deepEqual(retentionCandidates(s,now),[p.media[0].path]);
});
test("Cleanup is scoped, bounded, retryable and preserves captions, IDs, events and metrics",async()=>{
 const {s,p}=fixture(),snapshot={caption:p.caption,externalId:p.externalId,metrics:structuredClone(s.metrics),events:structuredClone(s.events)},calls:string[]=[];
 const svc={store:store(s),remove:async(path:string)=>{calls.push(path)}};
 await assert.rejects(cleanupMedia({...actor,system:false},{now},svc),/定期処理/);
 assert.equal((await cleanupMedia(actor,{now,dryRun:true},svc)).eligible,1);assert.equal(calls.length,0);
 assert.equal((await cleanupMedia(actor,{now},{...svc,remove:async()=>{throw Error("storage unavailable")}})).failed,1);assert.equal(p.media[0].removedAt,undefined);
 assert.equal((await cleanupMedia(actor,{now},svc)).removed,1);assert.equal(calls.length,1);assert.equal(p.media[0].url,undefined);assert.ok(p.media[0].removedAt);
 assert.deepEqual({caption:p.caption,externalId:p.externalId,metrics:s.metrics,events:s.events},snapshot);
 assert.equal((await cleanupMedia(actor,{now},svc)).removed,0);assert.equal(calls.length,1);
 assert.throws(()=>downloadMedia(s,actor,p.id,p.media[0].id),/保存期限/);
 assert.throws(()=>saveDraft(s,{...actor,system:false},{accountId:p.accountId,title:"再利用",caption:"test",format:"image",media:p.media}),/保存期限/);
 for(let i=0;i<30;i++){const next=structuredClone(p);next.id=crypto.randomUUID();next.media=[{...p.media[0],id:crypto.randomUUID(),path:`workspaces/${DEMO_WORKSPACE}/${crypto.randomUUID()}.jpg`,removedAt:undefined}];s.posts.push(next)}
 const batch=await cleanupMedia(actor,{now},svc);assert.equal(batch.removed,25);assert.equal(batch.remaining,5);
});
test("Downloads require a workspace-owned media reference and keep outside URLs out",()=>{
 const {s,p}=fixture();assert.equal(downloadMedia(s,actor,p.id,p.media[0].id).path,p.media[0].path);
 assert.throws(()=>downloadMedia(s,{...actor,workspaceId:crypto.randomUUID()},p.id,p.media[0].id),/アクセス/);
 p.media[0].path="external/unowned";assert.throws(()=>downloadMedia(s,actor,p.id,p.media[0].id),/見つかりません/);
});

test('an image used by a saved ad remains available for historical review',()=>{
 const {s,p}=fixture();s.accounts[0].adsPlans=[{id:crypto.randomUUID(),cover:p.media[0]} as import('../lib/ads-plan').AdsPlan];
 assert.deepEqual(retentionCandidates(s,now),[]);
});
