import {socialUrl} from "./social-routing";
import {accountPlatform} from "./accounts";
import {aiConfiguration,completeAI} from "./ai-provider";
import {requestMemo,runMemo,memoJob,publicMemoJob,editMemo} from "./production-memo-job";
import {localAdsPreview,localAdsPaths,overlayLocalAds} from './local-ads-preview';
import {localCombinedReview,localCombinedReviewConfig} from "./local-combined-review";
import {enrichLocalTikTok} from "./local-social-preview";
import {addPostPlan} from "./quick-post-plan";
import {saveDraft} from "./workflow";
import {deleteDraft} from "./delete-draft";
import {tiktokAccountInsights} from "./tiktok-account-insights";
import {instagramAccountInsights} from "./instagram-account-insights";
import {zernioSettings} from "./zernio-settings";
import {dashboardData} from "./dashboard";
import {createHash} from "node:crypto";
import {saveStrategy,deleteStrategy} from "./strategy";
import {findAccountPlan,plansForAccount} from "./accounts";
import {publicStrategy} from "./public-strategy";
import {AppError,type Actor,type StrategyPlan,type State,type Post} from "./model";
/** Development-only bridge. Never forwards arbitrary URLs or write operations. */
const origin = 'https://signal-tool.com';
const reads = new Set(['public-config', 'access', 'state', 'dashboard', 'notifications', 'reports', 'reports/settings', 'ai/strategy-job', 'ai/config', 'instagram/account-insights', 'tiktok/account-insights','ai/combined-review-config','ai/production-memo']);
const readPosts = new Set(['instagram/ad-accounts','instagram/ad-campaigns','instagram/ad-report','tiktok/creator']);
const sessionCookies = new Map([['signal-session', 'signal-preview-session'], ['signal-workspace', 'signal-preview-workspace']]);
// Local-only plan edits expire with the development process/session. No upstream writes.
const localMemoNotices=new Map<string,{at:number;items:{id:string;label:string;title:string;url:string}[];pending:boolean}>();
const strategyOverlays=new Map<string,{at:number;plans:Map<string,{accountId:string;plan:StrategyPlan}>;posts?:Map<string,Post>}>();
function overlayState(state:State,session:string){
 if(!session)return null;
 const key=createHash('sha256').update(session+'\0'+state.workspace.id).digest('hex');
 for(const [id,value]of strategyOverlays)if(value.at<Date.now()-86400000)strategyOverlays.delete(id);
 const overlay=strategyOverlays.get(key);
 for(const item of overlay?.plans.values()||[]){const old=findAccountPlan(state,item.plan.month,item.accountId)||plansForAccount(state,item.accountId,true).find(p=>p.month===item.plan.month);state.workspace.strategies=[...(state.workspace.strategies||[]).filter(p=>p!==old),structuredClone(item.plan)];}
 for(const post of overlay?.posts?.values()||[]){state.posts=[...state.posts.filter(p=>p.id!==post.id),structuredClone(post)];}
 return key;
}
export function previewEnabled(env = process.env) {
  return env.NODE_ENV === 'development' && env.SIGNAL_READONLY_PREVIEW === '1';
}
export async function localPreview(req: Request, fetcher: typeof fetch = fetch): Promise<Response> {
  const url = new URL(req.url);
  const json = (body: unknown, status = 200) => Response.json(body, {status, headers: {'Cache-Control': 'no-store'}});
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || req.headers.get('sec-fetch-site') === 'cross-site') return json({error: 'ローカルからのみ利用できます'}, 403);
  const path = url.pathname.slice('/api/'.length);
  if(localAdsPaths.has(path))return localAdsPreview(req,fetcher);
  const localStrategy=req.method==='POST'&&['strategy','strategy/delete'].includes(path);
  const localPost=req.method==='POST'&&(path==='posts/plan'||path==='posts'||/^posts\/[a-f0-9-]{36}\/delete-draft$/.test(path));
  const localMemo=req.method==='POST'&&['ai/production-memo','production-memo/edit'].includes(path);
  const localMemoRead=req.method==='GET'&&path==='ai/production-memo';
  const localMutation=localStrategy||localPost||localMemo;
  const localAI=req.method==='POST'&&path==='ai/combined-review';
  const login = path === 'session' && req.method === 'POST';
  const readPost = req.method === 'POST' && readPosts.has(path);
  const select = path === 'workspaces/select' && req.method === 'POST';
  // Next.js may normalize req.url to localhost while the browser uses 127.0.0.1.
  // Validate the browser-facing Host, retaining an exact origin and port match.
  const host = req.headers.get('host') || url.host;
  const localHost = /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(host);
  const browserOrigin = `${url.protocol}//${host}`;
  if (!localHost || ((login || select || readPost || localMutation || localAI) && req.headers.get('origin') !== browserOrigin)) return json({error: 'このリクエストは許可されていません'}, 403);
  if (!(req.method === 'GET' && reads.has(path)) && !login && !select && !readPost && !localMutation && !localAI) return json({error: 'ローカルでは閲覧のみ利用できます。保存・削除・投稿・同期は本番へ送信しません'}, 403);
  const cookie = req.headers.get('cookie') || '';
  const cookieValues = new Map(cookie.split(';').map(s => {const i=s.indexOf('=');return [s.slice(0,i).trim(),s.slice(i+1)];}));
  const headers = new Headers({'Accept': 'application/json'});
  const forwardedCookies = [...sessionCookies].flatMap(([remote, local]) => {
    const value = cookieValues.get(local);
    return value && /^[A-Za-z0-9._~-]+$/.test(value) ? [`${remote}=${value}`] : [];
  });
  if (forwardedCookies.length) headers.set('Cookie', forwardedCookies.join('; '));
  let body: string | undefined;
  if (login || select || readPost || localMutation || localAI) {
    const maxBody=localMutation?256000:16384;
    if (Number(req.headers.get('content-length')) > maxBody) return json({error: 'リクエストが大きすぎます'}, 413);
    const raw = await req.text();
    if (raw.length > maxBody) return json({error: 'リクエストが大きすぎます'}, 413);
    try {
      const input = JSON.parse(raw);
      if((localMutation||localAI)&&input&&typeof input==='object'&&!Array.isArray(input))body=JSON.stringify(input);
      if (login && typeof input.idToken === 'string' && input.idToken.length <= 12000) body = JSON.stringify({idToken: input.idToken});
      if (select && typeof input.workspaceId === 'string' && /^[a-f0-9-]{36}$/i.test(input.workspaceId)) body = JSON.stringify({workspaceId: input.workspaceId});
      if (readPost && input && typeof input === 'object' && typeof input.accountId === 'string') {
        const keys=['instagram/ad-accounts','tiktok/creator'].includes(path)?['accountId']:['accountId','adAccountId','fromDate','toDate','cursor','placements','page'];
        const safe=Object.fromEntries(keys.filter(key=>typeof input[key]==='string'&&input[key].length<=2000).map(key=>[key,input[key]]));
        if(safe.accountId)body=JSON.stringify(path==='tiktok/creator'?{...safe,video:input.video===true}:safe);
      }

    } catch { /* Return only a safe input error. */ }
    if (!body) return json({error: 'ログイン情報・表示先を確認してください'}, 400);
    headers.set('Content-Type', 'application/json');
    headers.set('Origin', origin);
  }
  try {
    const upstreamPath = localMutation||localMemoRead||localAI||path==='ai/combined-review-config'||['dashboard', 'instagram/account-insights', 'tiktok/account-insights'].includes(path) ? 'state' : path;
    const upstreamQuery = ['dashboard', 'instagram/account-insights', 'tiktok/account-insights'].includes(path) ? '' : url.search;
    const response = await fetcher(`${origin}/api/${upstreamPath}${upstreamQuery}`, {method: localMutation||localAI?'GET':req.method, headers, body:localMutation||localAI?undefined:body, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000)});
    if (!response.headers.get('content-type')?.includes('application/json')) return json({error: '本番のデータ取得に失敗しました'}, 502);
    let data = await response.text();
    if (data.length > 20 * 1024 * 1024) return json({error: '取得データが大きすぎます'}, 502);
    if(response.ok&&(localMutation||localMemoRead||localAI||path==='ai/combined-review-config'||['state','dashboard','instagram/account-insights','tiktok/account-insights'].includes(path))){
      const state=JSON.parse(data) as State&{role:Actor['role']};
      if(state.workspace&&Array.isArray(state.accounts)){
        if(localAI||['state','dashboard'].includes(path))await enrichLocalTikTok(state,fetcher);
        const overlayKey=overlayState(state,cookieValues.get('signal-preview-session')||'');
        overlayLocalAds(state,cookieValues.get('signal-preview-session')||'');
        if(localAI||path==='ai/combined-review-config'){
          try{return json(localAI?await localCombinedReview(state,{subject:'local-preview',workspaceId:state.workspace.id,role:state.role},JSON.parse(body!)):localCombinedReviewConfig(state))}
          catch(e){return json({error:e instanceof AppError?e.message:'総合分析を完了できませんでした'},e instanceof AppError?e.status:502)}
        }
        if(localMemo||localMemoRead){
          if(!overlayKey)return json({error:'ログインしてください'},401);
          const session=cookieValues.get('signal-preview-session')||'';
          const noticeKey=createHash('sha256').update(session+'\0'+(cookieValues.get('signal-preview-workspace')||'')).digest('hex');
          const store:typeof import('./store').withState=async<T>(actor:Actor,mutate:boolean,fn:(s:State)=>T|Promise<T>)=>{overlayState(state,session);const result=await fn(state);if(mutate){const entry=strategyOverlays.get(overlayKey)||{at:Date.now(),plans:new Map(),posts:new Map<string,Post>()};entry.at=Date.now();for(const plan of state.workspace.strategies||[])if(plan.accountId)entry.plans.set(plan.accountId+':'+plan.month,{accountId:plan.accountId,plan:structuredClone(plan)});entry.posts??=new Map();for(const post of state.posts)if(post.productionMemoJob||post.productionMemo)entry.posts.set(post.id,structuredClone(post));strategyOverlays.set(overlayKey,entry);if(localMemoNotices.size>=50&&!localMemoNotices.has(noticeKey))localMemoNotices.delete(localMemoNotices.keys().next().value!);const holders=[...(state.workspace.strategies||[]),...state.posts];localMemoNotices.set(noticeKey,{at:Date.now(),items:holders.flatMap(p=>p.productionMemoJob?.status==='complete'?[{id:p.productionMemoJob.id,label:'制作メモができました',title:p.productionMemoJob.month,url:socialUrl(accountPlatform(state.accounts.find(a=>a.id===p.productionMemoJob!.accountId)),'id' in p?`/studio/new?edit=${p.id}`:`/strategy?month=${p.productionMemoJob.month}`,p.productionMemoJob.accountId)}]:[]).slice(0,30),pending:holders.some(p=>p.productionMemoJob&&['queued','running'].includes(p.productionMemoJob.status))});}return result};
          const actor:Actor={subject:'local-preview',workspaceId:state.workspace.id,role:state.role};
          try{
            if(req.method==='GET'){const j=memoJob(state,url.searchParams.get('job')||'');if(!j)throw new AppError(404,'制作メモが見つかりません');const p=state.workspace.strategies?.find(p=>p.productionMemoJob?.id===j.id),post=state.posts.find(p=>p.productionMemoJob?.id===j.id);return json({job:publicMemoJob(j),plan:p?publicStrategy(p):undefined,post:post?{...post,productionMemoJob:undefined}:undefined,localOnly:true})}
            if(!['admin','owner','editor','operator'].includes(state.role))throw new AppError(403,'制作メモの編集権限がありません');
            const input=JSON.parse(body!);
            if(path==='production-memo/edit'){const r=await store(actor,true,s=>editMemo(s,actor,input));return json({plan:publicStrategy(r.plan),localOnly:true})}
            if(!aiConfiguration().ready)throw new AppError(503,'制作メモの生成にはAIの接続設定が必要です');
            const result=await store(actor,true,s=>requestMemo(s,actor,input));
            void runMemo({...actor,system:true},result.job.id,{store,complete:completeAI,ready:()=>aiConfiguration().ready}).catch(()=>{});
            return json({job:publicMemoJob(result.job),post:result.post?{...result.post,productionMemoJob:undefined}:undefined,localOnly:true});
          }catch(e){return json({error:e instanceof AppError?e.message:'制作メモを作れませんでした'},e instanceof AppError?e.status:502)}
        }
        if(localMutation){
          if(!overlayKey||!['admin','owner','editor','operator'].includes(state.role))return json({error:'計画を変更する権限がありません'},403);
          try{
            const input=JSON.parse(body!);
            if(localPost){
              if(!strategyOverlays.has(overlayKey)&&strategyOverlays.size>=50)strategyOverlays.delete(strategyOverlays.keys().next().value!);
              const entry=strategyOverlays.get(overlayKey)||{at:Date.now(),plans:new Map(),posts:new Map<string,Post>()};
              entry.posts??=new Map();
              const actor:Actor={subject:'local-preview',workspaceId:state.workspace.id,role:state.role};
              const id=path.endsWith('/delete-draft')?path.split('/')[1]:input.id;
              if(path!=='posts/plan'&&(!entry.posts.has(id)||input.action))throw new AppError(403,'ローカルで追加した予定だけ編集・削除できます');
              let post:Post;
              if(path==='posts/plan')post=addPostPlan(state,actor,input);
              else if(path==='posts')post=saveDraft(state,actor,input,input.version);
              else{deleteDraft(state,actor,id,input.version);post=state.posts.find(p=>p.id===id)!;}
              entry.at=Date.now();entry.posts.set(post.id,structuredClone(post));strategyOverlays.set(overlayKey,entry);
              return json({post,deleted:!!post.deletedAt,localOnly:true});
            }
            if(typeof input.accountId!=='string')throw new AppError(400,'SNSアカウントを選択してください');const actor:Actor={subject:'local-preview',workspaceId:state.workspace.id,role:state.role};
            const plan=path==='strategy/delete'?deleteStrategy(state,actor,input):saveStrategy(state,actor,input);
            if(!strategyOverlays.has(overlayKey)&&strategyOverlays.size>=50)strategyOverlays.delete(strategyOverlays.keys().next().value!);
            const entry=strategyOverlays.get(overlayKey)||{at:Date.now(),plans:new Map()};
            entry.at=Date.now();entry.plans.set(input.accountId+':'+plan.month,{accountId:input.accountId,plan:structuredClone(plan)});strategyOverlays.set(overlayKey,entry);
            return json(path==='strategy/delete'?{ok:true,localOnly:true}:{plan:publicStrategy(plan),localOnly:true});
          }catch(error){return json({error:error instanceof AppError?error.message:'計画の変更を確認してください'},error instanceof AppError?error.status:400)}
        }
        data=JSON.stringify(state);
      }else if(localMutation)return json({error:'ワークスペースを読み込めませんでした'},502);
    }
    if (['instagram/account-insights','tiktok/account-insights'].includes(path) && response.ok) {
      const state = JSON.parse(data) as State;
      const account = state.accounts?.find(a => a.id === url.searchParams.get('accountId'));
      if (!account) return json({error: '表示するSNSアカウントを選択してください'}, 403);
      const key = zernioSettings().key;
      if (!key) return json({error: 'SNS分析の接続設定がありません'}, 503);
      try {
        const result = await (path.startsWith('tiktok/')?tiktokAccountInsights:instagramAccountInsights)(account, url.searchParams.get('month') || '', async <T>(route:string) => {
          const r = await fetcher(`https://zernio.com/api/v1/${route}`, {headers:{Authorization:`Bearer ${key}`},method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
          if (!r.ok) throw new Error('provider');
          return await r.json() as T;
        });
        return json(result);
      } catch { return json({error: 'アカウント全体の指標を取得できませんでした。接続権限・取得期間を確認してください'}, 502); }
    }
    if (path === 'dashboard' && response.ok) {
      const state = JSON.parse(data) as State;
      const accountId = url.searchParams.get('accountId') || '';
      if (!state.accounts?.some(account => account.id === accountId)) return json({error: '表示するSNSアカウントを選択してください'}, 400);
      data = JSON.stringify(dashboardData(state, {subject: 'local-preview', workspaceId: state.workspace.id, role: 'viewer'}, accountId));
    }
    if(path==='notifications'&&response.ok){const key=createHash('sha256').update((cookieValues.get('signal-preview-session')||'')+'\0'+(cookieValues.get('signal-preview-workspace')||'')).digest('hex'),local=localMemoNotices.get(key);if(local&&local.at>Date.now()-86400000){const remote=JSON.parse(data);data=JSON.stringify({...remote,items:[...new Map([...local.items,...(remote.items||[])].map(item=>[item.id,item])).values()].slice(0,30),pending:remote.pending||local.pending})}}
    if (path === 'ai/config' && response.ok) data = JSON.stringify({...JSON.parse(data), ready: false, readOnly: true,productionMemoReady:aiConfiguration().ready});
    // Do not pass through upstream headers, cookies or redirects wholesale.
    const result = new Response(data, {status: response.status, headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store'}});
    if ((login || select) && response.ok) {
      for (const value of response.headers.getSetCookie()) {
        const first = value.split(';')[0]; const index = first.indexOf('=');
        const local = sessionCookies.get(first.slice(0, index));
        if (local) result.headers.append('Set-Cookie', `${local}=${first.slice(index+1)}; Path=/; HttpOnly; SameSite=Strict`);
      }
    }
    return result;
  } catch { return json({error: '本番に接続できませんでした。時間をおいて再度お試しください'}, 502); }
}
