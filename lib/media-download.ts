import {AppError,type Actor,type State} from "./model";
import {ownedMediaPath} from "./media-policy";
export function downloadMedia(state:State,actor:Actor,postId:string,mediaId:string){
 if(state.workspace.id!==actor.workspaceId)throw new AppError(403,"アクセスできません");
 const post=state.posts.find(p=>p.id===postId&&!p.deletedAt),media=post?.media.find(m=>m.id===mediaId);
 if(!media||!ownedMediaPath(actor.workspaceId,media.path))throw new AppError(404,"保存した素材が見つかりません");
 if(media.removedAt)throw new AppError(410,"素材の保存期限が終了しました");
 return media;
}
