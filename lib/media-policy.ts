import type {Media,State} from "./model";
export const MEDIA_RETENTION_DAYS=7;
export const IMAGE_INPUT_BYTES=25*1024*1024;
export const IMAGE_UPLOAD_BYTES=3*1024*1024;
export function ownedMediaPath(workspace:string,value:string){return new RegExp(`^workspaces/${workspace}/[a-f0-9-]{36}\\.(jpg|mp4)$`,"i").test(value)&&/^[a-f0-9-]{36}$/i.test(workspace)}
export function mediaExpiresAt(publishedAt:string|null){const time=Date.parse(publishedAt||"");return Number.isFinite(time)?new Date(time+MEDIA_RETENTION_DAYS*86400000).toISOString():undefined}
/** Every reference must be a successfully published post whose retention has elapsed. */
export function retentionCandidates(state:State,now=Date.now()){
 const refs=new Map<string,{media:Media;eligible:boolean}[]>();
 for(const post of state.posts)for(const media of [...post.media,...(post.reelCover?[post.reelCover]:[])]){
  if(!ownedMediaPath(state.workspace.id,media.path))continue;
  const expiry=mediaExpiresAt(post.publishedAt);
  const eligible=post.status==="published"&&!!post.externalId&&!!expiry&&Date.parse(expiry)<=now;
  const list=refs.get(media.path)||[];list.push({media,eligible});refs.set(media.path,list);
 }
 for(const post of state.posts)for(const media of [post.studioDraft?.logo,...(post.studioDraft?.slides.map(s=>s.background)||[])])if(media&&ownedMediaPath(state.workspace.id,media.path)){const list=refs.get(media.path)||[];list.push({media,eligible:false});refs.set(media.path,list)}
 for(const plan of state.workspace.strategies||[])for(const campaign of plan.campaigns||[])if(campaign.referenceImage){const m=campaign.referenceImage,list=refs.get(m.path)||[];list.push({media:m,eligible:false});refs.set(m.path,list)}
 for(const account of state.accounts)for(const plan of account.adsPlans||[])if(plan.cover){const m=plan.cover,list=refs.get(m.path)||[];list.push({media:m,eligible:false});refs.set(m.path,list)}
 return [...refs].filter(([,list])=>list.every(x=>x.eligible)&&list.some(x=>!x.media.removedAt)).map(([path])=>path);
}
export function assertMediaAvailable(state:State,path:string){return !state.posts.some(p=>[...p.media,...(p.reelCover?[p.reelCover]:[])].some(m=>m.path===path&&!!m.removedAt))}
