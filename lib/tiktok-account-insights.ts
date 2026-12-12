import {AppError,type Account,type Metric} from './model';
import {insightWindow,type AccountInsights} from './instagram-account-insights';
export const tiktokAccountDefinitions=[
 {key:'profile_views',label:'プロフィール閲覧',unit:'回',scope:'period'},
 {key:'followers_gained',label:'フォロワー増加',unit:'人',scope:'period'},
 {key:'followers_lost',label:'フォロワー減少',unit:'人',scope:'period'},
 {key:'follower_count',label:'フォロワー数',unit:'人',scope:'current'},
 {key:'likes_count',label:'累計いいね',unit:'件',scope:'current'},
 {key:'video_count',label:'投稿総数',unit:'本',scope:'current'},
] as const;
export type TikTokAccountInsights=Omit<AccountInsights,'metrics'>&{metrics:(AccountInsights['metrics'][number]&{scope:'period'|'current'})[]};
export function normalizeTikTokInsights(input:unknown,month:string,fromDate:string,toDate:string):TikTokAccountInsights{
 if(!input||typeof input!=='object'||Array.isArray(input))throw new AppError(502,'TikTokの分析データを読み取れませんでした');
 const raw=input as {metrics?:Record<string,{total?:unknown}>;unavailableMetrics?:{metric?:string}[]};
 if(!raw.metrics||typeof raw.metrics!=='object'||Array.isArray(raw.metrics))throw new AppError(502,'TikTokの分析データを読み取れませんでした');
 const unavailable=new Set((raw.unavailableMetrics||[]).map(m=>m.metric));
 const metrics=tiktokAccountDefinitions.map(m=>{const v=raw.metrics?.[m.key]?.total;return {...m,value:!unavailable.has(m.key)&&typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null}});
 return {month,fromDate,toDate,metrics,unavailable:metrics.filter(m=>m.value===null).map(m=>m.key)};
}
export async function tiktokAccountInsights(account:Account,month:string,request:<T>(route:string)=>Promise<T>){
 if(account.platform!=='tiktok'||account.replacedBy||!account.zernio?.accountId||!account.zernio.profileId)throw new AppError(409,'この接続のTikTok分析は利用できません');
 const {fromDate,toDate}=insightWindow(month);
 const query=new URLSearchParams({accountId:account.zernio.accountId,profileId:account.zernio.profileId,fromDate,toDate,metricType:'total_value',metrics:tiktokAccountDefinitions.map(m=>m.key).join(',')});
 return normalizeTikTokInsights(await request<unknown>(`analytics/tiktok/account-insights?${query}`),month,fromDate,toDate);
}
export function tiktokWatchMetrics(metrics:Metric[],accountId:string,postId:string,now:number){
 const latest=(key:string)=>{const v=metrics.filter(m=>m.accountId===accountId&&m.postId===postId&&m.key===key&&Date.parse(m.capturedAt)<=now).sort((a,b)=>b.capturedAt.localeCompare(a.capturedAt))[0]?.value;return typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null};
 const total=latest('watch_time_ms'),average=latest('average_watch_time_ms'),completion=latest('completion_rate');
 return {total,average,completion:completion!==null&&completion<=1?completion:null};
}
