import {aiAvailability} from '../lib/ai-availability';
import test from 'node:test';
import assert from 'node:assert/strict';
import {monthCalendar,nextAvailableTime,slotOverdue} from '../lib/calendar';
import {swapGridReservations} from '../lib/grid-order';
import {notifications,readNotification} from '../lib/notifications';
import {dashboardData} from '../lib/dashboard';
import {insightReport} from '../lib/insight-report';
import {seed} from '../lib/seed';
import {blankStrategy,saveStrategy} from '../lib/strategy';
import {plannedPublishAt} from '../lib/planned-publishing';
const now=Date.parse('2030-01-01T13:00:00+09:00');
function fixture(){const state=seed(),actor={subject:'owner',workspaceId:state.workspace.id,role:'owner' as const};return {state,actor}}
test('Monday calendars align December and overdue times use JST with collision avoidance',()=>{
 assert.equal(monthCalendar('2026-12').offset,1);assert.equal(monthCalendar('2026-12').days,31);
 assert.equal(slotOverdue({date:'2030-01-01',time:'12:00'},now),true);
 assert.equal(slotOverdue({date:'2030-01-01',time:'14:00'},now),false);
 assert.equal(nextAvailableTime('2029-12-15T12:00',['2030-01-02T12:00:00+09:00'],now),'2030-01-03T12:00');
 const {state}=fixture(),accountId=state.accounts[0].id;
 state.workspace.strategies=[{...blankStrategy('2030-01'),accountId,updatedAt:new Date(now).toISOString(),cadence:{time:'12:00',weekdays:[0,1,2,3,4,5,6],frequency:4},slots:[{id:'old',date:'2030-01-01',time:'12:00',title:'Old',theme:'Theme',format:'image',note:''}]}];
 assert.equal(plannedPublishAt(state,{accountId,planRef:{month:'2030-01',slotId:'old'}},now),'2030-01-02T03:00:00.000Z');
});
test('published calendar-only posts stay published and are excluded from the next work item',()=>{
 const {state,actor}=fixture(),p=state.posts[0];state.posts=[{...p,status:'published',calendarOnly:true,publishedAt:'2030-01-01T00:00:00Z'}];
 const report=dashboardData(state,actor,p.accountId,now),insight=insightReport(state.posts,[],p.accountId,'2030-01',now);
 assert.equal(report.published,1);assert.equal(insight.published,1);assert.equal(report.calendar[0].status,'published');assert.equal(report.next,null);
});
test('reservation swaps are atomic, account scoped and reject stale, active, past or published posts',()=>{
 const {state,actor}=fixture(),first={...state.posts[0],status:'scheduled' as const,scheduledAt:'2030-01-03T00:00:00Z',leaseUntil:null,zernioPostId:undefined},second={...first,id:'second',scheduledAt:'2030-01-04T00:00:00Z'};state.posts=[first,second];
 const input={accountId:first.accountId,firstId:first.id,secondId:second.id,firstVersion:first.version,secondVersion:second.version};
 assert.throws(()=>swapGridReservations(state,{...actor,role:'viewer'},input,now),/権限/);
 assert.throws(()=>swapGridReservations(state,actor,{...input,secondVersion:999},now),/更新/);
 assert.equal(first.scheduledAt,'2030-01-03T00:00:00Z');
 swapGridReservations(state,actor,input,now);assert.equal(first.scheduledAt,'2030-01-04T00:00:00Z');assert.equal(second.scheduledAt,'2030-01-03T00:00:00Z');
 second.status='published' as never;const times=state.posts.map(p=>p.scheduledAt);assert.throws(()=>swapGridReservations(state,actor,{...input,firstVersion:first.version,secondVersion:second.version},now),/予約済み/);assert.deepEqual(state.posts.map(p=>p.scheduledAt),times);
});
test('notification reads persist per person with timestamps and a scoped destination',()=>{
 const {state,actor}=fixture(),plan=blankStrategy('2030-01');plan.accountId=state.accounts[0].id;plan.updatedAt='2030-01-01T00:00:00Z';plan.generation={id:'job',status:'complete',accountId:plan.accountId,month:plan.month,revision:1,actor:{subject:'owner',role:'owner'},percent:100,stage:'done',createdAt:plan.updatedAt};state.workspace.strategies=[plan];state.posts=[];
 const first=notifications(state,actor);assert.equal(first.unread,1);assert.match(first.items[0].url,/#ai-proposals/);assert.equal(first.items[0].at,plan.updatedAt);
 readNotification(state,actor,'job');assert.equal(notifications(state,actor).unread,0);assert.equal(notifications(state,{...actor,subject:'another'}).unread,1);readNotification(state,actor,'foreign');assert.deepEqual(state.workspace.strategies.find(p=>p.reportLedger)?.notificationReads?.owner,['job']);
});
test('a legacy plan with four purposes cannot be saved until reduced to three',()=>{
 const {state,actor}=fixture(),plan={...blankStrategy('2030-01'),purposes:['プロフィールを見る','投稿を保存する','フォローする','コメントする']};
 assert.throws(()=>saveStrategy(state,actor,plan),/3つまで/);assert.equal(state.workspace.strategies?.length||0,0);
 assert.equal(saveStrategy(state,actor,{...plan,purposes:plan.purposes.slice(0,3)}).purposes?.length,3);
});

test('AI status never treats loading as an unavailable connection and explains local capability limits',()=>{
 assert.equal(aiAvailability(null).state,'loading');assert.equal(aiAvailability({ready:true}).state,'available');assert.equal(aiAvailability({ready:true,usage:{remainingRequests:0}}).state,'unavailable');assert.equal(aiAvailability({ready:false}).state,'unavailable');assert.equal(aiAvailability({ready:false,readOnly:true,productionMemoReady:true}).state,'limited');
});
