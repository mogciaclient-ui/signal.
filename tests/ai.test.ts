import test from "node:test";
import assert from "node:assert/strict";
import { generateAI, reserveAI, selectAI, aiUsage } from "../lib/ai";
import { blankStrategy, saveStrategy } from "../lib/strategy";
import { strategyEvidence } from "../lib/strategy-evidence";
import { reviewEvidence } from "../lib/review-evidence";
import { parseVariants } from "../lib/ai-schema";
import { aiModels } from "../lib/ai-provider";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import { jstDay, type Actor, type State } from "../lib/model";
const actor: Actor = {
  subject: "owner",
  workspaceId: DEMO_WORKSPACE,
  role: "owner",
};
const month = jstDay().slice(0, 7);
function fixture() {
  const s = seed();
  s.workspace.strategies = [
    {
      ...blankStrategy(month),
      objective: "相談",
      audience: "店舗オーナー",
      offer: "目的から整理",
      pillars: ["サイトの見直し"],
      revision: 1,
      updatedAt: new Date().toISOString(),
    },
  ];
  return s;
}
function value() {
  return {
    variants: ["awareness", "trust", "inquiry"].map((kind) => ({
      kind,
      title: kind,
      thesis: "目的を整理する",
      audienceProblem: "どこから直すか分からない",
      why: "目的から整理する強みに合う",
      expectedChange: "相談前に悩みを言葉にしやすくなる仮説",
      uncertainties: ["関心があるか未検証"],
      checks: [
        { metric: "saved", how: "保存を確認する", when: "公開後の同じ期間" },
      ],
      posts: Array.from({ length: 4 }, (_, i) => ({
        theme: "見直し",
        title: `切り口${i}`,
        purpose: "悩みを具体化",
        points: ["目的を考える"],
        cta: "相談する",
        format: "image",
      })),
    })),
  };
}
function services(
  s: State,
  complete: NonNullable<
    Parameters<typeof generateAI>[2]
  >["complete"] = async () => ({
    value: value(),
    inputTokens: 500,
    outputTokens: 1000,
  }),
) {
  return {
    store: (async (a: Actor, _write: boolean, fn: (s: State) => unknown) => {
      if (a.role === "viewer") throw new Error("閲覧権限");
      return await fn(s);
    }) as NonNullable<Parameters<typeof generateAI>[2]>["store"],
    complete,
    ready: () => true,
  };
}
test("AI saves three validated variants, reuses cache, and adopts only by explicit selection", async () => {
  const s = fixture();
  let calls = 0;
  const svc = services(s, async () => {
    calls++;
    return { value: value(), inputTokens: 500, outputTokens: 1000 };
  });
  const input = { operation: "strategy" as const, month, revision: 1 };
  const r = await generateAI(actor, input, svc);
  assert.equal(calls, 1);
  const p = s.workspace.strategies![0];
  assert.equal(p.slots.length, 0);
  assert.equal(p.ai?.variants.length, 3);
  assert.equal(p.aiRequests?.[0].status, "success");
  const cached = await generateAI(
    actor,
    { ...input, revision: p.revision },
    svc,
  );
  assert.equal(cached.cached, true);
  assert.equal(calls, 1);
  selectAI(s, actor, {
    month,
    revision: p.revision,
    aiId: p.ai!.id,
    kind: "trust",
  });
  assert.equal(p.slots.length, 4);
  assert.equal(p.ai?.selected, "trust");
  assert.match(p.slots[0].note, /目的を考える/);
  assert.ok(r.result);
});
test("AI rejects viewer, foreign accounts and stale revisions before spending", async () => {
  const s = fixture();
  let calls = 0;
  const svc = services(s, async () => {
    calls++;
    throw new Error();
  });
  await assert.rejects(
    generateAI(
      { ...actor, role: "viewer" },
      { operation: "strategy", month, revision: 1 },
      svc,
    ),
  );
  await assert.rejects(
    generateAI(actor, { operation: "strategy", month, revision: 0 }, svc),
    /更新/,
  );
  await assert.rejects(
    generateAI(
      actor,
      { operation: "strategy", month, revision: 1, accountId: "foreign" },
      svc,
    ),
    /アクセス/,
  );
  assert.equal(calls, 0);
});
test("AI locks concurrent generation and enforces budget and deep limits", () => {
  const s = fixture();
  reserveAI(s, actor, month, "a", "strategy", false, 0.2);
  assert.throws(
    () => reserveAI(s, actor, month, "b", "strategy", false, 0.2),
    /生成中/,
  );
  const p = s.workspace.strategies![0];
  p.aiRequests![0].status = "failed";
  assert.throws(
    () => reserveAI(s, actor, month, "b", "strategy", false, 4),
    /上限/,
  );
  p.aiRequests = Array.from({ length: 3 }, (_, i) => ({
    ...p.aiRequests![0],
    id: String(i),
    model: aiModels.deep,
    reservedUsd: 0.01,
  }));
  assert.throws(
    () => reserveAI(s, actor, month, "b", "strategy", true, 0.2),
    /3回/,
  );
});
test("invalid or interrupted generation preserves manual plan and reserves unknown billable usage", async () => {
  const s = fixture();
  const before = s.workspace.strategies![0].objective;
  await assert.rejects(
    generateAI(
      actor,
      { operation: "strategy", month, revision: 1 },
      services(s, async () => {
        throw new Error("provider failure");
      }),
    ),
  );
  const p = s.workspace.strategies![0];
  assert.equal(p.objective, before);
  assert.equal(p.ai, undefined);
  assert.equal(p.aiRequests![0].status, "failed");
  assert.ok(aiUsage(s).spentOrReservedUsd > 0);
});
test("a strategy edited during generation cannot be overwritten by a late response", async () => {
  const s = fixture();
  const r = await generateAI(
    actor,
    { operation: "strategy", month, revision: 1 },
    services(s, async () => {
      s.workspace.strategies![0].revision++;
      return { value: value(), inputTokens: 100, outputTokens: 200 };
    }),
  );
  assert.ok("stale" in r && r.stale);
  assert.equal(s.workspace.strategies![0].ai, undefined);
});
test("manual saves cannot forge provenance or reset usage", async () => {
  const s = fixture();
  await generateAI(
    actor,
    { operation: "strategy", month, revision: 1 },
    services(s),
  );
  const p = s.workspace.strategies![0];
  const saved = saveStrategy(s, actor, {
    ...p,
    objective: "別の目的",
    aiRequests: [],
    aiResults: [],
    ai: { provider: "invented" },
  });
  assert.equal(saved.ai?.id,p.ai?.id);
  assert.equal(saved.aiStale,true);
  assert.equal(saved.aiRequests?.length, 1);
  assert.equal(saved.aiResults?.length, 1);
});
test("invalid numeric predictions and malformed variants never become a plan", () => {
  const v = value();
  v.variants[0].expectedChange = "保存が20%増える";
  assert.throws(() => parseVariants(v, 4), /数値/);
  assert.throws(() => parseVariants(value(), 5), /件数/);
});
test("demo data and unmatched observation horizons never produce quantitative forecasts", () => {
  const s = fixture();
  assert.equal(
    strategyEvidence(s, s.accounts[0].id, 4, Date.now(), true).reference,
    null,
  );
  assert.equal(strategyEvidence(s, s.accounts[0].id, 4).reference, null);
  assert.equal(
    reviewEvidence(s, s.accounts[0].id, month, true).publishedCount,
    0,
  );
});
test("review results use the selected month and omit account tokens and unrelated data", () => {
  const s = fixture();
  const a = s.accounts[0].id;
  const p = s.posts.find((p) => p.status === "published")!;
  p.accountId = a;
  p.title = "サイトの見直し";
  p.publishedAt = new Date().toISOString();
  const r = reviewEvidence(s, a, month);
  assert.ok(r.posts.some((x) => x.title === p.title));
  assert.equal(reviewEvidence(s, a, "2000-01").publishedCount, 0);
  assert.ok(!JSON.stringify(r).includes("tokenCipher"));
});

test("returning to a saved brief restores its cached AI proposal without spending again", async () => {
  const s = fixture();
  let count = 0;
  const svc = services(s, async () => {
    count++;
    return { value: value(), inputTokens: 500, outputTokens: 1000 };
  });
  await generateAI(actor, { operation: "strategy", month, revision: 1 }, svc);
  const original = s.workspace.strategies![0];
  const aiId = original.ai!.id;
  const other = saveStrategy(s, actor, { ...original, objective: "別の目的" });
  const restored = saveStrategy(s, actor, {
    ...other,
    objective: original.objective,
  });
  assert.equal(restored.ai?.id,aiId);
  assert.equal(restored.aiStale,true);
  await generateAI(
    actor,
    { operation: "strategy", month, revision: restored.revision },
    svc,
  );
  assert.equal(count, 1);
  assert.equal(s.workspace.strategies![0].ai?.id, aiId);
});

test("invalid provider usage still closes the request and retains its conservative reservation", async () => {
  const s = fixture();
  await assert.rejects(
    generateAI(
      actor,
      { operation: "strategy", month, revision: 1 },
      services(s, async () => ({
        value: value(),
        inputTokens: NaN,
        outputTokens: 100,
      })),
    ),
  );
  const request = s.workspace.strategies![0].aiRequests![0];
  assert.equal(request.status, "failed");
  assert.equal(request.actualUsd, undefined);
  assert.ok(aiUsage(s).spentOrReservedUsd > 0);
});

test("a bounded old-month review sends only that month's summarized data and saves account scope", async () => {
  const s = fixture();
  const account = s.accounts[0];
  account.tokenEncrypted = "SECRET_SENTINEL";
  const p = s.posts.find((p) => p.status === "published")!;
  p.accountId = account.id;
  p.title = "旧月の投稿";
  p.publishedAt = "2020-01-15T00:00:00.000Z";
  let context = "";
  await generateAI(
    actor,
    { operation: "review", month: "2020-01", accountId: account.id },
    services(s, async (_op, _deep, prompt) => {
      context = prompt;
      return {
        value: {
          text: "観測件数が少ないため、まず投稿内容と保存の反応を継続して確認します。",
        },
        inputTokens: 100,
        outputTokens: 100,
      };
    }),
  );
  assert.ok(context.includes("旧月の投稿"));
  assert.ok(!context.includes("SECRET_SENTINEL"));
  const result = s.workspace.strategies!.find((p) => p.month === "2020-01")!
    .aiResults![0];
  assert.equal(result.accountId, account.id);
  assert.equal(result.evidence.observedPosts, 1);
});

test("expired requests release the generation lock while retaining their budget reservation", () => {
  const s = fixture();
  const old = reserveAI(s, actor, month, "old", "strategy", false, 0.2);
  old.at = new Date(Date.now() - 181000).toISOString();
  reserveAI(s, actor, month, "new", "strategy", false, 0.2);
  assert.equal(old.status, "failed");
  assert.ok(aiUsage(s).spentOrReservedUsd >= 0.4);
});
