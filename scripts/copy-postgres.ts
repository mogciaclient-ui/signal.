/** Run only during the documented cutover maintenance window. No plaintext dump. */
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { createHash } from "node:crypto";

const tables = [
  "workspaces", "memberships", "social_accounts", "posts", "post_events",
  "metric_snapshots", "sync_runs", "media_uploads", "oauth_states", "oauth_pending",
] as const;
const protectedTables = new Set([
  "social_accounts", "posts", "post_events", "metric_snapshots", "sync_runs", "media_uploads",
]);
const sourceUrl = process.env.SOURCE_DATABASE_URL;
const targetUrl = process.env.TARGET_DATABASE_URL;
if (!sourceUrl || !targetUrl || sourceUrl === targetUrl)
  throw new Error("Set distinct SOURCE_DATABASE_URL and TARGET_DATABASE_URL via secret references.");
if (process.env.MIGRATION_WRITES_PAUSED !== "1")
  throw new Error("Pause application writes, jobs and queue delivery before copying.");
const source = new Client({ connectionString: sourceUrl, connectionTimeoutMillis: 30_000 });
const target = new Client({ connectionString: targetUrl, connectionTimeoutMillis: 30_000 });
const digest = (rows: unknown[]) => createHash("sha256")
  .update(JSON.stringify(rows.map((row) => JSON.stringify(row)).sort())).digest("hex");
try {
  await source.connect();
  await target.connect();
  await source.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
  await source.query("SET LOCAL lock_timeout = '10s'");
  await source.query("SET LOCAL TIME ZONE 'UTC'");
  // Fail closed if a writer is active; keep the snapshot stable during copy.
  await source.query(`LOCK TABLE ${tables.join(",")} IN SHARE MODE`);
  await target.query("BEGIN");
  await target.query("SET LOCAL TIME ZONE 'UTC'");
  await target.query(await readFile(new URL("../db/001_core.sql", import.meta.url), "utf8"));
  await target.query(await readFile(new URL("../db/002_private_api.sql", import.meta.url), "utf8"));
  const existing = await target.query("SELECT 1 FROM workspaces LIMIT 1");
  if (existing.rowCount) throw new Error("Target must be empty; refusing to overwrite data.");
  const workspaces = await source.query("SELECT id FROM workspaces ORDER BY id");
  const summary: Array<{ table: string; rows: number; verified: boolean }> = [];
  for (const table of tables) {
    const snapshot: unknown[] = [];
    const copied: unknown[] = [];
    for (const workspace of workspaces.rows) {
      for (const db of [source, target])
        await db.query("SELECT set_config('signal.workspace_id',$1,true)", [workspace.id]);
      const column = table === "workspaces" ? "id" : "workspace_id";
      const result = await source.query(`SELECT to_jsonb(t) AS row FROM ${table} t WHERE ${column}=$1`, [workspace.id]);
      if (table === "posts" && result.rows.some(({ row }) => row.status === "publishing"))
        throw new Error("Publishing is in flight; reconcile it before migration.");
      for (const { row } of result.rows) {
        await target.query(`INSERT INTO ${table} SELECT * FROM jsonb_populate_record(NULL::${table},$1::jsonb)`, [JSON.stringify(row)]);
        snapshot.push(row);
      }
      const verification = await target.query(`SELECT to_jsonb(t) AS row FROM ${table} t WHERE ${column}=$1`, [workspace.id]);
      copied.push(...verification.rows.map(({ row }) => row));
    }
    if (digest(snapshot) !== digest(copied)) throw new Error("Copy verification failed.");
    if (protectedTables.has(table)) {
      const policy = await target.query("SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid=$1::regclass", [table]);
      if (!policy.rows[0]?.relrowsecurity || !policy.rows[0]?.relforcerowsecurity)
        throw new Error("Target RLS verification failed.");
    }
    summary.push({ table, rows: snapshot.length, verified: true });
  }
  await target.query("COMMIT");
  await source.query("ROLLBACK");
  // Counts only. Payloads include encrypted credentials and are never printed.
  console.log(JSON.stringify({ copied: true, tables: summary }));
} catch {
  await Promise.allSettled([source.query("ROLLBACK"), target.query("ROLLBACK")]);
  console.error("Database copy failed. No connection strings or row data logged. Check maintenance state and database permissions.");
  process.exitCode = 1;
} finally {
  await Promise.allSettled([source.end(), target.end()]);
}
