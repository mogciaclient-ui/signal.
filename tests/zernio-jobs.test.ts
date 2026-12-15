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
import { importedPostStart, mergeZernioAnalytics, runZernioSync } from "../lib/zernio-sync";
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
  transition(s, actor, post.id, "schedule", post.version);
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
  assert.equal(saveDraft(f.s,actor,{accountId:f.account.id,format:"video"}).format,"video");
});

test("live analytics platforms payload imports external posts once and rejects foreign accounts",()=>{
  for(const platform of ["instagram","tiktok"] as const){
    const f=fixture(platform);
    const row={_id:"provider-row",status:"published",publishedAt:"2026-12-04T11:00:00Z",platform,content:"External post",platforms:[{platform,accountId:f.account.zernio!.accountId,status:"published",platformPostId:"native-external",syncStatus:"synced",analytics:{views:123,likes:5}}]};
    const foreign={...row,platforms:[{...row.platforms[0],accountId:"foreign-account",platformPostId:"foreign-post"}]};
    const result=mergeZernioAnalytics(f.s,f.account,[row,foreign],undefined);
    assert.equal(result.imported,1);
    const post=f.s.posts.find(p=>p.externalId==="native-external")!;
    assert.equal(post.accountId,f.account.id);
    assert.equal(post.source,"external");
    assert.equal(f.s.metrics.find(m=>m.postId===post.id&&m.key==="views")?.value,123);
    assert.equal(f.s.posts.some(p=>p.externalId==="foreign-post"),false);
    assert.equal(mergeZernioAnalytics(f.s,f.account,[row],undefined).imported,0);
  }
});

test("Instagram stories pass draft, revision approval, scheduling and idempotent publishing without feed caption",async()=>{
  for(const video of [false,true]){
    const f=fixture("instagram");
    const media={...f.post.media[0],...(video?{mime:"video/mp4",duration:60}:{}),width:1080,height:1920};
    const p=saveDraft(f.s,actor,{accountId:f.account.id,title:"Story",caption:"Private production note",placement:"story",format:video?"video":"image",media:[media],scheduledAt:new Date(Date.now()+60000).toISOString()});
    assert.equal(p.placement,"story");
    const edited=saveDraft(f.s,actor,{...p,title:"Revised story"},p.version);
    assert.equal(edited.approvedVersion,null);
    transition(f.s,actor,edited.id,"schedule",edited.version);
    const body=zernioBody(actor,f.account,edited,["https://media.example.com/story"]);
    assert.equal(body.content,"");assert.equal(body.platforms[0].platformSpecificData?.contentType,"story");assert.equal(body.mediaItems.length,1);
    await assert.rejects(runZernioPublish(actor,edited.id,f.svc),/予約日時/);
    edited.scheduledAt=new Date(Date.now()-1000).toISOString();
    const result=await runZernioPublish(actor,edited.id,f.svc);assert.ok("published" in result&&result.published);
    const again=await runZernioPublish(actor,edited.id,f.svc);assert.ok("skipped" in again && again.skipped);
  }
});

test("stories reject unsupported destinations, multiple media and long videos",()=>{
  const f=fixture("instagram");
  const base={accountId:f.account.id,placement:"story" as const,format:"video" as const,media:[{...f.post.media[0],mime:"video/mp4",duration:61}]};
  const p=saveDraft(f.s,actor,base);
  assert.throws(()=>transition(f.s,actor,p.id,"schedule",p.version),/60秒/);
  assert.throws(()=>saveDraft(f.s,actor,{...base,format:"carousel"}),/1つ/);
  const fb=fixture("facebook");assert.throws(()=>saveDraft(fb.s,actor,{...base,accountId:fb.account.id}),/Instagram/);
});

test("Instagram sync fetches live and archived stories; missing story access is partial without losing feed data",async()=>{
 const f=fixture("instagram");
 const request=(async(_actor:unknown,_account:unknown,route:string)=>{
  if(route.includes("/stories?")) return {data:[{id:"123456",timestamp:"2026-12-06T00:00:00Z",mediaType:"IMAGE"},{id:"234567",timestamp:"2026-12-01T00:00:00Z",expired:true,metrics:{reach:45}}]};
  if(route.includes("/insights"))return {data:{source:"live",metrics:{views:32,reach:12}}};
  if(route.startsWith("analytics/daily"))return {dailyData:[]};
  return {posts:[],pagination:{pages:1}};
 }) as ZernioRequest;
 const result=await runZernioSync(actor,f.account,{store:f.svc.store,request});assert.equal(result.imported,2);
 assert.equal(f.s.metrics.find(m=>m.key==="views"&&m.postId===f.s.posts.find(p=>p.externalId==="123456")?.id)?.value,32);
 assert.equal(f.s.posts.find(p=>p.externalId==="234567")?.storyExpired,true);
 const broken=(async(a:unknown,b:unknown,route:string)=>{if(route.includes("/stories"))throw new Error("unavailable");return request(a as Actor,b as typeof f.account,route);}) as ZernioRequest;
 await runZernioSync(actor,f.account,{store:f.svc.store,request:broken});assert.equal(f.s.runs.at(-1)?.status,"partial");assert.equal(f.s.posts.filter(p=>p.placement==="story").length,2);
});

test("Instagram reels use video publishing with revision approval and reject invalid video limits", async()=>{
 const f=fixture("instagram");
 const media={...f.post.media[0],mime:"video/mp4",duration:30,width:1080,height:1920,size:8*1024*1024};
 const p=saveDraft(f.s,actor,{accountId:f.account.id,title:"リールの実演",caption:"公開用の説明",format:"video",media:[media],scheduledAt:new Date(Date.now()+60000).toISOString()});
 transition(f.s,actor,p.id,"schedule",p.version);
 p.scheduledAt=new Date(Date.now()-1000).toISOString();
 const body=zernioBody(actor,f.account,p,["https://cdn.example/reel.mp4"]);
 assert.equal(body.mediaItems[0].type,"video");
 assert.equal(body.content,p.caption);
 const withCover=zernioBody(actor,f.account,{...p,reelCover:{...media,mime:'image/jpeg'}},["https://cdn.example/reel.mp4"],"https://cdn.example/cover.jpg");
 assert.equal(withCover.mediaItems.length,1);
 assert.equal(withCover.mediaItems[0].instagramThumbnail,"https://cdn.example/cover.jpg");
 assert.equal(withCover.mediaItems[0].type,"video");
 assert.ok(!("platformSpecificData" in body.platforms[0]));
 const result=await runZernioPublish(actor,p.id,f.svc);
 assert.ok("published" in result && result.published);
 assert.equal(p.status,"published");
 const invalid=saveDraft(f.s,actor,{accountId:f.account.id,format:"video",media:[{...media,duration:601}]});
 assert.throws(()=>transition(f.s,actor,invalid.id,"schedule",invalid.version),/動画/);
 const oversized=saveDraft(f.s,actor,{accountId:f.account.id,format:"video",media:[{...media,size:101*1024*1024}]});
 assert.throws(()=>transition(f.s,actor,oversized.id,"schedule",oversized.version),/動画/);
});

test('sync refreshes expiring imported image URLs without duplicating posts or restoring retired uploads',()=>{
 const f=fixture('instagram');
 const row={status:'published',publishedAt:'2026-12-04T11:00:00Z',platform:'instagram',content:'Photo',platforms:[{platform:'instagram',accountId:f.account.zernio!.accountId,status:'published',platformPostId:'refresh-image'}],mediaItems:[{type:'image',url:'https://media.example.com/old.jpg'}]};
 mergeZernioAnalytics(f.s,f.account,[row],undefined);
 const post=f.s.posts.find(p=>p.externalId==='refresh-image')!,id=post.id,mediaId=post.media[0].id;
 post.classification={topic:'team',purpose:'awareness',revision:1,source:'manual',at:new Date().toISOString()};
 row.mediaItems[0].url='https://media.example.com/fresh.jpg';
 assert.equal(mergeZernioAnalytics(f.s,f.account,[row],undefined).imported,0);
 assert.equal(post.id,id);assert.equal(post.media[0].id,mediaId);assert.equal(post.media[0].url,row.mediaItems[0].url);assert.equal(post.classification.topic,'team');
 row.mediaItems=[];mergeZernioAnalytics(f.s,f.account,[row],undefined);assert.equal(post.media[0].url,'https://media.example.com/fresh.jpg');
 post.source='signal';post.media[0].path='workspaces/owned.jpg';post.media[0].removedAt=new Date().toISOString();delete post.media[0].url;
 row.mediaItems=[{type:'image',url:'https://media.example.com/new.jpg'}];mergeZernioAnalytics(f.s,f.account,[row],undefined);assert.equal(post.media[0].url,undefined);
});

 test('older imported posts keep image refresh coverage beyond the daily metrics window',()=>{
 const f=fixture('instagram');f.post.status='published';f.post.publishedAt='2026-09-11T11:00:00Z';
 assert.equal(importedPostStart(f.s,f.account.id,'2026-09-12'),'2026-09-11');
 const foreign={...f.post,id:'foreign',accountId:'other',publishedAt:'2020-01-01T00:00:00Z'};f.s.posts.push(foreign);
 assert.equal(importedPostStart(f.s,f.account.id,'2026-09-12'),'2026-09-11');
 f.post.deletedAt='2026-12-01T00:00:00Z';assert.equal(importedPostStart(f.s,f.account.id,'2026-09-12'),'2026-09-12');
 });

test('remote deletion is scoped to the exact SNS account and never inferred from missing analytics', () => {
  const f=fixture('tiktok');
  f.post.status='published';f.post.externalId='native-deleted';
  const row={postId:'native-deleted',status:'deleted',accountId:f.account.zernio!.accountId,platform:'tiktok'};
  mergeZernioAnalytics(f.s,f.account,[{...row,accountId:'foreign'}],undefined);
  assert.equal(f.post.deletedAt,undefined);
  mergeZernioAnalytics(f.s,f.account,[],undefined);
  assert.equal(f.post.deletedAt,undefined);
  mergeZernioAnalytics(f.s,f.account,[row],undefined,'2026-12-14T00:00:00Z');
  assert.equal(f.post.deletedAt,'2026-12-14T00:00:00Z');
  mergeZernioAnalytics(f.s,f.account,[{...row,status:'published',publishedAt:'2026-12-01T00:00:00Z'}],undefined);
  assert.equal(f.post.deletedAt,'2026-12-14T00:00:00Z');
});
