import {AppError,assertContentEditor,event,getPost,type Actor,type State} from "./model";
export function deleteDraft(state:State,actor:Actor,id:string,version:unknown){
 assertContentEditor(actor);const post=getPost(state,id);
 if(post.deletedAt)return {deleted:true};
 if(post.version!==version)throw new AppError(409,"下書きが更新されています。再読み込みしてください");
 if(!["draft","rejected"].includes(post.status)||post.externalId||post.publishRequestedAt||post.zernioPostId)throw new AppError(409,"未公開の下書きだけを削除できます");
 post.deletedAt=new Date().toISOString();post.updatedAt=post.deletedAt;post.version++;
 event(state,post,actor,"draft_deleted","下書きを削除しました");return {deleted:true};
}
