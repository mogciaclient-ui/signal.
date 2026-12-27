import test from 'node:test';
import assert from 'node:assert/strict';
import {seed,DEMO_WORKSPACE} from '../lib/seed';
import {AppError,type Actor,type Account} from '../lib/model';
import {prepareAdDelivery,changeAdDelivery,deliveryContext,type AdsDeliveryServices} from '../lib/ads-delivery';
import {saveAdsPlan,type AdsPlan} from '../lib/ads-plan';
function fixture(){
 const s=seed(),a:Actor={subject:'customer',workspaceId:DEMO_WORKSPACE,role:'approver'},account=s.accounts[0],id=crypto.randomUUID(),from=new Date(Date.now()+86400000).toISOString().slice(0,10),to=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
 account.externalId='178414000000000';account.platform='instagram';account.status='connected';account.adsConnection={accountId:'a'.repeat(24),profileId:'b'.repeat(24),connectedAt:new Date().toISOString(),adAccountIds:["act_123"]};
 const plan:AdsPlan={id,revision:1,title:'サイト誘導',objective:'link_clicks',budgetType:'daily',budget:500,from,to,cpcLow:100,cpcHigh:200,cvrLow:1,cvrHigh:3,audience:'',destination:'https://example.com/contact',notes:'',updatedAt:new Date().toISOString(),cover:{id:crypto.randomUUID(),path:`workspaces/${DEMO_WORKSPACE}/${crypto.randomUUID()}.jpg`,mime:'image/jpeg',width:1080,height:1350},creative:{headline:'相談はこちら',primaryText:'会社のサービスを紹介します',cta:'詳しくはこちら',description:'',visualBrief:''}};
 account.adsPlans=[plan];
 const calls:{path:string;method:string;body?:Record<string,unknown>;key?:string}[]=[];
 const svc:AdsDeliveryServices={store:(async(actor,_write,fn)=>{if(actor.workspaceId!==s.workspace.id)throw new AppError(403,'会社');return fn(s)}) as AdsDeliveryServices['store'],sample:()=>false,image:async()=> 'https://storage.example.com/image.jpg',request:async<T>(_a:Actor,_c:Account,path:string,method:'GET'|'POST'|'PUT'='GET',body?:unknown,key?:string)=>{
  calls.push({path,method,body:body as Record<string,unknown>,key});
  if(path.startsWith('ads/accounts'))return {accounts:[{id:'act_123',name:'会社の広告',currency:'JPY',timezoneName:'Asia/Tokyo',minimumDailyBudget:100}]} as T;
  if(path.endsWith('/facebook-page'))return {selectedPageId:'12345'} as T;
  if(path.startsWith('ads/targeting/search'))return {results:[{id:'city1',name:'福岡市',type:'city'}]} as T;
  if(path==='ads/create')return ((body as {validateOnly?:boolean}).validateOnly?{status:'VALIDATED'}:{ad:{_id:'c'.repeat(24),platformCampaignId:'999',platformAdAccountId:'act_123',status:'paused',creative:{pageId:'12345'}}}) as T;
  if(path.endsWith('/status'))return {platformCampaignStatus:(body as {status:string}).status.toUpperCase(),updated:1} as T;
  if(path.startsWith('ads/'+ 'c'.repeat(24)))return {ad:{_id:'c'.repeat(24),platformCampaignId:'999',platformAdAccountId:'act_123',status:'active',metrics:{spend:120,clicks:5}}} as T;
  throw Error('unexpected '+path);
 }};
 const input={accountId:account.id,planId:id,revision:1,adAccountId:'act_123',ageMin:18,ageMax:65,category:'NONE'};
 const action=(kind:string)=>({accountId:account.id,planId:id,action:kind,deliveryId:plan.delivery?.id,version:plan.delivery?.version});
 return {s,a,account,plan,svc,calls,input,action};
}
test('image traffic ads are scoped to the selected identity and created paused with stable idempotency',async()=>{
 const f=fixture(),d=await prepareAdDelivery(f.a,f.input,f.svc);assert.equal(d.payload.goal,'traffic');assert.deepEqual(d.payload.placements,{publisherPlatforms:['instagram']});assert.equal(d.payload.instagramAccountId,f.account.externalId);assert.equal(d.budgetTotal,2000);
 const made=await changeAdDelivery(f.a,f.action('create'),f.svc);assert.equal(made.status,'paused');const writes=f.calls.filter(c=>c.method==='POST');assert.equal(writes.length,2);assert.equal(writes[0].body?.validateOnly,true);assert.equal(writes[1].body?.status,'PAUSED');assert.equal(writes[1].body?.campaignStatus,'PAUSED');assert.ok(writes[1].key);
 await changeAdDelivery(f.a,f.action('create'),f.svc);assert.equal(f.calls.filter(c=>c.method==='POST').length,2);
});
test('activation requires the exact reviewed version, budget, explicit confirmation and client authority',async()=>{
 const f=fixture();await prepareAdDelivery(f.a,f.input,f.svc);await changeAdDelivery(f.a,f.action('create'),f.svc);
 for(const input of [{...f.action('activate')},{...f.action('activate'),confirm:true,confirmBudget:1,confirmTotal:2000}])await assert.rejects(changeAdDelivery(f.a,input,f.svc));
 await assert.rejects(changeAdDelivery({...f.a,role:'operator'}, {...f.action('activate'),confirm:true,confirmBudget:500,confirmTotal:2000},f.svc),/権限/);
 const active=await changeAdDelivery(f.a,{...f.action('activate'),confirm:true,confirmBudget:500,confirmTotal:2000,campaignId:'foreign'},f.svc);assert.equal(active.status,'active');assert.equal(f.calls.at(-1)?.path,'ads/campaigns/999/status');
 const paused=await changeAdDelivery(f.a,{...f.action('pause'),campaignId:'foreign'},f.svc);assert.equal(paused.status,'paused');assert.equal(f.calls.at(-1)?.path,'ads/campaigns/999/status');
});
test('viewers, foreign companies/accounts and mismatched Facebook pages cannot prepare ads',async()=>{
 const f=fixture();await assert.rejects(prepareAdDelivery({...f.a,role:'viewer'},f.input,f.svc),/権限/);
 await assert.rejects(prepareAdDelivery({...f.a,workspaceId:crypto.randomUUID()},f.input,f.svc));
 await assert.rejects(prepareAdDelivery(f.a,{...f.input,accountId:crypto.randomUUID()},f.svc));
 await assert.rejects(prepareAdDelivery(f.a,{...f.input,adAccountId:'act_999'},f.svc));
 f.account.platform='facebook';await assert.rejects(prepareAdDelivery(f.a,f.input,f.svc),/一致/);
 assert.equal(f.calls.filter(c=>c.method==='POST').length,0);
});
test('a validation failure does not create anything and can be corrected; a lost create result never auto-creates a second ad',async()=>{
 const f=fixture(),original=f.svc.request;await prepareAdDelivery(f.a,f.input,f.svc);
 f.svc.request=async(a,c,path,method,body,key)=>{if((body as {validateOnly?:boolean})?.validateOnly)throw new AppError(403,'閲覧専用');return original(a,c,path,method,body,key)};
 await assert.rejects(changeAdDelivery(f.a,f.action('create'),f.svc),/閲覧専用/);assert.equal(f.plan.delivery?.status,'prepared');
 f.svc.request=async(a,c,path,method,body,key)=>{if(path==='ads/create'&&!(body as {validateOnly?:boolean})?.validateOnly)throw Error('timeout');return original(a,c,path,method,body,key)};
 await assert.rejects(changeAdDelivery(f.a,f.action('create'),f.svc));assert.equal(f.plan.delivery?.status,'unknown');const count=f.calls.length;await assert.rejects(changeAdDelivery(f.a,f.action('create'),f.svc));assert.equal(f.calls.length,count);
});
test('concurrent creates are serialized before provider calls',async()=>{
 const f=fixture();await prepareAdDelivery(f.a,f.input,f.svc);const input=f.action('create');const result=await Promise.allSettled([changeAdDelivery(f.a,input,f.svc),changeAdDelivery(f.a,input,f.svc)]);assert.equal(result.filter(r=>r.status==='fulfilled').length,1);assert.equal(f.calls.filter(c=>c.path==='ads/create'&&!c.body?.validateOnly).length,1);
});
test('expired periods, unsafe money, missing media, invalid geos and special-category age restrictions are rejected',async()=>{
 for(const kind of ['expired','decimal','media','geo','category']){const f=fixture();const input={...f.input,geo:undefined as unknown};if(kind==='expired')f.plan.from='2020-01-01';if(kind==='decimal')f.plan.budget=500.1;if(kind==='media')f.plan.cover!.path='workspaces/foreign/photo.jpg';if(kind==='geo')input.geo={id:'foreign',name:'福岡市',type:'city'};if(kind==='category'){input.category='EMPLOYMENT';input.ageMin=25;}await assert.rejects(prepareAdDelivery(f.a,input,f.svc));assert.equal(f.calls.filter(c=>c.method==='POST').length,0);}
});
test('created advertisements cannot be silently overwritten through plan saves',async()=>{
 const f=fixture();await prepareAdDelivery(f.a,f.input,f.svc);await changeAdDelivery(f.a,f.action('create'),f.svc);assert.throws(()=>saveAdsPlan(f.s,f.a,{...f.plan,accountId:f.account.id,title:'金額変更',budget:900}),/作成済み/);
});
test('read-only refresh verifies result ownership and returns only allowed measured metrics',async()=>{
 const f=fixture();await prepareAdDelivery(f.a,f.input,f.svc);await changeAdDelivery(f.a,f.action('create'),f.svc);const d=await changeAdDelivery(f.a,f.action('refresh'),f.svc);assert.deepEqual(d.metrics,{spend:120,clicks:5});assert.equal(d.status,'active');
});
test('local previews cannot call create or activate even when the user has authority',async()=>{
 const f=fixture();await prepareAdDelivery(f.a,f.input,f.svc);f.svc.sample=()=>true;const n=f.calls.length;await assert.rejects(changeAdDelivery(f.a,f.action('create'),f.svc),/ローカル/);assert.equal(f.calls.length,n);
 const c=await deliveryContext(f.a,f.input,f.svc);assert.equal(c.local,true);
});
test('Facebook ads bind the selected page and never silently add Instagram placements',async()=>{
 const f=fixture();f.account.platform='facebook';f.account.externalId='12345';const d=await prepareAdDelivery(f.a,f.input,f.svc);assert.deepEqual(d.payload.placements,{publisherPlatforms:['facebook']});assert.equal(d.payload.pageId,'12345');assert.equal(d.payload.instagramAccountId,undefined);
});
test('a plan change invalidates an earlier review and foreign refresh results are rejected',async()=>{
 const f=fixture();await prepareAdDelivery(f.a,f.input,f.svc);f.plan.revision++;await assert.rejects(changeAdDelivery(f.a,f.action('create'),f.svc),/変更/);f.plan.revision--;
 await changeAdDelivery(f.a,f.action('create'),f.svc);const original=f.svc.request;f.svc.request=async(a,c,path,method,body,key)=>path.startsWith('ads/'+ 'c'.repeat(24))?{ad:{_id:'c'.repeat(24),platformCampaignId:'foreign',platformAdAccountId:'act_999',status:'active'}} as never:original(a,c,path,method,body,key);
 await assert.rejects(changeAdDelivery(f.a,f.action('refresh'),f.svc),/所属/);assert.equal(f.plan.delivery?.status,'paused');
});
