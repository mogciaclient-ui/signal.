/** Private Cloud Run job entry for the explicitly authorized @mogcia test. */
import { withState } from "../lib/store";
import { saveDraft, transition } from "../lib/workflow";
import { enqueue } from "../lib/jobs";
import { storage, graph, reveal } from "../lib/platform";
import type { Actor } from "../lib/model";
const actor: Actor = {
  subject: process.env.OWNER_AUTH_SUBJECT!,
  workspaceId: process.env.STAGING_WORKSPACE_ID!,
  role: "owner",
};
if (["prepare", "reschedule"].includes(process.env.STAGING_OPERATION || "")) {
  const post = await withState(actor, true, (s) => {
    const existing = s.posts.find(
      (p) => p.title === "Signal v2 / 予約公開検証 2026-12-04",
    );
    if (existing && process.env.STAGING_OPERATION !== "reschedule")
      return existing;
    if (existing && existing.status !== "scheduled")
      throw new Error("Only the not-yet-dispatched test may be rescheduled");
    const p = saveDraft(
      s,
      actor,
      {
        ...(existing || {}),
        accountId: process.env.STAGING_ACCOUNT_ID,
        title: "Signal v2 / 予約公開検証 2026-12-04",
        caption: process.env.TEST_CAPTION,
        format: "image",
        media: [
          {
            id: crypto.randomUUID(),
            path: process.env.TEST_MEDIA_PATH!,
            mime: "image/jpeg",
            width: 1080,
            height: 864,
          },
        ],
        scheduledAt: new Date(
          Math.ceil((Date.now() + 7 * 60_000) / 1000) * 1000,
        ).toISOString(),
      },
      existing?.version,
    );
    transition(
      s,
      actor,
      p.id,
      "submit",
      p.version,
      "ユーザー依頼のv2実機テスト。前回指定の画像と文面を使用。",
    );
    transition(
      s,
      actor,
      p.id,
      "approve",
      p.version,
      "ユーザーが実際の予約投稿テストを依頼済み。検証環境から1件のみ公開。",
    );
    return p;
  });
  if (post.status === "scheduled")
    await enqueue(actor.workspaceId, post.id, post.version, post.scheduledAt!);
  const result = {
    operation: "prepare",
    postId: post.id,
    status: post.status,
    scheduledAt: post.scheduledAt,
    title: post.title,
  };
  await storage()
    .file("verification/prepare.json")
    .save(JSON.stringify(result), { contentType: "application/json" });
  console.log(JSON.stringify(result));
} else {
  const report = await withState(actor, false, (s) => ({
    workspace: s.workspace.name,
    accounts: s.accounts.map((a) => ({
      username: a.username,
      status: a.status,
      lastSyncedAt: a.lastSyncedAt,
    })),
    posts: s.posts
      .filter((p) => p.title === "Signal v2 / 予約公開検証 2026-12-04")
      .map((p) => ({
        id: p.id,
        status: p.status,
        scheduledAt: p.scheduledAt,
        publishedAt: p.publishedAt,
        externalId: p.externalId,
        permalink: p.permalink,
        attempts: p.attempts,
        lastError: p.lastError,
      })),
    importedPosts: s.posts.filter((p) => p.source === "external").length,
    metricCount: s.metrics.length,
    dailyMetrics: s.metrics
      .filter((m) => m.period === "day")
      .map((m) => ({ key: m.key, date: m.measuredOn, value: m.value })),
    runs: s.runs.slice(-4).map((r) => ({
      status: r.status,
      startedAt: r.startedAt,
      finishedAt: r.finishedAt,
      error: r.error,
    })),
    testEvents: s.events
      .filter((e) =>
        s.posts.some(
          (p) =>
            p.title === "Signal v2 / 予約公開検証 2026-12-04" &&
            p.id === e.postId,
        ),
      )
      .map((e) => ({ kind: e.kind, at: e.at, message: e.message })),
  }));
  const published = report.posts.find(
    (p) => p.status === "published" && p.externalId,
  );
  let remote: unknown = null;
  if (published) {
    const account = await withState(actor, false, (s) =>
      s.accounts.find((a) => a.id === process.env.STAGING_ACCOUNT_ID)!,
    );
    const value = await graph<{
      id: string;
      permalink?: string;
      timestamp?: string;
      caption?: string;
    }>(
      `${published.externalId}?fields=id,permalink,timestamp,caption`,
      await reveal(account.tokenEncrypted!),
    );
    const recent = await graph<{
      data: Array<{ id: string; caption?: string; timestamp: string }>;
    }>(
      `${account.externalId}/media?fields=id,caption,timestamp&limit=10`,
      await reveal(account.tokenEncrypted!),
    );
    remote = {
      matchingRecentIds: recent.data
        .filter(
          (m) =>
            m.caption === process.env.TEST_CAPTION &&
            Date.parse(m.timestamp) >=
              Date.parse(published.publishedAt!) - 15 * 60_000,
        )
        .map((m) => m.id),
      id: value.id,
      permalink: value.permalink,
      timestamp: value.timestamp,
      captionMatches: value.caption === process.env.TEST_CAPTION,
    };
  }
  const result = {
    ...report,
    remote,
    uniqueMetricCount: await withState(
      actor,
      false,
      (s) =>
        new Set(
          s.metrics.map((m) =>
            [m.accountId, m.postId, m.key, m.period, m.measuredOn].join(":"),
          ),
        ).size,
    ),
  };
  await storage()
    .file("verification/inspect.json")
    .save(JSON.stringify(result), { contentType: "application/json" });
  console.log(JSON.stringify(result));
}
process.exit(0);
