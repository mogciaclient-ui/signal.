import test from 'node:test';
import assert from 'node:assert/strict';
import {seed} from '../lib/seed';
import {dashboardBoard} from '../lib/dashboard-board';
import {blankStrategy} from '../lib/strategy';
const now=Date.parse('2026-12-08T12:00:00+09:00');
test('dashboard unifies plan and actual entries without double counting, excludes deleted and foreign posts',()=>{
 const s=seed(),id=s.accounts[0].id,base=s.posts[0];s.posts=[];s.metrics=[];
 const slot={id:'slot-1',date:'2026-12-04',time:'20:00',theme:'職場',title:'計画',format:'image' as const,note:''};
 s.workspace.strategies=[{...blankStrategy('2026-12'),accountId:id,updatedAt:new Date(now).toISOString(),slots:[slot,{...slot,id:'slot-2',date:'2026-12-11'}]}];
 s.posts.push({...base,id:'published',accountId:id,status:'published',publishedAt:'2026-12-04T20:00:00+09:00',planRef:{month:'2026-12',slotId:'slot-1'}},{...base,id:'deleted',accountId:id,status:'published',publishedAt:'2026-12-05T20:00:00+09:00',deletedAt:new Date(now).toISOString()},{...base,id:'foreign',accountId:'foreign',status:'published',publishedAt:'2026-12-05T20:00:00+09:00'});
 const b=dashboardBoard(s,id,now);assert.equal(b.calendar.length,2);assert.equal(b.stages.find(s=>s.key==='published')?.count,1);assert.equal(b.next?.id,'slot-2');assert.equal(b.recentCount,1);assert.equal(b.nextMonth,'2027-01');assert.equal(b.nextMonthPlanned,false);
});
test('dashboard chart preserves missing values, uses latest lifetime sample and does not include future captures',()=>{
 const s=seed(),id=s.accounts[0].id,p={...s.posts[0],id:'post-1',accountId:id,status:'published' as const,publishedAt:'2026-12-01T20:00:00+09:00',placement:undefined,format:'image' as const};s.posts=[p];s.metrics=[];s.workspace.strategies=[];
 for(const [value,capturedAt] of [[10,'2026-12-02T00:00:00Z'],[20,'2026-12-03T00:00:00Z'],[100,'2026-12-20T00:00:00Z']] as const)s.metrics.push({accountId:id,postId:p.id,key:'reach',period:'lifetime',measuredOn:'2026-12-01',value,capturedAt});
 const b=dashboardBoard(s,id,now);assert.equal(b.chart[0].reach,20);assert.equal(b.chart[0].views,null);assert.equal(b.formats[0].count,1);
});

test('next-month preparation reflects saved strategy, scheduled slots and the first draft across year-end',()=>{
 const s=seed(),id=s.accounts[0].id,base=s.posts[0];s.posts=[];s.metrics=[];
 let board=dashboardBoard(s,id,now);assert.equal(board.preparation.daysUntil,24);assert.deepEqual(board.preparation.steps.map(s=>s.done),[false,false,false]);assert.equal(board.preparation.steps[0].due,'2026-12-15');
 const plan={...blankStrategy('2027-01'),accountId:id,updatedAt:new Date(now).toISOString(),objective:'採用につなげる',slots:Array.from({length:4},(_,i)=>({id:'jan-'+i,date:'2027-01-'+String(8+i*7).padStart(2,'0'),time:'20:00',theme:'社員紹介',title:'来月の投稿'+i,format:'image' as const,note:''}))};s.workspace.strategies=[plan];
 board=dashboardBoard(s,id,now);assert.deepEqual(board.preparation.steps.map(s=>s.done),[true,true,false]);
 s.posts=[{...base,id:'first-draft',accountId:id,status:'draft',publishedAt:null,scheduledAt:'2027-01-08T11:00:00Z',planRef:{month:'2027-01',slotId:'jan-0'}}];
 board=dashboardBoard(s,id,now);assert.deepEqual(board.preparation.steps.map(s=>s.done),[true,true,true]);assert.equal(board.preparation.steps[2].href,'/studio/new?edit=first-draft');
 s.posts[0].deletedAt=new Date(now).toISOString();assert.equal(dashboardBoard(s,id,now).preparation.steps[2].done,false);
});
test('preparation does not count another account or a partial plan as ready',()=>{
 const s=seed(),id=s.accounts[0].id;s.posts=[];s.workspace.strategies=[{...blankStrategy('2027-01'),accountId:'other',objective:'別会社の計画',updatedAt:new Date(now).toISOString()}];
 assert.deepEqual(dashboardBoard(s,id,now).preparation.steps.map(s=>s.done),[false,false,false]);
 s.workspace.strategies[0].accountId=id;s.workspace.strategies[0].slots=[{id:'one',date:'2027-01-08',title:'1本だけ',theme:'紹介',format:'image',note:''}];assert.equal(dashboardBoard(s,id,now).preparation.steps[1].done,false);
});

test('event dates are separate from posting dates, deduplicated and account scoped',()=>{
 const s=seed(),id=s.accounts[0].id;s.posts=[];s.metrics=[];
 const plan=blankStrategy('2026-12');
 const event={id:'event-1',date:'2026-12-11',kind:'社内イベント',title:'交流会'};
 const selections={...plan.selections!,events:[event,{...event,id:'outside',date:'2027-01-01'}]};
 s.workspace.strategies=[{...plan,accountId:id,selections,slots:[]},{...blankStrategy('2026-11'),accountId:id,selections:{...selections,events:[event]},slots:[]},{...plan,accountId:'foreign',selections:{...selections,events:[{...event,id:'foreign'}]},slots:[]}];
 const board=dashboardBoard(s,id,now);
 assert.equal(board.calendarEvents.length,1);assert.equal(board.calendarEvents[0].date,'2026-12-11');assert.equal(board.calendarEvents[0].title,'交流会');assert.equal(board.calendar.length,0);assert.equal(board.next,null);assert.ok(board.stages.every(s=>s.count===0));
});

test('deleted plan removes its uncreated calendar slots and events while actual posts remain',()=>{
 const state=seed(),accountId=state.accounts[0].id,actual={...state.posts[0],accountId,status:'published' as const,publishedAt:'2026-12-04T11:00:00Z'};
 state.posts=[actual];state.metrics=[];
 const plan:ReturnType<typeof blankStrategy>={...blankStrategy('2026-12'),accountId,updatedAt:new Date(now).toISOString(),slots:[{id:'removed-slot',date:'2026-12-18',time:'20:00',theme:'team',title:'削除した計画の予定',format:'image' as const,note:''}]};
 state.workspace.strategies=[plan];
 assert.equal(dashboardBoard(state,accountId,now).calendar.length,2);
 plan.deletedAt=new Date(now).toISOString();
 const board=dashboardBoard(state,accountId,now);
 assert.equal(board.calendar.length,1);assert.equal(board.calendar[0].postId,actual.id);assert.equal(board.next,null);assert.equal(board.calendarEvents.length,0);
});

test('stories remain available for analysis but do not enter the posting calendar or next-post card',()=>{
 const s=seed(),id=s.accounts[0].id,base=s.posts[0];s.workspace.strategies=[];
 s.posts=[{...base,id:'story-published',accountId:id,placement:'story',status:'published',publishedAt:'2026-12-04T11:00:00Z'},
 {...base,id:'story-scheduled',accountId:id,placement:'story',status:'scheduled',publishedAt:null,scheduledAt:'2026-12-18T11:00:00Z'},
 {...base,id:'feed',accountId:id,placement:undefined,status:'published',publishedAt:'2026-12-04T11:00:00Z'}];
 const b=dashboardBoard(s,id,now);
 assert.deepEqual(b.calendar.map(p=>p.postId),['feed']);assert.equal(b.next,null);
 assert.ok(!b.chart.some(p=>p.id==='story-published'));assert.equal(s.posts.length,3);
});
