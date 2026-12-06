import test from "node:test";
import assert from "node:assert/strict";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import { importZernioAccounts } from "../lib/zernio";
import {
  runZernioPublish,
  zernioBody,
  validateTikTok,
  type RemotePost,
  type ZernioPublishingServices,
  type ZernioRequest,
} from "../lib/zernio-publish";
import { mergeZernioAnalytics, runZernioSync } from "../lib/zernio-sync";
import { saveDraft, transition } from "../lib/workflow";
import { videoInfo } from "../lib/media";
import {
  AppError,
  type Actor,
  type State,
  type TikTokCreator,
  type TikTokOptions,
} from "../lib/model";
const actor: Actor = {
  subject: "owner",
  workspaceId: DEMO_WORKSPACE,
  role: "owner",
};
const consent: TikTokOptions = {
  privacy: "SELF_ONLY",
  commercial: "none",
  allowComment: false,
  allowDuet: false,
  allowStitch: false,
  aiGenerated: false,
  previewConfirmed: true,
  consentGiven: true,
};
const creator: TikTokCreator = {
  creator: { nickname: "test", canPostMore: true },
  privacyLevels: [{ value: "SELF_ONLY", label: "Private" }],
  commercialContentTypes: [{ value: "none", label: "None" }],
  postingLimits: {
    maxVideoDurationSec: 600,
    interactionSettings: {
      allow_comment: {
        enabled: false,
        required: true,
        default: false,
        label: "Comments",
      },
      allow_duet: null,
      allow_stitch: null,
    },
  },
};
function fixture(platform: "instagram" | "facebook" | "tiktok" = "facebook") {
  const s = seed();
  importZernioAccounts(s, actor, [
    {
      _id: "a".repeat(24),
      platform,
      username: "test",
      profileId: "b".repeat(24),
      isActive: true,
    },
  ]);
  const account = s.accounts.at(-1)!;
  const media = {
    id: crypto.randomUUID(),
    path: `workspaces/${DEMO_WORKSPACE}/test.jpg`,
    mime: "image/jpeg",
    width: 1080,
    height: 1080,
  };
  const post = saveDraft(s, actor, {
    accountId: account.id,
    title: "PRIVATE ADMIN TITLE",
    caption: "公開するキャプション",
    format: "image",
    media: [media],
    scheduledAt: new Date(Date.now() + 60000).toISOString(),
    ...(platform === "tiktok" ? { tiktok: consent } : {}),
  });
  transition(s, actor, post.id, "submit", post.version);
  transition(s, actor, post.id, "approve", post.version);
  post.scheduledAt = new Date(Date.now() - 1000).toISOString();
  const store = (async (_a: Actor, _w: boolean, fn: (s: State) => unknown) =>
    fn(s)) as typeof import("../lib/store").withState;
  const remote: RemotePost = {
    _id: "c".repeat(24),
    status: "published",
    platforms: [
      {
        platform,
        accountId: account.zernio!.accountId,
        status: "published",
        platformPostId: "native-1",
        platformPostUrl: "https://example.com/post/1",
      },
    ],
  };
  const svc: ZernioPublishingServices = {
    store,
    request: (async () => ({ post: remote })) as ZernioRequest,
    url: async () => "https://media.example.com/test.jpg",
    creator: async () => creator,
  };
  return { s, account, post, svc, remote };
}
test("Facebook and TikTok respect approval and future schedules, then publish exactly once", async () => {
  for (const platform of ["facebook", "tiktok"] as const) {
    const f = fixture(platform);
    let creates = 0;
    f.svc.request = (async (_a, _account, path) => {
      assert.equal(path, "posts");
      creates++;
      return { post: f.remote };
    }) as ZernioRequest;
    f.post.approvedVersion = null;
    await assert.rejects(runZernioPublish(actor, f.post.id, f.svc), /承認/);
    f.post.approvedVersion = f.post.version;
    f.post.scheduledAt = new Date(Date.now() + 60000).toISOString();
    await assert.rejects(runZernioPublish(actor, f.post.id, f.svc), /予約日時/);
    f.post.scheduledAt = new Date(Date.now() - 1000).toISOString();
    await runZernioPublish(actor, f.post.id, f.svc);
    await runZernioPublish(actor, f.post.id, f.svc);
    assert.equal(creates, 1);
    assert.equal(f.post.status, "published");
    assert.equal(f.post.externalId, "native-1");
  }
});
test("lost response is reconciled by exact external id, without creating a duplicate", async () => {
  const f = fixture();
  let creates = 0;
  let key = "";
  f.remote.externalId = `signal:${actor.workspaceId}:${f.post.id}:v${f.post.version}`;
  f.svc.request = (async (_a, _account, path, _body, k) => {
    if (path === "posts") {
      creates++;
      key = k!;
      throw new Error("lost response");
    }
    return { posts: [f.remote] };
  }) as ZernioRequest;
  await runZernioPublish(actor, f.post.id, f.svc);
  assert.equal(f.post.status, "publishing");
  assert.ok(f.post.publishRequestedAt);
  assert.equal(f.post.zernioKey, key);
  f.post.zernioNextCheckAt = undefined;
  await runZernioPublish(actor, f.post.id, f.svc);
  assert.equal(f.post.status, "published");
  assert.equal(creates, 1);
});
test("pending TikTok post polls its provider id and is never resubmitted", async () => {
  const f = fixture("tiktok");
  let writes = 0;
  f.remote.platforms[0].status = "uploading";
  f.svc.request = (async (_a, _account, path) => {
    if (path === "posts") writes++;
    return { post: f.remote };
  }) as ZernioRequest;
  await runZernioPublish(actor, f.post.id, f.svc);
  assert.equal(f.post.status, "publishing");
  assert.equal(f.post.zernioPostId, f.remote._id);
  await runZernioPublish(actor, f.post.id, f.svc);
  assert.equal(writes, 1);
  f.post.zernioNextCheckAt = undefined;
  f.remote.platforms[0].status = "published";
  await runZernioPublish(actor, f.post.id, f.svc);
  assert.equal(f.post.status, "published");
  assert.equal(writes, 1);
});
test("expired ambiguous requests and wrong-account provider results cannot be republished", async () => {
  const f = fixture();
  f.post.publishRequestedAt = new Date(Date.now() - 25 * 3600000).toISOString();
  f.svc.request = (async () => ({ posts: [] })) as ZernioRequest;
  await runZernioPublish(actor, f.post.id, f.svc);
  assert.equal(f.post.status, "failed");
  assert.ok(f.post.publishRequestedAt);
  const other = fixture();
  other.remote.platforms[0].accountId = "wrong";
  await runZernioPublish(actor, other.post.id, other.svc);
  assert.equal(other.post.status, "failed");
  assert.ok(other.post.publishRequestedAt);
});
test("TikTok requires real consent, supported privacy and interactions; internal title stays private", () => {
  const f = fixture("tiktok");
  assert.throws(
    () =>
      validateTikTok({
        ...f.post,
        tiktok: { ...consent, consentGiven: false },
      }),
    /同意/,
  );
  assert.throws(
    () =>
      validateTikTok(
        { ...f.post, tiktok: { ...consent, privacy: "PUBLIC_TO_EVERYONE" } },
        creator,
      ),
    /公開設定/,
  );
  assert.throws(
    () =>
      validateTikTok(
        { ...f.post, tiktok: { ...consent, allowComment: true } },
        creator,
      ),
    /交流設定/,
  );
  const body = zernioBody(actor, f.account, f.post, [
    "https://media.example.com/test.jpg",
  ]);
  assert.equal(body.content, f.post.caption);
  assert.notEqual(body.content, f.post.title);
  assert.equal(
    body.tiktokSettings && "description" in body.tiktokSettings
      ? body.tiktokSettings.description
      : undefined,
    f.post.caption,
  );
  assert.equal(body.publishNow, true);
});
test("analytics are account scoped, unsupported metrics stay missing, and daily retries do not double count", () => {
  const f = fixture("tiktok"),
    remoteId = f.account.zernio!.accountId;
  const row = {
    postId: "native-2",
    status: "published",
    content: "実投稿",
    publishedAt: "2026-12-01T01:00:00Z",
    platform: "tiktok",
    syncStatus: "synced",
    platformAnalytics: [
      {
        platform: "tiktok",
        accountId: remoteId,
        status: "published",
        syncStatus: "synced",
        analytics: {
          views: 100,
          likes: 10,
          comments: 2,
          shares: 3,
          reach: 0,
          saves: 0,
        },
      },
    ],
  };
  const foreign = {
    ...row,
    postId: "foreign",
    platformAnalytics: [{ ...row.platformAnalytics[0], accountId: "other" }],
  };
  const daily = {
    dailyData: [
      {
        date: "2026-12-01",
        metrics: {
          views: 40,
          likes: 4,
          comments: 1,
          shares: 0,
          reach: 0,
          saves: 0,
        },
      },
    ],
  };
  mergeZernioAnalytics(
    f.s,
    f.account,
    [row, foreign],
    daily,
    "2026-12-04T00:00:00Z",
  );
  const first = f.s.metrics.length;
  mergeZernioAnalytics(
    f.s,
    f.account,
    [row, foreign],
    daily,
    "2026-12-04T01:00:00Z",
  );
  assert.equal(f.s.metrics.length, first);
  assert.equal(
    f.s.posts.filter(
      (p) => p.accountId === f.account.id && p.externalId === "native-2",
    ).length,
    1,
  );
  assert.ok(!f.s.posts.some((p) => p.externalId === "foreign"));
  const metrics = f.s.metrics.filter((m) => m.accountId === f.account.id);
  assert.ok(!metrics.some((m) => ["reach", "saved"].includes(m.key)));
  assert.equal(
    metrics.find((m) => m.period === "day" && m.key === "views")?.value,
    40,
  );
});
test("sync saves a success for an empty account and a failure for unavailable analytics", async () => {
  const f = fixture();
  const request = (async (_a, _account, path) =>
    path.startsWith("analytics/daily")
      ? { dailyData: [] }
      : {
          posts: [],
          pagination: { pages: 1 },
          hasAnalyticsAccess: true,
        }) as ZernioRequest;
  await runZernioSync(actor, f.account, { store: f.svc.store, request });
  assert.equal(f.s.runs.at(-1)?.status, "success");
  assert.ok(f.account.lastSyncedAt);
  await assert.rejects(
    runZernioSync(actor, f.account, {
      store: f.svc.store,
      request: (async () => {
        throw new AppError(402, "利用不可");
      }) as ZernioRequest,
    }),
    /利用不可/,
  );
  assert.equal(f.s.runs.at(-1)?.status, "failed");
});
test("video validation rejects excessive duration and non-finite dimensions", () => {
  assert.throws(() => videoInfo({ width: 1080, height: 1920, duration: 601 }));
  assert.throws(() =>
    videoInfo({ width: Infinity, height: 1920, duration: 10 }),
  );
  assert.equal(
    videoInfo({ width: 1080, height: 1920, duration: 30 }).duration,
    30,
  );
});

test("Instagram through Zernio uses the approved publishing path and retains save analytics",async()=>{
  const f=fixture("instagram");
  const body=zernioBody(actor,f.account,f.post,["https://media.example.com/test.jpg"]);
  assert.equal(body.platforms[0].platform,"instagram");
  assert.equal(body.platforms[0].accountId,f.account.zernio!.accountId);
  assert.equal("tiktokSettings" in body,false);
  const result=await runZernioPublish(actor,f.post.id,f.svc);
  assert.ok("published" in result && result.published);
  assert.equal(f.post.status,"published");
  mergeZernioAnalytics(f.s,f.account,[{
    postId:f.post.externalId!,latePostId:f.post.zernioPostId,status:"published",publishedAt:f.post.publishedAt!,
    platform:"instagram",accountId:f.account.zernio!.accountId,syncStatus:"synced",
    analytics:{reach:200,saves:12,shares:4},
  }],undefined);
  assert.equal(f.s.metrics.find(m=>m.postId===f.post.id && m.key==="saved")?.value,12);
  assert.equal(f.s.metrics.find(m=>m.postId===f.post.id && m.key==="reach")?.value,200);
  assert.throws(()=>saveDraft(f.s,actor,{accountId:f.account.id,format:"video"}),/動画投稿は準備中/);
});
