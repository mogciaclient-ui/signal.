import test from "node:test";
import assert from "node:assert/strict";
import { seed,DEMO_WORKSPACE } from "../lib/seed";
import { replaceConnection } from "../lib/replace-connection";
import { routeAccount } from "../lib/social-routing";
import type { Actor,Account } from "../lib/model";
const actor:Actor={subject:"owner",workspaceId:DEMO_WORKSPACE,role:"owner"};
function fixture(){const s=seed();const old=s.accounts[0];const next:Account={...old,id:crypto.randomUUID(),username:"replacement",provider:"zernio",externalId:"zernio:replacement"};s.accounts.push(next);return{s,old,next};}
test("switching an account preserves history, pauses reservations and never reassigns old content",()=>{
 const {s,old,next}=fixture();const post=s.posts[0];post.status="scheduled";post.scheduledAt=new Date(Date.now()+3600000).toISOString();post.approvedVersion=post.version;
 const metrics=structuredClone(s.metrics);replaceConnection(s,actor,next.id);
 assert.equal(old.status,"disconnected");assert.equal(old.replacedBy,next.id);assert.equal(next.status,"connected");
 assert.equal(post.accountId,old.id);assert.equal(post.status,"draft");assert.equal(post.scheduledAt,null);assert.equal(post.approvedVersion,null);
 assert.deepEqual(s.metrics,metrics);assert.equal(routeAccount(s.accounts,"instagram",old.id,old.id),next.id);
});
test("uncertain publishing prevents a switch without changing local connections",()=>{
 for(const status of ["publishing","failed"] as const){
  const {s,old,next}=fixture();s.posts[0].status=status;s.posts[0].publishRequestedAt=new Date().toISOString();
  assert.throws(()=>replaceConnection(s,actor,next.id),/公開結果/);assert.equal(old.status,"connected");assert.equal(old.replacedBy,undefined);
 }
});
test("changing one SNS never disconnects another SNS and cannot cross workspaces",()=>{
 const {s,next}=fixture();const fb:Account={...next,id:crypto.randomUUID(),platform:"facebook"};s.accounts.push(fb);
 replaceConnection(s,actor,next.id);assert.equal(fb.status,"connected");
 assert.throws(()=>replaceConnection(s,{...actor,workspaceId:crypto.randomUUID()},next.id),/ワークスペース/);
 assert.throws(()=>replaceConnection(s,{...actor,role:"viewer"},next.id),/権限/);
});

test("refreshing provider records does not reactivate a replaced account",async()=>{
 const {importZernioAccounts}=await import("../lib/zernio");
 const {s,old,next}=fixture();old.provider="zernio";old.zernio={accountId:"a".repeat(24),profileId:"b".repeat(24)};
 replaceConnection(s,actor,next.id);
 importZernioAccounts(s,actor,[{_id:old.zernio.accountId,profileId:old.zernio.profileId,username:old.username,platform:"instagram",isActive:true}]);
 assert.equal(old.status,"disconnected");assert.equal(old.replacedBy,next.id);
});
