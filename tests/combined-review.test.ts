import test from 'node:test';import assert from 'node:assert/strict';
import {seed} from '../lib/seed';import {jstDay,type AIRequest,type Actor} from '../lib/model';
import {combinedReviewContext} from '../lib/combined-review';import {localCombinedReview,localCombinedReviewConfig} from '../lib/local-combined-review';
function fixture(){const s=seed(),ig=s.accounts[0],tt={...ig,id:'tt',platform:'tiktok' as const,username:'TikTok検証',tokenEncrypted:'NEVER_SEND_TOKEN'};s.accounts=[{...ig,tokenEncrypted:'NEVER_SEND_TOKEN'},tt];s.posts=s.posts.filter(p=>p.status==='published');s.posts.push({...s.posts[0],id:'tt-post',accountId:tt.id,title:'TikTokの発信'});s.workspace.accountLimits={instagram_accounts:1,tiktok_accounts:1,facebook_accounts:0};return s}
test('combined review evidence includes both contracted networks without credentials or foreign workspace state',()=>{
 const s=fixture(),month=jstDay().slice(0,7),ctx=combinedReviewContext(s,month,'来月の役割を提案して',[]);assert.deepEqual(ctx.channels.map(c=>c.platform),['instagram','tiktok']);assert.ok(ctx.channels.every(c=>c.posts.length));assert.ok(ctx.channels.every(c=>c.posts.every(p=>p.format)));assert.ok(!JSON.stringify(ctx).includes('NEVER_SEND_TOKEN'));
 s.workspace.accountLimits!.tiktok_accounts=0;assert.throws(()=>combinedReviewContext(s,month,'質問',[]));
});
test('local combined generation uses both SNS, enforces roles and budget, and never changes source state',async()=>{
 const s=fixture(),snapshot=structuredClone(s),actor:Actor={subject:'local',workspaceId:s.workspace.id,role:'owner'},month=jstDay().slice(0,7);let ledger:Record<string,AIRequest[]>={},calls=0;
 const services={load:()=>structuredClone(ledger),save:(value:Record<string,AIRequest[]>)=>{ledger=structuredClone(value)},ready:()=>true,complete:async (_op:unknown,_deep:unknown,prompt:string)=>{calls++;const ctx=JSON.parse(prompt);assert.equal(ctx.scope,'combined');assert.equal(ctx.channels.length,2);assert.ok(ctx.integratedAnalysis.rates.reaction);assert.equal(ctx.integratedAnalysis.previousPeriod.previousMonth.length,7);assert.ok(Array.isArray(ctx.integratedAnalysis.mostViewedPosts));assert.equal(ctx.accountActivity[0].profile,76);return {value:{text:'InstagramとTikTokで見せ方を分けて試しましょう'},inputTokens:100,outputTokens:100}}};
 const read=async()=>[{platform:'instagram',profile:76}];const result=await localCombinedReview(s,actor,{month,question:'役割を提案して'},services,read);assert.match(result.text,/TikTok/);assert.equal(calls,1);assert.equal(result.localOnly,true);assert.deepEqual(s,snapshot);assert.equal(localCombinedReviewConfig(s,services).usage.requests,1);
 await assert.rejects(()=>localCombinedReview(s,{...actor,role:'viewer'},{month,question:'質問'},services,read));await assert.rejects(()=>localCombinedReview(s,{...actor,workspaceId:'foreign'},{month,question:'質問'},services,read));
 ledger[s.workspace.id]=Array.from({length:20},(_,i)=>({...ledger[s.workspace.id][0],id:String(i)}));await assert.rejects(()=>localCombinedReview(s,actor,{month,question:'質問'},services,read),/上限/);assert.equal(calls,1);
});

test('combined AI receives the same rates, comparison and top posts as the report view',async()=>{
 const {combinedDetail,combinedMonthComparison,combinedReport}=await import('../lib/combined-report');const s=fixture(),month=jstDay().slice(0,7),ctx=combinedReviewContext(s,month,'反応率と前月比較から提案して',[]),detail=combinedDetail(combinedReport(s,month));
 assert.deepEqual(ctx.integratedAnalysis.rates.reaction,detail.reactionRate);assert.deepEqual(ctx.integratedAnalysis.rates.save,detail.saveRate);assert.deepEqual(ctx.integratedAnalysis.rates.share,detail.shareRate);assert.deepEqual(ctx.integratedAnalysis.previousPeriod.rows,combinedMonthComparison(s,month).rows);assert.deepEqual(ctx.integratedAnalysis.mostViewedPosts.map(p=>p.title),detail.topPosts.map(r=>r.post.title));assert.ok(!JSON.stringify(ctx.integratedAnalysis).includes('NEVER_SEND_TOKEN'));
});
