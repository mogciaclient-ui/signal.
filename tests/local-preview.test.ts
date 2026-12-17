import {seed} from '../lib/seed';
import test from 'node:test';
import assert from 'node:assert/strict';
import {localPreview, previewEnabled} from '../lib/local-preview';
const request=(path:string,init?:RequestInit)=>new Request(`http://127.0.0.1:3100/api/${path}`,init);
test('preview never enabled in production or test',()=>{
 assert.equal(previewEnabled({NODE_ENV:'production',SIGNAL_READONLY_PREVIEW:'1'}),false);
 assert.equal(previewEnabled({NODE_ENV:'development',SIGNAL_READONLY_PREVIEW:'1'}),true);
});
test('all write and unlisted read routes fail closed without contacting production',async()=>{
 const fetcher=(async()=>{throw new Error('Must not contact upstream')}) as typeof fetch;
 for(const [method,path] of [['POST','posts'],['DELETE','posts/123'],['POST','sync'],['POST','ai/generate'],['GET','oauth/start'],['GET','management/organizations'],['GET','site-tracking/collect']]) assert.equal((await localPreview(request(path,{method}),fetcher)).status,403);
});
test('reads use fixed production URL and only preview cookies, without forwarding authorization',async()=>{
 let called=false;
 const result=await localPreview(request('state',{headers:{cookie:'signal-preview-session=token; signal-preview-workspace=workspace; signal-session=untrusted; unrelated=secret',authorization:'Bearer untrusted'}}),(async(url,init)=>{
  called=true;assert.equal(url,'https://signal-tool.com/api/state');const h=new Headers(init?.headers);assert.equal(h.get('Cookie'),'signal-session=token; signal-workspace=workspace');assert.equal(h.get('authorization'),null);assert.equal(init?.redirect,'error');return Response.json({posts:[]});
 }) as typeof fetch);
 assert.ok(called);assert.equal(result.headers.get('cache-control'),'no-store');assert.deepEqual(await result.json(),{posts:[]});
});
test('login is origin checked, body restricted, and cookie names isolated',async()=>{
 let called=false;
 const fetcher=(async(_url,init)=>{called=true;assert.equal(init?.body,JSON.stringify({idToken:'token'}));assert.equal(new Headers(init?.headers).get('Origin'),'https://signal-tool.com');const headers=new Headers();headers.append('set-cookie','signal-session=token; Secure; HttpOnly');headers.append('set-cookie','signal-workspace=workspace; Secure');headers.append('set-cookie','other=secret');return Response.json({ok:true},{headers});}) as typeof fetch;
 assert.equal((await localPreview(request('session',{method:'POST',body:'{}'}),fetcher)).status,403);assert.equal(called,false);
 const result=await localPreview(request('session',{method:'POST',headers:{Origin:'http://127.0.0.1:3100'},body:JSON.stringify({idToken:'token',extra:'discard'})}),fetcher);
 assert.equal(result.status,200);assert.deepEqual(result.headers.getSetCookie(),['signal-preview-session=token; Path=/; HttpOnly; SameSite=Strict','signal-preview-workspace=workspace; Path=/; HttpOnly; SameSite=Strict']);
});
test('nonloopback hosts, cross-site fetches and upstream redirects are rejected',async()=>{
 assert.equal((await localPreview(new Request('https://evil.invalid/api/state'))).status,403);
 assert.equal((await localPreview(request('state',{headers:{'sec-fetch-site':'cross-site'}}))).status,403);
 assert.equal((await localPreview(request('state'),(async()=>{throw new Error('redirect')}) as typeof fetch)).status,502);
});

test('normalized localhost URL accepts exact browser-facing loopback host, rejecting other hosts and ports',async()=>{
 const fetcher=(async()=>Response.json({ok:true})) as typeof fetch;
 const req=(host:string,origin:string)=>new Request('http://localhost:3100/api/session',{method:'POST',headers:{host,origin},body:JSON.stringify({idToken:'token'})});
 assert.equal((await localPreview(req('127.0.0.1:3100','http://127.0.0.1:3100'),fetcher)).status,200);
 assert.equal((await localPreview(req('127.0.0.1:3100','http://127.0.0.1:3101'),fetcher)).status,403);
 assert.equal((await localPreview(req('evil.invalid','http://evil.invalid'),fetcher)).status,403);
});

test('dashboard uses production state and current local layout instead of older dashboard response',async()=>{
 const state=seed();
 const result=await localPreview(request(`dashboard?accountId=${state.accounts[0].id}`),(async url=>{
  assert.equal(url,'https://signal-tool.com/api/state');return Response.json(state);
 }) as typeof fetch);
 assert.equal(result.status,200);const data=await result.json();
 assert.ok(Array.isArray(data.calendar));assert.ok(Array.isArray(data.stages));assert.ok(Array.isArray(data.formats));assert.ok(Array.isArray(data.chart));
 assert.equal(data.recentCount,state.posts.filter(p=>p.status==='published').length);
});

test('creator reads forward only approved fields and never allow connect or publish writes',async()=>{
 const req=new Request('http://127.0.0.1:3100/api/tiktok/creator',{method:'POST',headers:{origin:'http://127.0.0.1:3100'},body:JSON.stringify({accountId:'own-account',adAccountId:'ad-account',fromDate:'2026-12-01',toDate:'2026-12-10',danger:'discard'})});
 const result=await localPreview(req,(async(url,init)=>{assert.equal(url,'https://signal-tool.com/api/tiktok/creator');assert.equal(JSON.parse(String(init?.body)).danger,undefined);assert.equal(JSON.parse(String(init?.body)).accountId,'own-account');return Response.json({rows:[]})}) as typeof fetch);assert.equal(result.status,200);
 const denied=await localPreview(new Request('http://127.0.0.1:3100/api/instagram/ads-connect',{method:'POST',headers:{origin:'http://127.0.0.1:3100'},body:'{}'}),(async()=>{throw Error('Do not forward writes')}) as typeof fetch);assert.equal(denied.status,403);
});

test('local plan saves and deletion never send mutations upstream, preserve posts and isolate sessions',async()=>{
 const {blankStrategy}=await import('../lib/strategy');const state={...seed(),role:'owner'};const accountId=state.accounts[0].id;
 const headers={origin:'http://127.0.0.1:3100',cookie:'signal-preview-session=plan-edit-fixture'};
 const original=structuredClone(state);
 const fetcher=(async(url,init)=>{assert.equal(url,'https://signal-tool.com/api/state');assert.equal(init?.method,'GET');assert.equal(init?.body,undefined);return Response.json(state)}) as typeof fetch;
 const post=(route:string,body:object)=>localPreview(request(route,{method:'POST',headers,body:JSON.stringify(body)}),fetcher);
 const saved=await post('strategy',{...blankStrategy('2026-12'),accountId,objective:'ローカルの計画'});assert.equal(saved.status,200);const result=await saved.json();assert.equal(result.localOnly,true);
 const read=async(cookie=headers.cookie)=>{const r=await localPreview(request('state',{headers:{cookie}}),fetcher);return await r.json()};
 assert.equal((await read()).workspace.strategies.find((p:{month:string})=>p.month==='2026-12').objective,'ローカルの計画');
 assert.deepEqual((await read()).posts,original.posts);
 assert.deepEqual((await read('signal-preview-session=other-plan-session')).workspace.strategies,original.workspace.strategies);
 assert.equal((await post('strategy/delete',{accountId,month:'2026-12',revision:result.plan.revision})).status,200);
 assert.ok((await read()).workspace.strategies.find((p:{month:string})=>p.month==='2026-12').deletedAt);
 assert.deepEqual(state,original);
 const forged=await localPreview(request('strategy/delete',{method:'POST',headers:{...headers,origin:'https://evil.invalid'},body:'{}'}),fetcher);assert.equal(forged.status,403);
});

test('quick schedules and draft edits stay local, isolated and never publish or change existing posts',async()=>{
 const state={...seed(),role:'owner'},snapshot=structuredClone(state),accountId=state.accounts[0].id;
 const headers={origin:'http://127.0.0.1:3100',cookie:'signal-preview-session=quick-calendar-fixture'};
 const fetcher=(async(url,init)=>{assert.equal(url,'https://signal-tool.com/api/state');assert.equal(init?.method,'GET');assert.equal(init?.body,undefined);return Response.json(state)}) as typeof fetch;
 const post=async(path:string,body:object)=>localPreview(request(path,{method:'POST',headers,body:JSON.stringify(body)}),fetcher);
 const day=new Date(Date.now()+86400000*7).toISOString().slice(0,10);
 const created=await post('posts/plan',{accountId,requestId:crypto.randomUUID(),title:'ローカルの企画',date:day,time:'20:00',format:'image'});assert.equal(created.status,200);const result=await created.json();assert.equal(result.localOnly,true);
 const read=async(cookie=headers.cookie)=>{const r=await localPreview(request('state',{headers:{cookie}}),fetcher);return r.json()};
 assert.ok((await read()).posts.some((p:{id:string})=>p.id===result.post.id));assert.ok(!(await read('signal-preview-session=other-calendar-session')).posts.some((p:{id:string})=>p.id===result.post.id));
 const edited=await post('posts',{...result.post,caption:'制作中'});assert.equal(edited.status,200);assert.equal((await edited.json()).post.calendarOnly,false);
 assert.equal((await post('posts',{...state.posts[0],version:state.posts[0].version})).status,403);
 assert.equal((await post('posts',{...result.post,action:'schedule'})).status,403);
 assert.equal((await post(`posts/${result.post.id}/delete-draft`,{version:2})).status,200);
 assert.ok((await read()).posts.find((p:{id:string})=>p.id===result.post.id).deletedAt);assert.deepEqual(state,snapshot);
});

test('TikTok creator settings are read-only and only forward account and video fields',async()=>{
 const r=await localPreview(request('tiktok/creator',{method:'POST',headers:{origin:'http://127.0.0.1:3100'},body:JSON.stringify({accountId:'own',video:true,publish:true})}),(async(url,init)=>{assert.equal(url,'https://signal-tool.com/api/tiktok/creator');assert.deepEqual(JSON.parse(String(init?.body)),{accountId:'own',video:true});return Response.json({creator:{nickname:'TikTok'}})}) as typeof fetch);assert.equal(r.status,200);
});

test('TikTok account insights use authenticated state and cannot request a foreign account',async()=>{
 const state=seed();let calls=0;const response=await localPreview(request('tiktok/account-insights?accountId=foreign&month=2026-12'),(async(url,init)=>{calls++;assert.equal(url,'https://signal-tool.com/api/state');assert.equal(init?.method,'GET');return Response.json(state)}) as typeof fetch);assert.equal(response.status,403);assert.equal(calls,1);
});

test('local combined AI requires same-origin and editor permissions; never forwards an AI write to production',async()=>{
 const state={...seed(),role:'viewer'};let calls=0;const fetcher=(async(url,init)=>{calls++;assert.equal(url,'https://signal-tool.com/api/state');assert.equal(init?.method,'GET');assert.equal(init?.body,undefined);return Response.json(state)}) as typeof fetch;
 const body=JSON.stringify({month:'2026-12',question:'両SNSを分析して'});
 assert.equal((await localPreview(request('ai/combined-review',{method:'POST',headers:{origin:'https://evil.invalid'},body}),fetcher)).status,403);assert.equal(calls,0);
 assert.equal((await localPreview(request('ai/combined-review',{method:'POST',headers:{origin:'http://127.0.0.1:3100'},body}),fetcher)).status,403);assert.equal(calls,1);
});

test('local memo polling reads only state from production and rejects an absent job',async()=>{
 const state={...seed(),role:'owner'};const response=await localPreview(request('ai/production-memo?job=missing',{headers:{cookie:'signal-preview-session=memo-poll-test'}}),(async(url,init)=>{assert.equal(String(url),'https://signal-tool.com/api/state?job=missing');assert.equal(init?.method,'GET');assert.equal(init?.body,undefined);return Response.json(state)}) as typeof fetch);
 assert.equal(response.status,404);assert.match((await response.json()).error,/制作メモ/);
});
