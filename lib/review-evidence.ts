import { contentFor } from "./social-content";
import { accountPlatform } from "./accounts";
import { jstDay, type State } from "./model";
export function reviewEvidence(
  state: State,
  accountId: string | null,
  month: string,
  sample = false,
) {
  const now = Date.now();
  const posts = sample
    ? []
    : state.posts.filter(
        (p) =>
          p.accountId === accountId &&
          !p.deletedAt && p.status === "published" &&
          p.publishedAt &&
          Date.parse(p.publishedAt) <= now &&
          jstDay(new Date(p.publishedAt)).startsWith(month) &&
          !/テスト|検証|\btest\b/i.test(p.title),
      );
  const metricKeys = contentFor(
    accountPlatform(state.accounts.find((a) => a.id === accountId)),
  ).checkMetrics.filter((key) => !key.startsWith("manual_"));
  const items = posts
    .slice()
    .sort((a, b) => a.publishedAt!.localeCompare(b.publishedAt!))
    .slice(-20)
    .map((p) => ({
      title: p.title.slice(0, 200),
      ...(p.classification ? {classification:{topic:p.classification.topic,purpose:p.classification.purpose,source:p.classification.source}} : {}),
      caption: p.caption.slice(0, 400),
      captionTruncated: p.caption.length > 400,
      publishedAt: p.publishedAt,
      metrics: metricKeys.flatMap((key) => {
        const m = state.metrics
          .filter(
            (m) =>
              m.accountId === accountId &&
              m.postId === p.id &&
              m.key === key &&
              m.period === "lifetime" &&
              Number.isFinite(m.value) &&
              m.value >= 0 &&
              Date.parse(m.capturedAt) <= now,
          )
          .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt))[0];
        return m ? [{ key, value: m.value, capturedAt: m.capturedAt }] : [];
      }),
    }));
  return {
    month,
    publishedCount: posts.length,
    includedCount: items.length,
    posts: items,
    note: "投稿ごとの最新累計。観測日・投稿後の経過日数が異なるため単純な優劣や因果は判定できない。未取得の指標は不明でありゼロではない。",
  };
}
