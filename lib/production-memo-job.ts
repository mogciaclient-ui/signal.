import {insightReport,moveReportMonth} from "./insight-report";
import {createHash} from 'node:crypto';
import {reserveAI,aiUsage} from './ai';
import {aiConfiguration,aiModels,completeAI,costUsd,AIOutputError,type AICompletion} from './ai-provider';
import {findAccountPlan,accountPlatform} from './accounts';
import {relatedPost} from './editorial-plan';
import {profileContext} from './business-profile';
import {withState} from './store';
import {saveDraft} from './workflow';
import {AppError,assertContentEditor,type Actor,type State} from './model';
import {memoLeaseActive,memoDirection,memoSlotInput,memoPostInput,memoType,parseProductionMemo,productionMemoSchema,type MemoJob,type MemoTarget,type MemoType,type ProductionMemo} from './production-memo';
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const msg='制作メモを作れませんでした。入力・接続を確認して、もう一度作成してください';
export function publicMemoJob(job?:MemoJob){return job?{id:job.id,status:job.status,percent:job.percent,error:job.error,accountId:job.accountId,month:job.month,createdAt:job.createdAt}:null}
export function memoJob(state:State,id:string){return [...(state.workspace.strategies||[]),...state.posts].map(p=>p.productionMemoJob).find(j=>j?.id===id)}
export function memoSignature(state:State,accountId:string,month:string,target:{slotId?:string;postId?:string}){
 const plan=findAccountPlan(state,month,accountId),slot=plan?.slots.find(s=>s.id===target.slotId),post=state.posts.find(p=>p.id===target.postId&&p.accountId===accountId&&!p.deletedAt);
 return hash({profile:profileContext(state.workspace.profile),direction:plan?memoDirection(plan):null,slot:slot?memoSlotInput(slot):null,post:post?memoPostInput(post):null});
}
export function requestMemo(state:State,actor:Actor,input:{accountId:string;month:string;slotId?:string;postId?:string;all?:boolean;type?:MemoType;typeOnly?:boolean;goal?:string;keyMessage?:string;draft?:Record<string,unknown>;currentMemo?:ProductionMemo;retryJobId?:string}){
 assertContentEditor(actor);
 const account=state.accounts.find(a=>a.id===input.accountId&&!a.replacedBy);
 if(!account||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(input.month))throw new AppError(400,'SNSアカウントと対象月を確認してください');
 let retry:MemoJob|undefined;
 if(input.retryJobId){retry=memoJob(state,input.retryJobId);if(!retry||retry.accountId!==account.id||retry.month!==input.month||retry.status!=='failed')throw new AppError(409,'再試行する制作メモを開き直してください');const previous=JSON.parse(retry.prompt);input={...input,slotId:retry.targets.length===1?retry.targets[0].slotId:undefined,postId:retry.targets[0].postId,all:retry.targets.length>1,typeOnly:retry.typeOnly,goal:previous.goal,keyMessage:previous.keyMessage};}
 const plan=findAccountPlan(state,input.month,input.accountId);
 if(input.type&&!['feed','carousel','reel','story'].includes(input.type))throw new AppError(400,'投稿タイプを確認してください');
 let post=input.postId?state.posts.find(p=>p.id===input.postId&&p.accountId===account.id&&!p.deletedAt):undefined;
 if(input.postId&&(!post||!['draft','rejected'].includes(post.status)))throw new AppError(409,'制作できる下書きを選択してください');
 const slots=plan?.slots.filter(s=>!s.sourcePostId&&s.basis!=='published'&&!relatedPost(state.posts,input.month,s,state.workspace.strategies||[])&&(retry?retry.targets.some(t=>t.slotId===s.id):input.all?!s.brief:s.id===input.slotId))||[];
 if(!input.all&&!input.slotId&&!post){
  if(typeof input.goal!=='string'||!input.goal.trim()||input.goal.length>500||typeof input.keyMessage!=='string'||!input.keyMessage.trim()||input.keyMessage.length>500)throw new AppError(400,'狙いと伝えたいことを入力してください');
  post=saveDraft(state,actor,{...(input.draft||{}),id:undefined,accountId:account.id,productionMemo:undefined,media:[],format:input.type==='reel'?'video':input.type==='carousel'?'carousel':'image',title:String(input.draft?.title||input.keyMessage).slice(0,100),caption:String(input.draft?.caption||''),placement:input.type==='story'?'story':undefined});
  post.productionMemoIntent={goal:input.goal.trim(),keyMessage:input.keyMessage.trim()};
 }
 if(!slots.length&&!post)throw new AppError(400,'未制作の投稿枠を選択してください');
 const holder=post||plan!;const active=holder.productionMemoJob;
 if(active&&memoLeaseActive(active))return {job:active,post};
 const retainedBase=(base:ProductionMemo|undefined,id:string)=>{
   const candidate=retry?.targets.find(t=>(t.slotId||t.postId)===id)?.base||input.currentMemo;
   if(!candidate)return base;
   if(!base||candidate.revision!==base.revision||candidate.type!==base.type)throw new AppError(409,'制作メモが更新されています。最新の内容を確認してください');
   const parsed=parseProductionMemo(candidate,base.type),changed=JSON.stringify(parsed)!==JSON.stringify(parseProductionMemo(base,base.type));
   return {...base,...parsed,editedByUser:changed||base.editedByUser};
 };
 const targets:MemoTarget[]=post?[{postId:post.id,type:retry?.targets[0].type||input.type||memoType(post.format,post.placement),signature:memoSignature(state,account.id,input.month,{postId:post.id}),base:retainedBase(post.productionMemo,post.id)}]:slots.map(s=>({slotId:s.id,type:retry?.targets.find(t=>t.slotId===s.id)?.type||input.type||memoType(s.format),signature:memoSignature(state,account.id,input.month,{slotId:s.id}),base:retainedBase(s.brief,s.id)}));
 const base=targets[0]?.base;

 const previousMonth=moveReportMonth(input.month,-1),previousReport=insightReport(state.posts,state.metrics,account.id,previousMonth);
 const previousReview={month:previousMonth,summary:findAccountPlan(state,previousMonth,account.id)?.review?.summary||null,savedPosts:previousReport.rows.filter(r=>r.saved!==null&&r.saved>0).sort((a,b)=>b.saved!-a.saved!).slice(0,3).map(r=>({title:r.post.title,theme:r.post.classification?.topic||null,format:r.post.format,saved:r.saved}))};
 const context={previousReview,platform:accountPlatform(account),profile:profileContext(state.workspace.profile)||null,direction:plan?memoDirection(plan):null,frequentTags:[...new Set(state.posts.filter(p=>p.accountId===account.id&&!p.deletedAt).flatMap(p=>p.caption.match(/#[^\s#]+/gu)||[]))].slice(0,30),goal:input.goal?.trim()||post?.productionMemoIntent?.goal||base?.common.goal,keyMessage:input.keyMessage?.trim()||post?.productionMemoIntent?.keyMessage||base?.common.keyMessage,targets:targets.map(t=>({id:t.postId||t.slotId,type:t.type,input:t.postId?memoPostInput(post!):memoSlotInput(slots.find(s=>s.id===t.slotId)!),previous:t.base}))};
 const prompt=JSON.stringify(context);const request=reserveAI(state,actor,input.month,hash(context),'brief',false,Math.max(.03,targets.length*.015),account.id);
 const job:MemoJob={id:crypto.randomUUID(),accountId:account.id,month:input.month,actor:{subject:actor.subject,role:actor.role,...(actor.roleCap?{roleCap:actor.roleCap}:{})},status:'queued',percent:0,createdAt:new Date().toISOString(),requestId:request.id,targets,prompt,typeOnly:input.typeOnly===true};
 holder.productionMemoJob=job;return {job,post};
}
export async function runMemo(actor:Actor,id:string,svc={store:withState,complete:completeAI,ready:()=>aiConfiguration().ready}){
 if(!actor.system)throw new AppError(403,'定期処理専用です');
 const job=await svc.store(actor,true,s=>{const j=memoJob(s,id);if(!j||j.status==='complete'||j.status==='failed')return null;if(j.status==='running'&&memoLeaseActive(j))throw new AppError(503,'制作メモを作成中です');j.status='running';j.percent=10;j.heartbeatAt=new Date().toISOString();j.runId=crypto.randomUUID();return structuredClone(j)});if(!job)return {skipped:true};
 const original:Actor={...job.actor,workspaceId:actor.workspaceId};
 let actualUsd=0,inputTokens=0,outputTokens=0;
 try{
  await svc.store(original,false,()=>assertContentEditor(original));
  if(!svc.ready())throw new AppError(503,msg);
  const outputs=new Map<string,ReturnType<typeof parseProductionMemo>>(),context=JSON.parse(job.prompt);
  for(let start=0;start<job.targets.length;start+=3){
   const chunk=job.targets.slice(start,start+3);let values:unknown;
   for(let attempt=0;attempt<2;attempt++){
    let result:AICompletion;
    try{result=await svc.complete('brief',false,JSON.stringify({...context,targets:context.targets.slice(start,start+3),alreadyUsedHooks:[...outputs.values()].flatMap(m=>m.caption.hooks),retry:attempt?'出力の形・文字数・秒数・重複を修正してください':undefined}),{type:'object',properties:{items:{type:'array',minItems:chunk.length,maxItems:chunk.length,items:{type:'object',properties:{id:{type:'string'},memo:productionMemoSchema},required:['id','memo'],additionalProperties:false}}},required:['items'],additionalProperties:false},'制作メモだけをJSONで出力。提供されていない実績・数字・顧客の声は作らず［実績の数字を入れる］などの空欄にする。絶対・必ず・業界一は禁止。1行目の案は40文字以内3案、表紙15文字以内、タグ5個以内でよく使うタグを優先。月の枠ごとの切り口と1行目を重複させない。リールは15/30/60秒から選び、最初の0〜3秒で結論か問い、秒数は連続させ最後を尺に一致。テロップは画面下20%を避ける編集指示を含める。feedは画像1枚、carouselは5〜8枚。typeに関係ないreel/carousel/storyはnull。typeOnlyの場合、共通とキャプションを変更しない。');}catch(e){if(e instanceof AIOutputError){actualUsd+=costUsd(aiModels.brief,e.inputTokens,e.outputTokens);inputTokens+=e.inputTokens;outputTokens+=e.outputTokens;if(attempt===0)continue}throw e}
    actualUsd+=costUsd(aiModels.brief,result.inputTokens,result.outputTokens);inputTokens+=result.inputTokens;outputTokens+=result.outputTokens;
    try{values=result.value;const items=(values as {items:unknown[]})?.items;if(!Array.isArray(items)||items.length!==chunk.length)throw Error();const local=new Map<string,ReturnType<typeof parseProductionMemo>>();for(const item of items){const v=item as {id:string;memo:unknown},target=chunk.find(t=>(t.slotId||t.postId)===v.id);if(!target||local.has(v.id))throw Error();const memo=parseProductionMemo(v.memo,target.type);const hooks=[...outputs.values(),...local.values()].flatMap(m=>m.caption.hooks);if(memo.caption.hooks.some(h=>hooks.includes(h)))throw Error();local.set(v.id,memo)}for(const [key,memo]of local)outputs.set(key,memo);break}catch{if(attempt===1)throw new AppError(502,msg)}
   }
   await svc.store(actor,true,s=>{const j=memoJob(s,id);if(j&&j.runId===job.runId){j.percent=Math.round((start+chunk.length)/job.targets.length*90);j.heartbeatAt=new Date().toISOString()}});
  }
  await svc.store(original,true,s=>{
   const current=memoJob(s,id);if(!current||current.status!=='running'||current.runId!==job.runId)throw new AppError(409,'制作メモの処理が更新されています');
   for(const t of job.targets){if(memoSignature(s,job.accountId,job.month,t)!==t.signature)throw new AppError(409,'方針・投稿が変更されました。保存済みの内容から作り直してください');const p=findAccountPlan(s,job.month,job.accountId),slot=p?.slots.find(x=>x.id===t.slotId),post=s.posts.find(x=>x.id===t.postId&&!x.deletedAt);if((slot?.brief?.revision||post?.productionMemo?.revision||0)!==(t.base?.revision||0))throw new AppError(409,'制作メモが編集されました。最新の内容を確認してください')}
   for(const t of job.targets){const content=outputs.get((t.slotId||t.postId)!)!,memo:ProductionMemo={...content,...(job.typeOnly&&t.base?{common:t.base.common,caption:t.base.caption}:{}),type:t.type,version:1,revision:(t.base?.revision||0)+1,generatedAt:new Date().toISOString(),editedByUser:job.typeOnly&&t.base?.editedByUser===true,sourceSignature:t.signature};const slot=findAccountPlan(s,job.month,job.accountId)?.slots.find(x=>x.id===t.slotId),post=s.posts.find(x=>x.id===t.postId);if(slot)slot.brief=memo;if(post)post.productionMemo=memo}
   const request=s.workspace.strategies?.flatMap(p=>p.aiRequests||[]).find(r=>r.id===job.requestId);if(request)Object.assign(request,{status:'success',actualUsd,inputTokens,outputTokens});Object.assign(current,{status:'complete',percent:100,finishedAt:new Date().toISOString()});
  });return {complete:true};
 }catch(e){await svc.store(actor,true,s=>{const j=memoJob(s,id);if(j&&j.runId===job.runId&&j.status!=='complete')Object.assign(j,{status:'failed',percent:100,error:e instanceof AppError&&e.status===409?e.message:msg,finishedAt:new Date().toISOString()});const r=s.workspace.strategies?.flatMap(p=>p.aiRequests||[]).find(r=>r.id===job.requestId);if(r&&r.status==='running'&&(!j||j.runId===job.runId))Object.assign(r,{status:'failed',actualUsd,inputTokens,outputTokens})});return {failed:true};}
}
export function editMemo(state:State,actor:Actor,input:{accountId:string;month:string;slotId:string;revision:number;brief:unknown}){
 assertContentEditor(actor);const plan=findAccountPlan(state,input.month,input.accountId),slot=plan?.slots.find(s=>s.id===input.slotId);if(!plan||!slot?.brief)throw new AppError(404,'制作メモが見つかりません');if(slot.brief.revision!==input.revision)throw new AppError(409,'制作メモが更新されています。開き直してください');slot.brief={...slot.brief,...parseProductionMemo(input.brief,slot.brief.type),revision:slot.brief.revision+1,editedByUser:true};return {plan,usage:aiUsage(state)};
}
