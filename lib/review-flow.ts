import type {State} from "./model";
import {accountPlatform} from "./accounts";
import {socialUrl} from "./social-routing";
export function reviewNotifications(state:State){
 const items=state.posts.filter(p=>!p.deletedAt&&p.status==='failed').map(p=>{const a=state.accounts.find(a=>a.id===p.accountId);return {id:`post-${p.id}`,kind:'post' as const,title:p.title||'タイトル未設定',label:'投稿に失敗',at:p.updatedAt,url:socialUrl(accountPlatform(a),`/studio/new?edit=${p.id}`,a?.id)}});
 return items.sort((a,b)=>b.at.localeCompare(a.at));
}
