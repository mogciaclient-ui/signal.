import {unlink} from "node:fs/promises";
import path from "node:path";
import {AppError,demo,type Actor} from "./model";
import {storage} from "./platform";
import {withState} from "./store";
import {retentionCandidates} from "./media-policy";
async function removeFile(storagePath:string){
 if(demo()) {try{await unlink(path.join(process.cwd(),".local","uploads",path.basename(storagePath)))}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e}return}
 const file=storage().file(storagePath);
 try{const [meta]=await file.getMetadata();if(!meta.generation)throw new Error("Missing object generation");await file.delete({ifGenerationMatch:meta.generation});}catch(e){if(Number((e as {code?:number}).code)!==404)throw e}
}
export async function cleanupMedia(actor:Actor,options:{dryRun?:boolean;now?:number}={},services={store:withState,remove:removeFile}){
 if(!actor.system)throw new AppError(403,"素材の自動削除は定期処理から実行してください");
 return services.store(actor,!options.dryRun,async state=>{
  if(state.workspace.id!==actor.workspaceId)throw new AppError(403,"ワークスペースが一致しません");
  const candidates=retentionCandidates(state,options.now),batch=candidates.slice(0,25);
  let removed=0,failed=0;
  if(!options.dryRun)for(const path of batch){try{
   await services.remove(path);
   const removedAt=new Date(options.now??Date.now()).toISOString();
   for(const p of state.posts)for(const m of [...p.media,...(p.reelCover?[p.reelCover]:[])])if(m.path===path){m.removedAt=removedAt;delete m.url;}
   removed++;
  }catch{failed++}}
  return {eligible:candidates.length,removed,failed,remaining:Math.max(0,candidates.length-removed),dryRun:!!options.dryRun};
 });
}
