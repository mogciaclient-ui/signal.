import { plansForAccount } from "../lib/accounts";
import test from "node:test";
import assert from "node:assert/strict";
import { publicAddress, websiteDestination, websiteText, importWebsite } from "../lib/website-profile";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import type { Actor,State } from "../lib/model";
import type { lookup } from "node:dns/promises";
const actor:Actor={workspaceId:DEMO_WORKSPACE,subject:"owner",role:"owner"};
const resolver=(addresses:string[])=>(async()=>addresses.map(address=>({address,family:address.includes(":")?6:4}))) as unknown as typeof lookup;

test("HP destination validation rejects internal addresses, alternate IP representations, mixed DNS answers and unsafe schemes",async()=>{
 for(const address of ["127.0.0.1","10.1.2.3","169.254.169.254","100.64.1.1","192.168.1.1","::1","::ffff:127.0.0.1","fc00::1","fe80::1","2002:7f00:1::","2001:db8::1"]) assert.equal(publicAddress(address),false,address);
 assert.equal(publicAddress("93.184.216.34"),true);
 assert.equal(publicAddress("2606:4700::1111"),true);
 for(const url of ["http://example.com","https://user:pass@example.com","https://example.com:8443","https://127.1","https://2130706433","https://[::1]","https://localhost","https://secret.local"]) await assert.rejects(websiteDestination(url,resolver(["93.184.216.34"])));
 await assert.rejects(websiteDestination("https://example.com",resolver(["93.184.216.34","10.0.0.1"])));
 const target=await websiteDestination("https://example.com/a",resolver(["93.184.216.34"]));
 assert.equal(target.address.address,"93.184.216.34");
});

test("HP extraction discards executable/form content and bounds the text sent to AI",()=>{
 const result=websiteText('<title>会社 &amp; サービス</title><script>秘密のスクリプト</script><style>body {color:red}</style><form>フォームの入力</form><h1>工房</h1><p>ウェブ制作 &#x4e8b;業</p>');
 assert.ok(result.includes("会社 & サービス"));
 assert.ok(result.includes("ウェブ制作 事業"));
 assert.ok(!result.includes("秘密"));assert.ok(!result.includes("フォーム"));
 assert.equal(websiteText("a".repeat(20000)).length,16000);
});

test("HP import is a reviewable candidate, uses the shared AI budget/cache and never saves confirmed profile information",async()=>{
 const s=seed();
 const store=(async(_a:Actor,_w:boolean,fn:(s:State)=>unknown)=>fn(s)) as typeof import("../lib/store").withState;
 let calls=0,fetches=0;
 const services={store,ready:()=>true,fetch:async()=>{fetches++;return {url:"https://example.com/",text:"テスト工房はウェブサイトを制作します"}},complete:async()=>{calls++;return {value:{name:"テスト工房",industry:"サービス",industryOther:"",services:"ウェブサイトの制作",strengthsDetail:"",audience:""},inputTokens:100,outputTokens:100}}};
 await assert.rejects(importWebsite({...actor,role:"viewer"},{url:"https://example.com"},services),/権限/);
 assert.equal(fetches,0);
 const r=await importWebsite(actor,{url:"https://example.com"},services);
 assert.equal(r.draft.name,"テスト工房");assert.equal(s.workspace.profile,undefined);
 assert.equal(s.workspace.strategies?.flatMap(p=>p.aiRequests||[]).filter(r=>r.operation==="profile").length,1);
 assert.equal((await importWebsite(actor,{url:"https://example.com"},services)).cached,true);
 assert.equal(calls,1);
 assert.ok(plansForAccount(s,s.accounts[0].id).every(p=>!p.profileLedger));
 await assert.rejects(importWebsite(actor,{url:"https://another.example"},{...services,fetch:async()=>({url:"https://another.example",text:"別のページ"}),complete:async()=>{throw new Error("upstream")}}),/整理できません/);
 assert.equal(s.workspace.profile,undefined);
 assert.equal(s.workspace.strategies?.flatMap(p=>p.aiRequests||[]).at(-1)?.status,"failed");
});
