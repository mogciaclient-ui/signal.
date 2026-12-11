import {CloudTasksClient} from "@google-cloud/tasks";
import {googleAuthOptions} from "./google-auth";
import {database,withState} from "./store";
import {publishingAvailable} from "./accounts";
import {AppError,jstDay,type Actor} from "./model";
import {env} from "./platform";

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export type SyncTask={kind:"all"|"workspace"|"account";workspace?:string;account?:string;after?:string;day:string};
export function dailySyncTask(task:SyncTask,base:string){
 const url=new URL(base);
 if(url.protocol!=="https:"||url.username||url.password)throw new AppError(503,"自動同期の接続先を確認してください");
 url.pathname=`/api/jobs/sync-${task.kind}${task.account?`/${task.account}`:""}`;
 url.search="";
 for(const [key,value] of Object.entries({workspace:task.workspace,after:task.after,day:task.day}))if(value)url.searchParams.set(key,value);
 return {url:url.toString(),name:`daily-${task.day}-${task.kind}-${task.account||task.workspace||task.after||"first"}`};
}
export async function enqueueDailySync(task:SyncTask){
 const spec=dailySyncTask(task,env("APP_URL"));
 const client=new CloudTasksClient(googleAuthOptions());
 const parent=client.queuePath(env("GOOGLE_CLOUD_PROJECT"),env("TASKS_LOCATION"),env("TASKS_QUEUE"));
 try{await client.createTask({parent,task:{name:`${parent}/tasks/${spec.name}`,dispatchDeadline:{seconds:180},httpRequest:{
  httpMethod:"POST",url:spec.url,oidcToken:{serviceAccountEmail:env("JOB_SERVICE_ACCOUNT"),audience:env("JOB_AUDIENCE")},
 }}});}catch(e){if((e as {code?:number}).code!==6)throw e;}
}
export function syncDay(value:string|null){
 const day=value||jstDay();
 if(!/^20\d{2}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||day>jstDay())throw new AppError(400,"同期日の形式を確認してください");
 return day;
}
// Only called after Google job identity verification. Never bypass workspace RLS:
// enumerate workspace IDs, then let each task load its own isolated state.
export async function dispatchDailySync(after:string|null,day:string,services={db:()=>database(),enqueue:enqueueDailySync}){
 if(after&&!uuid.test(after))throw new AppError(400,"ページの形式を確認してください");
 const result=await services.db().query<{id:string}>("SELECT id FROM public.workspaces WHERE ($1::uuid IS NULL OR id > $1::uuid) ORDER BY id LIMIT 51",[after]);
 const page=result.rows.slice(0,50);
 // Preserve partial progress on retry: deterministic Cloud Tasks names deduplicate.
 for(const row of page)await services.enqueue({kind:"workspace",workspace:row.id,day});
 const next=result.rows.length>50?page.at(-1)!.id:null;
 if(next)await services.enqueue({kind:"all",after:next,day});
 return {queued:page.length,nextCursor:next};
}
export async function dispatchWorkspaceSync(actor:Actor,day:string,services={store:withState,enqueue:enqueueDailySync}){
 const accounts=await services.store(actor,false,s=>s.accounts.filter(a=>a.status==="connected"&&!a.replacedBy&&publishingAvailable(a)).map(a=>a.id));
 for(const account of accounts)await services.enqueue({kind:"account",workspace:actor.workspaceId,account,day});
 return {queued:accounts.length};
}
