import {AppError,jstDay,type Account} from './model';
export const accountInsightDefinitions=[
 {key:'profile_views',label:'プロフィールアクセス',unit:'回'},
 {key:'website_clicks',label:'ウェブサイトへのクリック',unit:'回'},
 {key:'profile_links_taps',label:'プロフィールのリンクタップ',unit:'回'},
 {key:'accounts_engaged',label:'反応したアカウント',unit:'件'},
 {key:'total_interactions',label:'合計インタラクション',unit:'件'},
 {key:'replies',label:'返信',unit:'件'},
] as const;
export type AccountInsights={month:string;fromDate:string;toDate:string;metrics:{key:string;label:string;unit:string;value:number|null}[];unavailable:string[];followers?:{value:number|null;asOf:string|null}};
export function insightWindow(month:string,now=Date.now()){
 if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)||month>jstDay(new Date(now)).slice(0,7))throw new AppError(400,'対象月を確認してください');
 const end=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).toISOString().slice(0,10);
 return {fromDate:month+'-01',toDate:end<jstDay(new Date(now))?end:jstDay(new Date(now))};
}
export function normalizeAccountInsights(input:unknown,month:string,fromDate:string,toDate:string):AccountInsights{
 if(!input||typeof input!=='object'||Array.isArray(input))throw new AppError(502,'アカウントの分析データを読み取れませんでした');
 const raw=input as {metrics?:Record<string,{total?:unknown}>;unavailableMetrics?:{metric?:string}[]};
 if(!raw.metrics||typeof raw.metrics!=='object'||Array.isArray(raw.metrics))throw new AppError(502,'アカウントの分析データを読み取れませんでした');
 const unavailable=new Set((raw.unavailableMetrics||[]).map(m=>m.metric));
 const metrics=accountInsightDefinitions.map(m=>{const v=raw.metrics?.[m.key]?.total;return {...m,value:!unavailable.has(m.key)&&typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null}});
 return {month,fromDate,toDate,metrics,unavailable:metrics.filter(m=>m.value===null).map(m=>m.key)};
}
export function normalizeInstagramFollowers(input:unknown,fromDate:string,toDate:string):{value:number|null;asOf:string|null}{
 const missing={value:null,asOf:null};
 if(!input||typeof input!=='object'||Array.isArray(input))return missing;
 const raw=input as {metrics?:{follower_count?:{values?:{date?:unknown;value?:unknown}[]}};unavailableMetrics?:{metric?:string}[]};
 if(raw.unavailableMetrics?.some(m=>m.metric==='follower_count'))return missing;
 const values=raw.metrics?.follower_count?.values;
 if(!Array.isArray(values))return missing;
 const latest=values.filter((v):v is {date:string;value:number}=>typeof v?.date==='string'&&/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v.date)&&new Date(v.date+'T00:00:00Z').toISOString().slice(0,10)===v.date&&v.date>=fromDate&&v.date<=toDate&&typeof v.value==='number'&&Number.isSafeInteger(v.value)&&v.value>=0).sort((a,b)=>b.date.localeCompare(a.date))[0];
 return latest?{value:latest.value,asOf:latest.date}:missing;
}
export async function instagramAccountInsights(account:Account,month:string,request:<T>(route:string)=>Promise<T>){
 if((account.platform||'instagram')!=='instagram'||account.replacedBy||!account.zernio?.accountId||!account.zernio.profileId)throw new AppError(409,'この接続のアカウント全体の分析はまだ利用できません');
 const {fromDate,toDate}=insightWindow(month);
 const query=new URLSearchParams({accountId:account.zernio.accountId,profileId:account.zernio.profileId,fromDate,toDate,metricType:'total_value',metrics:accountInsightDefinitions.map(m=>m.key).join(',')});
 const followerQuery=new URLSearchParams({accountId:account.zernio.accountId,profileId:account.zernio.profileId,fromDate,toDate,metricType:'time_series',metrics:'follower_count'});
 const [activity,history]=await Promise.allSettled([request<unknown>(`analytics/instagram/account-insights?${query}`),request<unknown>(`analytics/instagram/follower-history?${followerQuery}`)]);
 // An unavailable follower history must not hide otherwise available profile metrics.
 if(activity.status==='rejected')throw activity.reason;
 const result=normalizeAccountInsights(activity.value,month,fromDate,toDate);
 const followers=normalizeInstagramFollowers(history.status==='fulfilled'?history.value:null,fromDate,toDate);
 if(followers.value===null)result.unavailable.push('follower_count');
 return {...result,followers};
}
