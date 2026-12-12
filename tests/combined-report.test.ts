import test from 'node:test';import assert from 'node:assert/strict';import {seed} from '../lib/seed';import {combinedReport,reportPlatforms} from '../lib/combined-report';
test('combined reports obey contracted platforms, exclude replaced accounts and keep missing metrics missing',()=>{
 const s=seed(),ig=s.accounts[0];s.accounts=[ig,{...ig,id:'tt',platform:'tiktok',username:'test'},{...ig,id:'old',replacedBy:ig.id}];s.workspace.accountLimits={instagram_accounts:1,tiktok_accounts:1,facebook_accounts:0};s.posts=[];s.metrics=[];
 assert.deepEqual(reportPlatforms(s),['instagram','tiktok']);const r=combinedReport(s,'2026-12');assert.equal(r.accounts.length,2);assert.equal(r.published,0);assert.equal(r.likes,null);s.workspace.accountLimits.tiktok_accounts=0;assert.deepEqual(reportPlatforms(s),['instagram']);
});

test('integrated metrics sum known cross-network counts and keep missing values unknown',async()=>{
 const {combinedActivityTotals,combinedPostTotals}=await import('../lib/combined-report');
 assert.deepEqual(combinedActivityTotals([{profile:76,followers:47,failed:false},{profile:4,followers:33,failed:false}],2),{profile:{value:80,known:2},followers:{value:80,known:2},partial:false});
 assert.deepEqual(combinedActivityTotals([{profile:null,followers:null,failed:true}],2),{profile:{value:null,known:0},followers:{value:null,known:0},partial:true});
 const s=seed();s.posts=[];s.metrics=[];const totals=combinedPostTotals(combinedReport(s,'2026-12'));assert.equal(totals.views,null);assert.equal(totals.reactions,null);
});

test('combined rates use paired observations and formats separate stories; month comparison excludes later days',async()=>{
 const {combinedDetail,combinedMonthComparison}=await import('../lib/combined-report');const s=seed(),a=s.accounts[0];const template=s.posts[0];s.posts=[{...template,id:'current',status:'published',publishedAt:'2026-12-04T11:00:00Z',placement:'story'},{...template,id:'prior',status:'published',publishedAt:'2026-11-04T11:00:00Z'},{...template,id:'later',status:'published',publishedAt:'2026-11-25T11:00:00Z'}];s.metrics=['views','likes','comments','shares'].map((key,i)=>({accountId:a.id,postId:'current',key,value:i===0?100:i===1?2:0,period:'lifetime',measuredOn:'2026-12-12',capturedAt:'2026-12-12T00:00:00Z'}));
 const now=Date.parse('2026-12-12T02:00:00Z'),d=combinedDetail(combinedReport(s,'2026-12',now));assert.equal(d.reactionRate.value,2);assert.equal(d.averages.averageViews,100);assert.equal(d.averages.averageReactions,2);assert.equal(d.topReactions[0].reactions,2);assert.equal(d.formats.find(f=>f.label==='ストーリーズ')?.averageViews,100);assert.equal(d.saveRate.value,null);assert.equal(d.formats.find(f=>f.label==='ストーリーズ')?.count,1);assert.equal(combinedMonthComparison(s,'2026-12',now).rows[0].previous,1);
});
