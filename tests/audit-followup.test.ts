import test from 'node:test';
import assert from 'node:assert/strict';
import {unrepliedComments} from '../lib/comment-status';
import {studioReadiness} from '../lib/studio-readiness';
import {metricCoverage} from '../lib/metric-coverage';
import {seed} from '../lib/seed';
import {blankStrategy,saveStrategy,strategyBrief} from '../lib/strategy';

test('reply counts distinguish complete unreplied threads from incomplete or unknown authors',()=>{
 assert.deepEqual(unrepliedComments([{from:{username:'visitor'},replies:[],repliesHasMore:false}],'@owner',false),{count:1,partial:false});
 assert.deepEqual(unrepliedComments([{from:{username:'visitor'},replies:[]}],'owner',false),{count:null,partial:true});
 assert.deepEqual(unrepliedComments([{replies:[],repliesHasMore:false}],'owner',false),{count:null,partial:true});
 assert.deepEqual(unrepliedComments([{from:{username:'visitor'},replies:[{from:{username:'OWNER'}}]}],'owner',false),{count:0,partial:false});
 assert.deepEqual(unrepliedComments([{from:{username:'visitor'},replies:[],repliesHasMore:false}],'owner',true),{count:1,partial:true});
});

test('publishing readiness reports all blocking fields and permits an empty caption',()=>{
 const input={mediaCount:1,format:'image',caption:'',when:'later' as const,at:'2026-12-20T20:00',connected:true,tiktokReady:true,now:Date.parse('2026-12-19T00:00Z')};
 assert.deepEqual(studioReadiness(input),{});
 assert.deepEqual(Object.keys(studioReadiness({...input,mediaCount:0,caption:'#a #b #c #d #e #f',at:'2026-12-18T20:00',connected:false,tiktokReady:false})).sort(),['at','caption','connection','media','tiktok']);
 assert.ok(studioReadiness({...input,format:'carousel'}).media);
 assert.deepEqual(studioReadiness({...input,when:'now',at:''}),{});
 assert.equal(studioReadiness({...input,caption:'#a #b #c #d #e'}).caption,undefined);
});

test('coverage catches missing views even with reach, scopes accounts, and does not require TikTok saves',()=>{
 const state=seed(),account=state.accounts[0],post=state.posts[0];
 state.posts=[{...post,status:'published',publishedAt:'2026-12-01T00:00:00Z'}];
 const metric=(key:string)=>({accountId:account.id,postId:post.id,key,period:'lifetime' as const,measuredOn:'2026-12-02',capturedAt:'2026-12-02T00:00:00Z',value:100});
 state.metrics=['reach','saved'].map(metric);
 assert.equal(metricCoverage(state,[account.id],'2026-12',Date.parse('2026-12-15'))[0].missing,1);
 assert.deepEqual(metricCoverage(state,['another-company'],'2026-12'),[]);
 account.platform='tiktok';state.metrics=['views','likes','comments','shares'].map(metric);
 assert.equal(metricCoverage(state,[account.id],'2026-12',Date.parse('2026-12-15'))[0].missing,0);
 state.posts[0].deletedAt='2026-12-03T00:00:00Z';
 assert.equal(metricCoverage(state,[account.id],'2026-12',Date.parse('2026-12-15'))[0].published,0);
});

test('resaving legacy joined purposes migrates the array without invalidating an unchanged AI brief',()=>{
 const state=seed(),actor={subject:'owner',workspaceId:state.workspace.id,role:'owner' as const};
 const legacy={...blankStrategy('2099-09'),cta:'プロフィールを見る / 投稿を保存する',monthlyPosts:2};
 const saved=saveStrategy(state,actor,legacy);
 assert.deepEqual(saved.purposes,['プロフィールを見る','投稿を保存する']);
 assert.equal(strategyBrief(saved),strategyBrief({...saved,purposes:undefined}));
 const again=saveStrategy(state,actor,saved);
 assert.deepEqual(again.purposes,saved.purposes);
 assert.equal(again.monthlyPosts,2);
});
