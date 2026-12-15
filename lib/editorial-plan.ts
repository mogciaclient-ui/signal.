import { AppError, jstDay, type Post, type StrategyEvent, type StrategyPlan, type StrategySlot } from "./model";
import type { SocialPlatform } from "./accounts";
export const EVENT_PRODUCTION_DAYS = 7;
const addDays=(date:string,n:number)=>new Date(Date.parse(date+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
export function monthDays(month:string){return new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate()}
export function eventReady(event:StrategyEvent){return addDays(event.date,event.timing==="before"?-14:EVENT_PRODUCTION_DAYS)}
export function relatedPost(posts:Post[],month:string,slot:StrategySlot,plans:StrategyPlan[]=[]):Post|undefined{
 const queue=[{month,slot}],seen=new Set<string>();
 while(queue.length){
  const current=queue.shift()!,key=`${current.month}:${current.slot.id}`;
  if(seen.has(key))continue;
  seen.add(key);
  const direct=posts.find(p=>!p.deletedAt&&(p.id===current.slot.sourcePostId||(p.planRef?.month===current.month&&p.planRef.slotId===current.slot.id)||(p.studioDraft?.sourceMonth===current.month&&p.studioDraft.sourceSlotId===current.slot.id)));
  if(direct)return direct;
  const parent=current.slot.carryFrom;
  if(parent&&parent.month<current.month){const existing=posts.find(p=>!p.deletedAt&&((p.planRef?.month===parent.month&&p.planRef.slotId===parent.slotId)||(p.studioDraft?.sourceMonth===parent.month&&p.studioDraft.sourceSlotId===parent.slotId)));if(existing)return existing;const source=plans.find(p=>p.month===parent.month)?.slots.find(s=>s.id===parent.slotId);if(source)queue.push({month:parent.month,slot:source});}
  for(const plan of plans)for(const child of plan.slots)if(plan.month>current.month&&child.carryFrom?.month===current.month&&child.carryFrom.slotId===current.slot.id)queue.push({month:plan.month,slot:child});
 }
 return undefined;
}
export function eventPool(plan:StrategyPlan,plans:StrategyPlan[]){
 const map=new Map<string,StrategyEvent>();
 for(const p of [...plans.filter(p=>p.month<=plan.month && p.month!==plan.month).sort((a,b)=>a.month.localeCompare(b.month)),plan]) for(const event of p.selections?.events||[]) if(event.date&&event.kind) map.set(event.id,event);
 return [...map.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
export function postingDates(plan:StrategyPlan,today=jstDay()){
 const last=monthDays(plan.month),first=today.startsWith(plan.month)?Number(today.slice(8)):1;
 const target=plan.cadence?.frequency==="daily"?last:plan.monthlyPosts;
 const days=Array.from({length:last-first+1},(_,i)=>`${plan.month}-${String(first+i).padStart(2,"0")}`);
 if(plan.cadence?.frequency==="daily")return days;
 const weekdays=plan.cadence?.weekdays||[];
 const candidates=weekdays.length?days.filter(d=>weekdays.includes(new Date(d+"T00:00:00Z").getUTCDay())):days;
 if(candidates.length<=target)return candidates;
 return Array.from({length:target},(_,i)=>candidates[Math.floor(i*candidates.length/target)]);
}
export function editorialSlots(plan:StrategyPlan,today=jstDay(),platform:SocialPlatform="instagram",plans:StrategyPlan[]=[],posts:Post[]=[]):StrategySlot[]{
 if(!plan.objective.trim()||!plan.audience.trim())throw new AppError(400,"目的と届けたい相手を入力してください");
 if(!Number.isInteger(plan.monthlyPosts)||plan.monthlyPosts<1||plan.monthlyPosts>31)throw new AppError(400,"月の投稿数は1〜31件です");
 if(plan.selections&&!plan.selections.formats.length)throw new AppError(400,"使う形式を1つ以上選んでください");
 const target=plan.cadence?.frequency==="daily"?monthDays(plan.month):plan.monthlyPosts;
 const slots=structuredClone(plan.slots);
 for(const post of posts.filter(p=>!p.deletedAt&&p.status==="published"&&p.publishedAt&&Date.parse(p.publishedAt)<=Date.now()&&jstDay(new Date(p.publishedAt)).startsWith(plan.month))){
  if(slots.length>=31)break;
  if(slots.some(slot=>relatedPost(posts,plan.month,slot,plans)?.id===post.id))continue;
  slots.push({id:crypto.randomUUID(),sourcePostId:post.id,date:jstDay(new Date(post.publishedAt!)),time:new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Tokyo",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(post.publishedAt!)),theme:post.classification?.topic||"公開済みの投稿",title:post.title,format:post.format,note:"",basis:"published"});
 }
 const dates=postingDates(plan,today),usedDates=new Set(slots.map(s=>s.date));
 const available=dates.filter(d=>!usedDates.has(d));
 const across=[...plans.filter(p=>p.month!==plan.month),plan];
 const usedEvents=new Set(across.flatMap(p=>p.slots.map(s=>s.eventId).filter(Boolean)));
 const events=eventPool(plan,plans).filter(e=>!usedEvents.has(e.id));
 const consumed=new Set(across.flatMap(p=>p.slots.flatMap(s=>s.carryFrom?[`${s.carryFrom.month}:${s.carryFrom.slotId}`]:[])));
 const backlog=plans.filter(p=>p.month<plan.month).sort((a,b)=>a.month.localeCompare(b.month)).flatMap(p=>p.slots.filter(s=>(s.basis!=="placeholder"||!!relatedPost(posts,p.month,s,plans))&&!consumed.has(`${p.month}:${s.id}`)&&!relatedPost(posts,p.month,s,plans)?.status?.match(/^(published|scheduled|publishing|pending_approval)$/)).map(s=>({month:p.month,slot:s})));
 let fallback=0;
 for(const date of available){
  if(slots.length>=target)break;
  const inherited=backlog.find(x=>!consumed.has(`${x.month}:${x.slot.id}`) && (!x.slot.eventId || !eventPool(plan,plans).find(e=>e.id===x.slot.eventId) || (eventReady(eventPool(plan,plans).find(e=>e.id===x.slot.eventId)!)<=date && (eventPool(plan,plans).find(e=>e.id===x.slot.eventId)!.timing!=="before" || date<eventPool(plan,plans).find(e=>e.id===x.slot.eventId)!.date))));
  const time=plan.cadence?.time || suggestedTime(posts);
  if(inherited){
   consumed.add(`${inherited.month}:${inherited.slot.id}`);
   const root={month:inherited.month,slotId:inherited.slot.id};
   slots.push({...inherited.slot,id:crypto.randomUUID(),date,time,carryFrom:root,basis:"carry"});
   if(inherited.slot.eventId)usedEvents.add(inherited.slot.eventId);
   continue;
  }
  const event=events.find(e=>!usedEvents.has(e.id)&&eventReady(e)<=date&&(e.timing!=="before"||date<e.date));
  const format=plan.selections?.formats[fallback%(plan.selections.formats.length||1)] || (platform==="tiktok"?"video":platform==="facebook"?(["image","carousel","video"] as const)[fallback%3]:fallback%2?"carousel":"image");
  if(event){usedEvents.add(event.id);slots.push({id:crypto.randomUUID(),date,time,eventId:event.id,theme:event.title||event.kind,title:`${event.title||event.kind}｜${event.timing==="before"?"事前のご案内":"開催後のレポート"}`,format,note:`開催日：${event.date}`,basis:"event"});}
  else {const theme=plan.pillars[fallback%Math.max(1,plan.pillars.length)] || (plan.objective==="採用につなげる"?"職場・仕事の紹介":"よくある質問");slots.push({id:crypto.randomUUID(),date,time,theme,title:`${theme}｜${["よくある疑問に答える","選ぶときのポイントを伝える","具体例や使い方を紹介する","サービス・商品の案内をする"][fallback%4]}`,format,note:"",basis:"placeholder"});fallback++;}
 }
 return slots.sort((a,b)=>a.date.localeCompare(b.date));
}
export function validateCadence(value:unknown):StrategyPlan["cadence"]{
 if(value===undefined)return undefined;
 const v=value as NonNullable<StrategyPlan["cadence"]>;
 if(!v||!(v.frequency==="daily"||Number.isInteger(v.frequency)&&Number(v.frequency)>=1&&Number(v.frequency)<=31)||!Array.isArray(v.weekdays)||v.weekdays.length>7||new Set(v.weekdays).size!==v.weekdays.length||v.weekdays.some(n=>!Number.isInteger(n)||n<0||n>6)||typeof v.time!=="string"||!(v.time===""||/^([01]\d|2[0-3]):(00|15|30|45)$/.test(v.time)))throw new AppError(400,"投稿頻度・曜日・時間を確認してください");
 if(v.autoSchedule!==undefined&&typeof v.autoSchedule!=='boolean'||v.reminderHours!==undefined&&(!Array.isArray(v.reminderHours)||v.reminderHours.length>4||v.reminderHours.some(h=>![1,6,24,48,72].includes(h))))throw new AppError(400,'予約・通知の設定を確認してください');
 return {frequency:v.frequency,weekdays:v.weekdays.slice().sort(),time:v.time,...(v.autoSchedule!==undefined?{autoSchedule:v.autoSchedule}:{}),...(v.reminderHours?{reminderHours:[...new Set(v.reminderHours)]}:{})};
}

export function suggestedTime(posts:Post[]){
 const times=new Map<string,number>();
 for(const p of posts.filter(p=>!p.deletedAt&&p.status==="published"&&p.publishedAt).slice(-90)){
  const time=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Tokyo",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(p.publishedAt!));
  const rounded=time.slice(0,3)+(Number(time.slice(3))>=30?"30":"00");times.set(rounded,(times.get(rounded)||0)+1);
 }
 return posts.filter(p=>p.status==="published"&&p.publishedAt).length>=3 ? [...times].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]?.[0]||"12:00" : "12:00";
}
export function inheritPreviousInputs(base:StrategyPlan,plans:StrategyPlan[]){
 const previous=plans.filter(p=>p.month<base.month && p.updatedAt).sort((a,b)=>b.month.localeCompare(a.month))[0];
 if(!previous)return base;
 return {...base,...(previous.voice?{voice:structuredClone(previous.voice)}:{}),objective:previous.objective,audience:previous.audience,offer:previous.offer,pillars:previous.pillars.slice(),cta:previous.cta,notes:previous.notes,...(previous.cadence?{cadence:structuredClone(previous.cadence),monthlyPosts:previous.cadence.frequency==="daily"?monthDays(base.month):previous.cadence.frequency}:{}),...(previous.selections?{selections:{...structuredClone(previous.selections),events:[]}}:{})};
}
