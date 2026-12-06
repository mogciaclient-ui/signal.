import test from "node:test";
import assert from "node:assert/strict";
import {
  emptySelections,
  selectionBrief,
  validateSelections,
  strategyCandidates,
} from "../lib/strategy-selections";
import { newHypothesis } from "../lib/strategy-hypotheses";
import { blankStrategy, saveStrategy, planSlots } from "../lib/strategy";
import { selectAI, generateAI } from "../lib/ai";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import { jstDay, type Actor, type State } from "../lib/model";
const actor: Actor = {
  workspaceId: DEMO_WORKSPACE,
  subject: "owner",
  role: "owner",
};
function choices() {
  return {
    ...emptySelections("instagram"),
    goal: "問い合わせを増やす",
    industry: "サービス",
    ages: ["30代"],
    genders: ["性別を限定しない"],
    region: "全国",
    stage: "比較している",
    strengths: ["専門性"],
    weeklyHours: "1〜3時間",
    team: "自社で運用",
    themes: ["よくある質問"],
    formats: ["image" as const],
    role: "行動につなげる",
  };
}
function input(s: State, month = "2099-01") {
  const selections = choices();
  return {
    ...blankStrategy(month),
    accountId: s.accounts[0].id,
    ...selectionBrief(selections),
    selections,
  };
}
test("selected choices compile into a canonical brief and reject fabricated options, excess strengths and unsupported formats", () => {
  const s = seed(),
    p = input(s);
  const saved = saveStrategy(s, actor, {
    ...p,
    objective: "forged",
    offer: "forged",
  });
  assert.equal(saved.objective, p.selections.goal);
  assert.ok(saved.offer.includes("専門性"));
  assert.deepEqual(saved.selections, p.selections);
  assert.throws(() =>
    validateSelections(
      {
        ...choices(),
        strengths: ["価格", "品質・こだわり", "人・スタッフ", "立地"],
      },
      "instagram",
      p.month,
    ),
  );
  assert.throws(() =>
    validateSelections(
      { ...choices(), goal: "勝手な選択肢" },
      "instagram",
      p.month,
    ),
  );
  assert.throws(() =>
    validateSelections(
      { ...choices(), formats: ["video"] },
      "instagram",
      p.month,
    ),
  );
  assert.doesNotThrow(() =>
    validateSelections(
      { ...choices(), supplement: "two\nlines" },
      "instagram",
      p.month,
    ),
  );
});
test("legacy briefs and slots survive adoption of choices and stale or viewer saves fail", () => {
  const s = seed(),
    p = input(s);
  const old = saveStrategy(s, actor, {
    ...blankStrategy(p.month),
    accountId: p.accountId,
    objective: "以前の目的",
    audience: "以前の相手",
    offer: "以前の強み",
    pillars: ["以前のテーマ"],
    notes: "以前の詳細",
  });
  const selected = saveStrategy(s, actor, { ...p, revision: old.revision });
  assert.equal(selected.legacyBrief?.objective, "以前の目的");
  assert.equal(selected.legacyBrief?.notes, "以前の詳細");
  assert.throws(() => saveStrategy(s, actor, { ...p, revision: old.revision }));
  assert.throws(() =>
    saveStrategy(s, { ...actor, role: "viewer" }, { ...selected }),
  );
  const boardOnly = saveStrategy(s, actor, {
    ...selected,
    hypotheses: [newHypothesis("instagram", p.month)],
  });
  assert.deepEqual(boardOnly.legacyBrief, selected.legacyBrief);
});
test("hypothesis results require reasons, confirmed evidence and same-account published references", () => {
  const s = seed(),
    p = input(s);
  const h = newHypothesis("instagram", p.month);
  const first = saveStrategy(s, actor, { ...p, hypotheses: [h] });
  assert.ok(first.hypotheses?.[0].updatedAt);
  const before = first.revision;
  assert.throws(() =>
    saveStrategy(s, actor, {
      ...first,
      hypotheses: [{ ...h, status: "supported", decision: "continue" }],
    }),
  );
  assert.equal(first.revision, before);
  const post = s.posts.find((p) => p.status === "published")!;
  const result = saveStrategy(s, actor, {
    ...first,
    hypotheses: [
      {
        ...h,
        status: "supported",
        basis: "posts",
        referencePostIds: [post.id],
        result: "同じ公開後の期間で確認し、表紙変更後の保存率が高かった",
        decision: "continue",
      },
    ],
  });
  assert.equal(result.hypotheses?.[0].decision, "continue");
  assert.throws(() =>
    saveStrategy(s, actor, {
      ...result,
      hypotheses: [{ ...h, metric: "unknown" }],
    }),
  );
  assert.throws(() =>
    saveStrategy(s, actor, {
      ...result,
      hypotheses: [
        {
          ...h,
          basis: "posts",
          referencePostIds: [s.posts.find((p) => p.status === "draft")!.id],
        },
      ],
    }),
  );
  assert.throws(() =>
    saveStrategy(s, actor, {
      ...result,
      hypotheses: [{ ...h, decision: "stop" }],
    }),
  );
  const foreignPost = {
    ...post,
    id: crypto.randomUUID(),
    accountId: crypto.randomUUID(),
  };
  s.posts.push(foreignPost);
  assert.throws(() =>
    saveStrategy(s, actor, {
      ...result,
      hypotheses: [
        { ...h, basis: "posts", referencePostIds: [foreignPost.id] },
      ],
    }),
  );
  assert.throws(() =>
    saveStrategy(s, actor, {
      ...result,
      hypotheses: Array.from({ length: 13 }, () =>
        newHypothesis("instagram", result.month),
      ),
    }),
  );
  const next = saveStrategy(s, actor, {
    ...input(s, "2099-02"),
    hypotheses: [],
  });
  assert.equal(next.month, "2099-02");
  assert.equal(
    s.workspace.strategies?.find((p) => p.month === "2099-01")?.hypotheses?.[0]
      .status,
    "supported",
  );
});
test("selected formats guide the manual plan and AI schema; AI adoption adds hypotheses without replacing recorded results", async () => {
  const s = seed(),
    month = jstDay().slice(0, 7);
  const saved = saveStrategy(s, actor, input(s, month));
  saved.hypotheses = [
    {
      ...newHypothesis("instagram", month),
      title: "記録済みの仮説",
      status: "inconclusive",
      result: "比較不足",
      decision: "adjust",
      basis: "manual",
      updatedAt: new Date().toISOString(),
    },
  ];
  assert.ok(
    planSlots(saved, jstDay(), "instagram").every((p) => p.format === "image"),
  );
  const variant = {
    variants: ["awareness", "trust", "inquiry"].map((kind) => ({
      kind,
      title: kind,
      thesis: "表紙の約束を明確にする",
      audienceProblem: "悩み",
      why: "選択した専門性を伝える",
      expectedChange: "関心が生まれる仮説",
      uncertainties: ["未検証"],
      checks: [
        { metric: "saved", how: "同じ観測期間で保存を比べる", when: "月末" },
      ],
      posts: Array.from({ length: 4 }, () => ({
        theme: "よくある質問",
        title: "疑問に答える",
        purpose: "理解",
        points: ["要点"],
        cta: "相談",
        format: "image",
      })),
    })),
  };
  let formats: unknown;
  const generated = await generateAI(
    actor,
    {
      accountId: saved.accountId,
      operation: "strategy",
      month,
      revision: saved.revision,
    },
    {
      store: (async (_a, _w, fn) =>
        fn(s)) as typeof import("../lib/store").withState,
      ready: () => true,
      complete: async (_o, _d, prompt, schema) => {
        assert.ok(prompt.includes("専門性"));
        assert.ok(!prompt.includes("週の運用時間"));
        formats = JSON.parse(JSON.stringify(schema)).properties.variants.items
          .properties.posts.items.properties.format.enum;
        return { value: {...variant,variants:variant.variants.map(v=>({...v,posts:v.posts.slice(0,Math.min(12,JSON.parse(prompt).editorialPlan.openSlots))}))}, inputTokens: 100, outputTokens: 100 };
      },
    },
  );
  assert.deepEqual(formats, ["image"]);
  const adopted = selectAI(s, actor, {
    accountId: saved.accountId,
    month,
    revision: generated.plan!.revision,
    aiId: generated.plan!.ai!.id,
    kind: "awareness",
  });
  assert.equal(adopted.hypotheses?.length, 2);
  assert.equal(adopted.hypotheses?.[0].result, "比較不足");
  const again = selectAI(s, actor, {
    accountId: saved.accountId,
    month,
    revision: adopted.revision,
    aiId: adopted.ai!.id,
    kind: "awareness",
  });
  assert.equal(again.hypotheses?.length, 2);
});

test("AI output cannot introduce a format the user did not select", async () => {
  const s = seed(),
    month = jstDay().slice(0, 7);
  const saved = saveStrategy(s, actor, input(s, month));
  const value = {
    variants: ["awareness", "trust", "inquiry"].map((kind) => ({
      kind,
      title: kind,
      thesis: "仮説",
      audienceProblem: "悩み",
      why: "理由",
      expectedChange: "関心が生まれる仮説",
      uncertainties: ["未検証"],
      checks: [{ metric: "saved", how: "確認", when: "月末" }],
      posts: Array.from({ length: 4 }, () => ({
        theme: "テーマ",
        title: "投稿",
        purpose: "理解",
        points: ["要点"],
        cta: "相談",
        format: "carousel",
      })),
    })),
  };
  await assert.rejects(
    generateAI(
      actor,
      {
        accountId: saved.accountId,
        month,
        operation: "strategy",
        revision: saved.revision,
      },
      {
        store: (async (_a, _w, fn) =>
          fn(s)) as typeof import("../lib/store").withState,
        ready: () => true,
        complete: async (_o,_d,prompt) => ({ value:{...value,variants:value.variants.map(v=>({...v,posts:v.posts.slice(0,Math.min(12,JSON.parse(prompt).editorialPlan.openSlots))}))}, inputTokens: 100, outputTokens: 100 }),
      },
    ),
    /投稿形式/,
  );
  assert.equal(saved.ai, undefined);
  assert.equal(saved.aiRequests?.at(-1)?.status, "failed");
});


test("industry and purpose change candidates while legacy industry and custom industry remain usable", () => {
  const food = strategyCandidates("飲食", "来店・予約を増やす");
  const hiring = strategyCandidates("サービス", "採用につなげる");
  assert.ok(food.themes.includes("メニュー紹介"));
  assert.ok(!hiring.themes.includes("メニュー紹介"));
  assert.ok(hiring.themes.includes("社員インタビュー"));
  assert.ok(!strategyCandidates("サービス", "問い合わせを増やす").themes.includes("社員インタビュー"));
  const legacy = validateSelections({...choices(), industry:"士業・サービス"}, "instagram", "2099-01");
  assert.equal(legacy.industry,"サービス");
  const custom = validateSelections({...choices(), industry:"その他", industryOther:" IT・通信 "}, "instagram", "2099-01");
  assert.ok(selectionBrief(custom).offer.includes("IT・通信"));
  assert.throws(()=>validateSelections({...choices(), industry:"その他", industryOther:"a".repeat(101)}, "instagram", "2099-01"));
});
