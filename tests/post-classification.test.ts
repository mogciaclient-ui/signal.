import test from "node:test";
import assert from "node:assert/strict";
import {classifyPost,classifyPosts,classificationEvidence} from "../lib/post-classification";
import {seed,DEMO_WORKSPACE} from "../lib/seed";
import type {Actor,State} from "../lib/model";
const actor:Actor={workspaceId:DEMO_WORKSPACE,subject:"owner",role:"owner"};
const store=(s:State)=>(async(_a:Actor,_w:boolean,fn:(s:State)=>unknown)=>fn(s)) as typeof import("../lib/store").withState;
test("classification is private metadata and does not change publication approval; revisions and roles are enforced",()=>{
 const s=seed(),p=s.posts.find(p=>p.status==="published")!,version=p.version,approved=p.approvedVersion;
 assert.throws(()=>classifyPost(s,{...actor,role:"viewer"},{id:p.id,revision:0,topic:"福利厚生",purpose:"採用につなげる"}),/権限/);
 classifyPost(s,actor,{id:p.id,revision:0,topic:"福利厚生",purpose:"採用につなげる"});
 assert.equal(p.version,version);assert.equal(p.approvedVersion,approved);assert.equal(p.status,"published");
 assert.throws(()=>classifyPost(s,actor,{id:p.id,revision:0,topic:"修正",purpose:""}),/更新/);
 assert.ok(classificationEvidence(s,p.accountId).topics.some(t=>t.topic==="福利厚生"&&t.count===1));
});
test("AI classification rejects foreign IDs and never overwrites a manual classification added during generation",async()=>{
 const s=seed(),accountId=s.accounts[0].id;
 const services={store:store(s),ready:()=>true,complete:async(_op:unknown,_d:unknown,prompt:string)=>{const input=JSON.parse(prompt);classifyPost(s,actor,{id:input.posts[0].id,revision:0,topic:"手動の分類",purpose:""});return {value:{posts:input.posts.map((p:{id:string})=>({id:p.id,topic:"商品紹介",purpose:"知ってもらう"}))},inputTokens:100,outputTokens:100}}};
 const result=await classifyPosts(actor,{accountId},services);assert.equal(result.skipped,1);assert.ok(s.posts.some(p=>p.classification?.topic==="手動の分類"));
 for(const p of s.posts)delete p.classification;
 await assert.rejects(classifyPosts(actor,{accountId},{...services,complete:async(_o,_d,prompt)=>({value:{posts:JSON.parse(prompt).posts.map((p:{id:string},i:number)=>({id:i? p.id:"foreign-post",topic:"不正",purpose:""}))},inputTokens:100,outputTokens:100})}),/分類結果/);
 assert.ok(s.posts.every(p=>!p.classification));
});
