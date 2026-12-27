import {randomUUID} from 'node:crypto';
import {AppError,assertContentEditor,assertRole,demo,jstDay,type Actor,type Account,type State} from './model';
import {withState} from './store';
import {authorizeZernioAccount} from './zernio';
import {zernioSettings} from './zernio-settings';
import {signedMedia} from './platform';
import {ownedMediaPath,assertMediaAvailable} from './media-policy';
import type {AdsPlan} from './ads-plan';
import {adBudget} from './ad-budget';
export type AdGeo={id:string;name:string;type:'city'|'region'};
export type AdDelivery={id:string;version:number;planRevision:number;preparedAt:string;preparedBy:string;connectionId:string;profileId:string;adAccountId:string;pageId:string;instagramAccountId?:string;platform:'instagram'|'facebook';currency:'JPY';timezone:string;geo:AdGeo|null;ageMin:number;ageMax:number;category:'NONE'|'EMPLOYMENT'|'HOUSING'|'CREDIT';budgetTotal:number;payload:Record<string,unknown>;status:'prepared'|'creating'|'paused'|'activating'|'active'|'pausing'|'unknown';adId?:string;campaignId?:string;lastError?:string;updatedAt:string;remoteStatus?:string;metrics?:Record<string,number>;events:{actor:string;action:string;at:string}[]};
type Requester=<T>(actor:Actor,connection:Account,path:string,method?:'GET'|'POST'|'PUT',body?:unknown,key?:string)=>Promise<T>;
const request:Requester=async<T>(actor:Actor,connection:Account,path:string,method='GET',body?:unknown,key?:string)=>{
 await authorizeZernioAccount(actor,connection);
 if(demo()&&method!=='GET')throw new AppError(403,'確認環境から広告を配信できません');
 const response=await fetch('https://zernio.com/api/v1/'+path,{method,headers:{Authorization:`Bearer ${zernioSettings().key}`,'Content-Type':'application/json',...(key?{'Idempotency-Key':key}:{})},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(50000)});
 if(!response.ok){const detail=await response.json().catch(()=>({}));throw new AppError(response.status===403?403:response.status===429?429:502,detail.code==='ads_connection_read_only'?'広告の接続は閲覧専用です。配信権限で再接続してください':response.status===403?'広告を操作する権限を確認してください':response.status===429?'広告の処理が混み合っています。少し待って確認してください':'Metaへの広告操作を完了できませんでした。接続と広告設定を確認してください');}
 return await response.json() as T;
};
export type AdsDeliveryServices={store:typeof withState;request:Requester;image:(path:string)=>Promise<string>;sample:()=>boolean};
const services:AdsDeliveryServices={store:withState,request,image:signedMedia,sample:demo};
function target(s:State,a:Actor,id:unknown){if(s.workspace.id!==a.workspaceId)throw new AppError(403,'会社を確認してください');const item=s.accounts.find(x=>x.id===id&&!x.replacedBy&&['instagram','facebook'].includes(x.platform||'instagram')&&x.status==='connected');if(!item)throw new AppError(404,'接続中のInstagram・Facebookを選択してください');return item;}
function connection(account:Account){const c=account.adsConnection;if(!c)throw new AppError(409,'広告アカウントを接続してください');return {...account,zernio:{accountId:c.accountId,profileId:c.profileId}};}
function planFor(account:Account,id:unknown){const p=account.adsPlans?.find(p=>p.id===id);if(!p)throw new AppError(404,'保存した広告を選択してください');return p;}
const numericId=(id:unknown):id is string=>typeof id==='string'&&/^\d{1,30}$/.test(id);
function utcDate(value:unknown){if(typeof value!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw new AppError(400,'配信日を確認してください');return value;}
function audit(d:AdDelivery,a:Actor,action:string){d.updatedAt=new Date().toISOString();d.events=[...d.events.slice(-49),{actor:a.subject,action,at:d.updatedAt}];d.version++;}
function deliveryFor(p:AdsPlan){if(!p.delivery)throw new AppError(409,'配信内容を確認してください');return p.delivery;}
function requireVersion(d:AdDelivery,input:Record<string,unknown>){if(input.deliveryId!==d.id||input.version!==d.version)throw new AppError(409,'広告の状態が変わりました。読み込み直してください');}
function locked(d:AdDelivery){return ['creating','activating','pausing'].includes(d.status);}
async function saved(actor:Actor,input:Record<string,unknown>,svc:AdsDeliveryServices,write=false){return svc.store(actor,write,s=>{const account=target(s,actor,input.accountId);return {account:structuredClone(account),plan:structuredClone(planFor(account,input.planId))}});}
export async function deliveryContext(actor:Actor,input:Record<string,unknown>,svc=services){
 const account=await svc.store(actor,false,s=>structuredClone(target(s,actor,input.accountId)));
 if(!account.adsConnection)return {accounts:[],connected:false,canLaunch:['admin','owner','approver'].includes(actor.role),local:svc.sample()};
 const c=connection(account),remote=await svc.request<{accounts:{id:string;name:string;currency:string;timezoneName?:string;selectable?:boolean;minimumDailyBudget?:number}[]}>(actor,c,`ads/accounts?accountId=${encodeURIComponent(c.zernio!.accountId)}`);
 if(!Array.isArray(remote.accounts))throw new AppError(502,'広告アカウントを確認できません');
 return {connected:true,canLaunch:['admin','owner','approver'].includes(actor.role),local:svc.sample(),accounts:remote.accounts.filter(x=>(account.adsConnection?.adAccountIds||[]).includes(x.id)&&typeof x.id==='string'&&/^act_\d+$/.test(x.id)&&x.selectable!==false).map(x=>({id:x.id,name:account.pageName||account.username,currency:x.currency,timezoneName:x.timezoneName,minimumDailyBudget:x.minimumDailyBudget}))};
}
export async function searchAdGeo(actor:Actor,input:Record<string,unknown>,svc=services){
 const account=await svc.store(actor,false,s=>{assertContentEditor(actor);return structuredClone(target(s,actor,input.accountId))});
 if(typeof input.query!=='string'||!input.query.trim()||input.query.length>80)throw new AppError(400,'地域名を入力してください');
 const c=connection(account),q=new URLSearchParams({accountId:c.zernio!.accountId,q:input.query.trim(),dimension:'geo',geoType:'all',countryCode:'JP',locale:'ja_JP',limit:'20'});
 const r=await svc.request<{results:AdGeo[]}>(actor,c,`ads/targeting/search?${q}`);
 if(!Array.isArray(r.results))throw new AppError(502,'地域を検索できませんでした');
 return {results:r.results.filter(g=>['city','region'].includes(g.type)&&typeof g.id==='string'&&typeof g.name==='string').map(g=>({id:g.id,name:g.name,type:g.type}))};
}
export async function inspectAdDelivery(actor:Actor,input:Record<string,unknown>,svc=services){
 const {plan}=await saved(actor,input,svc);return plan.delivery||null;
}
export async function prepareAdDelivery(actor:Actor,input:Record<string,unknown>,svc=services){
 const {account,plan}=await saved(actor,input,svc);await svc.store(actor,false,()=>assertContentEditor(actor));
 if(plan.revision!==input.revision)throw new AppError(409,'保存内容が変わっています。広告を読み込み直してください');
 if(plan.delivery&&plan.delivery.status!=='prepared')throw new AppError(409,'この広告は作成済み、または結果の確認中です。配信状態を確認してください');
 const context=await deliveryContext(actor,input,svc),adAccount=context.accounts.find(a=>a.id===input.adAccountId);
 if(!adAccount||adAccount.currency!=='JPY'||adAccount.timezoneName!=='Asia/Tokyo')throw new AppError(400,'円建て・日本時間の広告アカウントを選択してください');
 const c=connection(account);
 const bound=await svc.request<{selectedPageId?:string}>(actor,c,`accounts/${c.zernio!.accountId}/facebook-page`);
 if(!numericId(bound.selectedPageId))throw new AppError(409,'広告用Facebookページを接続時に選択してください');
 let identity=account.externalId;
 if(!numericId(identity)&&account.zernio){const details=await svc.request<{account:{platformUserId?:string}}>(actor,c,`accounts/${account.zernio.accountId}`);identity=details.account?.platformUserId||'';}
 if(!numericId(identity))throw new AppError(409,'投稿先アカウントの識別情報を確認できません。接続を確認してください');
 const platform=account.platform==='facebook'?'facebook':'instagram';
 if(platform==='facebook'&&bound.selectedPageId!==identity)throw new AppError(403,'接続した広告ページが選択中のFacebookと一致しません');
 const category=input.category;if(plan.objective==='recruitment'&&category!=='EMPLOYMENT')throw new AppError(400,'採用の広告は「採用・雇用の案内」を選択してください');if(!['NONE','EMPLOYMENT','HOUSING','CREDIT'].includes(String(category)))throw new AppError(400,'広告の内容区分を選択してください');
 const min=input.ageMin,max=input.ageMax;
 if(!Number.isInteger(min)||!Number.isInteger(max)||Number(min)<18||Number(max)>65||Number(min)>Number(max))throw new AppError(400,'対象年齢を確認してください');
 if(category!=='NONE'&&(min!==18||max!==65))throw new AppError(400,'採用・住宅・金融の広告は年齢を限定せずに作成してください');
 let geo:AdGeo|null=null;
 if(input.geo){const g=input.geo as AdGeo;if(typeof g.name!=='string'||typeof g.id!=='string'||!['region','city'].includes(g.type))throw new AppError(400,'地域を検索して選択してください');const matches=await searchAdGeo(actor,{accountId:account.id,query:g.name},svc);geo=matches.results.find(x=>x.id===g.id&&x.type===g.type)||null;if(!geo)throw new AppError(400,'地域を検索し直してください');}
 const from=utcDate(plan.from),to=utcDate(plan.to);if(from<jstDay()||to<from||Date.parse(to)-Date.parse(from)>90*86400000)throw new AppError(400,'開始日を今日以降、期間を90日以内にしてください');
 const budget=adBudget(plan);if(!Number.isSafeInteger(plan.budget)||plan.budget<100||plan.budget>1000000||!budget.total)throw new AppError(400,'予算を100円〜100万円の整数で入力してください');
 if(plan.budgetType==='daily'&&adAccount.minimumDailyBudget!==undefined&&plan.budget<adAccount.minimumDailyBudget)throw new AppError(400,`日予算は${adAccount.minimumDailyBudget}円以上にしてください`);
 if(!plan.cover||!ownedMediaPath(actor.workspaceId,plan.cover.path)||!plan.cover.path.endsWith('.jpg'))throw new AppError(400,'広告用の画像を1枚追加してください');
 await svc.store(actor,false,s=>{if(!assertMediaAvailable(s,plan.cover!.path))throw new AppError(400,'画像を追加し直してください');});
 let destination:URL;try{destination=new URL(plan.destination)}catch{throw new AppError(400,'案内先URLを入力してください');}
 if(destination.protocol!=='https:'||destination.username||destination.password||!destination.hostname.includes('.'))throw new AppError(400,'公開されたHTTPSの案内先URLを入力してください');
 const copy=plan.creative;if(!copy?.headline.trim()||!copy.primaryText.trim())throw new AppError(400,'見出しとメインテキストを入力してください');
 const ctas:Record<string,string>={'詳しくはこちら':'LEARN_MORE','お問い合わせ':'CONTACT_US','応募する':'APPLY_NOW','予約する':'BOOK_TRAVEL','購入する':'SHOP_NOW','登録する':'SIGN_UP','ダウンロード':'DOWNLOAD'};
 if(!ctas[copy.cta])throw new AppError(400,'サイトへ移動するCTAを選択してください');
 const startDate=from===jstDay()?new Date(Date.now()+5*60000).toISOString():from;
 if(Date.parse(startDate)>Date.parse(to+'T23:59:59+09:00'))throw new AppError(400,'配信終了日を明日以降にしてください');
 const payload:Record<string,unknown>={accountId:c.zernio!.accountId,adAccountId:adAccount.id,name:plan.title,goal:'traffic',budgetAmount:plan.budget,budgetType:plan.budgetType||'lifetime',headline:copy.headline,body:copy.primaryText,linkUrl:destination.href,callToAction:ctas[copy.cta],pageId:bound.selectedPageId,...(platform==='instagram'?{instagramAccountId:identity}:{}),placements:{publisherPlatforms:[platform]},startDate,endDate:to,status:'PAUSED',campaignStatus:'PAUSED',adSetStatus:'ACTIVE',adStatus:'ACTIVE',...(category==='NONE'?{ageMin:min,ageMax:max}:{specialAdCategories:[category]}),...(geo?{[geo.type==='city'?'cities':'regions']:[{key:geo.id}]}:{countries:['JP']})};
 return svc.store(actor,true,s=>{assertContentEditor(actor);const current=planFor(target(s,actor,input.accountId),input.planId);if(current.revision!==plan.revision||current.delivery&&current.delivery.status!=='prepared')throw new AppError(409,'広告が変更されました');const now=new Date().toISOString();const delivery:AdDelivery={id:randomUUID(),version:1,planRevision:plan.revision,preparedAt:now,preparedBy:actor.subject,connectionId:c.zernio!.accountId,profileId:c.zernio!.profileId,adAccountId:adAccount.id,pageId:bound.selectedPageId!,...(platform==='instagram'?{instagramAccountId:identity}:{}),platform,currency:'JPY',timezone:'Asia/Tokyo',geo,ageMin:Number(min),ageMax:Number(max),category:category as AdDelivery['category'],budgetTotal:budget.total!,payload,status:'prepared',updatedAt:now,events:[{actor:actor.subject,action:'prepare',at:now}]};current.delivery=delivery;return structuredClone(delivery)});
}
function frozenConnection(account:Account,d:AdDelivery){const c=connection(account);if(c.zernio!.accountId!==d.connectionId||c.zernio!.profileId!==d.profileId)throw new AppError(409,'広告の接続先が変わりました');return c;}
function confirmLaunch(d:AdDelivery,input:Record<string,unknown>){if(input.confirm!==true||input.confirmBudget!==d.payload.budgetAmount||input.confirmTotal!==d.budgetTotal)throw new AppError(400,'配信内容と予算を確認してください');if(String(d.payload.endDate)<jstDay())throw new AppError(400,'配信期間が終了しています');}
export async function changeAdDelivery(actor:Actor,input:Record<string,unknown>,svc=services){
 const action=input.action;if(!['create','activate','pause','refresh'].includes(String(action)))throw new AppError(400,'広告の操作を確認してください');
 if(svc.sample()&&action!=='refresh')throw new AppError(403,'ローカルではMetaへの作成・配信は行いません');
 const claim=await svc.store(actor,true,s=>{
  const account=target(s,actor,input.accountId),p=planFor(account,input.planId),d=deliveryFor(p);
  if(action==='create')assertContentEditor(actor);else if(action!=='refresh')assertRole(actor,['owner','approver']);
  if(action==='refresh'){if(locked(d)&&Date.now()-Date.parse(d.updatedAt)<120000)throw new AppError(409,'操作中です。完了してから更新してください');return {account:structuredClone(account),delivery:structuredClone(d),noop:false};}
  requireVersion(d,input);
  if(action==='create'&&d.status==='paused'||action==='activate'&&d.status==='active'||action==='pause'&&d.status==='paused')return {account:structuredClone(account),delivery:structuredClone(d),noop:true};
  if(locked(d)||d.status==='unknown')throw new AppError(409,'直前の操作結果を確認してください。広告は再作成しません');
  if(action==='create'&&d.status!=='prepared'||action!=='create'&&!d.campaignId)throw new AppError(409,'先に広告を停止状態で作成してください');
  if(action==='create'||action==='activate'){if(p.revision!==d.planRevision)throw new AppError(409,'計画が変更されました。元の広告を確認してください');if(Date.now()-Date.parse(d.preparedAt)>24*3600000)throw new AppError(409,'確認から時間が経っています。配信内容を確認し直してください');}
  if(action==='activate')confirmLaunch(d,input);
  frozenConnection(account,d);d.status=action==='create'?'creating':action==='activate'?'activating':'pausing';audit(d,actor,String(action));
  return {account:structuredClone(account),delivery:structuredClone(d),noop:false};
 });
 if(claim.noop)return claim.delivery;
 const d=claim.delivery,c=frozenConnection(claim.account,d);
 let creationSent=false;
 try{
  let patch:Partial<AdDelivery>;
  if(action==='create'){
   const payload={...d.payload,imageUrl:await svc.image(claim.account.adsPlans!.find(p=>p.id===input.planId)!.cover!.path)};
   await svc.request(actor,c,'ads/create','POST',{...payload,validateOnly:true});
   creationSent=true;
   const result=await svc.request<{ad:{_id:string;platformCampaignId:string;platformAdAccountId:string;status?:string;creative?:{pageId?:string}}}>(actor,c,'ads/create','POST',payload,`signal-ad:${d.id}`);
   if(!result.ad||!/^\w{1,100}$/.test(result.ad._id)||!numericId(result.ad.platformCampaignId)||result.ad.platformAdAccountId!==d.adAccountId||result.ad.creative?.pageId&&result.ad.creative.pageId!==d.pageId)throw new AppError(502,'作成結果の所属を確認できません');
   patch={adId:result.ad._id,campaignId:result.ad.platformCampaignId,status:'paused',remoteStatus:result.ad.status||'paused',lastError:undefined};
  }else if(action==='refresh'){
   if(!d.adId)throw new AppError(409,'作成結果が不明です。管理者がMetaで照合してください。再作成はしません');
   const result=await svc.request<{ad:{_id:string;platformCampaignId:string;platformAdAccountId:string;status:string;metrics?:Record<string,unknown>}}>(actor,c,`ads/${encodeURIComponent(d.adId)}?live=true`);
   if(result.ad?._id!==d.adId||result.ad.platformCampaignId!==d.campaignId||result.ad.platformAdAccountId!==d.adAccountId)throw new AppError(403,'広告の所属が一致しません');
   const metrics:Record<string,number>={};for(const key of ['spend','impressions','reach','clicks','ctr','cpc','cpm']){const v=result.ad.metrics?.[key];if(typeof v==='number'&&Number.isFinite(v)&&v>=0)metrics[key]=v;}
   patch={status:result.ad.status==='paused'?'paused':['active','pending_review'].includes(result.ad.status)?'active':d.status==='unknown'?'unknown':d.status,remoteStatus:result.ad.status,metrics};
  }else{
   const status=action==='activate'?'active':'paused';
   const result=await svc.request<{platformCampaignStatus?:string;updated?:number;skipped?:number}>(actor,c,`ads/campaigns/${d.campaignId}/status`,'PUT',{status,platform:'facebook'},`signal-ad:${d.id}:${action}:${d.version}`);
   if(result.platformCampaignStatus!==status.toUpperCase())throw new AppError(502,'配信状態の反映を確認できません');
   patch={status:status==='active'?'active':'paused',remoteStatus:status,lastError:undefined};
  }
  return svc.store(actor,true,s=>{const current=deliveryFor(planFor(target(s,actor,input.accountId),input.planId));if(current.id!==d.id||current.version!==d.version)throw new AppError(409,'広告の状態が更新されました');Object.assign(current,patch);audit(current,actor,String(action)+'_confirmed');return structuredClone(current)});
 }catch(error){
  if(action!=='refresh')await svc.store(actor,true,s=>{const current=deliveryFor(planFor(target(s,actor,input.accountId),input.planId));if(current.id===d.id&&current.version===d.version){current.status=action==='create'&&!creationSent?'prepared':'unknown';current.lastError='操作結果を確認できません。状態を更新してから確認してください。';audit(current,actor,String(action)+'_unknown');}});
  throw error;
 }
}
