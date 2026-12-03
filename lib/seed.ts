import { State, Post, jstDay } from "./model";
export const DEMO_WORKSPACE = "11111111-1111-4111-8111-111111111111";
const accountId = "22222222-2222-4222-8222-222222222222";
export function seed(): State {
  const now = Date.now();
  const titles = [
    "冬限定メニューの紹介",
    "スタッフおすすめ3選",
    "クリスマス予約のご案内",
    "よくある質問まとめ",
    "仕込みの裏側",
    "新しいお皿が届きました",
  ];
  const statuses: Post["status"][] = [
    "scheduled",
    "pending_approval",
    "draft",
    "published",
    "published",
    "failed",
  ];
  const posts = titles.map((title, i): Post => ({
    id: crypto.randomUUID(),
    accountId,
    title,
    caption: `${title}。\n\n寒い日に、ほっとひと息。\nお気に入りを見つけに来ませんか。\n\n保存して、次のお出かけの参考にしてくださいね。\n\n#カフェ #季節のメニュー #スタッフおすすめ`,
    format: i === 1 || i === 3 ? "carousel" : "image",
    status: statuses[i],
    media: Array.from({ length: i === 1 || i === 3 ? 3 : 1 }, (_, j) => ({
      id: crypto.randomUUID(),
      path: `workspaces/${DEMO_WORKSPACE}/sample-${i}-${j}.jpg`,
      url: `/sample-${i % 3}.svg`,
      mime: "image/jpeg",
      width: 1080,
      height: 1080,
    })),
    scheduledAt: new Date(now + (i + 1) * 86400000).toISOString(),
    publishedAt:
      statuses[i] === "published"
        ? new Date(now - (i + 2) * 86400000).toISOString()
        : null,
    externalId: statuses[i] === "published" ? `demo-${i}` : null,
    permalink: null,
    version: 1,
    approvedVersion: statuses[i] === "scheduled" ? 1 : null,
    attempts: statuses[i] === "failed" ? 1 : 0,
    containerId: null,
    publishRequestedAt: null,
    lastError:
      statuses[i] === "failed"
        ? "画像の取得に失敗しました。画像を確認して再試行してください。"
        : null,
    updatedAt: new Date(now).toISOString(),
    source: "signal",
    leaseUntil: null,
  }));
  const state: State = {
    workspace: {
      id: DEMO_WORKSPACE,
      name: "サンプル店舗",
      approvalRequired: true,
    },
    accounts: [
      {
        id: accountId,
        username: "sample_shop",
        externalId: "demo-account",
        pageId: "demo-page",
        pageName: "サンプル店舗",
        status: "connected",
        scopes: [
          "pages_show_list",
          "pages_read_engagement",
          "instagram_basic",
          "instagram_manage_insights",
          "instagram_content_publish",
        ],
        tokenExpiresAt: new Date(now + 28 * 86400000).toISOString(),
        lastSyncedAt: new Date(now).toISOString(),
      },
    ],
    posts,
    events: [],
    metrics: [],
    runs: [],
  };
  for (let d = 29; d >= 0; d--) {
    const date = new Date(now - d * 86400000);
    for (const [key, value] of Object.entries({
      reach: 320 + (29 - d) * 13 + Math.round(Math.sin(d) * 90),
      views: 790 + (29 - d) * 21,
      saved: 8 + (d % 9),
      shares: 2 + (d % 5),
      follower_count: 1080 + (29 - d) * 2,
    }))
      state.metrics.push({
        accountId,
        postId: null,
        key,
        period: "day",
        measuredOn: jstDay(date),
        value,
        capturedAt: date.toISOString(),
      });
  }
  for (const p of posts.filter((p) => p.status === "published"))
    for (const [key, value] of Object.entries({
      reach: p === posts[3] ? 2280 : 4150,
      saved: p === posts[3] ? 64 : 38,
      shares: p === posts[3] ? 9 : 17,
      views: p === posts[3] ? 4800 : 6900,
    }))
      state.metrics.push({
        accountId,
        postId: p.id,
        key,
        period: "lifetime",
        measuredOn: jstDay(),
        value,
        capturedAt: new Date().toISOString(),
      });
  for (const p of posts)
    state.events.push({
      id: crypto.randomUUID(),
      postId: p.id,
      actor: "MOGCIA 担当",
      kind: "created",
      message: "デモデータです。実際のInstagramには公開されません。",
      at: new Date(now - 86400000).toISOString(),
    });
  return state;
}
