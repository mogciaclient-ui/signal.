import test from "node:test";
import assert from "node:assert/strict";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import { Actor, State, StrategyPlan } from "../lib/model";
import { blankStrategy, saveStrategy, strategyBrief } from "../lib/strategy";
import {
  handoffReview,
  nextMonth,
  saveMonthlyReview,
} from "../lib/review-handoff";
import { findAccountPlan } from "../lib/accounts";
import { newHypothesis } from "../lib/strategy-hypotheses";
import { generateAI } from "../lib/ai";
const actor: Actor = {
  subject: "owner",
  workspaceId: DEMO_WORKSPACE,
  role: "owner",
};
function fixture() {
  const s = seed(),
    accountId = s.accounts[0].id;
  const month = "2025-12";
  const source: StrategyPlan = {
    ...blankStrategy(month),
    accountId,
    objective: "信頼",
    audience: "近所の人",
    offer: "季節メニュー",
    pillars: ["料理"],
    cta: "来店",
    slots: [
      {
        id: crypto.randomUUID(),
        date: "2025-12-15",
        theme: "料理",
        title: "紹介",
        format: "image",
        note: "",
      },
    ],
    hypotheses: [
      {
        ...newHypothesis("instagram", month),
        status: "inconclusive",
        result: "比較できず",
        decision: "adjust",
      },
    ],
  };
  s.workspace.strategies = [source];
  const actions = (["continue", "adjust", "stop"] as const).map((decision) => ({
    id: crypto.randomUUID(),
    title: `${decision}の改善`,
    decision,
    metric: "saved_rate",
    criterion: "同じ観測期間で比較する",
  }));
  const input = {
    month,
    accountId,
    revision: 0,
    summary: "投稿数が少なく因果は判断できない。",
    actions,
  };
  return { s, source, input, accountId, month, actions };
}
test("Review handoff rolls December to January, starts tests fresh and retries exactly once", () => {
  const { s, input, source, actions, accountId, month } = fixture();
  assert.equal(nextMonth(month), "2026-01");
  assert.throws(() => nextMonth("2025-13"));
  assert.throws(() => nextMonth("2099-12"));
  const review = saveMonthlyReview(s, actor, input);
  const request = {
    month,
    accountId,
    reviewRevision: review.revision,
    targetRevision: 0,
    actionIds: actions.map((a) => a.id),
  };
  const r = handoffReview(s, actor, request),
    p = r.plan;
  assert.equal(p.month, "2026-01");
  assert.equal(p.objective, source.objective);
  assert.deepEqual(p.slots, []);
  assert.equal(p.hypotheses!.length, 2);
  assert.ok(
    p.hypotheses!.every(
      (h) =>
        h.status === "planned" &&
        h.result === "" &&
        h.decision === "pending" &&
        h.basis === "hypothesis" &&
        h.referencePostIds.length === 0 &&
        h.dueDate === "2026-01-31",
    ),
  );
  assert.equal(p.reviewInputs![0].actions.length, 3);
  assert.equal(handoffReview(s, actor, request).existing, true);
  assert.equal(p.hypotheses!.length, 2);
  assert.equal(source.hypotheses![0].result, "比較できず");
  saveStrategy(s, actor, {
    ...p,
    reviewInputs: [],
    review: { summary: "偽造" },
  });
  assert.equal(findAccountPlan(s, p.month, accountId)!.reviewInputs!.length, 1);
  assert.match(strategyBrief(p), /投稿数が少なく/);
});
test("Existing target plan, hypotheses, campaigns and AI usage survive; stale and invalid input fail atomically", () => {
  const { s, input, actions, accountId, month } = fixture();
  const target: StrategyPlan = {
    ...blankStrategy("2026-01"),
    accountId,
    revision: 4,
    objective: "既存の目的",
    slots: [
      {
        id: crypto.randomUUID(),
        date: "2026-01-05",
        title: "残す",
        theme: "残す",
        note: "",
        format: "image",
      },
    ],
    hypotheses: [newHypothesis("instagram", "2026-01")],
    campaigns: [],
  };
  s.workspace.strategies!.push(target);
  saveMonthlyReview(s, actor, input);
  const request = {
    month,
    accountId,
    reviewRevision: 1,
    targetRevision: 4,
    actionIds: [actions[1].id],
  };
  const before = JSON.stringify(s);
  assert.throws(() =>
    handoffReview(s, actor, { ...request, targetRevision: 3 }),
  );
  assert.equal(JSON.stringify(s), before);
  assert.throws(() =>
    handoffReview(s, actor, { ...request, actionIds: [crypto.randomUUID()] }),
  );
  assert.throws(() => handoffReview(s, { ...actor, role: "viewer" }, request));
  assert.throws(() =>
    handoffReview(s, actor, { ...request, accountId: crypto.randomUUID() }),
  );
  const p = handoffReview(s, actor, request).plan;
  assert.equal(p.objective, "既存の目的");
  assert.equal(p.slots[0].title, "残す");
  assert.equal(p.hypotheses!.length, 2);
  assert.deepEqual(p.campaigns, []);
  saveMonthlyReview(s, actor, {
    ...input,
    revision: 1,
    summary: "追記した振り返り",
  });
  handoffReview(s, actor, {
    ...request,
    reviewRevision: 2,
    targetRevision: p.revision,
  });
  assert.equal(p.hypotheses!.length, 2);
  assert.throws(() => saveMonthlyReview(s, actor, input));
});
test("Capacity rejects entire transfer; only chosen stop records can be added without new tests", () => {
  const { s, input, actions, accountId, month } = fixture();
  saveMonthlyReview(s, actor, input);
  const target = {
    ...blankStrategy("2026-01"),
    accountId,
    hypotheses: Array.from({ length: 12 }, () =>
      newHypothesis("instagram", "2026-01"),
    ),
  };
  s.workspace.strategies!.push(target);
  const req = {
    month,
    accountId,
    reviewRevision: 1,
    targetRevision: 0,
    actionIds: [actions[0].id],
  };
  const before = JSON.stringify(s);
  assert.throws(() => handoffReview(s, actor, req), /12件/);
  assert.equal(JSON.stringify(s), before);
  const p = handoffReview(s, actor, {
    ...req,
    actionIds: [actions[2].id],
  }).plan;
  assert.equal(p.hypotheses!.length, 12);
  assert.equal(p.reviewInputs![0].actions[0].decision, "stop");
});
test("Review and improvement actions validate SNS metrics and server-owned provenance", () => {
  const { s, input } = fixture();
  assert.throws(() =>
    saveMonthlyReview(s, actor, { ...input, sourceAIId: crypto.randomUUID() }),
  );
  assert.throws(() =>
    saveMonthlyReview(s, actor, {
      ...input,
      actions: [{ ...input.actions[0], metric: "manual_completion" }],
    }),
  );
  assert.throws(() =>
    saveMonthlyReview(s, { ...actor, role: "approver" }, input),
  );
  s.accounts[0].platform = "tiktok";
  assert.throws(() => saveMonthlyReview(s, actor, input));
  assert.equal(
    saveMonthlyReview(s, actor, {
      ...input,
      actions: [{ ...input.actions[0], metric: "views" }],
    }).actions[0].metric,
    "views",
  );
});
test("AI Review generates bounded structured recommendations with correct account and shared billing", async () => {
  const { s, accountId } = fixture();
  const post = s.posts.find((p) => p.status === "published")!;
  post.accountId = accountId;
  post.title = "季節の料理";
  post.publishedAt = "2025-12-15T00:00:00.000Z";
  const store = (async (
    _a: Actor,
    _w: boolean,
    fn: (state: State) => unknown,
  ) => fn(s)) as typeof import("../lib/store").withState;
  const r = await generateAI(
    actor,
    { operation: "review", month: "2025-12", accountId },
    {
      store,
      ready: () => true,
      complete: async (_op, _deep, _prompt, schema) => {
        assert.match(JSON.stringify(schema), /actions/);
        assert.match(JSON.stringify(schema), /saved_rate/);
        return {
          value: {
            text: "観測数が少ないため検証を続ける",
            actions: [
              {
                title: "表紙で要点を示す",
                decision: "adjust",
                metric: "saved_rate",
                criterion: "同じ経過日数で確認",
              },
            ],
          },
          inputTokens: 100,
          outputTokens: 100,
        };
      },
    },
  );
  assert.equal(r.result?.reviewActions?.[0].decision, "adjust");
  assert.equal(r.result?.accountId, accountId);
  assert.equal(
    findAccountPlan(s, "2025-12", accountId)!.aiRequests![0].status,
    "success",
  );
});

test("Next-month AI receives bounded handoff context and preserves stop decisions as prior hypotheses", async () => {
  const {s,input,month,accountId,actions}=fixture();
  const summary="観測が不足しているため条件を揃えて検証します。".repeat(150);
  saveMonthlyReview(s,actor,{...input,summary});
  const target=handoffReview(s,actor,{month,accountId,reviewRevision:1,targetRevision:0,actionIds:actions.map(a=>a.id)}).plan;
  saveMonthlyReview(s,actor,{...input,summary,revision:1});
  handoffReview(s,actor,{month,accountId,reviewRevision:2,targetRevision:target.revision,actionIds:actions.map(a=>a.id)});
  const store=(async(_a:Actor,_w:boolean,fn:(state:State)=>unknown)=>fn(s)) as typeof import("../lib/store").withState;
  await generateAI(actor,{operation:"draft",month:target.month,accountId,text:"翌月の紹介",format:"image"},{store,ready:()=>true,complete:async(_op,_deep,prompt)=>{
    const context=JSON.parse(prompt), inherited=context.brief.reviewInputs;
    assert.equal(inherited.length,1);assert.equal(inherited[0].summary.length,1000);assert.equal(inherited[0].summaryTruncated,true);
    assert.equal(inherited[0].actions.length,3);assert.ok(inherited[0].actions.some((a:{decision:string})=>a.decision==="stop"));
    return {value:{caption:"翌月のご案内",slides:[{headline:"季節の料理",body:"メニューを紹介",imagePrompt:"野菜"}]},inputTokens:200,outputTokens:100};
  }});
});
