import {mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {AppError,assertContentEditor,jstDay,type State,type Actor,type AIRequest} from './model';
import {aiUsage,reserveAI} from './ai';
import {completeAI,aiConfiguration,aiModels,costUsd} from './ai-provider';
import {blankStrategy} from './strategy';
import {combinedReviewContext,type CombinedMessage} from './combined-review';
import {combinedReport} from './combined-report';
import {instagramAccountInsights} from './instagram-account-insights';
import {tiktokAccountInsights} from './tiktok-account-insights';
import {zernioSettings} from './zernio-settings';
type Ledger=Record<string,AIRequest[]>;
const ledgerPath='.local/combined-ai-usage.json';
function load():Ledger{try{return JSON.parse(readFileSync(ledgerPath,'utf8'))}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return {};throw new AppError(503,'ローカルのAI利用履歴を読み取れませんでした')}}
function save(value:Ledger){mkdirSync('.local',{recursive:true});const tmp=ledgerPath+'.'+randomUUID()+'.tmp';writeFileSync(tmp,JSON.stringify(value),{mode:0o600});renameSync(tmp,ledgerPath)}
const defaults={load,save,complete:completeAI,ready:()=>aiConfiguration().ready};
type Services=typeof defaults;
function usageState(state:State,ledger:Ledger){const copy=structuredClone(state);copy.workspace.strategies=[...(copy.workspace.strategies||[]),{...blankStrategy(jstDay().slice(0,7)),profileLedger:true,aiRequests:ledger[state.workspace.id]||[]}];return copy}
export function localCombinedReviewConfig(state:State,services=defaults){return {ready:services.ready(),usage:aiUsage(usageState(state,services.load()))}}
async function activities(state:State,month:string){
 const key=zernioSettings().key;if(!key)return [];
 return Promise.all(combinedReport(state,month).accounts.filter(a=>a.account.zernio&&['instagram','tiktok'].includes(a.platform)).map(async({account,platform})=>{
  try{const result=await (platform==='instagram'?instagramAccountInsights:tiktokAccountInsights)(account,month,async <T>(route:string)=>{const r=await fetch('https://zernio.com/api/v1/'+route,{method:'GET',headers:{Authorization:`Bearer ${key}`},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('unavailable');return await r.json() as T});return {platform,username:account.username,...result}}
  catch{return {platform,username:account.username,unavailable:true}}
 }));
}
export async function localCombinedReview(state:State,actor:Actor,input:unknown,services:Services=defaults,activityReader:(state:State,month:string)=>Promise<unknown[]>=activities){
 assertContentEditor(actor);
 if(actor.workspaceId!==state.workspace.id)throw new AppError(403,'ワークスペースを確認してください');
 const body=input as {month?:unknown;question?:unknown;history?:unknown};
 if(!body||typeof body.month!=='string'||typeof body.question!=='string'||!body.question.trim()||body.question.length>500||body.history!==undefined&&(!Array.isArray(body.history)||body.history.length>6))throw new AppError(400,'質問と対象月を確認してください');
 const history=(body.history||[]) as CombinedMessage[];
 if(history.some(m=>!m||!['user','assistant'].includes(m.role)||typeof m.text!=='string'||m.text.length>1000))throw new AppError(400,'会話の内容を確認してください');
 const context=combinedReviewContext(state,body.month,body.question.trim(),history);
 if(!services.ready())throw new AppError(503,'OpenAIの接続設定を確認してください');
 const schema={type:'object',additionalProperties:false,properties:{text:{type:'string',minLength:1,maxLength:4000}},required:['text']};
 const activity=await activityReader(state,body.month);
 const prompt=JSON.stringify({...context,accountActivity:activity});
 const inputUpper=Buffer.byteLength(prompt+JSON.stringify(schema),'utf8')+8192;
 if(inputUpper>42000)throw new AppError(400,'分析する情報が多すぎます。質問を短くしてください');
 // Reload after provider reads so concurrent requests cannot reserve the same remaining budget.
 const currentLedger=services.load(),reservedState=usageState(state,currentLedger);
 const request:AIRequest=reserveAI(reservedState,actor,body.month,createHash('sha256').update(prompt).digest('hex'),'review',false,costUsd(aiModels.review,inputUpper,12000));
 currentLedger[state.workspace.id]=[...(currentLedger[state.workspace.id]||[]),request];services.save(currentLedger);
 try{
  const response=await services.complete('review',false,prompt,schema,context.task);
  const text=(response.value as {text?:unknown})?.text;
  if(typeof text!=='string'||!text.trim()||text.length>4000)throw new AppError(502,'AIの回答を読み取れませんでした');
  Object.assign(request,{status:'success',actualUsd:costUsd(aiModels.review,response.inputTokens,response.outputTokens),inputTokens:response.inputTokens,outputTokens:response.outputTokens});
  const latest=services.load();latest[state.workspace.id]=(latest[state.workspace.id]||[]).map(r=>r.id===request.id?request:r);services.save(latest);
  return {text:text.trim(),usage:aiUsage(usageState(state,latest)),localOnly:true};
 }catch(error){const latest=services.load();latest[state.workspace.id]=(latest[state.workspace.id]||[]).map(r=>r.id===request.id?{...r,status:'failed' as const}:r);services.save(latest);throw error}
}
