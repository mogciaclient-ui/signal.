import {createHash} from "node:crypto";
import type {State,Account} from './model';
import {jstDay} from './model';
import {mergeZernioAnalytics,importedPostStart} from './zernio-sync';
import {zernioSettings} from './zernio-settings';
type Rows=Parameters<typeof mergeZernioAnalytics>[2];
const cache=new Map<string,{until:number;pending:Promise<Rows>}>();
/** Read-only enrichment of the local view. Never writes state or tokens upstream. */
export async function enrichLocalTikTok(state:State,request:typeof fetch=fetch,key=zernioSettings().key){
 if(!key)return;
 for(const account of state.accounts.filter(a=>a.platform==='tiktok'&&a.provider==='zernio'&&a.status==='connected'&&!a.replacedBy&&a.zernio)){
  const cacheKey=JSON.stringify([state.workspace.id,account.id,account.zernio!.accountId,account.zernio!.profileId]);
  let entry=cache.get(cacheKey);
  if(!entry||entry.until<=Date.now()){
   if(cache.size>=100)cache.delete(cache.keys().next().value!);
   const pending=read(account,state,key,request);
   entry={until:Date.now()+60000,pending};cache.set(cacheKey,entry);
   pending.catch(()=>{if(cache.get(cacheKey)?.pending===pending)cache.delete(cacheKey)});
  }
  const rows=await entry.pending;
  const existing=new Set(state.posts.map(p=>p.id));
  mergeZernioAnalytics(state,account,rows,undefined);
  for(const post of state.posts.filter(p=>p.accountId===account.id&&!existing.has(p.id))){
   const old=post.id,h=createHash('sha256').update(`${state.workspace.id}:${account.id}:${post.externalId}`).digest('hex');
   post.id=`${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;
   for(const metric of state.metrics)if(metric.accountId===account.id&&metric.postId===old)metric.postId=post.id;
  }
 }
}
async function read(account:Account,state:State,key:string,request:typeof fetch):Promise<Rows>{
 const fromDate=importedPostStart(state,account.id,jstDay(new Date(Date.now()-90*86400000)));
 const query=new URLSearchParams({profileId:account.zernio!.profileId,accountId:account.zernio!.accountId,platform:'tiktok',source:'all',fromDate,toDate:jstDay(),limit:'50'});
 const rows:Rows=[];
 for(let page=1;page<=5;page++){
  const response=await request(`https://zernio.com/api/v1/analytics?${query}&page=${page}`,{method:'GET',headers:{Authorization:`Bearer ${key}`},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error('TikTokの最新データを取得できませんでした');
  const data=await response.json() as {posts:Rows;pagination?:{pages:number}};
  if(!Array.isArray(data.posts))throw Error('TikTokの投稿データを読み取れませんでした');
  rows.push(...data.posts);if(page>=(data.pagination?.pages||1))break;
 }
 return rows;
}
