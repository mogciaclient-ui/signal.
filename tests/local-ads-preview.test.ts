import test from 'node:test';
import assert from 'node:assert/strict';
import {seed,DEMO_WORKSPACE} from '../lib/seed';
import {localAdsPreview} from '../lib/local-ads-preview';
function req(action:string,session=crypto.randomUUID()){return new Request('http://127.0.0.1:3100/api/ads/delivery',{method:'POST',headers:{host:'127.0.0.1:3100',origin:'http://127.0.0.1:3100',cookie:`signal-preview-session=${session}; signal-preview-workspace=${DEMO_WORKSPACE}`,'Content-Type':'application/json'},body:JSON.stringify({action})});}
test('local preview rejects advertising writes and never forwards a POST to production or Meta',async()=>{
 const calls:{url:string;method:string}[]=[],state={...seed(),role:'approver'};
 const fetcher=(async(url,options)=>{calls.push({url:String(url),method:options?.method||'GET'});return Response.json(state)}) as typeof fetch;
 for(const action of ['create','activate','pause']){const result=await localAdsPreview(req(action),fetcher);assert.equal(result.status,403);}
 assert.ok(calls.every(c=>c.url==='https://signal-tool.com/api/state'&&c.method==='GET'));
});
test('cross-origin local advertising requests are rejected before any authenticated upstream read',async()=>{
 const r=req('create');const bad=new Request(r,{headers:{host:'127.0.0.1:3100',origin:'https://attacker.invalid'}});const result=await localAdsPreview(bad,async()=>{throw Error('must not fetch')});assert.equal(result.status,403);
});

test('combined local ad reporting authenticates company state and uses only GET provider reads',async()=>{
 Object.assign(process.env,{NODE_ENV:'production',ZERNIO_API_KEY:'test-key',ZERNIO_WORKSPACE_ID:DEMO_WORKSPACE,ZERNIO_PROFILE_ID:'a'.repeat(24)});
 const state={...seed(),role:'viewer'},account=state.accounts[0];account.adsConnection={accountId:'b'.repeat(24),profileId:'a'.repeat(24),connectedAt:new Date().toISOString(),adAccountIds:["act_1"]};
 const calls:string[]=[];const fetcher=(async(url,options)=>{assert.ok(!options?.method||options.method==='GET');const value=String(url);calls.push(value);if(value==='https://signal-tool.com/api/state')return Response.json(state);if(value.includes('ads/accounts?'))return Response.json({accounts:[{id:'act_1',name:'Ads',currency:'JPY'}]});if(value.includes('ads/campaigns?'))return Response.json({campaigns:[{platformCampaignId:'1',platformAdAccountId:'act_1',campaignName:'Local view',status:'active',adCount:1}],pagination:{page:1,pages:1}});if(value.includes('ads/insights?'))return Response.json({data:[{campaign_id:'1',campaign_name:'Local view',publisher_platform:'facebook',spend:'10'}]});throw Error('Unexpected outbound destination')}) as typeof fetch;
 for(const path of ['ad-report','ad-campaigns']){const request=new Request('http://127.0.0.1:3100/api/instagram/'+path,{method:'POST',headers:{host:'127.0.0.1:3100',origin:'http://127.0.0.1:3100',cookie:`signal-preview-session=test; signal-preview-workspace=${DEMO_WORKSPACE}`,'Content-Type':'application/json'},body:JSON.stringify({accountId:account.id,adAccountId:'act_1',fromDate:'2026-12-01',toDate:'2026-12-14',placements:'all'})});const result=await localAdsPreview(request,fetcher);assert.equal(result.status,200);const data=await result.json();if(path==='ad-report')assert.equal(data.rows[0].publisher_platform,'facebook');else assert.equal(data.campaigns[0].status,'active')}
 assert.equal(calls.filter(c=>c==='https://signal-tool.com/api/state').length,2);
});
