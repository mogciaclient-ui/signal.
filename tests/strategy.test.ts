import test from "node:test";
import assert from "node:assert/strict";
import { blankStrategy, planSlots, saveStrategy } from "../lib/strategy";
import type { Actor, State } from "../lib/model";
function empty() {
  const actor: Actor = {
    subject: "owner",
    workspaceId: "workspace",
    role: "owner",
  };
  const state: State = {
    workspace: { id: "workspace", name: "New brand", approvalRequired: true },
    accounts: [],
    posts: [],
    metrics: [],
    events: [],
    runs: [],
  };
  return { actor, state };
}
test("a new workspace can save partial strategy without Instagram or analytics", () => {
  const { actor, state } = empty();
  const plan = saveStrategy(state, actor, {
    ...blankStrategy("2026-12"),
    objective: "相談につなげる",
  });
  assert.equal(plan.revision, 1);
  assert.equal(state.workspace.strategies?.[0].objective, "相談につなげる");
  assert.deepEqual([state.accounts, state.posts, state.metrics], [[], [], []]);
});
test("planning creates the requested count without past dates or fabricated results", () => {
  const plan = {
    ...blankStrategy("2026-12"),
    objective: "相談につなげる",
    audience: "店舗オーナー",
    pillars: ["サイトの見直し", "よくある質問"],
  };
  const slots = planSlots(plan, "2026-12-04");
  assert.equal(slots.length, 4);
  assert.ok(
    slots.every((s) => s.date >= "2026-12-04" && s.date <= "2026-12-31"),
  );
  assert.equal(new Set(slots.map((s) => s.id)).size, 4);
  assert.deepEqual(
    slots.map((s) => s.theme),
    ["サイトの見直し", "よくある質問", "サイトの見直し", "よくある質問"],
  );
  const { actor, state } = empty();
  assert.equal(saveStrategy(state, actor, { ...plan, slots }).slots.length, 4);
});
test("strategy rejects unauthorized and stale changes and keeps monthly history", () => {
  const { actor, state } = empty();
  const plan = blankStrategy("2026-12");
  assert.throws(
    () => saveStrategy(state, { ...actor, role: "viewer" }, plan),
    /権限/,
  );
  const first = saveStrategy(state, actor, plan);
  assert.throws(() => saveStrategy(state, actor, plan), /更新/);
  saveStrategy(state, actor, { ...first, objective: "認知を広げる" });
  saveStrategy(state, actor, blankStrategy("2027-01"));
  assert.equal(state.workspace.strategies?.length, 2);
  assert.equal(
    state.workspace.strategies?.find((p) => p.month === "2026-12")?.revision,
    2,
  );
});
test("strategy validates month, real dates, bounded counts and unique slots", () => {
  const { actor, state } = empty();
  const plan = {
    ...blankStrategy("2026-02"),
    objective: "目標",
    audience: "相手",
    pillars: ["テーマ"],
  };
  assert.throws(
    () => saveStrategy(state, actor, { ...plan, month: "2026-13" }),
    /月/,
  );
  assert.throws(
    () => saveStrategy(state, actor, { ...plan, monthlyPosts: 1000 }),
    /投稿数/,
  );
  const slot = planSlots(plan, "2026-01-01")[0];
  assert.throws(
    () =>
      saveStrategy(state, actor, {
        ...plan,
        slots: [{ ...slot, date: "2026-02-30" }],
      }),
    /有効/,
  );
  assert.throws(
    () => saveStrategy(state, actor, { ...plan, slots: [slot, slot] }),
    /ID/,
  );
  assert.throws(() => planSlots({ ...plan, audience: "" }), /届けたい/);
});

test("self-operating company approvers can save their content plan",()=>{
 const {actor,state}=empty();
 assert.equal(saveStrategy(state,{...actor,role:'approver'},blankStrategy('2026-12')).month,'2026-12');
});

test('saving a legacy two-post plan preserves count and arbitrary weekdays and quarter-hour times',()=>{
 const {actor,state}=empty();
 const input={...blankStrategy('2099-09'),monthlyPosts:2,purposes:['プロフィールを見る','フォローする'],cadence:{frequency:4,weekdays:[5,2],time:'20:30'}};
 const saved=saveStrategy(state,actor,input);
 assert.equal(saved.monthlyPosts,2);
 assert.equal(saved.cadence?.frequency,2);
 assert.deepEqual(saved.cadence?.weekdays,[2,5]);
 const next=saveStrategy(state,actor,{...saved,cadence:{...saved.cadence!,time:'20:15'}});
 assert.equal(next.cadence?.time,'20:15');
 assert.deepEqual(next.purposes,input.purposes);
 assert.equal(next.monthlyPosts,2);
});

test('legacy joined purposes become distinct choices without discarding existing selections',async()=>{
 const {strategyPurposes}=await import('../lib/strategy-purpose');
 assert.deepEqual(strategyPurposes({cta:'プロフィールを見る / 投稿を保存する / フォローする'}),['プロフィールを見る','投稿を保存する','フォローする']);
 assert.deepEqual(strategyPurposes({objective:'知ってもらう'}),['プロフィールを見る','フォローする']);
});
