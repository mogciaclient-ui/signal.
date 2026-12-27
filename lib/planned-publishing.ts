import {jstDay,type State,type Post} from './model';
export function plannedPublishAt(state:State,post:Pick<Post,'accountId'|'planRef'>&{id?:string},now=Date.now()){
 const month=post.planRef?.month||jstDay(new Date(now)).slice(0,7),plan=state.workspace.strategies?.find(p=>!p.deletedAt&&p.accountId===post.accountId&&p.month===month),cadence=plan?.cadence;
 if(!plan?.updatedAt||!cadence?.time||!cadence.weekdays.length||cadence.autoSchedule===false)return null;
 const slot=post.planRef?plan.slots.find(s=>s.id===post.planRef!.slotId):undefined;
 if(slot?.date){const at=Date.parse(`${slot.date}T${slot.time||cadence.time}:00+09:00`);if(Number.isFinite(at)&&at>now&&!state.posts.some(p=>p.id!==post.id&&!p.deletedAt&&p.accountId===post.accountId&&p.status==="scheduled"&&Date.parse(p.scheduledAt||"")===at))return new Date(at).toISOString();}
 for(let i=0;i<62;i++){const date=jstDay(new Date(now+i*86400000));if(!cadence.weekdays.includes(new Date(date+'T00:00:00Z').getUTCDay()))continue;const at=Date.parse(`${date}T${cadence.time}:00+09:00`);if(at<=now)continue;const iso=new Date(at).toISOString();if(!state.posts.some(p=>p.id!==post.id&&!p.deletedAt&&p.accountId===post.accountId&&['scheduled'].includes(p.status)&&p.scheduledAt===iso))return iso;}
 return null;
}
export function publishingReminders(state:State,now=Date.now()){
 return state.posts.filter(p=>!p.deletedAt&&p.scheduledAt&&['scheduled'].includes(p.status)).flatMap(p=>{const hours=(Date.parse(p.scheduledAt!)-now)/3600000;if(hours<=0)return [];const month=p.planRef?.month||jstDay(new Date(p.scheduledAt!)).slice(0,7),plan=state.workspace.strategies?.find(s=>s.accountId===p.accountId&&s.month===month),threshold=(plan?.cadence?.reminderHours||[24,1]).filter(h=>hours<=h).sort((a,b)=>a-b)[0];if(threshold===undefined)return [];return [{id:`publish-reminder:${p.id}:${p.version}:${threshold}`,url:`/studio/new?edit=${p.id}`,label:`公開予定の${threshold}時間前`,title:p.title,accountId:p.accountId}]});
}
