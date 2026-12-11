import {adBudget} from '../lib/ad-budget';
import {blankMetaSettings} from '../lib/ad-creative';
import {adGoalProgress} from '../lib/ad-goals';
import test from 'node:test';import assert from 'node:assert/strict';import {seed,DEMO_WORKSPACE} from '../lib/seed';import {saveAdsPlan} from '../lib/ads-plan';import {simulateAds} from '../lib/ads-simulation';
const actor={subject:'owner',workspaceId:DEMO_WORKSPACE,role:'owner' as const};
function fixture(){const s=seed();return {s,input:{accountId:s.accounts[0].id,revision:0,title:'採用広告',objective:'recruitment',budget:30000,from:'2026-12-01',to:'2026-12-31',cpcLow:100,cpcHigh:200,cvrLow:1,cvrHigh:3,audience:'福岡の求職者',destination:'https://example.com/jobs',notes:''}}}
test('budget estimates combine conservative and optimistic assumptions without inventing benchmarks',()=>{assert.deepEqual(simulateAds({budget:30000,cpcLow:100,cpcHigh:200,cvrLow:1,cvrHigh:3}),{clicks:{low:150,high:300},conversions:{low:1,high:9}});assert.equal(simulateAds({budget:30000,cpcLow:100,cpcHigh:200,cvrLow:0,cvrHigh:0}).conversions.high,0)});
test('plans persist per account, update revisions and preserve other plans',()=>{const {s,input}=fixture();const p=saveAdsPlan(s,actor,input);assert.equal(s.accounts[0].adsPlans?.[0].id,p.id);const next=saveAdsPlan(s,actor,{...input,id:p.id,revision:1,budget:50000});assert.equal(next.revision,2);assert.equal(s.accounts[0].adsPlans?.length,1);assert.equal(s.accounts[0].adsPlans?.[0].budget,50000);assert.throws(()=>saveAdsPlan(s,actor,{...input,id:p.id,revision:1}),/更新/)});
test('plan saves reject foreign accounts, viewers, invalid rates, dates, URLs and non-finite numbers',()=>{for(const changes of [{accountId:'foreign'},{cpcLow:300},{cvrHigh:101},{budget:Infinity},{from:'2026-02-30'},{to:'2025-01-01'},{destination:'javascript:alert(1)'}]){const {s,input}=fixture();assert.throws(()=>saveAdsPlan(s,actor,{...input,...changes}));assert.equal(s.accounts[0].adsPlans,undefined)}const {s,input}=fixture();assert.throws(()=>saveAdsPlan(s,{...actor,role:'viewer'},input));});

test('ad goals persist actuals and targets without generating forecasts',()=>{
 const {s,input}=fixture();const goal={metric:'applications',target:10,actual:4,actualSpend:12000,checkedOn:'2026-12-10'};
 const plan=saveAdsPlan(s,actor,{...input,goal});assert.deepEqual(plan.goal,goal);
 assert.deepEqual(adGoalProgress(30000,plan.goal),{achievement:40,budgetUsage:40,costPerResult:3000});
 const updated=saveAdsPlan(s,actor,{...input,id:plan.id,revision:plan.revision,title:'改訂'});assert.deepEqual(updated.goal,goal);
 assert.deepEqual(adGoalProgress(30000,{...plan.goal!,actual:0,actualSpend:0}),{achievement:0,budgetUsage:0,costPerResult:null});
 assert.deepEqual(adGoalProgress(30000),{achievement:null,budgetUsage:null,costPerResult:null});
});
test('ad goals reject invalid metrics, missing fields, negative values and invalid confirmation dates',()=>{
 for(const change of [{metric:'unknown'},{target:0},{target:Infinity},{actual:-1},{actualSpend:-1},{checkedOn:'2026-02-30'},{actual:undefined}]){
  const {s,input}=fixture();assert.throws(()=>saveAdsPlan(s,actor,{...input,goal:{metric:'reach',target:null,actual:null,actualSpend:null,checkedOn:'',...change}}));assert.equal(s.accounts[0].adsPlans,undefined);
 }
});

test('daily and lifetime budgets have inclusive period totals and legacy plans retain their meaning',()=>{
 const {s,input}=fixture();
 const p=saveAdsPlan(s,actor,{...input,budgetType:'daily',budget:1000,totalBudget:1});
 assert.equal(p.totalBudget,31000);assert.deepEqual(adBudget(p),{days:31,total:31000,daily:1000});
 const legacy=adBudget({budget:31000,from:'2026-12-01',to:'2026-12-31'});assert.equal(legacy.total,31000);assert.equal(legacy.daily,1000);
 assert.equal(adBudget({...p,from:'2026-02-01',to:'2026-02-28'}).total,28000);
 assert.equal(adBudget({...p,from:'2026-12-04',to:'2026-12-04'}).total,1000);
});
test('ad image and copy are saved within the workspace and untrusted URL fields are discarded',()=>{
 const {s,input}=fixture(),path='workspaces/'+DEMO_WORKSPACE+'/'+crypto.randomUUID()+'.jpg',cover={id:crypto.randomUUID(),path,mime:'image/jpeg',width:1080,height:1080,url:'https://untrusted.invalid'};
 const creative={primaryText:'会社の紹介',headline:'働く環境',description:'説明',cta:'詳しくはこちら',visualBrief:'オフィスの写真'};
 const plan=saveAdsPlan(s,actor,{...input,cover,creative,metaSettings:blankMetaSettings()});
 assert.equal(plan.cover?.path,path);assert.equal(plan.cover?.url,undefined);assert.equal(plan.creative?.headline,'働く環境');
 assert.throws(()=>saveAdsPlan(s,actor,{...input,id:plan.id,revision:plan.revision,cover:{...cover,path:'workspaces/'+crypto.randomUUID()+'/'+crypto.randomUUID()+'.jpg'}}));
 assert.throws(()=>saveAdsPlan(s,actor,{...input,id:plan.id,revision:plan.revision,creative:{...creative,cta:'invalid'}}));
});
test('Meta setting notes use allowlisted values and are not delivery instructions',()=>{
 const {s,input}=fixture();assert.throws(()=>saveAdsPlan(s,actor,{...input,metaSettings:{...blankMetaSettings(),purchaseType:'invalid'}}));
 assert.throws(()=>saveAdsPlan(s,actor,{...input,metaSettings:{...blankMetaSettings(),specialCategories:['invalid']}}));
});

test('purpose metrics replace a separate metric selection and do not relabel old results',()=>{
 const {s,input}=fixture();
 const first=saveAdsPlan(s,actor,{...input,objective:'applications',goal:{metric:'applications',target:null,actual:4,actualSpend:12000,checkedOn:'2026-12-10'}});
 assert.equal(first.objective,'applications');assert.equal(first.goal?.actual,4);
 const changed=saveAdsPlan(s,actor,{...input,id:first.id,revision:first.revision,objective:'inquiries'});
 assert.equal(changed.goal?.metric,'inquiries');assert.equal(changed.goal?.actual,null);assert.equal(changed.goal?.actualSpend,12000);
});
