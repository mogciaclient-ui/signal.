import test from 'node:test';
import assert from 'node:assert/strict';
import {dailySyncTask,dispatchDailySync,dispatchWorkspaceSync} from '../lib/daily-sync';
import {seed} from '../lib/seed';
import type {SyncTask} from '../lib/daily-sync';
import type {Actor} from '../lib/model';

test('daily fan-out discovers future workspaces with bounded pages and stable retry identities',async()=>{
 const ids=Array.from({length:51},(_,i)=>`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`);
 const tasks:SyncTask[]=[];
 const services={db:()=>({query:async(sql:string,args:unknown[])=>{assert.match(sql,/ORDER BY id LIMIT 51/);assert.equal(args[0],null);return {rows:ids.map(id=>({id}))}}}),enqueue:async(t:SyncTask)=>{tasks.push(t)}};
 const result=await dispatchDailySync(null,'2026-12-11',services as unknown as Parameters<typeof dispatchDailySync>[2]);
 assert.equal(result.queued,50);assert.equal(result.nextCursor,ids[49]);
 assert.equal(tasks[50].kind,'all');assert.equal(tasks[50].after,ids[49]);
 assert.equal(new Set(tasks.map(t=>dailySyncTask(t,'https://signal-tool.com').name)).size,51);
 assert.deepEqual(dailySyncTask(tasks[0],'https://signal-tool.com'),dailySyncTask(tasks[0],'https://signal-tool.com'));
 await assert.rejects(()=>dispatchDailySync('invalid','2026-12-11',services as unknown as Parameters<typeof dispatchDailySync>[2]));
});
test('new connected accounts are included, disconnected/replaced accounts excluded without tenant crossover',async()=>{
 const s=seed();const base=s.accounts[0];s.accounts=[{...base,id:'first',status:'connected'},{...base,id:'new-account',status:'connected'},{...base,id:'old',status:'connected',replacedBy:'new-account'},{...base,id:'offline',status:'disconnected'}];
 const actor:Actor={subject:'scheduler',workspaceId:s.workspace.id,role:'owner',system:true};const tasks:SyncTask[]=[];
 const services={store:async(a:Actor,_:boolean,op:(x:typeof s)=>unknown)=>{assert.equal(a.workspaceId,s.workspace.id);return op(s)},enqueue:async(t:SyncTask)=>{tasks.push(t)}};
 await dispatchWorkspaceSync(actor,'2026-12-11',services as unknown as Parameters<typeof dispatchWorkspaceSync>[2]);
 assert.deepEqual(tasks.map(t=>t.account),['first','new-account']);assert.ok(tasks.every(t=>t.workspace===s.workspace.id));
 const spec=dailySyncTask(tasks[1],'https://signal-tool.com');assert.equal(new URL(spec.url).pathname,'/api/jobs/sync-account/new-account');
 assert.throws(()=>dailySyncTask(tasks[0],'http://untrusted.example'));
});
