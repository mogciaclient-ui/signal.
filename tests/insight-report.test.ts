import test from 'node:test';import assert from 'node:assert/strict';import {seed} from '../lib/seed';import {insightReport,moveReportMonth,postReactions,themeComparison} from '../lib/insight-report';
const now=Date.parse('2026-12-10T00:00:00Z');
test('analysis month respects JST, account isolation, deleted posts and future observations',()=>{const s=seed(),id=s.accounts[0].id,base=s.posts[0];s.posts=[{...base,id:'inside',accountId:id,status:'published',publishedAt:'2026-10-31T15:00:00Z'},{...base,id:'before',accountId:id,status:'published',publishedAt:'2026-10-31T14:59:59Z'},{...base,id:'deleted',accountId:id,status:'published',publishedAt:'2026-11-05T00:00:00Z',deletedAt:'2026-12-01'},{...base,id:'foreign',accountId:'other',status:'published',publishedAt:'2026-11-05T00:00:00Z'}];s.metrics=[{accountId:id,postId:'inside',key:'reach',period:'lifetime',measuredOn:'2026-11-01',value:10,capturedAt:'2026-11-02T00:00:00Z'},{accountId:id,postId:'inside',key:'reach',period:'lifetime',measuredOn:'2026-11-01',value:99,capturedAt:'2027-01-01T00:00:00Z'}];const r=insightReport(s.posts,s.metrics,id,'2026-11',now);assert.equal(r.published,1);assert.equal(r.reach.value,10);assert.equal(r.saved.value,null);assert.equal(r.saveRate,null);assert.equal(r.topics[0].topic,'未分類');assert.equal(moveReportMonth('2026-12',1),'2027-01');});
test('save rate uses matched observations, concentration and theme shares use observed reach',()=>{const s=seed(),id=s.accounts[0].id,base=s.posts[0];s.posts=[1,2,3].map(n=>({...base,id:'p'+n,accountId:id,status:'published',publishedAt:'2026-11-05T00:00:00Z',classification:{topic:n===1?'地域':'仕事',purpose:'認知',source:'manual',revision:1,at:'2026-11-01'}}));s.metrics=[];const add=(post:string,key:string,value:number)=>s.metrics.push({accountId:id,postId:post,key,period:'lifetime',measuredOn:'2026-11-06',capturedAt:'2026-11-06T00:00:00Z',value});add('p1','reach',90);add('p1','saved',1);add('p1','views',180);add('p2','reach',10);add('p3','saved',9);const r=insightReport(s.posts,s.metrics,id,'2026-11',now);assert.equal(r.saveRate,100/90);assert.equal(r.saveRatePosts,1);assert.equal(r.topTwoShare,100);assert.equal(r.topics[0].share,90);assert.equal(r.frequency[0].value,2);assert.equal(r.views.known,1);});

test('reaction comparisons keep missing values distinct from zero and use the selected denominator',()=>{
 const s=seed(),id=s.accounts[0].id,base={...s.posts[0],status:'published' as const,publishedAt:'2026-11-05T00:00:00Z'};s.posts=[base];s.metrics=[];
 for(const [key,value] of Object.entries({reach:100,views:200,likes:10,comments:0,saved:2,shares:1}))s.metrics.push({accountId:id,postId:base.id,key,value,period:'lifetime',measuredOn:'2026-11-06',capturedAt:'2026-11-06T00:00:00Z'});
 const row=insightReport(s.posts,s.metrics,id,'2026-11',now).rows[0],r=postReactions(row);
 assert.equal(r.total,13);assert.equal(r.known,4);assert.equal(r.saveRate,2);assert.equal(r.shareRate,1);assert.equal(postReactions(row,'views').shareRate,.5);
 const missing=postReactions({...row,shares:null,saved:null,comments:null,likes:null});assert.equal(missing.total,null);assert.equal(missing.shareRate,null);assert.equal(missing.saveRate,null);
 assert.equal(postReactions({...row,reach:0}).saveRate,null);
});

test('theme rates use paired sums, preserve unknown and zero, and keep unclassified posts separate',()=>{
 const s=seed(),id=s.accounts[0].id,base=s.posts[0];
 s.posts=[1,2,3,4].map(n=>({...base,id:'theme-'+n,status:'published',publishedAt:'2026-11-05T00:00:00Z',...(n<4?{classification:{topic:n===3?'福利厚生':'社員紹介',purpose:'',source:'manual',revision:1,at:'2026-11-01'}}:{})}));s.metrics=[];
 const add=(n:number,key:string,value:number)=>s.metrics.push({accountId:id,postId:'theme-'+n,key,value,period:'lifetime',measuredOn:'2026-11-06',capturedAt:'2026-11-06T00:00:00Z'});
 add(1,'reach',100);add(1,'saved',10);add(1,'shares',0);add(2,'reach',900);add(2,'saved',0);add(3,'saved',8);add(4,'reach',50);
 const groups=themeComparison(insightReport(s.posts,s.metrics,id,'2026-11',now).rows),team=groups.find(g=>g.theme==='社員紹介')!,benefits=groups.find(g=>g.theme==='福利厚生')!;
 assert.equal(team.count,2);assert.equal(team.reach.value,1000);assert.equal(team.saveRate.value,1);assert.equal(team.shareRate.value,0);assert.equal(team.shareRate.known,1);
 assert.equal(benefits.reach.value,null);assert.equal(benefits.saveRate.value,null);assert.equal(groups.find(g=>g.theme==='')?.count,1);
});

test('all comparable posts are retained instead of truncating the frequency comparison at three',()=>{
 const s=seed(),id=s.accounts[0].id,base=s.posts[0];s.posts=[1,2,3,4,5].map(n=>({...base,id:'all-'+n,status:'published',publishedAt:'2026-11-05T00:00:00Z'}));s.metrics=[];
 for(let n=1;n<=5;n++)for(const [key,value] of Object.entries({reach:100,views:n*100}))s.metrics.push({accountId:id,postId:'all-'+n,key,value,period:'lifetime',measuredOn:'2026-11-06',capturedAt:'2026-11-06T00:00:00Z'});
 const report=insightReport(s.posts,s.metrics,id,'2026-11',now);assert.equal(report.frequency.length,5);assert.equal(report.ranked.length,5);assert.equal(report.reach.value,500);assert.equal(report.views.value,1500);
});
