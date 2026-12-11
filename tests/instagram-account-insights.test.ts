import test from 'node:test';
import assert from 'node:assert/strict';
import {seed} from '../lib/seed';
import {instagramAccountInsights,normalizeAccountInsights,insightWindow} from '../lib/instagram-account-insights';
test('account metrics preserve zero, omit unavailable and invalid values rather than inventing totals',()=>{
 const r=normalizeAccountInsights({metrics:{profile_views:{total:386},website_clicks:{total:0},profile_links_taps:{total:12},accounts_engaged:{total:-1},replies:{total:'0'}},unavailableMetrics:[{metric:'profile_links_taps'}]},'2026-11','2026-11-01','2026-11-30');
 assert.equal(r.metrics[0].value,386);assert.equal(r.metrics[1].value,0);assert.equal(r.metrics[2].value,null);assert.equal(r.metrics[3].value,null);assert.equal(r.metrics[5].value,null);assert.ok(r.unavailable.includes('profile_links_taps'));
 assert.throws(()=>normalizeAccountInsights({},'2026-11','',''));
});
test('request is scoped to authorized account and profile and asks for range totals',async()=>{
 const a={...seed().accounts[0],platform:'instagram' as const,zernio:{accountId:'account',profileId:'profile'}};
 const r=await instagramAccountInsights(a,'2026-11',async <T>(route:string)=>{const u=new URL('https://zernio.com/api/v1/'+route);assert.equal(u.pathname,'/api/v1/analytics/instagram/account-insights');assert.equal(u.searchParams.get('accountId'),'account');assert.equal(u.searchParams.get('profileId'),'profile');assert.equal(u.searchParams.get('metricType'),'total_value');assert.equal(u.searchParams.get('fromDate'),'2026-11-01');assert.equal(u.searchParams.get('toDate'),'2026-11-30');return {metrics:{profile_views:{total:386}}} as T;});
 assert.equal(r.metrics[0].value,386);
 await assert.rejects(()=>instagramAccountInsights({...a,platform:'tiktok'},'2026-11',async()=>{throw Error('Must not call')}));
});
test('date selection is validated and current month stops at today',()=>{
 const now=Date.parse('2026-12-10T00:00:00Z');assert.deepEqual(insightWindow('2026-12',now),{fromDate:'2026-12-01',toDate:'2026-12-10'});assert.throws(()=>insightWindow('2026-13',now));assert.throws(()=>insightWindow('2027-01',now));
});
