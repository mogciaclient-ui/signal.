import { accountPlatform } from "./accounts";
import { AppError,assertRole,event,type Actor,type State } from "./model";
export function replaceConnection(state:State, actor:Actor, nextId:string, previousId?:string) {
  assertRole(actor,["owner","operator","editor","approver"]);
  if(state.workspace.id!==actor.workspaceId) throw new AppError(403,"ワークスペースが一致しません。");
  const next=state.accounts.find(a=>a.id===nextId);
  if(!next) throw new AppError(404,"新しい接続先を確認できません。");
  if(previousId&&!state.accounts.some(a=>a.id===previousId&&!a.replacedBy&&accountPlatform(a)===accountPlatform(next)))throw new AppError(409,"変更前の接続を確認してください。");
  const previous=state.accounts.filter(a=>a.id!==nextId && (!previousId||a.id===previousId) && !a.replacedBy && accountPlatform(a)===accountPlatform(next));
  const ids=new Set(previous.map(a=>a.id));
  if(state.posts.some(p=>ids.has(p.accountId)&&(p.status==="publishing"||(p.status==="failed"&&!!p.publishRequestedAt))))
    throw new AppError(409,"公開結果を確認中の投稿があります。結果を確認してから接続先を変更してください。");
  next.replacedBy=undefined;
  next.status="connected";
  for(const old of previous){ old.replacedBy=nextId; old.status="disconnected"; }
  for(const post of state.posts.filter(p=>ids.has(p.accountId)&&p.status==="scheduled")){
    post.status="draft";post.scheduledAt=null;post.approvedVersion=null;post.version++;post.updatedAt=new Date().toISOString();
    event(state,post,actor,"connection_replaced","接続先の変更により予約を下書きに戻しました");
  }
}
