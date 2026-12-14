import test from "node:test";
import assert from "node:assert/strict";
import { seed } from "../lib/seed";
import type { Actor } from "../lib/model";
import { startSocialConnect, finishSocialConnect, type ConnectServices } from "../lib/social-connect";
import { profileForWorkspace, type ZernioPlatformAPI } from "../lib/zernio-profiles";
Object.assign(process.env, { NODE_ENV: "production", SIGNAL_DEMO: "0" });
function fixture() {
  const state = seed();
  const actor: Actor = { subject: "owner", role: "owner", workspaceId: crypto.randomUUID() };
  state.workspace.id=actor.workspaceId;
  const profileId = "a".repeat(24), accountId = "b".repeat(24);
  const saved = new Map<string,{subject:string;workspaceId:string}>();
  const paths: string[] = [];
  let callback = "";
  const svc: ConnectServices = {
    sample: () => false,
    store: (async (a,_m,fn) => { a.role = a.subject === "owner" ? "owner" : a.subject === "editor" ? "editor" : "viewer"; return fn(state); }) as ConnectServices["store"],
    profile: async () => profileId,
    request: (async (route) => { paths.push(route); callback = new URLSearchParams(route.split("?")[1]).get("redirect_url")!; return { authUrl: "https://zernio.com/connect/welcome?ticket=test" }; }) as ConnectServices["request"],
    accounts: async () => [{ _id: accountId, platform: "facebook", username: "Customer page", profileId, isActive:true }],
    put: async (hash,a) => { saved.set(hash,{subject:a.subject,workspaceId:a.workspaceId}); },
    take: async (hash,subject) => { const item = saved.get(hash); if (!item || item.subject !== subject) return null; saved.delete(hash); return item.workspaceId; },
  };
  return { state,actor,profileId,accountId,saved,paths,svc, url: () => {
    const url = new URL(callback); url.searchParams.set("connected","facebook"); url.searchParams.set("profileId",profileId); url.searchParams.set("accountId",accountId); return url;
  } };
}
test("connect returns to the original workspace and imports only its verified account", async () => {
  const f=fixture(); const start=await startSocialConnect(f.actor,"facebook","https://signal-tool.com",f.svc);
  assert.equal(f.saved.size,1); assert.equal(start.nonce.length,43);
  const query=new URLSearchParams(f.paths[0].split("?")[1]);
  assert.equal(query.get("profileId"),f.profileId); assert.equal(query.get("scopes"),"posting,analytics,ads");
  const result=await finishSocialConnect("owner",f.url(),start.nonce,f.svc);
  assert.equal(result.workspaceId,f.actor.workspaceId); assert.equal(result.status,"connected");
  assert.equal(f.state.accounts.at(-1)?.zernio?.accountId,f.accountId);
  await assert.rejects(finishSocialConnect("owner",f.url(),start.nonce,f.svc),/有効期限/);
});
test("state is browser-bound, user-bound, platform-bound and single-use",async()=>{
  const f=fixture(); const start=await startSocialConnect(f.actor,"facebook","https://signal-tool.com",f.svc);
  await assert.rejects(finishSocialConnect("owner",f.url(),"x".repeat(43),f.svc),/接続元/);
  await assert.rejects(finishSocialConnect("another-user",f.url(),start.nonce,f.svc),/有効期限/);
  const tampered=f.url();tampered.searchParams.set("signal_platform","tiktok");
  await assert.rejects(finishSocialConnect("owner",tampered,start.nonce,f.svc),/有効期限/);
  assert.equal(f.saved.size,1);
});
test("callback rejects foreign profile and account IDs and does not trust success query alone",async()=>{
  for(const field of ["profileId","accountId","connected"]){
    const f=fixture(); const count=f.state.accounts.length;
    const start=await startSocialConnect(f.actor,"facebook","https://signal-tool.com",f.svc);
    const url=f.url();url.searchParams.set(field,"foreign");
    await assert.rejects(finishSocialConnect("owner",url,start.nonce,f.svc));
    assert.equal(f.state.accounts.length,count);
  }
});
test("cancellation and expired sessions do not import accounts",async()=>{
  const f=fixture();const count=f.state.accounts.length;
  const start=await startSocialConnect(f.actor,"facebook","https://signal-tool.com",f.svc);
  const url=f.url();url.searchParams.set("error","access_denied");
  assert.equal((await finishSocialConnect("owner",url,start.nonce,f.svc)).status,"cancelled");
  assert.equal(f.state.accounts.length,count);
  await assert.rejects(finishSocialConnect("owner",url,start.nonce,f.svc),/有効期限/);
});
test("content editors can connect while viewers cannot start or complete connect, demo and invalid redirects are blocked",async()=>{
  const f=fixture();
  await assert.rejects(startSocialConnect({...f.actor,subject:"viewer"},"facebook","https://signal-tool.com",f.svc),/権限/);
  await assert.rejects(startSocialConnect(f.actor,"unknown","https://signal-tool.com",f.svc),/SNS/);
  f.svc.sample=()=>true;
  await assert.rejects(startSocialConnect(f.actor,"facebook","https://signal-tool.com",f.svc),/サンプル/);
  f.svc.sample=()=>false;
  f.svc.request=(async()=>({authUrl:"https://evil.example/steal"})) as ConnectServices["request"];
  await assert.rejects(startSocialConnect(f.actor,"facebook","https://signal-tool.com",f.svc),/認証URL/);
  assert.equal(f.saved.size,0);
  const g=fixture();const start=await startSocialConnect(g.actor,"facebook","https://signal-tool.com",g.svc);
  const original=g.svc.store;g.svc.store=(async(a,m,fn)=>original(a,m,s=>{a.role="viewer";return fn(s);})) as ConnectServices["store"];
  await assert.rejects(finishSocialConnect("owner",g.url(),start.nonce,g.svc),/権限/);
});
test("Instagram extra connection requires direct Instagram and never changes its publishing provider",async()=>{
  const f=fixture();f.svc.accounts=async()=>[{_id:f.accountId,platform:"instagram",username:f.state.accounts[0].username,profileId:f.profileId}];
  const start=await startSocialConnect(f.actor,"instagram","https://signal-tool.com",f.svc,undefined,"facebook_login");
  assert.match(f.paths[0],/loginMethod=facebook_login/);
  const url=f.url();url.searchParams.set("connected","instagram");
  await finishSocialConnect("owner",url,start.nonce,f.svc);
  assert.notEqual(f.state.accounts[0].provider,"zernio");assert.equal(f.state.accounts[0].zernio?.profileId,f.profileId);
  f.state.accounts=[];
  await assert.rejects(startSocialConnect(f.actor,"instagram","https://signal-tool.com",f.svc,undefined,"facebook_login"),/先にInstagram/);
});
test("tenant profiles resolve by exact workspace key, not the shared operator profile",async()=>{
  const actor:Actor={subject:"owner",role:"owner",workspaceId:crypto.randomUUID()};
  const externalId=`signal:${actor.workspaceId}`,id="c".repeat(24);
  let created=false;const requests:string[]=[];
  const api:ZernioPlatformAPI=(async(route,body,key)=>{
    requests.push(route);
    if(body){assert.equal((body as {externalId:string}).externalId,externalId);assert.equal(key,`signal-profile:${actor.workspaceId}`);created=true;return{profile:{_id:id,externalId}};}
    return{profiles:created?[{_id:id,externalId}]:[]};
  }) as ZernioPlatformAPI;
  assert.equal(await profileForWorkspace(actor,false,api),null);
  assert.equal(await profileForWorkspace(actor,true,api),id);
  assert.equal(await profileForWorkspace(actor,true,api),id);
  assert.equal(requests.filter(p=>p==="profiles").length,1);
  assert.ok(requests[0].includes(encodeURIComponent(externalId)));
  await assert.rejects(profileForWorkspace(actor,false,(async()=>({profiles:[{_id:id,externalId:"foreign"}]})) as ZernioPlatformAPI),/所属/);
  await assert.rejects(profileForWorkspace(actor,false,(async()=>({profiles:[{_id:id,externalId},{_id:"d".repeat(24),externalId}]})) as ZernioPlatformAPI),/重複/);
});
test("profile creation recovers by exact tenant key after a lost response",async()=>{
  const actor:Actor={subject:"owner",role:"owner",workspaceId:crypto.randomUUID()};let created=false;
  const id="e".repeat(24),externalId=`signal:${actor.workspaceId}`;
  const api=(async(_r:string,body?:unknown)=>{if(body){created=true;throw new Error("timeout");}return{profiles:created?[{_id:id,externalId}]:[]};}) as ZernioPlatformAPI;
  assert.equal(await profileForWorkspace(actor,true,api),id);
});

test("Instagram Login connects a brand-new account without Facebook and requests no ads scopes", async () => {
  const f=fixture(); f.state.accounts=[];
  f.svc.accounts=async()=>[{_id:f.accountId,platform:"instagram",username:"creator_without_facebook",profileId:f.profileId}];
  const start=await startSocialConnect(f.actor,"instagram","https://signal-tool.com",f.svc);
  const query=new URLSearchParams(f.paths[0].split("?")[1]);
  assert.equal(query.get("loginMethod"),"instagram_login");
  assert.equal(query.get("scopes"),"posting,analytics,comments");
  assert.equal(query.has("expectedUsername"),false);
  const url=f.url();url.searchParams.set("connected","instagram");
  await finishSocialConnect("owner",url,start.nonce,f.svc);
  assert.equal(f.state.accounts.length,1);
  assert.equal(f.state.accounts[0].provider,"zernio");
  assert.equal(f.state.accounts[0].zernio?.loginMethod,"instagram_login");
});
test("Instagram login method cannot be changed in a callback",async()=>{
  for(const method of ["facebook_login",""]){
    const f=fixture();const start=await startSocialConnect(f.actor,"instagram","https://signal-tool.com",f.svc);
    const url=f.url();url.searchParams.set("connected","instagram");
    if(method) url.searchParams.set("signal_method",method); else url.searchParams.delete("signal_method");
    await assert.rejects(finishSocialConnect("owner",url,start.nonce,f.svc),/有効期限/);
  }
});
test("new Instagram Login replaces the active connection while preserving historical posts",async()=>{
  const f=fixture();const original=structuredClone(f.state.accounts[0]);const postAccountId=f.state.posts[0].accountId;
  f.svc.accounts=async()=>[{_id:f.accountId,platform:"instagram",username:original.username,profileId:f.profileId}];
  const start=await startSocialConnect(f.actor,"instagram","https://signal-tool.com",f.svc,original.id,"instagram_login",true);
  const url=f.url();url.searchParams.set("connected","instagram");
  await finishSocialConnect("owner",url,start.nonce,f.svc);
  assert.deepEqual(f.state.accounts[0],{...original,status:"disconnected",replacedBy:f.state.accounts.at(-1)!.id});
  assert.equal(f.state.posts[0].accountId,postAccountId);
  assert.equal(f.state.accounts.at(-1)?.provider,"zernio");
  assert.notEqual(f.state.accounts.at(-1)?.id,original.id);
});

test("reconnect is pinned to the stored account and refuses foreign account IDs",async()=>{
 const f=fixture();const account=f.state.accounts[0];
 Object.assign(account,{platform:"facebook",provider:"zernio",zernio:{accountId:f.accountId,profileId:f.profileId}});
 await startSocialConnect(f.actor,"facebook","https://signal-tool.com",f.svc,account.id);
 assert.equal(new URLSearchParams(f.paths[0].split("?")[1]).get("reconnectAccountId"),f.accountId);
 await assert.rejects(startSocialConnect(f.actor,"facebook","https://signal-tool.com",f.svc,"foreign-id"),/ワークスペース/);
});

test('adding a second Instagram never replaces the first and callbacks cannot change the replacement target',async()=>{
 const f=fixture(),old=structuredClone(f.state.accounts[0]);
 f.svc.accounts=async()=>[{_id:f.accountId,platform:'instagram',username:'second_instagram',profileId:f.profileId}];
 const start=await startSocialConnect(f.actor,'instagram','https://signal-tool.com',f.svc);const url=f.url();url.searchParams.set('connected','instagram');await finishSocialConnect('owner',url,start.nonce,f.svc);assert.deepEqual(f.state.accounts[0],old);assert.equal(f.state.accounts.filter(a=>!a.replacedBy).length,2);
 const g=fixture(),target=g.state.accounts[0].id;g.svc.accounts=async()=>[{_id:g.accountId,platform:'instagram',username:'replacement_instagram',profileId:g.profileId}];
 const replacement=await startSocialConnect(g.actor,'instagram','https://signal-tool.com',g.svc,target,'instagram_login',true);const altered=g.url();altered.searchParams.set('connected','instagram');altered.searchParams.set('signal_target',crypto.randomUUID());await assert.rejects(()=>finishSocialConnect('owner',altered,replacement.nonce,g.svc),/有効期限/);
 altered.searchParams.delete('signal_target');await assert.rejects(()=>finishSocialConnect('owner',altered,replacement.nonce,g.svc),/有効期限/);
});

test("self-service editor can connect a company SNS",async()=>{const f=fixture();const result=await startSocialConnect({...f.actor,subject:"editor"},"facebook","https://signal-tool.com",f.svc);assert.ok(result.authUrl.startsWith("https://zernio.com/"));});

test('first-time company profile creation is available to editors and approvers but not viewers',async()=>{
 for(const role of ['editor','approver','viewer'] as const){
  const actor:Actor={subject:role,role,workspaceId:crypto.randomUUID()};let writes=0;const id='a'.repeat(24),externalId=`signal:${actor.workspaceId}`;
  const api:ZernioPlatformAPI=(async(_route,body)=>{if(body){writes++;return {profile:{_id:id,externalId}}}return {profiles:[]}}) as ZernioPlatformAPI;
  if(role==='viewer'){await assert.rejects(profileForWorkspace(actor,true,api),/権限/);assert.equal(writes,0)}else{assert.equal(await profileForWorkspace(actor,true,api),id);assert.equal(writes,1)}
 }
});
