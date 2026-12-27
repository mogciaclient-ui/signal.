import {blankStrategy} from './strategy';
import {type Actor,type State} from './model';
import {accountPlatform} from './accounts';
import {socialUrl} from './social-routing';
import {reviewNotifications} from './review-flow';
import {publishingReminders} from './planned-publishing';
export function notifications(state:State,actor:Actor){
 const plans=state.workspace.strategies||[],url=(accountId:string|undefined,path:string)=>socialUrl(accountPlatform(state.accounts.find(a=>a.id===accountId)),path,accountId);
 const jobs=plans.flatMap(p=>p.generation?.status==='complete'?[{id:p.generation.id,label:'AIの3案ができました',title:p.month,at:p.generation.finishedAt||p.generation.createdAt,url:url(p.accountId,`/strategy?month=${p.month}#ai-proposals`)}]:[]);
 const memos=[...plans,...state.posts].flatMap(p=>p.productionMemoJob?.status==='complete'?[{id:p.productionMemoJob.id,label:'制作メモができました',title:p.productionMemoJob.month,at:p.productionMemoJob.finishedAt||p.productionMemoJob.createdAt,url:url(p.productionMemoJob.accountId,'id' in p?`/studio/new?edit=${p.id}`:`/strategy?month=${p.productionMemoJob.month}`)}]:[]);
 const reports=['admin','operator'].includes(actor.role)?plans.flatMap(p=>p.monthlyReport?.status==='review'?[{id:p.monthlyReport.id,label:'月次レポートができました',title:p.month,at:p.monthlyReport.createdAt,url:url(p.accountId,'/review')}]:[]):[];
 const reminders=publishingReminders(state).map(r=>({...r,at:state.posts.find(p=>r.id.startsWith(`publish-reminder:${p.id}:`))?.updatedAt||'',url:url(r.accountId,r.url)}));
 const read=new Set(plans.filter(p=>p.reportLedger).flatMap(p=>p.notificationReads?.[actor.subject]||[]));
 const items=[...memos,...reminders,...reports,...jobs,...reviewNotifications(state)].sort((a,b)=>b.at.localeCompare(a.at)).slice(0,30).map(item=>({...item,read:read.has(item.id)}));
 return {items,unread:items.filter(i=>!i.read).length,pending:[...plans,...state.posts].some(p=>p.productionMemoJob&&['queued','running'].includes(p.productionMemoJob.status))||plans.some(p=>p.generation&&['queued','running'].includes(p.generation.status))};
}
export function readNotification(state:State,actor:Actor,id:unknown){
 if(typeof id!=='string'||!notifications(state,actor).items.some(item=>item.id===id))return;
 const plans=state.workspace.strategies||=[];let ledger=plans.find(p=>p.reportLedger);if(!ledger){ledger={...blankStrategy('2000-01'),reportLedger:true};plans.push(ledger)}
 ledger.notificationReads||={};ledger.notificationReads[actor.subject]=[...new Set([...(ledger.notificationReads[actor.subject]||[]),id])].slice(-100);
}
