import test from "node:test";
import assert from "node:assert/strict";
import {restoreStrategyDraft,persistStrategyDraft} from "../lib/strategy-drafts";
import {blankStrategy} from "../lib/strategy";
test("partial event input survives month switching and reload; saved or conflicting drafts do not overwrite server plans",()=>{
 const values=new Map<string,string>(),storage={getItem:(k:string)=>values.get(k)||null,setItem:(k:string,v:string)=>{values.set(k,v)},removeItem:(k:string)=>{values.delete(k)}};
 const jan={...blankStrategy("2026-01"),audience:"途中まで入力した相手"};persistStrategyDraft(storage,"workspace/account/2026-01",jan,true);
 const feb=blankStrategy("2026-02");persistStrategyDraft(storage,"workspace/account/2026-02",feb,true);
 assert.equal(restoreStrategyDraft(storage,"workspace/account/2026-01",blankStrategy("2026-01")).plan.audience,jan.audience);
 assert.equal(restoreStrategyDraft(storage,"workspace/account/2026-01",{...jan,revision:1,audience:"別の担当者が保存"}).dirty,false);
 persistStrategyDraft(storage,"workspace/account/2026-01",jan,false);assert.equal(values.has("workspace/account/2026-01"),false);
 assert.doesNotThrow(()=>persistStrategyDraft(undefined,"key",jan,true));
});

test('returning a selection to its original values clears unsaved state regardless of click order',async()=>{
 const {strategyInputSnapshot}=await import('../lib/strategy-drafts');
 const base=blankStrategy('2099-09');
 const plan={...base,purposes:['プロフィールを見る','フォローする'],monthlyPosts:2};
 const snapshot=strategyInputSnapshot(plan);
 assert.equal(strategyInputSnapshot({...plan,purposes:['フォローする','プロフィールを見る']}),snapshot);
 assert.notEqual(strategyInputSnapshot({...plan,monthlyPosts:4}),snapshot);
 assert.equal(strategyInputSnapshot({...plan,monthlyPosts:2}),snapshot);
});

test('derived brief text and implicit scheduling defaults do not make reverted choices dirty',async()=>{
 const {strategyInputSnapshot}=await import('../lib/strategy-drafts');
 const {emptySelections,selectionBrief}=await import('../lib/strategy-selections');
 const selections={...emptySelections('instagram'),ages:['20代','30代']};
 const base={...blankStrategy('2099-09'),selections};
 const reverted={...base,...selectionBrief(selections),selections:{...selections,ages:['30代','20代']},cadence:{frequency:4,weekdays:[],time:'',autoSchedule:true,reminderHours:[24,1]}};
 assert.equal(strategyInputSnapshot(base),strategyInputSnapshot(reverted));
});
