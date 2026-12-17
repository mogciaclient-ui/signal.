import {strategyPurposes} from "./strategy-purpose";
import type {StrategyPlan} from "./model";
export function restoreStrategyDraft(storage:Pick<Storage,"getItem">|undefined,key:string,base:StrategyPlan){
 try{const raw=storage?.getItem(key);if(!raw||raw.length>150000)return {plan:base,dirty:false};const saved=JSON.parse(raw);if(saved.month!==base.month||saved.revision!==base.revision)return {plan:base,dirty:false};return {plan:{...base,...saved} as StrategyPlan,dirty:true}}catch{return {plan:base,dirty:false}}
}
export function persistStrategyDraft(storage:Pick<Storage,"setItem"|"removeItem">|undefined,key:string,plan:StrategyPlan,dirty:boolean){
 try{if(!dirty){storage?.removeItem(key);return}const {ai,aiResults,aiRequests,campaigns,review,reviewInputs,...draft}=plan;void ai;void aiResults;void aiRequests;void campaigns;void review;void reviewInputs;storage?.setItem(key,JSON.stringify(draft))}catch{/* The in-memory form remains available when browser storage is disabled. */}
}

// Selection order is not a semantic change. Keep revisions/server result fields out.
export function strategyInputSnapshot(plan:StrategyPlan):string {
 const {updatedAt,revision,ai,aiResults,aiRequests,review,campaigns,...input}=plan;
 void updatedAt;void revision;void ai;void aiResults;void aiRequests;void review;void campaigns;
 const normalize=(value:unknown):unknown=>Array.isArray(value)?(value.every(v=>typeof v==='string'||typeof v==='number')?[...value].sort():value.map(normalize)):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,normalize(v)])):value;
 const canonical={...input,productionMemoJob:undefined,slots:input.slots.map(({brief,...slot})=>{void brief;return slot}),purposes:strategyPurposes(plan),cadence:{frequency:plan.cadence?.frequency??plan.monthlyPosts,weekdays:plan.cadence?.weekdays||[],time:plan.cadence?.time||"",autoSchedule:plan.cadence?.autoSchedule!==false,reminderHours:plan.cadence?.reminderHours||[24,1]},...(plan.selections?{objective:"",audience:"",offer:"",pillars:[],cta:"",...(plan.legacyBrief?{}:{notes:""}),voice:undefined,selections:{...plan.selections,goal:""}}:{})};
 return JSON.stringify(normalize(canonical));
}
