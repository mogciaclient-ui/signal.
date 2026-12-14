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
