import {adBudget} from "./ad-budget";
import {adCtas,specialAdCategories,blankMetaSettings,type AdCopy,type MetaAdSettings} from "./ad-creative";
import {assertMediaAvailable,ownedMediaPath} from "./media-policy";
import type {Media} from "./model";
import {adGoalMetrics,type AdGoal} from "./ad-goals";
import {adObjectives,regions,ageBands,interests} from './audience-options';
import {randomUUID} from 'node:crypto';
import {AppError,assertContentEditor,type Actor,type State} from './model';
export type AdsAdvice={creative?:AdCopy;summary:string;ideas:{title:string;approach:string;metric:string;watch:string}[];generatedAt:string};
export type AdsPlan={delivery?:import("./ads-delivery").AdDelivery;budgetType?:"daily"|"lifetime";totalBudget?:number|null;cover?:Media;creative?:AdCopy;metaSettings?:MetaAdSettings;goal?:AdGoal;targeting?:{regions:string[];ages:string[];interests:string[]};aiAdvice?:AdsAdvice;id:string;revision:number;title:string;objective:keyof typeof adObjectives|keyof typeof adGoalMetrics;budget:number;from:string;to:string;cpcLow:number;cpcHigh:number;cvrLow:number;cvrHigh:number;audience:string;destination:string;notes:string;updatedAt:string};
export type AdsAssumptions=Pick<AdsPlan,'budget'|'cpcLow'|'cpcHigh'|'cvrLow'|'cvrHigh'>;

function text(v:unknown,max:number,required=false){if(typeof v!=='string'||v.length>max||(required&&!v.trim()))throw new AppError(400,'入力内容を確認してください');return v.trim();}
function number(v:unknown,min:number,max:number){if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw new AppError(400,'予算・想定単価・率を確認してください');return v;}
function date(v:unknown){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw new AppError(400,'配信期間を確認してください');return v;}
export function saveAdsPlan(s:State,a:Actor,input:Record<string,unknown>){
 assertContentEditor(a);const account=s.accounts.find(x=>x.id===input.accountId&&!x.replacedBy&&['instagram','facebook'].includes(x.platform||'instagram'));if(!account)throw new AppError(404,'対象のInstagramが見つかりません');
 const plans=account.adsPlans||[],old=plans.find(p=>p.id===input.id);
 if(old?.delivery&&old.delivery.status!=='prepared')throw new AppError(409,'作成済みの広告は配信画面で確認してください。別の広告は新しい計画に保存してください');
 if(input.id&&!old)throw new AppError(404,'計画が見つかりません');
 if(input.revision!==(old?.revision||0))throw new AppError(409,'計画が更新されています。再読み込みしてください');
 if(!old&&plans.length>=20)throw new AppError(400,'保存できる広告計画は20件までです');
 const objective=input.objective as AdsPlan['objective'];if(!Object.hasOwn(adObjectives,objective)&&!Object.hasOwn(adGoalMetrics,objective))throw new AppError(400,'目的を選択してください');
 const targeting=input.targeting as AdsPlan['targeting'];
 if(targeting){for(const [key,options] of [['regions',regions],['ages',ageBands],['interests',interests]] as const){const values=targeting[key];if(!Array.isArray(values)||values.length>7||new Set(values).size!==values.length||values.some(v=>!options.includes(v)))throw new AppError(400,'地域・年代・興味を確認してください');}}
 let goal=old?.goal;
 if(input.goal!==undefined){
  const raw=input.goal as AdGoal;
  if(!raw||typeof raw!=="object"||Array.isArray(raw)||!Object.hasOwn(adGoalMetrics,raw.metric))throw new AppError(400,"目標の指標を選択してください");
  const optional=(v:unknown,min:number)=>v===null?null:number(v,min,1000000000);
  if(typeof raw.checkedOn!=="string")throw new AppError(400,"実績の確認日を入力してください");
  goal={metric:raw.metric,target:optional(raw.target,1),actual:optional(raw.actual,0),actualSpend:optional(raw.actualSpend,0),checkedOn:raw.checkedOn?date(raw.checkedOn):""};
 }

 if(Object.hasOwn(adGoalMetrics,objective)&&goal?.metric!==objective){
  goal={metric:objective as AdGoal['metric'],target:null,actual:null,actualSpend:goal?.actualSpend??null,checkedOn:goal?.checkedOn||''};
 }
 const budgetType=input.budgetType??old?.budgetType??"lifetime";
 if(!["daily","lifetime"].includes(String(budgetType)))throw new AppError(400,"予算の種類を確認してください");
 let cover=old?.cover;
 if(input.cover===null)cover=undefined;
 else if(input.cover!==undefined){
  const image=input.cover as Media;
  if(!image||typeof image!=="object"||typeof image.path!=="string"||!ownedMediaPath(s.workspace.id,image.path)||!image.path.endsWith(".jpg")||!assertMediaAvailable(s,image.path))throw new AppError(400,"この作業場所の画像を選択してください");
  if(typeof image.id!=="string"||!/^[-a-f0-9]{36}$/i.test(image.id)||!Number.isFinite(image.width)||!Number.isFinite(image.height)||image.width<=0||image.height<=0)throw new AppError(400,"画像を確認してください");
  cover={id:image.id,path:image.path,mime:"image/jpeg",width:image.width,height:image.height};
 }
 const creative=input.creative===undefined?old?.creative:validateAdCopy(input.creative);
 let metaSettings=old?.metaSettings;
 if(input.metaSettings!==undefined){
  const raw=input.metaSettings as MetaAdSettings,defaults=blankMetaSettings();
  if(!raw||typeof raw!=="object"||Array.isArray(raw))throw new AppError(400,"配信設定を確認してください");
  for(const [key,values] of Object.entries({purchaseType:["auction","reservation"],budgetLevel:["campaign","adset"],conversionLocation:["website","messages","form","phone","app"],optimization:["link_clicks","landing_page_views","reach","conversions","engagement","video_views"],gender:["all","male","female"],format:["image","video","carousel","collection"]})){
   if(!values.includes(String(raw[key as keyof MetaAdSettings])))throw new AppError(400,"配信設定を確認してください");
  }
  for(const key of ["abTest","advantageAudience","advantageCreative"] as const)if(typeof raw[key]!=="boolean")throw new AppError(400,"配信設定を確認してください");
  if(!Array.isArray(raw.specialCategories)||raw.specialCategories.length>4||raw.specialCategories.some(v=>!specialAdCategories.includes(v as never)))throw new AppError(400,"広告カテゴリを確認してください");
  metaSettings={...defaults,purchaseType:raw.purchaseType,budgetLevel:raw.budgetLevel,abTest:raw.abTest,specialCategories:[...new Set(raw.specialCategories)],conversionLocation:raw.conversionLocation,optimization:raw.optimization,gender:raw.gender,format:raw.format,advantageAudience:raw.advantageAudience,advantageCreative:raw.advantageCreative,language:text(raw.language,100),audienceNotes:text(raw.audienceNotes,1000),pixel:text(raw.pixel,100),utm:text(raw.utm,1000)};
 }
 const p:AdsPlan={budgetType:budgetType as "daily"|"lifetime",...(cover?{cover}:{}),...(creative?{creative}:{}),...(metaSettings?{metaSettings}:{}),...(goal?{goal}:{}),...(targeting?{targeting:structuredClone(targeting)}:{}),id:old?.id||randomUUID(),revision:(old?.revision||0)+1,title:text(input.title,100,true),objective,budget:number(input.budget,0,10000000),from:date(input.from),to:date(input.to),cpcLow:number(input.cpcLow??old?.cpcLow??100,.01,100000),cpcHigh:number(input.cpcHigh??old?.cpcHigh??200,.01,100000),cvrLow:number(input.cvrLow??old?.cvrLow??1,0,100),cvrHigh:number(input.cvrHigh??old?.cvrHigh??3,0,100),audience:text(input.audience,300),destination:text(input.destination,1000),notes:text(input.notes,2000),updatedAt:new Date().toISOString()};
 if(p.budget>0&&p.budget<100)throw new AppError(400,"予算は100円以上で入力してください");
 p.totalBudget=adBudget(p).total;
 if(p.from>p.to||(Date.parse(p.to)-Date.parse(p.from))/86400000>365||p.cpcLow>p.cpcHigh||p.cvrLow>p.cvrHigh)throw new AppError(400,'期間と想定値の下限・上限を確認してください');
 if(p.destination){let url:URL;try{url=new URL(p.destination)}catch{throw new AppError(400,'案内先のURLを確認してください')}if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw new AppError(400,'案内先のURLを確認してください');}
 account.adsPlans=[p,...plans.filter(x=>x.id!==p.id)];return p;
}

export function validateAdCopy(input:unknown):AdCopy{
 if(!input||typeof input!=="object"||Array.isArray(input))throw new AppError(400,"広告原稿を確認してください");
 const raw=input as AdCopy;
 if(!adCtas.includes(raw.cta))throw new AppError(400,"CTAを選択してください");
 return {primaryText:text(raw.primaryText,3000),headline:text(raw.headline,150),description:text(raw.description??"",500),visualBrief:text(raw.visualBrief??"",1500),cta:raw.cta};
}
