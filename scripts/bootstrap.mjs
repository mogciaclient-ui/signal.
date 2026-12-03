import pg from "pg";
import { readFile } from "node:fs/promises";
import { KeyManagementServiceClient } from "@google-cloud/kms";
const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const c = await pool.connect();
try {
  await c.query(
    await readFile(new URL("../db/001_core.sql", import.meta.url), "utf8"),
  );
  const password = process.env.RUNTIME_DB_PASSWORD;
  if (!password || !/^[A-Za-z0-9_-]{32,}$/.test(password))
    throw new Error("Runtime password is unavailable");
  const exists = await c.query("SELECT 1 FROM pg_roles WHERE rolname=$1", [
    "signal_v2_app",
  ]);
  if (!exists.rowCount)
    await c.query(
      `CREATE ROLE signal_v2_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD '${password}'`,
    );
  else
    await c.query(
      `ALTER ROLE signal_v2_app NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD '${password}'`,
    );
  await c.query("GRANT USAGE ON SCHEMA public TO signal_v2_app");
  await c.query(
    "GRANT SELECT,INSERT,UPDATE ON workspaces,memberships,social_accounts,posts,post_events,metric_snapshots,sync_runs,media_uploads TO signal_v2_app",
  );
  await c.query(
    "GRANT SELECT,INSERT,UPDATE,DELETE ON oauth_states,oauth_pending TO signal_v2_app",
  );
  console.log("Database migration and restricted runtime role ready");
  if (process.env.SOURCE_META_TOKEN) {
    const token = process.env.SOURCE_META_TOKEN;
    const expected = process.env.META_ACCOUNT_ID;
    const response = await fetch(
      `https://graph.facebook.com/v24.0/${expected}?fields=id,username`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    const profile = await response.json();
    if (
      !response.ok ||
      profile.id !== expected ||
      profile.username !== "mogcia"
    )
      throw new Error("The approved source account could not be verified");
    const [encrypted] = await new KeyManagementServiceClient().encrypt({
      name: process.env.TOKEN_KMS_KEY,
      plaintext: Buffer.from(token),
    });
    const account = {
      id: process.env.STAGING_ACCOUNT_ID,
      username: profile.username,
      externalId: profile.id,
      pageId: process.env.META_PAGE_ID,
      pageName: "MOGCIA.inc",
      status: "connected",
      scopes: [
        "pages_show_list",
        "pages_read_engagement",
        "instagram_basic",
        "instagram_manage_insights",
        "instagram_content_publish",
      ],
      tokenEncrypted: Buffer.from(encrypted.ciphertext).toString("base64"),
      tokenExpiresAt: null,
      lastSyncedAt: null,
    };
    await c.query("BEGIN");
    await c.query("SELECT set_config('signal.workspace_id',$1,true)", [
      process.env.STAGING_WORKSPACE_ID,
    ]);
    await c.query(
      "INSERT INTO workspaces(id,name,approval_required) VALUES($1,$2,true) ON CONFLICT(id) DO NOTHING",
      [process.env.STAGING_WORKSPACE_ID, "MOGCIA / v2検証"],
    );
    await c.query(
      "INSERT INTO memberships(workspace_id,auth_subject,role) VALUES($1,$2,$3) ON CONFLICT(workspace_id,auth_subject) DO NOTHING",
      [
        process.env.STAGING_WORKSPACE_ID,
        process.env.OWNER_AUTH_SUBJECT,
        "owner",
      ],
    );
    await c.query(
      "INSERT INTO social_accounts(id,workspace_id,external_id,payload) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET payload=$4",
      [
        account.id,
        process.env.STAGING_WORKSPACE_ID,
        profile.id,
        JSON.stringify(account),
      ],
    );
    await c.query("COMMIT");
    console.log(
      "Approved @mogcia connection imported into isolated staging workspace",
    );
  }
} catch (e) {
  await c.query("ROLLBACK").catch(() => {});
  console.error(e instanceof Error ? e.message : "Bootstrap failed");
  process.exitCode = 1;
} finally {
  c.release();
  await pool.end();
}
