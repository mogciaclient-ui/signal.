import assert from "node:assert/strict";
import test from "node:test";
import { unifiedAuthorizationUrl, exchangeUnifiedCode, unifiedAccounts } from "../dist/instagram/unified.js";

process.env.INSTAGRAM_APP_ID = "app-123";
process.env.INSTAGRAM_APP_SECRET = "test-secret";
process.env.INSTAGRAM_REDIRECT_URI = "https://worker.example/oauth/callback";

test("Unified Login is gated and asks Meta to display both login options", () => {
  delete process.env.INSTAGRAM_UNIFIED_CONFIG_ID;
  assert.throws(() => unifiedAuthorizationUrl("state"), /not configured/);
  process.env.INSTAGRAM_UNIFIED_CONFIG_ID = "config-123";
  const url = new URL(unifiedAuthorizationUrl("state-123"));
  assert.equal(url.searchParams.get("config_id"), "config-123");
  assert.equal(url.searchParams.get("prompt"), "login");
  assert.equal(url.searchParams.get("state"), "state-123");
  assert.equal(url.searchParams.has("scope"), false);
});

test("BISU code exchange validates app, grants and portfolio without user-token exchange", async () => {
  const original = globalThis.fetch;
  const calls = [];
  const scopes = ["instagram_basic", "instagram_content_publish", "instagram_manage_insights"];
  let validApp = "app-123";
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    calls.push(url);
    if (url.pathname.endsWith("/oauth/access_token")) return Response.json({ access_token: "test-token" });
    if (url.pathname.endsWith("/debug_token")) return Response.json({ data: { is_valid: true, app_id: validApp, scopes, expires_at: 2000000000 } });
    return Response.json({ client_business_id: "business-123" });
  };
  try {
    const result = await exchangeUnifiedCode("code-123");
    assert.equal(result.clientBusinessId, "business-123");
    assert.equal(result.tokenExpiresAt, 2000000000000);
    assert.equal(calls.filter(url => url.pathname.endsWith("/oauth/access_token")).length, 1);
    assert.ok(calls.every(url => !url.searchParams.has("fb_exchange_token")));
    validApp = "other-app";
    await assert.rejects(exchangeUnifiedCode("code-123"), /required Instagram permissions/);
    validApp = "app-123";
    scopes.pop();
    await assert.rejects(exchangeUnifiedCode("code-123"), /required Instagram permissions/);
  } finally { globalThis.fetch = original; }
});

test("account discovery follows cursors without trusting the response's next URL", async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(input);
    calls.push(url);
    assert.equal(init.headers.Authorization, "Bearer test-token");
    return Response.json(url.searchParams.has("after")
      ? { data: [{ id: "2", username: "second" }] }
      : { data: [{ id: "1", username: "first" }], paging: { next: "https://untrusted.example", cursors: { after: "cursor-2" } } });
  };
  try {
    assert.deepEqual((await unifiedAccounts("test-token")).map(item => item.id), ["1", "2"]);
    assert.ok(calls.every(url => url.origin === "https://graph.facebook.com"));
  } finally { globalThis.fetch = original; }
});
