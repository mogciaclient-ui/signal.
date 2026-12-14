import test from "node:test";
import assert from "node:assert/strict";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import {
  plansForAccount,
  storedAccount,
  directInstagram,
  findAccountPlan,
} from "../lib/accounts";
import {
  importZernioAccounts,
  listZernioAccounts,
  type ZernioAccount,
} from "../lib/zernio";
import { blankStrategy, saveStrategy } from "../lib/strategy";
import { generateAI, reserveAI, aiUsage } from "../lib/ai";
import { saveDraft, transition } from "../lib/workflow";
import { jstDay, type Actor, type State } from "../lib/model";
const actor: Actor = {
  subject: "owner",
  workspaceId: DEMO_WORKSPACE,
  role: "owner",
};
const profileId = "a".repeat(24);
const remote: ZernioAccount[] = [
  {
    _id: "1".repeat(24),
    platform: "instagram",
    username: "sample_shop",
    profileId,
    isActive: true,
  },
  {
    _id: "2".repeat(24),
    platform: "facebook",
    username: "Sample Page",
    profileId,
    isActive: true,
  },
  {
    _id: "3".repeat(24),
    platform: "tiktok",
    username: "sample_tiktok",
    profileId,
    isActive: true,
  },
];
function fixture() {
  const s = seed();
  importZernioAccounts(s, actor, remote);
  return s;
}
function store(s: State) {
  return (async (_a: Actor, _write: boolean, fn: (s: State) => unknown) =>
    fn(s)) as typeof import("../lib/store").withState;
}
test("Zernio imports merge Instagram without losing existing posting credentials and stay idempotent", () => {
  const s = seed(),
    id = s.accounts[0].id;
  s.accounts[0].tokenEncrypted = "test-cipher";
  importZernioAccounts(s, actor, remote);
  importZernioAccounts(s, actor, remote);
  assert.equal(s.accounts.length, 3);
  assert.equal(s.accounts[0].id, id);
  assert.equal(s.accounts[0].tokenEncrypted, "test-cipher");
  assert.equal(directInstagram(s.accounts[0]), true);
  assert.equal(s.accounts[0].zernio?.accountId, remote[0]._id);
  assert.deepEqual(
    s.accounts.map((a) => a.platform),
    ["instagram", "facebook", "tiktok"],
  );
  assert.throws(
    () => importZernioAccounts(s, { ...actor, role: "viewer" }, remote),
    /権限/,
  );
});
test("account preference must belong to the current workspace", () => {
  const s = fixture(),
    facebook = s.accounts[1].id;
  assert.equal(storedAccount(s.accounts, facebook), facebook);
  assert.equal(
    storedAccount(s.accounts, "foreign-workspace-account"),
    s.accounts[0].id,
  );
  assert.equal(storedAccount([], facebook), "");
});
test("legacy plans remain with Instagram; other platforms independently save the same month", () => {
  const s = fixture(),
    month = jstDay().slice(0, 7),
    ig = s.accounts[0].id,
    fb = s.accounts[1].id,
    tt = s.accounts[2].id;
  const legacy = saveStrategy(s, actor, {
    ...blankStrategy(month),
    objective: "Instagramの相談",
  });
  assert.equal(plansForAccount(s, ig)[0].objective, legacy.objective);
  assert.equal(plansForAccount(s, fb).length, 0);
  const facebook = saveStrategy(s, actor, {
    ...blankStrategy(month),
    accountId: fb,
    objective: "Facebookの来店",
  });
  saveStrategy(s, actor, {
    ...blankStrategy(month),
    accountId: tt,
    objective: "TikTokの認知",
  });
  saveStrategy(s, actor, { ...facebook, objective: "Facebookの問い合わせ" });
  assert.equal(s.workspace.strategies?.length, 3);
  assert.equal(findAccountPlan(s, month, ig)?.objective, "Instagramの相談");
  assert.equal(
    findAccountPlan(s, month, fb)?.objective,
    "Facebookの問い合わせ",
  );
  assert.throws(
    () =>
      saveStrategy(s, actor, { ...blankStrategy(month), accountId: "foreign" }),
    /アクセス/,
  );
});
test("AI writing uses the selected platform and reserves workspace-wide budget without leaking another platform's brief", async () => {
  const s = fixture(),
    month = jstDay().slice(0, 7),
    ig = s.accounts[0].id,
    fb = s.accounts[1].id;
  saveStrategy(s, actor, {
    ...blankStrategy(month),
    accountId: ig,
    objective: "PRIVATE_INSTAGRAM_PLAN",
  });
  const r = await generateAI(
    actor,
    { operation: "rewrite", month, accountId: fb, text: "Facebookの投稿" },
    {
      store: store(s),
      ready: () => true,
      complete: async (_op, _deep, prompt) => {
        assert.match(prompt, /Facebook/);
        assert.doesNotMatch(prompt, /PRIVATE_INSTAGRAM_PLAN/);
        return {
          value: { text: "Facebookの原稿" },
          inputTokens: 100,
          outputTokens: 50,
        };
      },
    },
  );
  assert.equal(r.result?.accountId, fb);
  assert.equal(findAccountPlan(s, month, ig)?.aiRequests?.length || 0, 0);
  assert.equal(findAccountPlan(s, month, fb)?.aiRequests?.length, 1);
  reserveAI(s, actor, month, "new", "draft", false, 0.01, ig);
  assert.equal(aiUsage(s).requests, 2);
});
test("Facebook and TikTok use their own publishing path and require valid post content", () => {
  const s = fixture();
  for (const account of s.accounts.slice(1)) {
    const post = saveDraft(s, actor, {
      accountId: account.id,
      title: "テスト",
      caption: "原稿",
      format: "image",
    });
    assert.throws(
      () => transition(s, actor, post.id, "schedule", post.version),
      account.platform === "tiktok" ? /TikTok/ : /画像/,
    );
    assert.equal(post.status, "draft");
  }
});

test("Zernio's operator profile cannot be listed from another Signal workspace", async () => {
  await assert.rejects(
    listZernioAccounts({ ...actor, workspaceId: "foreign-workspace" }),
    /接続設定/,
  );
});
