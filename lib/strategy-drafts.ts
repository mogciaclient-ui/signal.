import type {StrategyPlan} from "./model";
export function restoreStrategyDraft(storage:Pick<Storage,"getItem">|undefined,key:string,base:StrategyPlan){
 try{const raw=storage?.getItem(key);if(!raw||raw.length>150000)return {plan:base,dirty:false};const saved=JSON.parse(raw);if(saved.month!==base.month||saved.revision!==base.revision)return {plan:base,dirty:false};return {plan:{...base,...saved} as StrategyPlan,dirty:true}}catch{return {plan:base,dirty:false}}
}
export function persistStrategyDraft(storage:Pick<Storage,"setItem"|"removeItem">|undefined,key:string,plan:StrategyPlan,dirty:boolean){
 try{if(!dirty){storage?.removeItem(key);return}const {ai,aiResults,aiRequests,campaigns,review,reviewInputs,...draft}=plan;void ai;void aiResults;void aiRequests;void campaigns;void review;void reviewInputs;storage?.setItem(key,JSON.stringify(draft))}catch{/* The in-memory form remains available when browser storage is disabled. */}
}
