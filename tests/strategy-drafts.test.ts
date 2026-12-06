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
