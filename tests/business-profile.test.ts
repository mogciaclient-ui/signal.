import test from "node:test";
import assert from "node:assert/strict";
import { blankProfile, saveProfile, planWithProfile, profileContext } from "../lib/business-profile";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import { blankStrategy, saveStrategy } from "../lib/strategy";
import { saveCampaign } from "../lib/campaigns";
import { generateAI } from "../lib/ai";
import type { Actor, State } from "../lib/model";
const actor:Actor={workspaceId:DEMO_WORKSPACE,subject:"fixture-editor",role:"owner"};
const input=()=>({...blankProfile(),name:"テスト工房",industry:"サービス",services:"店舗のウェブサイトを制作する",goal:"問い合わせを増やす",audience:"店舗を運営する人",strengths:["専門性"],themes:["よくある質問"],tone:"丁寧で落ち着いた文章",avoid:"効果を断定しない",confirmed:true,revision:0});
const store=(s:State)=>(async(_a:Actor,_w:boolean,fn:(s:State)=>unknown)=>fn(s)) as typeof import("../lib/store").withState;

test("profile save requires permission, human confirmation and a matching revision",()=>{
 const s=seed();
 assert.throws(()=>saveProfile(s,{...actor,role:"viewer"},input()),/権限/);
 assert.throws(()=>saveProfile(s,actor,{...input(),confirmed:false}),/確認/);
 assert.throws(()=>saveProfile(s,actor,{...input(),website:"file:///etc/passwd"}),/HTTPS/);
 const p=saveProfile(s,actor,{...input(),updatedBy:"forged",revision:0});
 assert.equal(p.updatedBy,actor.subject);
 assert.equal(p.revision,1);
 assert.throws(()=>saveProfile(s,actor,input()),/更新/);
 assert.equal(profileContext(p)?.name,p.name);
 assert.ok(!JSON.stringify(profileContext(p)).includes(actor.subject));
});

test("Strategy and briefs inherit server-owned snapshots, preserving existing plans when the common profile changes",()=>{
 const s=seed();
 const legacy=saveStrategy(s,actor,{...blankStrategy("2098-01"),accountId:s.accounts[0].id});
 const profile=saveProfile(s,actor,input());
 assert.equal(saveStrategy(s,actor,{...legacy}).profileSnapshot,undefined);
 const candidate=planWithProfile(blankStrategy("2099-03"),profile,"instagram");
 const saved=saveStrategy(s,actor,{...candidate,accountId:s.accounts[0].id});
 assert.equal(saved.audience,profile.audience);
 assert.deepEqual(saved.pillars,profile.themes);
 assert.equal(saved.profileSnapshot?.tone,profile.tone);
 const c=saveCampaign(s,actor,{month:"2099-03",sourceAccountId:s.accounts[0].id,revision:0,title:"相談前の疑問",objective:profile.goal,audience:profile.audience,facts:profile.services,cta:"",tone:profile.tone,outline:"疑問から回答へ",targets:[{accountId:s.accounts[0].id,format:"image"}],profileSnapshot:{...profile,tone:"forged"}});
 assert.equal(c.profileSnapshot?.tone,profile.tone);
 const next=saveProfile(s,actor,{...input(),revision:1,tone:"親しみやすい文章"});
 assert.equal(saved.profileSnapshot?.tone,profile.tone);
 const preserved=saveStrategy(s,actor,{...saved});
 assert.equal(preserved.profileSnapshot?.revision,1);
 const refreshed=saveStrategy(s,actor,{...planWithProfile(preserved,next,"instagram"),profileSnapshot:{...next,tone:"forged"}});
 assert.equal(refreshed.profileSnapshot?.tone,next.tone);
 assert.equal(c.profileSnapshot?.revision,1);
 assert.throws(()=>saveStrategy(s,actor,{...refreshed,profileSnapshot:{revision:999}}),/プロフィールが更新/);
});

test("AI sees the selected saved profile and no author identifiers; shared profile changes do not rewrite old context",async()=>{
 const s=seed(),p=saveProfile(s,actor,input()),accountId=s.accounts[0].id;
 const plan=saveStrategy(s,actor,{...planWithProfile(blankStrategy("2099-03"),p,"instagram"),accountId});
 saveProfile(s,actor,{...input(),revision:1,tone:"新しいトーン"});
 const r=await generateAI(actor,{operation:"rewrite",month:plan.month,accountId,text:"元の説明",instruction:"読みやすく"},{store:store(s),ready:()=>true,complete:async(_o,_d,prompt)=>{
   const context=JSON.parse(prompt);
   assert.equal(context.commonProfile.tone,p.tone);
   assert.equal(context.commonProfile.avoid,p.avoid);
   assert.ok(!Object.hasOwn(context.commonProfile,"updatedBy"));
   assert.ok(!prompt.includes(actor.subject));
   return {value:{text:"整えた説明"},inputTokens:100,outputTokens:100};
 }});
 assert.equal(r.result?.text,"整えた説明");
});
