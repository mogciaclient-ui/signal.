import type {Campaign,State} from "./model";
import {accountPlatform} from "./accounts";
import {socialUrl} from "./social-routing";
export const roughNeedsRevision=(c:Campaign)=>{const h=c.directionHistory||[];return h.some(e=>e.status==="changes_requested")&&!h.slice(h.map(e=>e.status).lastIndexOf("changes_requested")+1).some(e=>e.status==="pending")};
export function postNeedsRevision(state:Pick<State,"events">,id:string){const events=state.events.filter(e=>e.postId===id);const lastReject=events.map(e=>e.kind).lastIndexOf("reject");return lastReject>=0&&!events.slice(lastReject+1).some(e=>e.kind==="submit")}
export function reviewNotifications(state:State){
 const items=state.posts.filter(p=>!p.deletedAt&&(["pending_approval","rejected","failed"].includes(p.status)||(["draft"].includes(p.status)&&postNeedsRevision(state,p.id)))).map(p=>{const a=state.accounts.find(a=>a.id===p.accountId);return {id:`post-${p.id}`,kind:"post" as const,title:p.title||"タイトル未設定",label:p.status==="pending_approval"?"投稿の公開承認":p.status!=="failed"?"投稿の修正依頼":"投稿に失敗",at:p.updatedAt,url:socialUrl(accountPlatform(a),p.status==="failed"||p.status==="draft"?`/studio/new?edit=${p.id}`:`/studio/approvals?post=${p.id}`,a?.id)}});
 const roughs=(state.workspace.strategies||[]).flatMap(p=>p.campaigns||[]).filter(c=>["pending","changes_requested"].includes(c.direction?.status||"")||roughNeedsRevision(c)).map(c=>{const a=state.accounts.find(a=>a.id===c.sourceAccountId);return {id:`rough-${c.id}`,kind:"rough" as const,title:c.title,label:c.direction?.status==="pending"?"制作ラフの方向性確認":"制作ラフの修正依頼",at:c.updatedAt,url:socialUrl(accountPlatform(a),`/strategy/briefs?campaign=${c.id}`,a?.id)}});
 return [...items,...roughs].sort((a,b)=>b.at.localeCompare(a.at));
}
