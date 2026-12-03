import { execFileSync } from "node:child_process";
import { Pool } from "pg";
import { databaseOptions } from "../lib/database-options";
const secret = (name: string, version: string) =>
  execFileSync(
    "gcloud",
    [
      "secrets",
      "versions",
      "access",
      version,
      "--secret=" + name,
      "--project=signal-9b304",
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  ).trim();
let pool: Pool | undefined;
try {
  const uri = new URL(secret("signal-v2-supabase-runtime", "2"));
  uri.port = "6543";
  pool = new Pool({
    ...databaseOptions(uri.toString(), secret("signal-v2-supabase-ca", "1")),
    max: 1,
    connectionTimeoutMillis: 20000,
  });
  const client = await pool.connect();
  await client.query("BEGIN READ ONLY");
  await client.query("SELECT set_config('signal.workspace_id',$1,true)", [
    "dbe68b09-a2f3-4d1d-82b1-400ddf0a4277",
  ]);
  const role = await client.query(
    "SELECT rolname,rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user",
  );
  const membership = await client.query(
    "SELECT count(*)::int AS count FROM memberships WHERE workspace_id=$1 AND auth_subject=$2",
    ["dbe68b09-a2f3-4d1d-82b1-400ddf0a4277", "pVkQPynJehd5YiRXKlmR2uBBteG3"],
  );
  const workspace = await client.query(
    "SELECT jsonb_array_length(strategies) AS plans FROM workspaces WHERE id=$1",
    ["dbe68b09-a2f3-4d1d-82b1-400ddf0a4277"],
  );
  await client.query("ROLLBACK");
  client.release();
  console.log(
    JSON.stringify({
      connected: true,
      tlsVerified: true,
      transactionPooler: true,
      role: role.rows[0].rolname,
      restricted: !role.rows[0].rolsuper && !role.rows[0].rolbypassrls,
      ownerMembershipExists: membership.rows[0].count === 1,
      workspaceAccessible: workspace.rowCount === 1,
    }),
  );
} catch (e) {
  console.log(
    JSON.stringify({
      connected: false,
      errorName: (e as Error).name,
      code: (e as { code?: string }).code,
    }),
  );
  process.exitCode = 1;
} finally {
  await pool?.end();
}
