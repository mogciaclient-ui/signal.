import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  accessFor,
  manageNotice,
  noticeFor,
  requireAssigned,
  workspaceOperators,
} from "../lib/operators";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import { Actor, assertRole } from "../lib/model";
import { saveDraft, transition } from "../lib/workflow";
import { runPublish } from "../lib/jobs";
const owner: Actor = {
  subject: "owner-user-0000000000000001",
  workspaceId: DEMO_WORKSPACE,
  role: "owner",
};
const admin: Actor = { ...owner, subject: "test-platform-admin-00000001", role:"admin" };
const operatorUid = "operator-user-0000000000001",
  second = "22222222-2222-4222-8222-222222222222";
async function fixture() {
  const db = new PGlite();
  await db.exec(
    "CREATE ROLE signal_v2_app NOBYPASSRLS; CREATE ROLE signal_v2_migrate NOLOGIN NOBYPASSRLS; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;",
  );
  await db.exec(
    await readFile(new URL("../db/001_core.sql", import.meta.url), "utf8"),
  );
  const migration = await readFile(
    new URL(
      "../supabase/migrations/20261205222141_operator_support.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await db.exec(migration);
  await db.exec(migration);
  const managed = await readFile(new URL("../supabase/migrations/20261206023907_managed_settings_roles.sql",import.meta.url),"utf8");
  await db.exec(managed);
  await db.exec(managed);
  await db.query("INSERT INTO signal_operator.operators(auth_subject,active,can_manage_notices,is_admin,display_name) VALUES($1,true,true,true,'Test administrator')",[admin.subject]);
  await db.query(
    "INSERT INTO workspaces(id,name) VALUES($1,'one'),($2,'two')",
    [DEMO_WORKSPACE, second],
  );
  await db.query(
    "INSERT INTO memberships(workspace_id,auth_subject,role) VALUES($1,$2,'owner')",
    [DEMO_WORKSPACE, owner.subject],
  );
  await db.query(
    "INSERT INTO signal_operator.operators(auth_subject,can_manage_notices) VALUES($1,true)",
    [operatorUid],
  );
  await db.exec(
    "GRANT SELECT,INSERT,UPDATE ON workspaces,memberships TO signal_v2_app; SET ROLE signal_v2_app;",
  );
  const pool = {
    query: db.query.bind(db),
    connect: async () => ({ query: db.query.bind(db), release() {} }),
  } as unknown as Pick<import("pg").Pool, "query" | "connect">;
  return { db, pool };
}
test("Operator can log in without customer membership, but cannot select unassigned workspaces or grant themselves access", async () => {
  const { db, pool } = await fixture();
  try {
    const access = await accessFor(operatorUid, pool);
    assert.equal(access.operator, true);
    assert.equal(access.canManageNotices, true);
    assert.equal(access.workspaces.length, 0);
    assert.throws(() => requireAssigned(access, DEMO_WORKSPACE));
    await assert.rejects(
      workspaceOperators(
        { ...owner, subject: operatorUid, role: "operator" },
        { uid: operatorUid, action: "assign" },
        pool,
      ),
      /運営管理者/,
    );
    assert.equal((await accessFor("unregistered-user", pool)).operator, false);
  } finally {
    await db.close();
  }
});
test("Only platform administrators can assign/revoke an agency; audit is scoped and revocation removes access", async () => {
  const { db, pool } = await fixture();
  try {
    await assert.rejects(
      workspaceOperators(
        { ...owner, workspaceId: second },
        { uid: operatorUid, action: "assign" },
        pool,
      ),
      /運営管理者/,
    );
    await assert.rejects(
      workspaceOperators(
        admin,
        { uid: "unknown-user-00000000000001", action: "assign" },
        pool,
      ),
      /登録済み/,
    );
    const rows = await workspaceOperators(
      admin,
      { uid: operatorUid, action: "assign" },
      pool,
    );
    assert.equal(rows[0].uid, operatorUid);
    const access = await accessFor(operatorUid, pool);
    assert.equal(requireAssigned(access, DEMO_WORKSPACE), DEMO_WORKSPACE);
    assert.throws(() => requireAssigned(access, second));
    await db.query("SELECT set_config('signal.workspace_id',$1,false)", [
      second,
    ]);
    assert.equal(
      (await db.query("SELECT * FROM signal_operator.operator_access_events"))
        .rows.length,
      0,
    );
    await workspaceOperators(
      admin,
      { uid: operatorUid, action: "revoke" },
      pool,
    );
    assert.equal((await accessFor(operatorUid, pool)).workspaces.length, 0);
    assert.equal(
      (
        await db.query("SELECT * FROM memberships WHERE auth_subject=$1", [
          operatorUid,
        ])
      ).rows.length,
      0,
    );
    await db.query("SELECT set_config('signal.workspace_id',$1,false)", [
      DEMO_WORKSPACE,
    ]);
    assert.equal(
      (await db.query("SELECT * FROM signal_operator.operator_access_events"))
        .rows.length,
      2,
    );
  } finally {
    await db.close();
  }
});
test("Notice editing is reserved to operators, supports scoped overrides, audits changes and rejects stale saves", async () => {
  const { db, pool } = await fixture();
  try {
    await assert.rejects(
      manageNotice(
        owner.subject,
        { scope: "global", message: "no", active: true, revision: 0 },
        pool,
      ),
      /権限/,
    );
    const global = await manageNotice(
      operatorUid,
      { scope: "global", message: "全体のお知らせ", active: true, revision: 0 },
      pool,
    );
    assert.equal(global.revision, 1);
    assert.equal((await noticeFor(second, pool))?.message, "全体のお知らせ");
    await assert.rejects(
      manageNotice(
        operatorUid,
        { scope: "global", message: "古い画面", active: true, revision: 0 },
        pool,
      ),
      /更新/,
    );
    await assert.rejects(
      manageNotice(
        operatorUid,
        { scope: second, message: "unauthorized", active: true, revision: 0 },
        pool,
      ),
      /担当/,
    );
    await workspaceOperators(
      admin,
      { uid: operatorUid, action: "assign" },
      pool,
    );
    await manageNotice(
      operatorUid,
      {
        scope: DEMO_WORKSPACE,
        message: "担当先だけ",
        active: true,
        revision: 0,
      },
      pool,
    );
    assert.equal(
      (await noticeFor(DEMO_WORKSPACE, pool))?.message,
      "担当先だけ",
    );
    assert.equal((await noticeFor(second, pool))?.message, "全体のお知らせ");
    await manageNotice(
      operatorUid,
      {
        scope: DEMO_WORKSPACE,
        message: "担当先だけ",
        active: false,
        revision: 1,
      },
      pool,
    );
    assert.equal(
      (await noticeFor(DEMO_WORKSPACE, pool))?.message,
      "全体のお知らせ",
    );
    const history = await db.query<{ history: unknown[] }>(
      "SELECT history FROM signal_operator.operator_notices WHERE scope=$1",
      [DEMO_WORKSPACE],
    );
    assert.equal(history.rows[0].history.length, 2);
    await db.exec("RESET ROLE");
    await db.query(
      "UPDATE signal_operator.operators SET active=false WHERE auth_subject=$1",
      [operatorUid],
    );
    await db.exec("SET ROLE signal_v2_app");
    await assert.rejects(
      manageNotice(
        operatorUid,
        { scope: "global", message: "無効", active: true, revision: 1 },
        pool,
      ),
      /権限/,
    );
  } finally {
    await db.close();
  }
});
test("Data API roles cannot read or update operators, announcements, or assignment events", async () => {
  const { db } = await fixture();
  try {
    await db.exec("RESET ROLE");
    for (const role of ["anon", "authenticated", "service_role"]) {
      await db.exec(`SET ROLE ${role}`);
      for (const table of [
        "operators",
        "operator_notices",
        "operator_access_events",
      ])
        await assert.rejects(
          db.query(`SELECT * FROM signal_operator.${table}`),
          /permission denied/,
        );
      await db.exec("RESET ROLE");
    }
    await db.exec("SET ROLE signal_v2_app");
    await assert.rejects(
      db.query(
        "INSERT INTO signal_operator.operators(auth_subject) VALUES('self-escalation')",
      ),
      /permission denied/,
    );
    await assert.rejects(
      db.query(
        "INSERT INTO signal_operator.operator_notices(scope,message,active,revision,updated_by) VALUES('global','spoof',true,1,$1)",
        [operatorUid],
      ),
      /row-level security/,
    );
  } finally {
    await db.close();
  }
});
test("Operator-created drafts always require customer approval, including workspaces with optional approvals", async () => {
  const s = seed();
  s.workspace.approvalRequired = false;
  const op: Actor = { ...owner, subject: operatorUid, role: "operator" };
  let p = saveDraft(s, op, {
    accountId: s.accounts[0].id,
    title: "運営作成",
    caption: "確認用",
    format: "image",
    media: [
      {
        id: crypto.randomUUID(),
        path: `workspaces/${owner.workspaceId}/test.jpg`,
        mime: "image/jpeg",
        width: 1080,
        height: 1080,
      },
    ],
    scheduledAt: new Date(Date.now() + 3600000).toISOString(),
  });
  assert.equal(p.operatorApprovalRequired, true);
  for (const action of ["schedule", "approve", "reject", "retry", "cancel"])
    assert.throws(
      () => transition(s, op, p.id, action, p.version, "理由"),
      /お客さん側/,
    );
  assert.throws(() => assertRole(op, ["owner"]));
  transition(s, op, p.id, "submit", p.version);
  transition(s, owner, p.id, "reject", p.version, "修正してください");
  p = saveDraft(s, op, { ...p, caption: "修正後" }, p.version);
  transition(s, op, p.id, "submit", p.version, "依頼された内容を修正しました");
  transition(s, owner, p.id, "approve", p.version);
  assert.equal(p.status, "scheduled");
  assert.throws(() => saveDraft(s, op, { ...p }, p.version));
  assert.throws(() => transition(s, op, p.id, "cancel", p.version));
  p.status = "draft";
  assert.throws(
    () => transition(s, owner, p.id, "schedule", p.version),
    /承認が必要/,
  );
  p.status = "scheduled";
  p.approvedVersion = null;
  p.scheduledAt = new Date(Date.now() - 1000).toISOString();
  const store = (async (
    _a: Actor,
    _w: boolean,
    fn: (state: import("../lib/model").State) => unknown,
  ) => fn(s)) as unknown as typeof import("../lib/store").withState;
  await assert.rejects(
    runPublish(owner, p.id, {
      store,
      adapter: {} as never,
      checkLimit: async () => {
        throw new Error("must not publish");
      },
    }),
    /再承認/,
  );
});

test("Demo access and notice reads do not initialize a production database connection", async () => {
  const previous = process.env.SIGNAL_DEMO;
  process.env.SIGNAL_DEMO = "1";
  try {
    const access = await accessFor("demo-owner");
    assert.equal(access.operator, false);
    assert.equal(access.workspaces[0].role, "owner");
    assert.equal(await noticeFor(DEMO_WORKSPACE), null);
    await assert.rejects(
      manageNotice("demo-owner", { scope: "global" }),
      /デモ/,
    );
  } finally {
    if (previous === undefined) delete process.env.SIGNAL_DEMO;
    else process.env.SIGNAL_DEMO = previous;
  }
});

test("Atomic migration switches to the existing owner only inside its transaction and restores SET restrictions", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "CREATE ROLE signal_v2_app NOBYPASSRLS; CREATE ROLE signal_v2_migrate NOLOGIN NOBYPASSRLS;",
    );
    await db.exec(
      await readFile(new URL("../db/001_core.sql", import.meta.url), "utf8"),
    );
    await db.exec("GRANT REFERENCES ON workspaces TO signal_v2_migrate;");
    const sql = await readFile(
        new URL(
          "../supabase/migrations/20261205222141_operator_support.sql",
          import.meta.url,
        ),
        "utf8",
      ),
      first = sql.indexOf("\n") + 1,
      rest = sql.slice(first),
      split = rest.indexOf(
        "CREATE TABLE IF NOT EXISTS signal_operator.operator_assignments",
      );
    await db.exec(
      "BEGIN; GRANT signal_v2_migrate TO postgres WITH SET TRUE;" +
        sql.slice(0, first) +
        "CREATE SCHEMA signal_identity AUTHORIZATION signal_v2_migrate;" +
        "SET LOCAL ROLE signal_v2_migrate;" +
        rest.slice(0, split) +
        "INSERT INTO signal_operator.operators(auth_subject,can_manage_notices) VALUES('migration-test-operator',true);" +
        rest.slice(split) +
        await readFile(new URL("../supabase/migrations/20261206023907_managed_settings_roles.sql",import.meta.url),"utf8") +
        await readFile(new URL("../supabase/migrations/20261206041203_kagimo_management_readonly.sql",import.meta.url),"utf8") +
        "RESET ROLE; REVOKE signal_v2_migrate FROM postgres GRANTED BY postgres; COMMIT;",
    );
    const options = await db.query<{
      set_option: boolean;
      inherit_option: boolean;
      admin_option: boolean;
    }>(
      "SELECT m.set_option,m.inherit_option,m.admin_option FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.roleid JOIN pg_roles u ON u.oid=m.member WHERE r.rolname='signal_v2_migrate' AND u.rolname='postgres'",
    );
    assert.equal(options.rows.length, 0);
    assert.equal(
      (
        await db.query<{ rolcanlogin: boolean }>(
          "SELECT rolcanlogin FROM pg_roles WHERE rolname='signal_v2_migrate'",
        )
      ).rows[0].rolcanlogin,
      false,
    );
    assert.equal(
      (
        await db.query<{ permission: boolean }>(
          "SELECT has_table_privilege('signal_v2_app','public.memberships','DELETE') AS permission",
        )
      ).rows[0].permission,
      false,
    );
    await db.exec("SET ROLE signal_v2_app;");
    assert.equal(
      (
        await db.query(
          "SELECT * FROM signal_operator.operators WHERE auth_subject='migration-test-operator'",
        )
      ).rows.length,
      1,
    );
  } finally {
    await db.close();
  }
});

test("platform administrator sees every workspace; customer owner cannot change assignments or self-promote",async()=>{
 const {db,pool}=await fixture();
 try {
  const access=await accessFor(admin.subject,pool);
  assert.equal(access.admin,true);assert.equal(access.workspaces.length,2);assert.ok(access.workspaces.every(w=>w.role==="admin"));
  assert.equal((await accessFor(owner.subject,pool)).admin,false);
  await assert.rejects(workspaceOperators(owner,{uid:operatorUid,action:"assign"},pool),/運営管理者/);
  await assert.rejects(db.query("UPDATE signal_operator.operators SET is_admin=true WHERE auth_subject=$1",[operatorUid]),/permission|権限/i);
  await db.exec("RESET ROLE");await db.query("UPDATE signal_operator.operators SET active=false WHERE auth_subject=$1",[admin.subject]);await db.exec("SET ROLE signal_v2_app");
  assert.equal((await accessFor(admin.subject,pool)).admin,false);
 } finally {await db.close();}
});
