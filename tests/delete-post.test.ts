import test from "node:test";
import assert from "node:assert/strict";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import type { Actor } from "../lib/model";
import type { withState } from "../lib/store";
import type { ZernioRequest } from "../lib/zernio-publish";
import { deletePublishedPost } from "../lib/delete-post";
import { canDeleteFacebookPost, publishedPostUrl } from "../lib/post-actions";

function fixture() {
  const state = seed();
  const actor: Actor = { subject: "owner", role: "owner", workspaceId: DEMO_WORKSPACE };
  const account = state.accounts[0];
  Object.assign(account, { platform: "facebook", provider: "zernio", status: "connected", zernio: { accountId: "fb-account", profileId: "profile" } });
  const post = state.posts[0];
  Object.assign(post, { accountId: account.id, status: "published", externalId: "native-post", zernioPostId: "remote-post", permalink: "https://www.facebook.com/posts/123" });
  const target = { platform: "facebook", accountId: "fb-account", platformPostId: "native-post", status: "published" };
  const calls: { route: string; body: unknown }[] = [];
  const services = {
    store: (async (_actor, _mutate, fn) => fn(state)) as typeof withState,
    request: (async (_actor, _account, route, body) => {
      calls.push({ route, body });
      return body ? { success: true } : { post: { platforms: [target] } };
    }) as ZernioRequest,
    demo: () => false,
  };
  return { state, actor, account, post, target, calls, services };
}
test("Facebook deletion targets one verified account, keeps history, and is repeat-safe", async () => {
  const f = fixture(); const oldVersion = f.post.version;
  await deletePublishedPost(f.actor, f.post.id, oldVersion, true, f.services);
  assert.deepEqual(f.calls.map(c => c.route), ["posts/remote-post", "posts/remote-post/unpublish"]);
  assert.deepEqual(f.calls[1].body, { platform: "facebook", accountId: "fb-account" });
  assert.ok(f.post.deletedAt); assert.equal(f.post.version, oldVersion + 1);
  assert.equal(f.state.events.at(-1)?.kind, "deleted_from_facebook");
  assert.ok(f.state.posts.includes(f.post));
  await deletePublishedPost(f.actor, f.post.id, oldVersion, true, f.services);
  assert.equal(f.calls.length, 2);
  assert.equal(publishedPostUrl(f.account, f.post), null);
});
test("deletion rejects unauthorized roles, missing confirmation, stale versions, unsupported platforms and demo", async () => {
  for (const role of ["viewer", "approver", "operator"] as const) {
    const f = fixture();
    await assert.rejects(deletePublishedPost({ ...f.actor, role }, f.post.id, f.post.version, true, f.services), /権限/);
    assert.equal(f.calls.length, 0);
  }
  const f = fixture();
  await assert.rejects(deletePublishedPost(f.actor, f.post.id, f.post.version, false, f.services), /確認/);
  await assert.rejects(deletePublishedPost(f.actor, f.post.id, -1, true, f.services), /更新/);
  for (const platform of ["instagram", "tiktok"] as const) {
    f.account.platform = platform;
    await assert.rejects(deletePublishedPost(f.actor, f.post.id, f.post.version, true, f.services), /削除できません/);
  }
  f.account.platform = "facebook"; f.services.demo = () => true;
  await assert.rejects(deletePublishedPost(f.actor, f.post.id, f.post.version, true, f.services), /サンプル/);
  assert.equal(f.calls.length, 0);
});
test("wrong remote account or native ID cannot be deleted", async () => {
  for (const change of [{ accountId: "another-account" }, { platformPostId: "another-post" }]) {
    const f = fixture(); Object.assign(f.target, change);
    await assert.rejects(deletePublishedPost(f.actor, f.post.id, f.post.version, true, f.services), /照合/);
    assert.equal(f.calls.length, 1); assert.equal(f.post.deletedAt, undefined);
  }
});
test("upstream failures never mark a post deleted; cancelled copy reconciles a lost response", async () => {
  const f = fixture();
  f.services.request = (async () => { throw new Error("timeout"); }) as ZernioRequest;
  await assert.rejects(deletePublishedPost(f.actor, f.post.id, f.post.version, true, f.services), /timeout/);
  assert.equal(f.post.deletedAt, undefined);
  const g = fixture(); g.services.request = (async (_a, _b, _r, body) => body ? { success: false } : { post: { platforms: [g.target] } }) as ZernioRequest;
  await assert.rejects(deletePublishedPost(g.actor, g.post.id, g.post.version, true, g.services), /削除結果/);
  assert.equal(g.post.deletedAt, undefined);
  const h = fixture(); h.target.status = "cancelled";
  await deletePublishedPost(h.actor, h.post.id, h.post.version, true, h.services);
  assert.equal(h.calls.length, 1); assert.ok(h.post.deletedAt);
});
test("only trusted HTTPS platform links are offered and only supported Facebook posts offer delete", () => {
  const f = fixture();
  assert.ok(canDeleteFacebookPost(f.account, f.post, "editor"));
  f.post.zernioPostId = undefined;
  assert.equal(canDeleteFacebookPost(f.account, f.post, "owner"), false);
  for (const platform of ["instagram", "tiktok", "facebook"] as const) {
    f.account.platform = platform;
    f.post.permalink = `https://www.${platform}.com/post/123`;
    assert.ok(publishedPostUrl(f.account, f.post));
    for (const url of ["javascript:alert(1)", "https://evil.example/", `https://${platform}.com.evil.example/`, `https://user:pass@${platform}.com/`]) {
      f.post.permalink = url; assert.equal(publishedPostUrl(f.account, f.post), null);
    }
  }
});
