import test from "node:test";
import assert from "node:assert/strict";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import { type Actor, AppError } from "../lib/model";
import { setApprovalPolicy } from "../lib/workspace-policy";
import { checkConnection } from "../lib/connection-health";
import type { zernioRequest } from "../lib/zernio";
import type { withState } from "../lib/store";
const actor:Actor={subject:"customer",workspaceId:DEMO_WORKSPACE,role:"owner"};
test("clients can never change approval policy; only assigned managers or administrators can",()=>{
 for(const role of ["owner","editor","approver","viewer"] as const) assert.throws(()=>setApprovalPolicy(seed(),{...actor,role},false),/権限/);
 for(const role of ["admin","operator"] as const) {const s=seed();setApprovalPolicy(s,{...actor,role},false);assert.equal(s.workspace.approvalRequired,false);}
 assert.throws(()=>setApprovalPolicy(seed(),{...actor,role:"admin"},"false"),/形式/);
});
function fixture(){
 const s=seed(),account=s.accounts[0];
 Object.assign(account,{provider:"zernio",platform:"instagram",zernio:{accountId:"a".repeat(24),profileId:"b".repeat(24)}});
 const svc={store:(async(_a,_m,fn)=>fn(s)) as typeof withState,sample:()=>false,
 request:(async()=>({accountId:account.zernio!.accountId,platform:"instagram",status:"healthy",tokenStatus:{valid:true},permissions:{canPost:true,canFetchAnalytics:true}})) as typeof zernioRequest,
 native:async()=>{},};
 return{s,account,svc};
}
test("connection confirmation records actual token and permission health for the right account",async()=>{
 const f=fixture();const result=await checkConnection(actor,f.account.id,f.svc);
 assert.equal(result.status,"verified");assert.equal(result.canPost,true);assert.ok(f.account.connectionCheck?.checkedAt);
 assert.equal(f.account.status,"connected");
});
test("permission failures and upstream problems never claim a verified connection",async()=>{
 const f=fixture();
 f.svc.request=(async()=>({accountId:f.account.zernio!.accountId,platform:"instagram",status:"healthy",tokenStatus:{valid:true},permissions:{canPost:false}})) as typeof f.svc.request;
 assert.equal((await checkConnection(actor,f.account.id,f.svc)).status,"attention");
 f.svc.request=(async()=>{throw new Error("timeout with secret details");}) as typeof f.svc.request;
 const result=await checkConnection(actor,f.account.id,f.svc);
 assert.equal(result.status,"unavailable");assert.doesNotMatch(JSON.stringify(result),/secret|timeout/);assert.equal(f.account.status,"connected");
 f.svc.request=(async()=>({accountId:"foreign",platform:"instagram",status:"healthy",tokenStatus:{valid:true}})) as typeof f.svc.request;
 assert.equal((await checkConnection(actor,f.account.id,f.svc)).status,"unavailable");
});
test("foreign accounts and viewers cannot trigger connection probes",async()=>{
 const f=fixture();let requests=0;f.svc.request=(async()=>{requests++;throw Error("must not run");}) as typeof f.svc.request;
 await assert.rejects(checkConnection({...actor,role:"viewer"},f.account.id,f.svc),/権限/);
 await assert.rejects(checkConnection(actor,"foreign-id",f.svc),/ワークスペース/);
 assert.equal(requests,0);
});
test("Meta connection health distinguishes valid access from an expired token",async()=>{
 const f=fixture();f.account.provider="meta";delete f.account.zernio;
 assert.equal((await checkConnection(actor,f.account.id,f.svc)).status,"verified");
 f.svc.native=async()=>{throw new AppError(401,"private provider error");};
 assert.equal((await checkConnection(actor,f.account.id,f.svc)).status,"attention");
});
