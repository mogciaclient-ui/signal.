import {adAccounts,adReport,adCampaigns,type EngagementServices} from './instagram-engagement';
import {createHash,randomUUID} from 'node:crypto';
import sharp from 'sharp';
import {AppError,assertContentEditor,type State,type Actor,type Media,type Account} from './model';
import {saveAdsPlan,type AdsPlan} from './ads-plan';
import {deliveryContext,searchAdGeo,prepareAdDelivery,inspectAdDelivery,type AdsDeliveryServices} from './ads-delivery';
import {zernioSettings} from './zernio-settings';
const overlays=new Map<string,{at:number;plans:Map<string,{accountId:string;plan:AdsPlan}>;images:Map<string,{accountId:string;bytes:Buffer}>}>();
const keyFor=(s:State,session:string)=>createHash('sha256').update(session+'\0'+s.workspace.id).digest('hex');
export function overlayLocalAds(s:State,session:string){
 for(const [key,o]of overlays)if(o.at<Date.now()-86400000)overlays.delete(key);
 const key=keyFor(s,session),o=overlays.get(key);
 for(const {accountId,plan}of o?.plans.values()||[]){const a=s.accounts.find(a=>a.id===accountId);if(a)a.adsPlans=[structuredClone(plan),...(a.adsPlans||[]).filter(p=>p.id!==plan.id)];}
 return key;
}
export const localAdsPaths=new Set(['ads/delivery','ads/upload','ads/image','instagram/ads-plan','instagram/ad-accounts','instagram/ad-report','instagram/ad-campaigns']);
export async function localAdsPreview(req:Request,fetcher:typeof fetch=fetch){
 const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}}),url=new URL(req.url),path=url.pathname.slice(5),host=req.headers.get('host')||url.host;
 if(!['localhost','127.0.0.1'].includes(url.hostname)||!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)||req.headers.get('sec-fetch-site')==='cross-site'||req.method!=='GET'&&req.headers.get('origin')!==url.protocol+'//'+host)return json({error:'ローカルから操作してください'},403);
 if(!localAdsPaths.has(path)||!(req.method==='POST'||path==='ads/image'&&req.method==='GET'))return json({error:'この操作は利用できません'},405);
 const cookies=new Map((req.headers.get('cookie')||'').split(';').map(v=>{const i=v.indexOf('=');return [v.slice(0,i).trim(),v.slice(i+1)]}));
 const session=cookies.get('signal-preview-session'),workspace=cookies.get('signal-preview-workspace');
 if(!session||!workspace||![session,workspace].every(v=>/^[\w.~-]+$/.test(v)))return json({error:'ログインしてください'},401);
 try{
  const upstream=await fetcher('https://signal-tool.com/api/state',{headers:{Cookie:`signal-session=${session}; signal-workspace=${workspace}`},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!upstream.ok)return json({error:'ログイン状態を確認してください'},upstream.status);
  const raw=await upstream.text();if(raw.length>20*1024*1024)throw new AppError(502,'データが大きすぎます');
  const state=JSON.parse(raw) as State&{role:Actor['role']};if(state.workspace?.id!==workspace||!Array.isArray(state.accounts))throw new AppError(403,'会社を確認してください');
  const key=overlayLocalAds(state,session),actor:Actor={subject:'local-preview',workspaceId:workspace,role:state.role};
  if(path==='ads/image'){
   const image=overlays.get(key)?.images.get(url.searchParams.get('id')||'');
   if(!image||!state.accounts.some(a=>a.id===image.accountId))return json({error:'画像がありません'},404);
   return new Response(new Uint8Array(image.bytes),{headers:{'Content-Type':'image/jpeg','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  }
  if(!['instagram/ad-accounts','instagram/ad-report','instagram/ad-campaigns'].includes(path))assertContentEditor(actor);
  if(!overlays.has(key)&&overlays.size>=50)overlays.delete(overlays.keys().next().value!);
  const overlay=overlays.get(key)||{at:Date.now(),plans:new Map(),images:new Map()};overlays.set(key,overlay);overlay.at=Date.now();
  const store=(async(a:Actor,_write:boolean,fn:(s:State)=>unknown)=>{if(a.workspaceId!==workspace)throw new AppError(403,'会社を確認してください');return fn(state)}) as AdsDeliveryServices['store'];
  if(path==='ads/upload'){
   if(Number(req.headers.get('content-length'))>4*1024*1024)throw new AppError(413,'画像は3MBまでです');
   const form=await req.formData(),file=form.get('file'),accountId=form.get('accountId');
   if(!(file instanceof File)||file.size>3*1024*1024||!state.accounts.some(a=>a.id===accountId))throw new AppError(400,'画像と投稿先を確認してください');
   if(overlay.images.size>=10)throw new AppError(400,'ローカルで追加できる画像は10枚までです');
   const image=await sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:40000000}).rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).jpeg({quality:85}).toBuffer({resolveWithObject:true}),id=randomUUID();
   overlay.images.set(id,{accountId:String(accountId),bytes:image.data});
   const media:Media={id,path:`workspaces/${workspace}/${id}.jpg`,mime:'image/jpeg',width:image.info.width,height:image.info.height,url:`/api/ads/image?id=${id}`};return json(media);
  }
  if(Number(req.headers.get('content-length'))>256000)throw new AppError(413,'データが大きすぎます');const text=await req.text();if(text.length>256000)throw new AppError(413,'データが大きすぎます');const input=JSON.parse(text);
  if(!input||typeof input!=='object'||Array.isArray(input))throw new AppError(400,'広告の操作を確認してください');
  const svc:AdsDeliveryServices={store,sample:()=>true,image:async()=>{throw new AppError(403,'ローカルでは広告を配信しません')},request:async<T>(_actor:Actor,connection:Account,path:string,method:'GET'|'POST'|'PUT'='GET')=>{
   if(method!=='GET'||!/^ads\/(accounts\?|insights\?|campaigns\?|targeting\/search\?)|^accounts\/[a-f0-9]{24}(\/facebook-page)?$/.test(path))throw new AppError(403,'ローカルからMetaを変更できません');
   if(!state.accounts.some(a=>a.adsConnection?.accountId===connection.zernio?.accountId&&a.adsConnection?.profileId===connection.zernio?.profileId||a.zernio?.accountId===connection.zernio?.accountId&&a.zernio?.profileId===connection.zernio?.profileId))throw new AppError(403,'会社の接続を確認してください');
   const apiKey=zernioSettings().key;if(!apiKey)throw new AppError(503,'広告の接続設定がありません');
   const response=await fetcher('https://zernio.com/api/v1/'+path,{headers:{Authorization:`Bearer ${apiKey}`},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});if(!response.ok)throw new AppError(502,'広告の接続を確認できません');const body=await response.text();if(body.length>1000000)throw new AppError(502,'広告データが大きすぎます');return JSON.parse(body) as T;
  }};
  if(['instagram/ad-accounts','instagram/ad-report','instagram/ad-campaigns'].includes(path)){
   const readServices:EngagementServices={store,sample:()=>false,request:async<T>(a:Actor,c:Account,p:string)=>svc.request<T>(a,c,p)};
   return json(await (path==='instagram/ad-accounts'?adAccounts:path==='instagram/ad-report'?adReport:adCampaigns)(actor,input,readServices));
  }
  if(path==='instagram/ads-plan'){const plan=saveAdsPlan(state,actor,input);overlay.plans.set(plan.id,{accountId:input.accountId,plan:structuredClone(plan)});return json({plan,localOnly:true})}
  if(input.action==='inspect')return json({delivery:await inspectAdDelivery(actor,input,svc)});
  if(input.action==='context')return json(await deliveryContext(actor,input,svc));
  if(input.action==='search')return json(await searchAdGeo(actor,input,svc));
  if(input.action!=='prepare')throw new AppError(403,'ローカルではMetaへの広告作成・配信は行いません');
  const delivery=await prepareAdDelivery(actor,input,svc),plan=state.accounts.find(a=>a.id===input.accountId)!.adsPlans!.find(p=>p.id===input.planId)!;overlay.plans.set(plan.id,{accountId:input.accountId,plan:structuredClone(plan)});return json({delivery,localOnly:true});
 }catch(e){return json({error:e instanceof AppError?e.message:'広告の確認を完了できませんでした'},e instanceof AppError?e.status:400)}
}
