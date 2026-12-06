import {defaultDesign} from "./brand-design";
import type {Campaign,State} from "./model";
import {findAccountPlan} from "./accounts";
/** Builds an editable rough from saved planning data, without generating new facts. */
export function plannedBrief(state:State,accountId:string,month:string,slotId:string):Partial<Campaign>|undefined {
 const plan=findAccountPlan(state,month,accountId),slot=plan?.slots.find(s=>s.id===slotId);
 if(!plan||!slot)return;
 const profile=plan.profileSnapshot||state.workspace.profile;
 return {design:defaultDesign(plan.voice?.colors||profile?.colors),month,sourceAccountId:accountId,planRef:{month,slotId},title:slot.title.slice(0,100),objective:plan.objective,audience:plan.objective.includes("採用")&&profile?.audience&&plan.audience.includes(profile.audience)?plan.audience.replace(profile.audience,"求職者"):plan.audience,cta:plan.voice?.cta||plan.cta,profileSnapshot:profile,tone:plan.voice?.tone||"",facts:[profile?.services,profile?.strengthsDetail].filter(Boolean).join("\n").slice(0,1000),outline:[slot.theme&&`テーマ：${slot.theme}`,slot.note].filter(Boolean).join("\n").slice(0,1500),targets:state.accounts.some(a=>a.id===accountId&&a.status==="connected"&&!a.replacedBy)?[{accountId,format:slot.format}]:[]};
}
