import type {Campaign,State} from "./model";
import {findAccountPlan} from "./accounts";
/** Builds an editable rough from saved planning data, without generating new facts. */
export function plannedBrief(state:State,accountId:string,month:string,slotId:string):Partial<Campaign>|undefined {
 const plan=findAccountPlan(state,month,accountId),slot=plan?.slots.find(s=>s.id===slotId);
 if(!plan||!slot)return;
 const profile=plan.profileSnapshot||state.workspace.profile;
 return {month,sourceAccountId:accountId,planRef:{month,slotId},title:slot.title.slice(0,100),objective:plan.objective,audience:plan.audience,cta:plan.cta,profileSnapshot:profile,tone:profile?.tone||"",facts:profile?.services||"",outline:[slot.theme&&`テーマ：${slot.theme}`,slot.note].filter(Boolean).join("\n").slice(0,1500),targets:state.accounts.some(a=>a.id===accountId&&a.status==="connected"&&!a.replacedBy)?[{accountId,format:slot.format}]:[]};
}
