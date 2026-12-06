import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  authenticateManagement,
  assertManagementOrganization,
  KAGIMO_MANAGEMENT_ISSUER as issuer,
  KAGIMO_MANAGEMENT_AUDIENCE as audience,
} from "../lib/kagimo-management-auth";
import { readManagementOrganizations } from "../lib/kagimo-management";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const config = {
  enabled: true,
  publicKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
  keyId: "test-key",
  clientId: "kagimo-signal-management",
};
const now = 1800000000;
const claims = {
  iss: issuer,
  aud: audience,
  sub: config.clientId,
  iat: now,
  exp: now + 60,
  scope: "signal:management:read",
  actor_subject: "test-kagimo-admin",
  organization_ids: ["company-a"],
};
function request(
  patch: Record<string, unknown> = {},
  header: Record<string, unknown> = {},
) {
  const encode = (v: unknown) =>
    Buffer.from(JSON.stringify(v)).toString("base64url");
  const content = `${encode({ alg: "RS256", typ: "JWT", kid: config.keyId, ...header })}.${encode({ ...claims, ...patch })}`;
  const jwt = `${content}.${sign("RSA-SHA256", Buffer.from(content), privateKey).toString("base64url")}`;
  return new Request("https://signal-tool.com/api/management/organizations", {
    headers: { authorization: `Bearer ${jwt}` },
  });
}
test("management API pins its separate signing key, issuer, audience, scope, actor and short expiry", () => {
  assert.equal(
    authenticateManagement(request(), config, now).actorSubject,
    claims.actor_subject,
  );
  for (const patch of [
    { iss: "https://kagimo.app" },
    { aud: "another-app" },
    { sub: "signal" },
    { scope: "openid" },
    { exp: now },
    { exp: now + 61 },
    { iat: now + 6 },
    { nbf: now + 1 },
    { actor_subject: "" },
    { organization_ids: [] },
    { organization_ids: ["bad/path"] },
  ])
    assert.throws(() => authenticateManagement(request(patch), config, now));
  assert.throws(() =>
    authenticateManagement(request({}, { alg: "none" }), config, now),
  );
  assert.throws(() =>
    authenticateManagement(request({}, { kid: "other" }), config, now),
  );
  const wrong = generateKeyPairSync("rsa", { modulusLength: 2048 });
  assert.throws(() =>
    authenticateManagement(
      request(),
      {
        ...config,
        publicKey: wrong.publicKey
          .export({ type: "spki", format: "pem" })
          .toString(),
      },
      now,
    ),
  );
  assert.throws(
    () => authenticateManagement(request(), { ...config, enabled: false }, now),
    /APIが見つかりません/,
  );
  assert.throws(
    () =>
      authenticateManagement(
        request(),
        { ...config, publicKey: undefined },
        now,
      ),
    /未完了/,
  );
  assert.throws(
    () =>
      assertManagementOrganization(
        authenticateManagement(request(), config, now),
        "company-b",
      ),
    /権限/,
  );
});
async function fixture() {
  const db = new PGlite();
  await db.exec(
    "CREATE ROLE signal_v2_app NOBYPASSRLS; CREATE ROLE signal_v2_migrate NOLOGIN NOBYPASSRLS; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;",
  );
  for (const path of [
    "db/001_core.sql",
    "supabase/migrations/20261205222141_operator_support.sql",
    "supabase/migrations/20261206023907_managed_settings_roles.sql",
    "supabase/migrations/20261206041203_kagimo_management_readonly.sql",
  ]) {
    await db.exec(
      await readFile(new URL(`../${path}`, import.meta.url), "utf8"),
    );
  }
  await db.exec(
    await readFile(
      new URL(
        "../supabase/migrations/20261206041203_kagimo_management_readonly.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const other = "22222222-2222-4222-8222-222222222222",
    extra = "33333333-3333-4333-8333-333333333333";
  await db.query(
    "INSERT INTO workspaces(id,name) VALUES($1,'First'),($2,'Other company'),($3,'Second workspace')",
    [DEMO_WORKSPACE, other, extra],
  );
  await db.query(
    "INSERT INTO signal_operator.operators(auth_subject,is_admin,display_name) VALUES('test-admin',true,'Admin'),('test-agency',false,'Agency'),('test-customer',false,'Customer')",
  );
  await db.query(
    "INSERT INTO signal_operator.operator_assignments(workspace_id,auth_subject,active,updated_by) VALUES($1,'test-agency',true,'test-admin')",
    [DEMO_WORKSPACE],
  );
  await db.query(
    "INSERT INTO signal_identity.links(issuer,subject,auth_subject,email) VALUES($1,'test-kagimo-admin','test-admin','admin@example.test'),($1,'test-kagimo-agency','test-agency','agency@example.test'),($1,'test-kagimo-customer','test-customer','customer@example.test')",
    [issuer],
  );
  for (const [org, w] of [
    ["company-a", DEMO_WORKSPACE],
    ["company-a", extra],
    ["company-b", other],
  ])
    await db.query(
      "INSERT INTO signal_identity.workspace_bindings(issuer,organization_id,workspace_id) VALUES($1,$2,$3)",
      [issuer, org, w],
    );
  const s = seed(),
    a = {
      ...s.accounts[0],
      tokenEncrypted: "NEVER_RETURN_TOKEN",
      externalId: "account",
      username: "test_account",
    };
  await db.query(
    "INSERT INTO social_accounts(id,workspace_id,external_id,payload) VALUES($1,$2,$3,$4)",
    [a.id, DEMO_WORKSPACE, a.externalId, JSON.stringify(a)],
  );
  const p = {
    ...s.posts[0],
    caption: "NEVER_RETURN_CAPTION",
    accountId: a.id,
    status: "published",
    scheduledAt: null,
  };
  await db.query(
    "INSERT INTO posts(id,workspace_id,social_account_id,status,payload) VALUES($1,$2,$3,'published',$4)",
    [p.id, DEMO_WORKSPACE, a.id, JSON.stringify(p)],
  );
  await db.exec(
    "GRANT SELECT ON workspaces,social_accounts,posts TO signal_v2_app; SET ROLE signal_v2_app;",
  );
  const pool = {
    connect: async () => ({ query: db.query.bind(db), release() {} }),
  } as unknown as Pick<import("pg").Pool, "connect">;
  return { db, pool };
}
test("company-scoped reads preserve RLS, reject unlinked or non-admin actors, and return only safe aggregates", async () => {
  const { db, pool } = await fixture();
  const principal = {
    actorSubject: claims.actor_subject,
    organizations: ["company-a"],
    clientId: config.clientId,
  };
  try {
    const result = await readManagementOrganizations(
      principal,
      {},
      pool,
      "2026-12-06T00:00:00Z",
    );
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].workspaceCount, 2);
    assert.equal(
      result.items[0].workspaces.find((w) => w.id === DEMO_WORKSPACE)?.posts
        .byStatus.published,
      1,
    );
    assert.equal(
      result.items[0].workspaces.find((w) => w.id === DEMO_WORKSPACE)
        ?.operators[0].name,
      "Agency",
    );
    const serialized = JSON.stringify(result);
    for (const secret of [
      "NEVER_RETURN_TOKEN",
      "NEVER_RETURN_CAPTION",
      "admin@example.test",
      "test-admin",
      "Other company",
    ])
      assert.equal(serialized.includes(secret), false);
    await assert.rejects(
      readManagementOrganizations(
        principal,
        { organizationId: "company-b" },
        pool,
      ),
      /権限/,
    );
    for (const actorSubject of [
      "not-linked",
      "test-kagimo-agency",
      "test-kagimo-customer",
    ])
      await assert.rejects(
        readManagementOrganizations({ ...principal, actorSubject }, {}, pool),
        /MOGCIA管理者/,
      );
    const all = { ...principal, organizations: ["*"] };
    const page = await readManagementOrganizations(all, { limit: 1 }, pool);
    assert.equal(page.nextCursor, "company-a");
    assert.equal(
      (
        await readManagementOrganizations(
          all,
          { limit: 1, after: page.nextCursor! },
          pool,
        )
      ).items[0].organizationId,
      "company-b",
    );
    await assert.rejects(
      readManagementOrganizations(all, { organizationId: "unbound" }, pool),
      /見つかりません/,
    );
    await assert.rejects(
      readManagementOrganizations(all, { limit: 51 }, pool),
      /取得件数/,
    );
    // Read-only runtime grants cannot create bindings or elevate an actor.
    await assert.rejects(
      db.query(
        "UPDATE signal_identity.links SET auth_subject='test-customer' WHERE subject='test-kagimo-admin'",
      ),
      /permission denied/i,
    );
    await db.exec(
      "RESET ROLE; UPDATE signal_operator.operators SET active=false WHERE auth_subject='test-admin'; SET ROLE signal_v2_app;",
    );
    await assert.rejects(
      readManagementOrganizations(all, {}, pool),
      /MOGCIA管理者/,
    );
    const policies = await db.query<{relname:string;relforcerowsecurity:boolean}>(
      "SELECT relname,relforcerowsecurity FROM pg_class WHERE relname IN ('links','workspace_bindings')",
    );
    assert.ok(policies.rows.every((r) => r.relforcerowsecurity));
    await db.exec("RESET ROLE; SET ROLE anon;");
    await assert.rejects(
      db.query("SELECT * FROM signal_identity.links"),
      /permission denied/i,
    );
  } finally {
    await db.close();
  }
});
