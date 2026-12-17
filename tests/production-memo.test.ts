import test from 'node:test';
import assert from 'node:assert/strict';
import {seed} from '../lib/seed';
import {blankStrategy,saveStrategy} from '../lib/strategy';
import {aiUsage} from '../lib/ai';
import {requestMemo,runMemo,editMemo} from '../lib/production-memo-job';
import {addMemoTags,replaceCaptionHook,parseProductionMemo,memoText,type MemoType} from '../lib/production-memo';
import {saveDraft} from '../lib/workflow';
import type {Actor} from '../lib/model';
import type {withState} from '../lib/store';
function value(type:MemoType='feed',id='1'){id=id.slice(0,8);
 return {common:{goal:'保存してもらう',audience:'導入を検討する総務担当者',keyMessage:'初めての人が確認したいポイント',strengths:['相談のしやすさ'],cta:'保存して見返してください',avoid:['成果を言い切らない']},caption:{hooks:[`確認したいこと${id}`,`まず知りたいこと${id}`,`相談の前に${id}`],outline:['よくある疑問','確認すること','呼びかけ'],mustInclude:[],hashtags:['#相談','#仕事'],lengthGuide:'300〜600文字'},reel:type==='reel'?{durationSec:30,scenes:[{from:0,to:3,visual:'顔のアップ',telop:'確認していますか？',narration:''},{from:3,to:30,visual:'画面とまとめ',telop:'保存して見返す',narration:''}],shotList:['顔のアップ','画面録画'],editNotes:['テロップは下20%を避ける','2〜3秒ごとにカット'],coverText:'相談の前に'}:null,carousel:type==='feed'||type==='carousel'?{pages:Array.from({length:type==='feed'?1:5},(_,i)=>({headline:`確認事項${i+1}`,content:'［実績の数字を入れる］',imageNotes:'写真と短い見出し'}))}:null,story:type==='story'?{pages:[{content:'気になることは？',connection:'答えへつなぐ',sticker:'質問箱'}]}:null};
}
function fixture(count=4){
 const state=seed(),actor:Actor={subject:'owner',workspaceId:state.workspace.id,role:'owner'},accountId=state.accounts[0].id;
 const plan=saveStrategy(state,actor,{...blankStrategy('2099-09'),accountId,monthlyPosts:count,slots:Array.from({length:count},(_,i)=>({id:crypto.randomUUID(),date:`2099-09-${String(i+1).padStart(2,'0')}`,format:i===1?'video':'image',theme:`テーマ${i}`,title:`投稿${i}`,note:''}))});
 const store:typeof withState=async(_actor,_mutate,fn)=>await fn(state);
 return {state,actor,accountId,plan,store,worker:{...actor,system:true}};
}
const completion=async(_operation:unknown,_deep:unknown,prompt:string)=>{const data=JSON.parse(prompt);return {value:{items:data.targets.map((t:{id:string;type:MemoType})=>({id:t.id,memo:value(t.type,t.id)}))},inputTokens:100,outputTokens:500}};
test('a whole month is chunked in the background and charged once; reading does not charge',async()=>{
 const f=fixture(8);let calls=0;const {job}=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,all:true});
 assert.equal(aiUsage(f.state).requests,1);
 await runMemo(f.worker,job.id,{store:f.store,ready:()=>true,complete:async(...args)=>{calls++;return completion(args[0],args[1],args[2])}});
 assert.equal(job.status,'complete');assert.equal(calls,3);assert.ok(f.plan.slots.every(s=>s.brief));assert.equal(aiUsage(f.state).requests,1);
 await runMemo(f.worker,job.id,{store:f.store,ready:()=>true,complete:completion});assert.equal(aiUsage(f.state).requests,1);
 assert.ok(f.plan.slots[1].brief?.reel);assert.equal(f.plan.slots[0].brief?.reel,null);
});
test('invalid JSON is repaired once without an extra usage; failed generation keeps slots and refunds usage',async()=>{
 const f=fixture();let calls=0;const {job}=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,all:true});
 await runMemo(f.worker,job.id,{store:f.store,ready:()=>true,complete:async(...args)=>{calls++;return calls===1?{value:{items:[]},inputTokens:1,outputTokens:1}:completion(args[0],args[1],args[2])}});
 assert.equal(job.status,'complete');assert.equal(aiUsage(f.state).requests,1);assert.equal(calls,3);
 const g=fixture();const before=g.plan.slots.map(s=>s.id),bad=requestMemo(g.state,g.actor,{accountId:g.accountId,month:g.plan.month,all:true}).job;
 let badCalls=0;await runMemo(g.worker,bad.id,{store:g.store,ready:()=>true,complete:async()=>{badCalls++;return {value:{items:[]},inputTokens:1,outputTokens:1}}});
 assert.equal(badCalls,2);assert.equal(bad.status,'failed');assert.deepEqual(g.plan.slots.map(s=>s.id),before);assert.equal(aiUsage(g.state).requests,0);assert.ok(g.plan.slots.every(s=>!s.brief));
});
test('type-only regeneration retains common and caption; manual edits persist and direction saves mark stale',async()=>{
 const f=fixture(),slot=f.plan.slots[0];const {job}=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,slotId:slot.id});await runMemo(f.worker,job.id,{store:f.store,ready:()=>true,complete:completion});
 editMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,slotId:slot.id,revision:slot.brief!.revision,brief:{...slot.brief,common:{...slot.brief!.common,audience:'手で修正した相手'}}});
 const old=structuredClone(slot.brief!),next=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,slotId:slot.id,type:'reel',typeOnly:true}).job;
 await runMemo(f.worker,next.id,{store:f.store,ready:()=>true,complete:completion});assert.deepEqual(slot.brief!.common,old.common);assert.deepEqual(slot.brief!.caption,old.caption);assert.equal(slot.brief!.type,'reel');
 const saved=saveStrategy(f.state,f.actor,{...f.plan,objective:'問い合わせを増やす'});assert.equal(saved.slots[0].brief!.stale,true);assert.equal(saved.slots[0].brief!.common.audience,'手で修正した相手');
});
test('concurrent editing prevents a late generation from overwriting manual changes',async()=>{
 const f=fixture(),slot=f.plan.slots[0],job=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,slotId:slot.id}).job;
 await runMemo(f.worker,job.id,{store:f.store,ready:()=>true,complete:async(...args)=>{f.plan.objective='変更した方針';return completion(args[0],args[1],args[2])}});
 assert.equal(job.status,'failed');assert.equal(slot.brief,undefined);assert.equal(aiUsage(f.state).requests,0);
});
test('standalone memo creates only a draft and shot checks survive draft saves',async()=>{
 const f=fixture(),r=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,goal:'知ってもらう',keyMessage:'仕事の紹介',type:'reel',draft:{title:'仕事の紹介'}});
 assert.equal(r.post!.status,'draft');await runMemo(f.worker,r.job.id,{store:f.store,ready:()=>true,complete:completion});assert.ok(r.post!.productionMemo?.reel);
 const saved=saveDraft(f.state,f.actor,{...r.post,shotChecks:['顔のアップ']},r.post!.version);assert.deepEqual(saved.shotChecks,['顔のアップ']);assert.ok(saved.productionMemo);
});
test('invalid account, viewer and non-worker requests are rejected',async()=>{
 const f=fixture();assert.throws(()=>requestMemo(f.state,{...f.actor,role:'viewer'},{accountId:f.accountId,month:f.plan.month,all:true}));assert.throws(()=>requestMemo(f.state,f.actor,{accountId:'foreign',month:f.plan.month,all:true}));
 await assert.rejects(runMemo(f.actor,'unknown',{store:f.store,ready:()=>true,complete:completion}));
});
test('caption helpers replace only the first line and enforce five unique hashtags',()=>{
 assert.equal(replaceCaptionHook('元の1行目\n\n本文\n#仕事','新しい1行目'),'新しい1行目\n\n本文\n#仕事');assert.equal(replaceCaptionHook('元の1行目','新しい1行目'),'新しい1行目');assert.equal(addMemoTags('#a #b #c #d',['#e','#f']),null);assert.equal(addMemoTags('#a',['#A','#b']),'#a\n\n#b');
});
test('five type examples validate and print/copy text excludes HTML tables',()=>{
 for(const [i,type]of ['feed','carousel','reel','story','feed'].entries()){const parsed=parseProductionMemo(value(type as MemoType,String(i)),type as MemoType);assert.ok(parsed.caption.hooks.every(h=>[...h].length<=40));assert.ok(parsed.caption.hashtags.length<=5);const text=memoText({...parsed,version:1,revision:1,type:type as MemoType,sourceSignature:'x',generatedAt:'2026-12-15',editedByUser:false});assert.ok(text.includes('【キャプション】'));assert.equal(text.includes('<table'),false)}
 assert.throws(()=>parseProductionMemo({...value(),caption:{...value().caption,hooks:['x'.repeat(41),'b','c']}},'feed'));
 assert.throws(()=>parseProductionMemo({...value('reel'),reel:{...value('reel').reel,coverText:'長'.repeat(16)}},'reel'));
});

test('assembling again preserves edited memos and generates only missing slots',async()=>{
 const f=fixture(4),first=f.plan.slots[0];
 const job=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,slotId:first.id}).job;
 await runMemo(f.worker,job.id,{store:f.store,ready:()=>true,complete:completion});
 editMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,slotId:first.id,revision:first.brief!.revision,brief:{...first.brief,common:{...first.brief!.common,audience:'手直し済み'}}});
 const preserved=structuredClone(first.brief),rest=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,all:true}).job;
 assert.equal(rest.targets.length,3);await runMemo(f.worker,rest.id,{store:f.store,ready:()=>true,complete:completion});assert.deepEqual(first.brief,preserved);
});

test('draft saves cannot forge memo provenance or reset checked memo revisions',async()=>{
 const f=fixture(),r=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,goal:'保存',keyMessage:'確認すること',type:'reel'});await runMemo(f.worker,r.job.id,{store:f.store,ready:()=>true,complete:completion});
 const old=r.post!,saved=saveDraft(f.state,f.actor,{...old,productionMemo:{...old.productionMemo!,revision:0,generatedAt:'fake',common:{...old.productionMemo!.common,audience:'手直し'}}},old.version);
 assert.equal(saved.productionMemo!.revision,old.productionMemo!.revision+1);assert.equal(saved.productionMemo!.generatedAt,old.productionMemo!.generatedAt);assert.equal(saved.productionMemo!.editedByUser,true);
});

test('unchanged adopted strategy does not mark memos stale; actual direction changes do',async()=>{
 const f=fixture(1),slot=f.plan.slots[0],j=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,slotId:slot.id}).job;
 await runMemo(f.worker,j.id,{store:f.store,ready:()=>true,complete:completion});
 f.plan.ai={selected:'trust'} as import('../lib/model').StrategyAI;
 const saved=saveStrategy(f.state,f.actor,structuredClone(f.plan));assert.notEqual(saved.slots[0].brief!.stale,true);
 const changed=saveStrategy(f.state,f.actor,{...saved,objective:'問い合わせを増やす'});assert.equal(changed.slots[0].brief!.stale,true);
});

test('type-only generation preserves unsaved screen edits and rejects a stale memo revision',async()=>{
 const f=fixture(1),slot=f.plan.slots[0],first=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,slotId:slot.id}).job;
 await runMemo(f.worker,first.id,{store:f.store,ready:()=>true,complete:completion});
 const currentMemo=structuredClone(slot.brief!);currentMemo.common.audience='画面で手直し中の相手';currentMemo.caption.outline=['画面で手直し中の構成'];currentMemo.editedByUser=true;
 assert.throws(()=>requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,slotId:slot.id,type:'reel',typeOnly:true,currentMemo:{...currentMemo,revision:0}}));
 const second=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,slotId:slot.id,type:'reel',typeOnly:true,currentMemo}).job;
 await runMemo(f.worker,second.id,{store:f.store,ready:()=>true,complete:completion});
 assert.deepEqual(slot.brief!.common,currentMemo.common);assert.deepEqual(slot.brief!.caption,currentMemo.caption);assert.equal(slot.brief!.editedByUser,true);
});

test('standalone intent survives reopening, empty input fields and subsequent draft saves',async()=>{
 const f=fixture(),r=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,goal:'応募の前の不安を減らす',keyMessage:'研修と相談先を紹介する',type:'feed'});
 await runMemo(f.worker,r.job.id,{store:f.store,ready:()=>true,complete:completion});
 const saved=saveDraft(f.state,f.actor,{...r.post!},r.post!.version);
 assert.deepEqual(saved.productionMemoIntent,{goal:'応募の前の不安を減らす',keyMessage:'研修と相談先を紹介する'});
 const next=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,postId:saved.id,goal:'',keyMessage:''}).job,context=JSON.parse(next.prompt);
 assert.equal(context.goal,'応募の前の不安を減らす');assert.equal(context.keyMessage,'研修と相談先を紹介する');assert.ok(context.targets[0].previous);
});

test('an active long memo reserves one usage and blocks another call beyond three minutes',async()=>{
 const {reserveAI}=await import('../lib/ai'),f=fixture(1),j=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,all:true}).job;
 const call=f.plan.aiRequests![0];call.at=new Date(Date.now()-10*60000).toISOString();j.createdAt=call.at;j.status='running';j.heartbeatAt=new Date().toISOString();
 assert.throws(()=>reserveAI(f.state,f.actor,f.plan.month,'other','draft',false,.01,f.accountId));assert.equal(call.status,'running');assert.equal(aiUsage(f.state).requests,1);
 j.heartbeatAt=new Date(Date.now()-21*60000).toISOString();reserveAI(f.state,f.actor,f.plan.month,'other','draft',false,.01,f.accountId);
 assert.equal(call.status,'failed');assert.equal(j.status,'failed');assert.equal(aiUsage(f.state).requests,1);
});

test('provider JSON decoding failures are retried once with one usage and both token costs',async()=>{
 const {AIOutputError}=await import('../lib/ai-provider'),f=fixture(1),j=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,all:true}).job;let calls=0;
 await runMemo(f.worker,j.id,{store:f.store,ready:()=>true,complete:async(...args)=>{if(++calls===1)throw new AIOutputError(12,8);return completion(args[0],args[1],args[2])}});
 assert.equal(calls,2);assert.equal(j.status,'complete');assert.equal(aiUsage(f.state).requests,1);assert.equal(f.plan.aiRequests![0].inputTokens,112);
 const g=fixture(1),bad=requestMemo(g.state,g.actor,{accountId:g.accountId,month:g.plan.month,all:true}).job;calls=0;
 await runMemo(g.worker,bad.id,{store:g.store,ready:()=>true,complete:async()=>{calls++;throw new AIOutputError(1,1)}});
 assert.equal(calls,2);assert.equal(bad.status,'failed');assert.equal(aiUsage(g.state).requests,0);
});

test('retrying a failed regeneration targets its original slot and retains unsaved common edits',async()=>{
 const f=fixture(3),slot=f.plan.slots[1],first=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,slotId:slot.id}).job;
 await runMemo(f.worker,first.id,{store:f.store,ready:()=>true,complete:completion});
 const currentMemo=structuredClone(slot.brief!);currentMemo.common.goal='画面上の狙い';
 const failed=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,slotId:slot.id,type:'feed',typeOnly:true,currentMemo}).job;
 await runMemo(f.worker,failed.id,{store:f.store,ready:()=>false,complete:completion});assert.equal(failed.status,'failed');
 const retry=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,retryJobId:failed.id}).job;
 assert.equal(retry.targets.length,1);assert.equal(retry.targets[0].slotId,slot.id);assert.equal(retry.targets[0].type,'feed');assert.equal(retry.typeOnly,true);
 await runMemo(f.worker,retry.id,{store:f.store,ready:()=>true,complete:completion});assert.equal(slot.brief!.common.goal,'画面上の狙い');assert.ok(f.plan.slots.filter(s=>s!==slot).every(s=>!s.brief));
});

test('failed jobs retain their error after reopening and invalid retries are rejected',async()=>{
 const {memoJobError}=await import('../lib/production-memo'),f=fixture(1),j=requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,all:true}).job;
 assert.equal(memoJobError(j),'');j.status='failed';j.error='保存済みのメモは残しています';assert.equal(memoJobError(structuredClone(j)),'保存済みのメモは残しています');
 assert.throws(()=>requestMemo(f.state,f.actor,{accountId:f.accountId,month:f.plan.month,retryJobId:'foreign-job'}));
});

test('scene boundaries and page counts can change without breaking the timeline or losing retained content',async()=>{
 const {splitMemoScene,removeMemoScene,setSceneBoundary,resizeMemoPages}=await import('../lib/production-memo'),r=parseProductionMemo(value('reel'),'reel').reel!;
 const split=splitMemoScene(r,1),timed=setSceneBoundary(split,1,12);assert.equal(timed.scenes[1].to,12);assert.equal(timed.scenes[2].from,12);assert.equal(timed.scenes[0].to,3);
 assert.doesNotThrow(()=>parseProductionMemo({...value('reel'),reel:timed},'reel'));
 assert.deepEqual(removeMemoScene(timed,1).scenes.map(s=>[s.from,s.to]),[[0,3],[3,30]]);assert.throws(()=>setSceneBoundary(timed,0,4));
 const memo={...parseProductionMemo(value('carousel'),'carousel'),version:1 as const,revision:1,type:'carousel' as const,sourceSignature:'x',generatedAt:'2026-12-15',editedByUser:true};
 const seven=resizeMemoPages(memo,7);assert.equal(seven.carousel!.pages.length,7);assert.deepEqual(seven.carousel!.pages[0],memo.carousel!.pages[0]);assert.equal(resizeMemoPages(seven,5).carousel!.pages.length,5);assert.throws(()=>resizeMemoPages(memo,9));
 const story={...memo,...parseProductionMemo(value('story'),'story'),type:'story' as const};assert.equal(resizeMemoPages(story,3).story!.pages.length,3);
});
