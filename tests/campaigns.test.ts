import test from "node:test";
import assert from "node:assert/strict";
import { campaigns, saveCampaign, expandCampaign } from "../lib/campaigns";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import { Actor, State } from "../lib/model";
import { saveDraft } from "../lib/workflow";
import { saveStrategy } from "../lib/strategy";
import { generateAI } from "../lib/ai";
const actor: Actor = {
  subject: "owner",
  workspaceId: DEMO_WORKSPACE,
  role: "owner",
};
function fixture() {
  const s = seed();
  const source = s.accounts[0];
  s.accounts = (["instagram", "facebook", "tiktok"] as const).map(
    (platform) => ({
      ...source,
      id: crypto.randomUUID(),
      platform,
      status: "connected",
    }),
  );
  const input = {
    revision: 0,
    month: "2099-03",
    sourceAccountId: s.accounts[0].id,
    title: "新メニュー",
    objective: "知ってもらう",
    audience: "近所の人",
    facts: "新しい季節メニュー。価格は未定。",
    cta: "来店",
    targets: s.accounts.map((a) => ({
      accountId: a.id,
      format: a.platform === "tiktok" ? "video" : "image",
    })),
  };
  return { s, input };
}
const store = (s: State) =>
  (async (_a: Actor, _w: boolean, fn: (s: State) => unknown) =>
    fn(s)) as typeof import("../lib/store").withState;
test("Campaign validation, optimistic updates, and server-owned strategy preservation", () => {
  const { s, input } = fixture();
  assert.throws(() => saveCampaign(s, { ...actor, role: "viewer" }, input));
  assert.throws(() =>
    saveCampaign(s, actor, { ...input, sourceAccountId: crypto.randomUUID() }),
  );
  assert.throws(() =>
    saveCampaign(s, actor, {
      ...input,
      targets: [input.targets[0], input.targets[0]],
    }),
  );
  assert.throws(() =>
    saveCampaign(s, actor, {
      ...input,
      targets: [{ ...input.targets[0], format: "video" }],
    }),
  );
  const c = saveCampaign(s, actor, input);
  assert.equal(campaigns(s).length, 1);
  assert.throws(() => saveCampaign(s, actor, { ...c, revision: 0 }));
  const plan = s.workspace.strategies!.find(
    (p) => p.accountId === c.sourceAccountId && p.month === c.month,
  )!;
  saveStrategy(s, actor, { ...plan, campaigns: [], monthlyPosts: 4 });
  assert.equal(campaigns(s)[0].id, c.id);
  assert.equal(
    s.posts.some((p) => p.campaignId === c.id),
    false,
  );
});
test("Each platform gets its own draft context; retry and edits preserve child identity and approval", async () => {
  const { s, input } = fixture();
  const c = saveCampaign(s, actor, input);
  let calls = 0;
  const generate: typeof generateAI = async (_a, request) => {
    calls++;
    assert.equal(request.operation, "draft");
    assert.match(request.text!, /価格は未定/);
    return {
      result: {
        id: crypto.randomUUID(),
        key: "test",
        operation: "draft",
        model: "test",
        generatedAt: new Date().toISOString(),
        evidence: {
          basis: "hypothesis",
          observedPosts: 0,
          comparablePosts: 0,
          spanDays: 0,
          reference: null,
        },
        draft: {
          caption: `SNS:${request.accountId}`,
          slides:
            request.format === "video"
              ? []
              : [
                  {
                    headline: "新メニュー",
                    body: "季節の味",
                    imagePrompt: "料理",
                  },
                ],
          ...(request.format === "video"
            ? { videoScript: "冒頭・展開・締め" }
            : {}),
        },
      },
      cached: false,
      plan: s.workspace.strategies![0],
      usage: {
        month: c.month,
        requests: calls,
        spentOrReservedUsd: 0,
        budgetUsd: 3,
        deepRequests: 0,
        remainingRequests: 20,
      },
    } as Awaited<ReturnType<typeof generateAI>>;
  };
  for (const t of c.targets) {
    const r = await expandCampaign(
      actor,
      { id: c.id, revision: c.revision, accountId: t.accountId },
      { store: store(s), generate },
    );
    assert.equal(r.post.status, "draft");
    assert.equal(r.post.media.length, 0);
    assert.equal(r.post.campaignId, c.id);
    if (t.format === "video")
      assert.equal(r.post.videoScript, "冒頭・展開・締め");
    else assert.equal(r.post.studioDraft?.slides.length, 1);
    const edited = saveDraft(
      s,
      actor,
      { ...r.post, caption: "編集後" },
      r.post.version,
    );
    edited.status = "pending_approval";
    const retry = await expandCampaign(
      actor,
      { id: c.id, revision: c.revision, accountId: t.accountId },
      { store: store(s), generate },
    );
    assert.equal(retry.post.id, edited.id);
    assert.equal(retry.post.caption, "編集後");
    assert.equal(retry.post.status, "pending_approval");
  }
  assert.equal(calls, 3);
  assert.equal(s.posts.filter((p) => p.campaignId === c.id).length, 3);
  await assert.rejects(
    expandCampaign(
      actor,
      { id: c.id, revision: c.revision, accountId: crypto.randomUUID() },
      { store: store(s), generate },
    ),
  );
  await assert.rejects(
    expandCampaign(
      { ...actor, role: "approver" },
      { id: c.id, revision: c.revision, accountId: c.targets[0].accountId },
      { store: store(s), generate },
    ),
  );
});
test("Failed, stale, and concurrent generation never duplicate or overwrite children", async () => {
  const { s, input } = fixture();
  const c = saveCampaign(s, actor, input);
  const request = {
    id: c.id,
    revision: c.revision,
    accountId: c.targets[0].accountId,
  };
  const fail = (async () => {
    throw new Error("quota");
  }) as unknown as typeof generateAI;
  await assert.rejects(
    expandCampaign(actor, request, { store: store(s), generate: fail }),
    /quota/,
  );
  assert.equal(s.posts.filter((p) => p.campaignId === c.id).length, 0);
  const stale = (async () => {
    saveCampaign(s, actor, { ...c, title: "変更" });
    return {
      result: {
        draft: {
          caption: "古い原稿",
          slides: [{ headline: "h", body: "b", imagePrompt: "p" }],
        },
      },
    };
  }) as unknown as typeof generateAI;
  await assert.rejects(
    expandCampaign(actor, request, { store: store(s), generate: stale }),
    /生成中/,
  );
  assert.equal(s.posts.filter((p) => p.campaignId === c.id).length, 0);
  const current = campaigns(s)[0];
  const generate = (async () => ({
    result: {
      draft: {
        caption: "原稿",
        slides: [{ headline: "h", body: "b", imagePrompt: "p" }],
      },
    },
  })) as unknown as typeof generateAI;
  await Promise.all(
    [1, 2].map(() =>
      expandCampaign(
        actor,
        { ...request, revision: current.revision },
        { store: store(s), generate },
      ),
    ),
  );
  assert.equal(s.posts.filter((p) => p.campaignId === c.id).length, 1);
});

test("Campaign expansion uses real AI orchestration with platform guidance, cache and shared usage accounting", async () => {
  const { s, input } = fixture();
  const c = saveCampaign(s, actor, input);
  const prompts: string[] = [];
  const generate: typeof generateAI = (a, request) =>
    generateAI(a, request, {
      store: store(s),
      ready: () => true,
      complete: async (_op, _deep, prompt, _schema, guidance) => {
        prompts.push(prompt);
        const context = JSON.parse(prompt);
        assert.match(context.campaign.facts, /価格は未定/);
        assert.ok(guidance && guidance.length > 50);
        return {
          value:
            context.format === "video"
              ? {
                  caption: "季節メニューのご案内",
                  script:
                    "冒頭：野菜を見せる。展開：特徴を伝える。締め：次の案内へ。",
                }
              : {
                  caption: "季節メニューのご案内",
                  slides: [
                    {
                      headline: "季節の野菜",
                      body: "新メニューのお知らせ",
                      imagePrompt: "季節の野菜",
                    },
                  ],
                },
          inputTokens: 200,
          outputTokens: 200,
        };
      },
    });
  for (const t of c.targets)
    await expandCampaign(
      actor,
      { id: c.id, revision: c.revision, accountId: t.accountId },
      { store: store(s), generate },
    );
  assert.equal(prompts.length, 3);
  assert.deepEqual(
    prompts.map((p) => JSON.parse(p).platform),
    ["Instagram", "Facebook", "TikTok"],
  );
  const requests = s.workspace.strategies!.flatMap((p) => p.aiRequests || []);
  assert.equal(requests.length, 3);
  assert.ok(requests.every((r) => r.status === "success" && r.actualUsd! > 0));
  assert.equal(
    s.posts.filter((p) => p.campaignId === c.id && p.status === "draft").length,
    3,
  );
});

test("Shared campaign is the authoritative server-owned brief even when monthly strategy conflicts", async () => {
  const { s, input } = fixture();
  const c = saveCampaign(s, actor, input);
  const plan = s.workspace.strategies!.find(
    (p) => p.accountId === c.sourceAccountId,
  )!;
  plan.objective = "別商品の相談";
  plan.cta = "プロフィールから予約";
  plan.pillars = ["別の企画"];
  const store = (async (_a: Actor, _w: boolean, fn: (s: State) => unknown) =>
    fn(s)) as typeof import("../lib/store").withState;
  await generateAI(
    actor,
    {
      operation: "draft",
      month: c.month,
      accountId: c.sourceAccountId,
      campaignId: c.id,
      format: "image",
      text: "クライアントの偽の企画",
    },
    {
      store,
      ready: () => true,
      complete: async (_op, _deep, prompt, _schema, guidance) => {
        const context = JSON.parse(prompt);
        assert.equal(context.campaign.facts, c.facts);
        assert.equal(context.text, "");
        assert.match(guidance!, /一次資料/);
        assert.doesNotMatch(prompt, /クライアントの偽/);
        return {
          value: {
            caption: "季節メニューのご案内",
            slides: [
              { headline: "新メニュー", body: "季節の味", imagePrompt: "料理" },
            ],
          },
          inputTokens: 100,
          outputTokens: 100,
        };
      },
    },
  );
  await assert.rejects(
    generateAI(
      actor,
      {
        operation: "draft",
        month: c.month,
        accountId: c.sourceAccountId,
        campaignId: crypto.randomUUID(),
        format: "image",
        text: "主題",
      },
      {
        store,
        ready: () => true,
        complete: async () => {
          throw new Error("must not call");
        },
      },
    ),
  );
});
