import { database, withState } from "../lib/store";
import { storage, graph, reveal } from "../lib/platform";
import { enqueue } from "../lib/jobs";
import { saveDraft, transition } from "../lib/workflow";
import { createHash } from "node:crypto";
import type { Actor } from "../lib/model";
const actor: Actor = { subject: process.env.OWNER_AUTH_SUBJECT!, workspaceId: process.env.STAGING_WORKSPACE_ID!, role: "owner" };
const mode = process.env.MIGRATION_OPERATION;
const title = "Signal v2 / Supabase移行・予約投稿テスト 2026-12-04";
const caption = "Signal. 予約投稿の動作確認です。\nSupabase移行後の公開テスト（2026年12月4日）";
let report: Record<string, unknown>;
if (mode === "prepare-test") {
  const post = await withState(actor,true,(s)=>{
    const existing=s.posts.find(p=>p.title===title);
    if(existing)return existing;
    const p=saveDraft(s,actor,{
      accountId:process.env.STAGING_ACCOUNT_ID,title,caption,format:"image",
      media:[{id:crypto.randomUUID(),path:`workspaces/${actor.workspaceId}/staging-test.jpg`,mime:"image/jpeg",width:1080,height:864}],
      scheduledAt:new Date(Math.ceil((Date.now()+5*60_000)/1000)*1000).toISOString(),
    });
    transition(s,actor,p.id,"submit",p.version,"ユーザー依頼のSupabase移行後の予約投稿テスト。");
    transition(s,actor,p.id,"approve",p.version,"今回の移行検証で1件のみ公開。");
    return p;
  });
  if(post.status==="scheduled")await enqueue(actor.workspaceId,post.id,post.version,post.scheduledAt!);
  report={postId:post.id,status:post.status,scheduledAt:post.scheduledAt,title,caption};
} else {
  report = await withState(actor, false, (s) => ({
    workspace: s.workspace.id,
    accounts: s.accounts.map(a=>({id:a.id,username:a.username,status:a.status,lastSyncedAt:a.lastSyncedAt})),
    counts:{posts:s.posts.length,events:s.events.length,metrics:s.metrics.length,runs:s.runs.length},
    contentHash:createHash("sha256").update(JSON.stringify(s)).digest("hex"),
    activePosts:s.posts.filter(p=>["scheduled","publishing"].includes(p.status)).map(p=>({id:p.id,status:p.status,scheduledAt:p.scheduledAt,leaseUntil:p.leaseUntil})),
    tests:s.posts.filter(p=>p.title===title).map(p=>({id:p.id,status:p.status,externalId:p.externalId,scheduledAt:p.scheduledAt,publishedAt:p.publishedAt,attempts:p.attempts,lastError:p.lastError})),
    runs:s.runs.slice(-5).map(r=>({id:r.id,status:r.status,startedAt:r.startedAt,finishedAt:r.finishedAt,error:r.error})),
    daily:s.metrics.filter(m=>m.period==="day").map(m=>({key:m.key,date:m.measuredOn,value:m.value})),
    uniqueMetrics:new Set(s.metrics.map(m=>[m.accountId,m.postId,m.key,m.period,m.measuredOn].join(":"))).size,
  }));
  const c=await database().connect();
  try {
    const role=await c.query("SELECT current_user AS name,rolsuper,rolcreaterole,rolcreatedb,rolbypassrls FROM pg_roles WHERE rolname=current_user");
    const size=await c.query("SELECT sum(pg_total_relation_size(c.oid))::bigint AS bytes FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r'");
    report.role=role.rows[0]; report.tableBytes=size.rows[0].bytes;
    if(mode!=="source-check") {
      await c.query("BEGIN");
      await c.query("SELECT set_config('signal.workspace_id',$1,true)",["00000000-0000-4000-8000-000000000000"]);
      const isolated=await c.query("SELECT count(*)::int AS count FROM social_accounts");
      if(isolated.rows[0].count!==0)throw Error("Tenant isolation failed");
      let denied=false;
      try {
        await c.query("INSERT INTO social_accounts(id,workspace_id,external_id,payload) VALUES($1,$2,$3,$4)",
          [crypto.randomUUID(),actor.workspaceId,"migration-isolation-check","{}"]);
      } catch(error) {
        if((error as {code?:string}).code!=="42501")throw error;
        denied=true;
      }
      await c.query("ROLLBACK");
      if(!denied)throw Error("Cross-workspace write was permitted");
      report.crossWorkspaceDenied=true;
      report.crossWorkspaceWriteDenied=true;
    }
  } finally {c.release();}
  if(mode==="inspect-test") {
    const account=await withState(actor,false,s=>s.accounts.find(a=>a.id===process.env.STAGING_ACCOUNT_ID)!);
    const test=(report.tests as Array<{externalId:string;publishedAt:string}>).find(p=>p.externalId);
    if(test) {
      const token=await reveal(account.tokenEncrypted!);
      const remote=await graph<{id:string;permalink:string;timestamp:string;caption:string}>(`${test.externalId}?fields=id,permalink,timestamp,caption`,token);
      const latest=await graph<{data:Array<{id:string;caption:string;timestamp:string}>}>(`${account.externalId}/media?fields=id,caption,timestamp&limit=25`,token);
      report.remote={id:remote.id,permalink:remote.permalink,timestamp:remote.timestamp,captionMatches:remote.caption===caption,matchingIds:latest.data.filter(p=>p.caption===caption).map(p=>p.id)};
    }
  }
}
await storage().file(`verification/supabase-${mode}.json`).save(JSON.stringify(report),{contentType:"application/json"});
console.log(JSON.stringify({operation:mode,...report}));
await database().end();
