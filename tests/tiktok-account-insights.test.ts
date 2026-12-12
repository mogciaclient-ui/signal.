import test from 'node:test';import assert from 'node:assert/strict';
import {seed} from '../lib/seed';
import {normalizeTikTokInsights,tiktokAccountInsights,tiktokWatchMetrics} from '../lib/tiktok-account-insights';
import {mergeZernioAnalytics} from '../lib/zernio-sync';
test('TikTok account metrics distinguish selected-period counts, live totals, missing and real zero',()=>{
 const result=normalizeTikTokInsights({metrics:{profile_views:{total:4},follower_count:{total:33},followers_gained:{total:0},likes_count:{total:165},video_count:{total:40},followers_lost:{total:3}},unavailableMetrics:[{metric:'followers_lost'}]},'2026-12','2026-12-01','2026-12-12');
 assert.equal(result.metrics.find(m=>m.key==='profile_views')?.value,4);assert.equal(result.metrics.find(m=>m.key==='follower_count')?.scope,'current');assert.equal(result.metrics.find(m=>m.key==='followers_gained')?.value,0);assert.equal(result.metrics.find(m=>m.key==='followers_lost')?.value,null);
 assert.throws(()=>normalizeTikTokInsights({},'2026-12','',''));
});
test('TikTok insight requests only the authorized platform account and bounded month',async()=>{
 const account={...seed().accounts[0],platform:'tiktok' as const,zernio:{accountId:'own',profileId:'profile'}};
 await tiktokAccountInsights(account,'2026-11',async <T>(route:string)=>{const u=new URL('https://zernio.com/api/v1/'+route);assert.equal(u.pathname,'/api/v1/analytics/tiktok/account-insights');assert.equal(u.searchParams.get('accountId'),'own');assert.equal(u.searchParams.get('profileId'),'profile');assert.equal(u.searchParams.get('toDate'),'2026-11-30');return {metrics:{}} as T});
 await assert.rejects(()=>tiktokAccountInsights({...account,platform:'instagram'},'2026-11',async()=>{throw Error('must not call')}));
});
test('TikTok watch metrics preserve milliseconds and fractional completion, rejecting placeholder zeros and foreign metrics',()=>{
 const s=seed(),account={...s.accounts[0],platform:'tiktok' as const,zernio:{accountId:'own',profileId:'profile'}};s.accounts=[account];s.posts=[];s.metrics=[];
 const row={postId:'p',platform:'tiktok',accountId:'own',status:'published',publishedAt:'2026-12-11T11:00:00Z',syncStatus:'synced',analytics:{views:93,igReelsVideoViewTotalTime:449000,igReelsAvgWatchTime:5830,completionRate:0.2078}};
 mergeZernioAnalytics(s,account,[row],undefined,'2026-12-12T00:00:00Z');const id=s.posts[0].id,now=Date.parse('2026-12-12T01:00:00Z');assert.deepEqual(tiktokWatchMetrics(s.metrics,account.id,id,now),{total:449000,average:5830,completion:0.2078});assert.deepEqual(tiktokWatchMetrics(s.metrics,'other',id,now),{total:null,average:null,completion:null});
 mergeZernioAnalytics(s,account,[{...row,postId:'unsupported',analytics:{igReelsVideoViewTotalTime:0,igReelsAvgWatchTime:0,completionRate:0}}],undefined,'2026-12-12T00:00:00Z');assert.equal(s.metrics.filter(m=>m.postId===s.posts[1].id).length,0);
 mergeZernioAnalytics(s,account,[{...row,postId:'real-zero',analytics:{igReelsVideoViewTotalTime:1000,completionRate:0}}],undefined,'2026-12-12T00:00:00Z');assert.equal(tiktokWatchMetrics(s.metrics,account.id,s.posts[2].id,now).completion,0);
});
