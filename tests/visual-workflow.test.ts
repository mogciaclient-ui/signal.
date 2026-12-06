import test from "node:test";
import assert from "node:assert/strict";
import {brandColors,colorCode,defaultDesign,validateDesign} from "../lib/brand-design";
import {saveProfile,blankProfile} from "../lib/business-profile";
import {saveCampaign,expandCampaign} from "../lib/campaigns";
import {reviewDirection} from "../lib/creative-direction";
import {saveDraft} from "../lib/workflow";
import {deleteDraft} from "../lib/delete-draft";
import {saveStrategy,blankStrategy} from "../lib/strategy";
import {validateSelections,emptySelections} from "../lib/strategy-selections";
import {retentionCandidates} from "../lib/media-policy";
import {seed,DEMO_WORKSPACE} from "../lib/seed";
import type {Actor,State} from "../lib/model";
const owner:Actor={subject:"owner",role:"owner",workspaceId:DEMO_WORKSPACE};
function ref(){const id=crypto.randomUUID();return {id,path:`workspaces/${DEMO_WORKSPACE}/${id}.jpg`,mime:"image/jpeg",width:1080,height:1080}}
const store=(s:State)=>(async(_a:Actor,_write:boolean,fn:(s:State)=>unknown)=>fn(s)) as typeof import("../lib/store").withState;
test("Named colors and design settings are saved, validated, and inherited into the generated draft",async()=>{
 const state=seed(),account=state.accounts[0];
 const profile=saveProfile(state,owner,{...blankProfile(),name:"会社",services:"サービス",colors:["水色","#fff","#123456"],tone:"丁寧・誠実",revision:0,confirmed:true});
 assert.equal(colorCode(profile.colors![0]),"#7dd3fc");assert.equal(colorCode("#abc"),"#aabbcc");
 assert.throws(()=>brandColors(["url(https://example.com)","白","黒"]),/配色/);
 assert.throws(()=>validateDesign({...defaultDesign(),showBody:"false"}),/デザイン/);
 const base={revision:0,month:"2099-03",sourceAccountId:account.id,title:"紹介",objective:"認知",audience:"地域の人",facts:"事実",cta:"HP",tone:"丁寧",outline:"紹介から案内へ",targets:[{accountId:account.id,format:"image"}]};
 const c=saveCampaign(state,owner,base);assert.deepEqual(c.design?.colors,profile.colors);
 assert.throws(()=>reviewDirection(c,owner,c.revision,"submit"),/参考画像/);
 const image=ref(),saved=saveCampaign(state,owner,{...c,referenceImage:image,design:{...defaultDesign(profile.colors),layout:"photo",showHeadline:false,showBody:false}});
 reviewDirection(saved,owner,saved.revision,"submit");reviewDirection(saved,owner,saved.revision,"approve");
 const result=await expandCampaign(owner,{id:saved.id,revision:saved.revision,accountId:account.id},{store:store(state),generate:async()=>({result:{draft:{caption:"原稿",slides:[{headline:"見出し",body:"本文",imagePrompt:"写真"}]}}}) as never});
 assert.equal(result.post.studioDraft?.design?.showHeadline,false);assert.equal(result.post.studioDraft?.design?.showBody,false);assert.equal(result.post.studioDraft?.slides[0].background?.path,image.path);
 const edited=saveDraft(state,owner,result.post,result.post.version);assert.deepEqual(edited.studioDraft?.design,saved.design);
});
test("Draft deletion is versioned, role checked, retains audit records and rejects published or scheduled copies",()=>{
 const state=seed(),post=state.posts.find(p=>p.status==="draft")!;
 assert.throws(()=>deleteDraft(state,{...owner,role:"viewer"},post.id,post.version),/権限/);
 assert.throws(()=>deleteDraft(state,owner,post.id,post.version+1),/更新/);
 assert.equal(deleteDraft(state,{...owner,role:"operator"},post.id,post.version).deleted,true);assert.ok(post.deletedAt);assert.equal(state.events.at(-1)?.kind,"draft_deleted");
 for(const p of state.posts.filter(p=>["published","scheduled","pending_approval","failed"].includes(p.status)))assert.throws(()=>deleteDraft(state,owner,p.id,p.version),/未公開/);
});
test("No-event preference and conversion targets persist without creating invented results",()=>{
 const state=seed(),s=emptySelections("instagram");s.eventsEmpty=true;
 assert.equal(validateSelections(s,"instagram","2099-03").eventsEmpty,true);
 const p=saveStrategy(state,owner,{...blankStrategy("2099-03"),accountId:state.accounts[0].id,conversion:{action:"応募",target:5,actual:null}});
 assert.deepEqual(p.conversion,{action:"応募",target:5,actual:null});
 assert.throws(()=>saveStrategy(state,owner,{...p,conversion:{action:"応募",target:-1,actual:0}}),/目標/);
});
test("Reference images used by a rough or a Studio draft are protected from output cleanup",()=>{
 const state=seed(),post=state.posts.find(p=>p.status==="published")!,image=ref();post.media=[image];post.publishedAt="2026-01-01T00:00:00Z";
 assert.ok(retentionCandidates(state,Date.parse("2026-03-01")).includes(image.path));
 const plan=blankStrategy("2026-01");plan.campaigns=[{id:"rough",referenceImage:image} as never];state.workspace.strategies=[plan];
 assert.equal(retentionCandidates(state,Date.parse("2026-03-01")).includes(image.path),false);
});

test("Image text switches affect canvas output without deleting the underlying draft text",async()=>{
 const {drawStudioSlide}=await import("../app/studio-canvas");
 const original=Object.getOwnPropertyDescriptor(globalThis,"document");
 Object.defineProperty(globalThis,"document",{configurable:true,value:{fonts:{ready:Promise.resolve()}}});
 try {
  const painted:string[]=[];
  const ctx={font:"",fillStyle:"",fillRect(){},measureText(text:string){return {width:text.length*20}},fillText(text:string){painted.push(text)}};
  const canvas={width:0,height:0,getContext:()=>ctx} as unknown as HTMLCanvasElement;
  const slide={headline:"見出し",body:"本文",imagePrompt:"参考"};
  await drawStudioSlide(canvas,slide,"",undefined,{...defaultDesign(),showHeadline:false,showBody:false});assert.deepEqual(painted,[]);
  await drawStudioSlide(canvas,slide,"",undefined,{...defaultDesign(),showHeadline:true,showBody:false});assert.deepEqual(painted,["見出し"]);
  assert.equal(slide.body,"本文");
 }finally{if(original)Object.defineProperty(globalThis,"document",original);else Reflect.deleteProperty(globalThis,"document")}
});
