import {retirePostApprovals} from "./post-approval";
import {workspaceAccountLimits} from "./account-limit-service";
import {workspaceContract,requireContract,holdPreviousReservations,stampReservations,requireAccountLimit} from './kagimo-contract';
import {intersectRole} from "./kagimo-policy";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import path from "node:path";
import { Pool, PoolClient } from "pg";
import { Actor, AppError, State, demo } from "./model";
import { databaseOptions } from "./database-options";
import { seed } from "./seed";
let pool: Pool | undefined;
export function database() {
  if (!process.env.DATABASE_URL)
    throw new AppError(503, "データベースが未設定です。");
  if (!pool) {
    pool = new Pool({
      ...databaseOptions(
        process.env.DATABASE_URL,
        process.env.DATABASE_CA_CERT,
      ),
      max: process.env.VERCEL ? 2 : 4,
      min: 0,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 30_000,
      allowExitOnIdle: true,
    });
    // A suspended database can close idle sockets. pg removes the affected
    // client; listen here so that an idle disconnect cannot crash the process.
    pool.on("error", () => {
      console.error(
        JSON.stringify({ event: "database_idle_connection_closed" }),
      );
    });
  }
  return pool;
}
const demoName = process.env.SIGNAL_DEMO_FILE;
const file = path.join(process.cwd(), ".local", demoName && /^[a-z0-9-]+\.json$/.test(demoName) ? demoName : "demo.json");
let queue: Promise<unknown> = Promise.resolve();
export async function withState<T>(
  actor: Actor,
  mutate: boolean,
  operation: (state: State) => T | Promise<T>,
): Promise<T> {
  if (demo()) {
    const task = queue.then(async () => {
      let state: State;
      try {
        state = JSON.parse(await readFile(file, "utf8"));
      } catch {
        state = seed();
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(file, JSON.stringify(state));
      }
      retirePostApprovals(state);
      const result = await operation(state);
      if (mutate) {
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(file + ".tmp", JSON.stringify(state));
        await rename(file + ".tmp", file);
      }
      return result;
    });
    queue = task.catch(() => {});
    return task;
  }
  const contract=await workspaceContract(actor.workspaceId);requireContract(contract);
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('signal.workspace_id',$1,true)", [
      actor.workspaceId,
    ]);
    if (!actor.system) {
      const registry = await client.query("SELECT is_admin FROM signal_operator.operators WHERE auth_subject=$1 AND active", [actor.subject]);
      if (registry.rows[0]?.is_admin === true) actor.role = "admin";
      else {
        const membership = await client.query("SELECT role FROM memberships WHERE workspace_id=$1 AND auth_subject=$2", [actor.workspaceId, actor.subject]);
        if (membership.rows[0]) actor.role = membership.rows[0].role;
        else {
          const assignment = await client.query("SELECT a.auth_subject FROM signal_operator.operator_assignments a JOIN signal_operator.operators o ON o.auth_subject=a.auth_subject AND o.active WHERE a.workspace_id=$1 AND a.auth_subject=$2 AND a.active", [actor.workspaceId, actor.subject]);
          if (!assignment.rowCount) throw new AppError(403, "ワークスペースにアクセスできません。");
          actor.role = "operator";
        }
      }
    }
    if(actor.roleCap)actor.role=intersectRole(actor.role,actor.roleCap);
    const workspace = await client.query(
      `SELECT id,name,approval_required,strategies,common_profile FROM workspaces WHERE id=$1 ${mutate ? "FOR UPDATE" : ""}`,
      [actor.workspaceId],
    );
    if (!workspace.rows[0])
      throw new AppError(404, "ワークスペースが見つかりません。");
    const capacity=contract?{limits:contract.limits}:await workspaceAccountLimits(actor.workspaceId,{env:process.env,fetch,db:()=>client});
    const accountLimits=capacity?.limits||contract?.limits;
    const state: State = {
      workspace: {
        id: actor.workspaceId,
        name: workspace.rows[0].name,
        approvalRequired: workspace.rows[0].approval_required,
        ...(accountLimits?{accountLimits}:{}),
        ...(capacity?.error?{accountLimitError:capacity.error}:{}),
        strategies: workspace.rows[0].strategies || [],
        ...(workspace.rows[0].common_profile ? {profile:workspace.rows[0].common_profile} : {}),
      },
      accounts: [],
      posts: [],
      events: [],
      metrics: [],
      runs: [],
    };
    for (const [table, key] of [
      ["social_accounts", "accounts"],
      ["posts", "posts"],
      ["post_events", "events"],
      ["metric_snapshots", "metrics"],
      ["sync_runs", "runs"],
    ] as const) {
      const rows = await client.query(
        `SELECT payload FROM ${table} WHERE workspace_id=$1`,
        [actor.workspaceId],
      );
      (state[key] as unknown[]).push(...rows.rows.map((r) => r.payload));
    }
    const before = JSON.stringify(state);
    retirePostApprovals(state);
    holdPreviousReservations(state,contract);
    const reservationBefore=structuredClone(state);
    const result = await operation(state);
    if(mutate){stampReservations(reservationBefore,state,contract,actor.system);requireAccountLimit(reservationBefore,state,accountLimits?{limits:accountLimits}:null);}
    if (mutate && before !== JSON.stringify(state))
      await persist(client, actor.workspaceId, JSON.parse(before), state);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
async function persist(c: PoolClient, w: string, old: State, state: State) {
  if(old.workspace.name!==state.workspace.name)await c.query("UPDATE workspaces SET name=$1 WHERE id=$2",[state.workspace.name,w]);
  if (JSON.stringify(old.workspace.profile) !== JSON.stringify(state.workspace.profile))
    await c.query("UPDATE workspaces SET common_profile=$1 WHERE id=$2",[JSON.stringify(state.workspace.profile || null),w]);
  if (
    JSON.stringify(old.workspace.strategies || []) !==
    JSON.stringify(state.workspace.strategies || [])
  )
    await c.query("UPDATE workspaces SET strategies=$1 WHERE id=$2", [
      JSON.stringify(state.workspace.strategies || []),
      w,
    ]);
  if (old.workspace.approvalRequired !== state.workspace.approvalRequired)
    await c.query("UPDATE workspaces SET approval_required=$1 WHERE id=$2", [
      state.workspace.approvalRequired,
      w,
    ]);
  const changed = (
    key: "accounts" | "posts" | "events" | "runs",
    id: string,
    item: unknown,
  ) =>
    JSON.stringify(old[key].find((x) => x.id === id)) !== JSON.stringify(item);
  for (const a of state.accounts)
    if (changed("accounts", a.id, a))
      await c.query(
        "INSERT INTO social_accounts(id,workspace_id,external_id,payload) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET payload=$4",
        [a.id, w, a.externalId, JSON.stringify(a)],
      );
  for (const p of state.posts)
    if (changed("posts", p.id, p))
      await c.query(
        "INSERT INTO posts(id,workspace_id,social_account_id,status,scheduled_at,external_id,payload) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO UPDATE SET status=$4,scheduled_at=$5,external_id=$6,payload=$7",
        [
          p.id,
          w,
          p.accountId,
          p.status,
          p.scheduledAt,
          p.externalId,
          JSON.stringify(p),
        ],
      );
  for (const e of state.events)
    if (changed("events", e.id, e))
      await c.query(
        "INSERT INTO post_events(id,workspace_id,post_id,payload) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO NOTHING",
        [e.id, w, e.postId, JSON.stringify(e)],
      );
  const metricKey = (m: State["metrics"][number]) =>
    [m.accountId, m.postId || "account", m.key, m.period, m.measuredOn].join(
      ":",
    );
  const oldMetrics = new Map(
    old.metrics.map((m) => [metricKey(m), JSON.stringify(m)]),
  );
  for (const m of state.metrics)
    if (oldMetrics.get(metricKey(m)) !== JSON.stringify(m))
      await c.query(
        "INSERT INTO metric_snapshots(id,workspace_id,social_account_id,post_id,metric_key,period,measured_on,value,captured_at,payload) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(id) DO UPDATE SET value=$8,captured_at=$9,payload=$10",
        [
          metricKey(m),
          w,
          m.accountId,
          m.postId,
          m.key,
          m.period,
          m.measuredOn,
          m.value,
          m.capturedAt,
          JSON.stringify(m),
        ],
      );
  for (const r of state.runs)
    if (changed("runs", r.id, r))
      await c.query(
        "INSERT INTO sync_runs(id,workspace_id,payload) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET payload=$3",
        [r.id, w, JSON.stringify(r)],
      );
}
