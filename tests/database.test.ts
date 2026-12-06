import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
test("PostgreSQL schema migrates twice; RLS and ownership reject cross-workspace records", async () => {
  const db = new PGlite();
  try {
    const sql = await readFile(
      new URL("../db/001_core.sql", import.meta.url),
      "utf8",
    );
    await db.exec(sql);
    await db.exec(sql);
    const w1 = "11111111-1111-4111-8111-111111111111";
    const w2 = "22222222-2222-4222-8222-222222222222";
    const a = "33333333-3333-4333-8333-333333333333";
    await db.query("INSERT INTO workspaces(id,name) VALUES($1,$2),($3,$4)", [
      w1,
      "one",
      w2,
      "two",
    ]);
    await db.query(
      "INSERT INTO social_accounts(id,workspace_id,external_id,payload) VALUES($1,$2,$3,$4)",
      [a, w1, "ig-one", JSON.stringify({ id: a })],
    );
    await db.exec(
      "CREATE ROLE signal_app; GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO signal_app; SET ROLE signal_app;",
    );
    await db.query("SELECT set_config('signal.workspace_id',$1,false)", [w2]);
    assert.equal(
      (await db.query("SELECT * FROM social_accounts")).rows.length,
      0,
    );
    await assert.rejects(
      db.query(
        "INSERT INTO social_accounts(id,workspace_id,external_id,payload) VALUES($1,$2,$3,$4)",
        ["44444444-4444-4444-8444-444444444444", w1, "other", "{}"],
      ),
      /row-level security/,
    );
    await assert.rejects(
      db.query(
        "INSERT INTO posts(id,workspace_id,social_account_id,status,payload) VALUES($1,$2,$3,$4,$5)",
        ["55555555-5555-4555-8555-555555555555", w2, a, "draft", "{}"],
      ),
      /foreign key/,
    );
    await db.query("SELECT set_config('signal.workspace_id',$1,false)", [w1]);
    assert.equal(
      (await db.query("SELECT * FROM social_accounts")).rows.length,
      1,
    );
  } finally {
    await db.close();
  }
});

test("Supabase API roles cannot read Signal data or encrypted credentials", async () => {
  const db = new PGlite();
  try {
    await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;");
    await db.exec(await readFile(new URL("../db/001_core.sql", import.meta.url), "utf8"));
    // Simulate Supabase's default grants on public schema tables, including
    // tables (memberships and OAuth) intentionally accessed by the server only.
    await db.exec("GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role; GRANT ALL ON ALL TABLES IN SCHEMA public TO anon,authenticated,service_role;");
    const hardening = await readFile(new URL("../db/002_private_api.sql", import.meta.url), "utf8");
    await db.exec(hardening);
    await db.exec(hardening);
    for (const role of ["anon", "authenticated", "service_role"]) {
      await db.exec(`SET ROLE ${role}`);
      for (const table of ["workspaces", "memberships", "social_accounts", "posts", "post_events", "metric_snapshots", "sync_runs", "media_uploads", "oauth_states", "oauth_pending"])
        await assert.rejects(db.query(`SELECT * FROM ${table}`), /permission denied/);
      await db.exec("RESET ROLE");
    }
    await db.exec("CREATE ROLE signal_v2_app NOBYPASSRLS; GRANT USAGE ON SCHEMA public TO signal_v2_app; GRANT SELECT ON ALL TABLES IN SCHEMA public TO signal_v2_app; SET ROLE signal_v2_app;");
    assert.equal((await db.query("SELECT * FROM memberships")).rows.length, 0);
    assert.equal((await db.query("SELECT * FROM social_accounts")).rows.length, 0);
  } finally {
    await db.close();
  }
});

test("common profile migration is additive, rerunnable and inherits workspace isolation",async()=>{
 const db=new PGlite();
 try {
   await db.exec(await readFile(new URL("../db/001_core.sql",import.meta.url),"utf8"));
   const sql=await readFile(new URL("../supabase/migrations/20261206090000_common_profile.sql",import.meta.url),"utf8");
   await db.exec(sql);await db.exec(sql);
   const first="11111111-1111-4111-8111-111111111111",second="22222222-2222-4222-8222-222222222222";
   await db.query("INSERT INTO workspaces(id,name) VALUES($1,'first'),($2,'second')",[first,second]);
   await db.exec("ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY; ALTER TABLE workspaces FORCE ROW LEVEL SECURITY; CREATE POLICY profile_workspace ON workspaces USING(id::text=current_setting('signal.workspace_id',true)) WITH CHECK(id::text=current_setting('signal.workspace_id',true)); CREATE ROLE profile_app NOBYPASSRLS; GRANT SELECT,UPDATE ON workspaces TO profile_app; SET ROLE profile_app");
   await db.query("SELECT set_config('signal.workspace_id',$1,false)",[first]);
   await db.query("UPDATE workspaces SET common_profile=$1 WHERE id=$2",[JSON.stringify({revision:1,name:"saved"}),first]);
   assert.equal((await db.query("SELECT common_profile FROM workspaces")).rows.length,1);
   assert.equal((await db.query("UPDATE workspaces SET common_profile='{}' WHERE id=$1 RETURNING id",[second])).rows.length,0);
   await assert.rejects(db.query("UPDATE workspaces SET common_profile='[]' WHERE id=$1",[first]),/check constraint/);
   await db.query("SELECT set_config('signal.workspace_id',$1,false)",[second]);
   assert.equal((await db.query<{common_profile:unknown}>("SELECT common_profile FROM workspaces")).rows[0].common_profile,null);
 } finally {await db.close()}
});
