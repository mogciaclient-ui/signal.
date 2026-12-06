import test from "node:test";
import assert from "node:assert/strict";
import {editorialSlots,eventReady,relatedPost,inheritPreviousInputs,postingDates} from "../lib/editorial-plan";
import {blankStrategy,saveStrategy} from "../lib/strategy";
import {emptySelections} from "../lib/strategy-selections";
import {seed,DEMO_WORKSPACE} from "../lib/seed";
import type {Post,StrategyPlan,Actor} from "../lib/model";
function plan(month:string):StrategyPlan{return {...blankStrategy(month),objective:"採用につなげる",audience:"求職者",offer:"働く環境",pillars:[],cadence:{frequency:4,weekdays:[5],time:"18:00"},selections:{...emptySelections("instagram"),goal:"採用につなげる",industry:"サービス",audienceDetail:"求職者",strengths:["人・スタッフ"],themes:[],formats:["image"]}}}
const actor:Actor={workspaceId:DEMO_WORKSPACE,subject:"owner",role:"owner"};
test("Friday events do not occupy their own day; an unallocated event crosses into the next month without requiring themes",()=>{
 const jan=plan("2026-01");jan.selections!.events=[2,9,16,23].map(n=>({id:crypto.randomUUID(),date:`2026-01-${String(n).padStart(2,"0")}`,kind:"イベント",title:`社内行事${n}`,timing:"after"}));
 assert.equal(eventReady(jan.selections!.events[0]),"2026-01-09");
 jan.slots=editorialSlots(jan,"2026-01-01","instagram");
 assert.equal(jan.slots.length,4);assert.equal(jan.slots[0].eventId,undefined);assert.equal(jan.slots[1].eventId,jan.selections!.events[0].id);
 const posted=jan.slots.filter(s=>s.eventId).map(s=>({id:crypto.randomUUID(),status:"published",planRef:{month:jan.month,slotId:s.id}})) as Post[];
 const feb=plan("2026-02");feb.slots=editorialSlots(feb,"2026-02-01","instagram",[jan],posted);
 assert.equal(feb.slots.length,4);assert.equal(feb.slots[0].eventId,jan.selections!.events[3].id);assert.equal(feb.slots.filter(s=>s.basis==="placeholder").length,3);
 const again=editorialSlots(feb,"2026-02-01","instagram",[jan,feb],posted);
 assert.deepEqual(again,feb.slots);
});
test("carryover retains source identity over consecutive months and is counted in the target",()=>{
 const jan=plan("2026-01");jan.slots=[{id:crypto.randomUUID(),date:"2026-01-30",title:"社員インタビュー",theme:"職場紹介",format:"image",note:"撮影待ち",basis:"manual"}];
 const feb=plan("2026-02");feb.slots=editorialSlots(feb,"2026-02-01","instagram",[jan]);
 assert.deepEqual(feb.slots[0].carryFrom,{month:jan.month,slotId:jan.slots[0].id});assert.equal(feb.slots.length,4);
 const mar=plan("2026-03");mar.slots=editorialSlots(mar,"2026-03-01","instagram",[jan,feb]);
 assert.deepEqual(mar.slots[0].carryFrom,{month:feb.month,slotId:feb.slots[0].id});
 const linked={id:"moved-draft",status:"draft",planRef:{month:mar.month,slotId:mar.slots[0].id}} as Post;
 assert.equal(relatedPost([linked],jan.month,jan.slots[0],[jan,feb,mar])?.id,linked.id);
 assert.equal(relatedPost([linked],feb.month,feb.slots[0],[jan,feb,mar])?.id,linked.id);
 const s=seed();s.workspace.strategies=[{...jan,accountId:s.accounts[0].id},{...feb,accountId:s.accounts[0].id}];
 assert.doesNotThrow(()=>saveStrategy(s,actor,{...mar,accountId:s.accounts[0].id}));
 assert.throws(()=>saveStrategy(s,actor,{...plan("2026-04"),accountId:s.accounts[0].id,slots:[{...jan.slots[0],id:crypto.randomUUID(),date:"2026-04-03",carryFrom:{month:jan.month,slotId:jan.slots[0].id}}]}),/引き継ぎ済み/);
});
test("daily cadence respects month length, explicit weekdays never spill into another month, and manual slots are preserved",()=>{
 const p=plan("2028-02");p.cadence={frequency:"daily",weekdays:[],time:""};p.monthlyPosts=29;
 assert.equal(postingDates(p,"2028-02-01").length,29);
 assert.equal(editorialSlots(p,"2028-02-01").length,29);
 p.cadence={frequency:8,weekdays:[5],time:"09:30"};p.monthlyPosts=8;
 const slots=editorialSlots(p,"2028-02-01");assert.ok(slots.length<8);assert.ok(slots.every(s=>new Date(s.date).getUTCDay()===5));
 const manual={id:crypto.randomUUID(),date:"2028-02-10",theme:"手入力",title:"変えない",format:"image" as const,note:"確認済み",basis:"manual" as const};p.slots=[manual];
 assert.ok(editorialSlots(p,"2028-02-01").some(s=>s.id===manual.id&&s.title===manual.title));
 const inherited=inheritPreviousInputs(plan("2028-03"),[{...p,updatedAt:new Date().toISOString()}]);assert.equal(inherited.cadence?.time,"09:30");
});
