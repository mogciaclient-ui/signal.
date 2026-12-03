import test from "node:test";
import assert from "node:assert/strict";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import { Actor, AppError, upsertMetric } from "../lib/model";
import { saveDraft, transition } from "../lib/workflow";
import { dailyTotal, saveRate } from "../lib/analytics";
const actor = (role: Actor["role"]): Actor => ({
  subject: role,
  workspaceId: DEMO_WORKSPACE,
  role,
});
test("approval -> scheduling -> editing invalidates approval and cancels old schedule", () => {
  const s = seed();
  const p = s.posts.find((p) => p.status === "pending_approval")!;
  transition(s, actor("approver"), p.id, "approve", 1);
  assert.equal(p.status, "scheduled");
  assert.equal(p.approvedVersion, 1);
  const edited = saveDraft(
    s,
    actor("editor"),
    { ...p, caption: "変更した内容" },
    1,
  );
  assert.equal(edited.status, "draft");
  assert.equal(edited.approvedVersion, null);
  assert.equal(edited.version, 2);
  assert.equal(s.events.at(-1)?.kind, "approval_invalidated");
  assert.throws(
    () => transition(s, actor("approver"), p.id, "approve", 1),
    /更新/,
  );
});
test("viewer and editor cannot bypass server approval checks", () => {
  const s = seed();
  const p = s.posts.find((p) => p.status === "draft")!;
  assert.throws(
    () => saveDraft(s, actor("viewer"), p, p.version),
    (e: unknown) => e instanceof AppError && e.status === 403,
  );
  assert.throws(
    () => transition(s, actor("editor"), p.id, "schedule", p.version),
    /承認/,
  );
  assert.throws(
    () => transition(s, actor("editor"), s.posts[1].id, "approve", 1),
    /権限/,
  );
});
test("rejection requires a reason; past schedules cannot be approved", () => {
  const s = seed();
  const p = s.posts[1];
  assert.throws(
    () => transition(s, actor("approver"), p.id, "reject", 1, ""),
    /理由/,
  );
  transition(s, actor("approver"), p.id, "reject", 1, "画像を変更してください");
  assert.equal(p.status, "rejected");
  p.status = "pending_approval";
  p.scheduledAt = "2020-01-01T00:00:00Z";
  assert.throws(
    () => transition(s, actor("approver"), p.id, "approve", 1),
    /未来/,
  );
});
test("ambiguous publishing result cannot be edited or retried", () => {
  const s = seed();
  const p = s.posts.find((p) => p.status === "failed")!;
  p.publishRequestedAt = new Date().toISOString();
  assert.throws(
    () => transition(s, actor("editor"), p.id, "retry", 1),
    /再試行できません/,
  );
  assert.throws(() => saveDraft(s, actor("editor"), p, 1), /公開結果/);
});
test("cross-workspace media and invalid carousel are rejected", () => {
  const s = seed();
  assert.throws(
    () =>
      saveDraft(s, actor("owner"), {
        accountId: s.accounts[0].id,
        media: [
          {
            id: "x",
            path: "workspaces/another/image.jpg",
            mime: "image/jpeg",
            width: 1080,
            height: 1080,
          },
        ],
      }),
    /ワークスペース/,
  );
  const p = saveDraft(s, actor("owner"), {
    accountId: s.accounts[0].id,
    format: "carousel",
    media: [],
  });
  assert.throws(() => transition(s, actor("owner"), p.id, "submit", 1), /2枚/);
});
test("daily metric retries overwrite rather than double count; unavailable remains null", () => {
  const s = seed();
  const m = s.metrics[0];
  const count = s.metrics.length;
  upsertMetric(s, { ...m, value: 5 });
  upsertMetric(s, { ...m, value: 7 });
  assert.equal(s.metrics.length, count);
  assert.equal(s.metrics[0].value, 7);
  assert.equal(
    dailyTotal(s.metrics, m.accountId, m.key, m.measuredOn, m.measuredOn),
    7,
  );
  assert.equal(
    dailyTotal([], m.accountId, "views", "2026-01-01", "2026-12-31"),
    null,
  );
  assert.equal(saveRate([], s.posts[0].id), null);
});
