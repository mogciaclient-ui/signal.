import { mergeInstagramStories, type InstagramStory } from "./instagram-stories";
import {
  AppError,
  jstDay,
  upsertMetric,
  type Actor,
  type Account,
  type State,
} from "./model";
import { accountPlatform } from "./accounts";
import { withState } from "./store";
import { zernioRequest } from "./zernio";
import type { ZernioRequest } from "./zernio-publish";
type Metrics = Record<string, unknown>;
type AnalyticsRow = {
  postId?: string;
  _id?: string;
  latePostId?: string;
  status: string;
  content?: string;
  publishedAt?: string;
  platform?: string;
  accountId?: string;
  syncStatus?: string;
  errorCode?: string;
  isDeleted?: boolean;
  platformPostUrl?: string;
  mediaType?: string;
  mediaProductType?: string;
  mediaItems?: { url?: string; type?: string; thumbnail?: string }[];
  thumbnailUrl?: string;
  analytics?: Metrics;
  platforms?: AnalyticsRow["platformAnalytics"];
  platformAnalytics?: {
    accountId: string;
    platform: string;
    status: string;
    platformPostId?: string;
    platformPostUrl?: string;
    syncStatus?: string;
    errorCode?: string;
    isDeleted?: boolean;
    analytics?: Metrics;
  }[];
};
type AnalyticsPage = {
  posts: AnalyticsRow[];
  pagination: { page: number; pages: number };
  hasAnalyticsAccess?: boolean;
};
type Daily = { dailyData: { date: string; metrics: Metrics }[] };
const metricNames: Record<string, string> = {
  reach: "reach",
  views: "views",
  impressions: "impressions",
  likes: "likes",
  comments: "comments",
  shares: "shares",
  saves: "saved",
};
function metricsFor(account: Account, m: Metrics) {
  const allowed =
    accountPlatform(account) === "tiktok"
      ? ["views", "likes", "comments", "shares"]
      : Object.keys(metricNames).filter(k => k !== "saves" || accountPlatform(account) === "instagram");
  const basic = allowed
    .filter(
      (k) =>
        typeof m[k] === "number" && Number.isFinite(m[k]) && Number(m[k]) >= 0,
    )
    .map((k) => ({ key: metricNames[k], value: Number(m[k]) }));
  if(accountPlatform(account)==='tiktok'){
    // Unsupported TikTok lanes return placeholder zeros. Require real watch evidence.
    const total=m.igReelsVideoViewTotalTime,average=m.igReelsAvgWatchTime,completion=m.completionRate;
    const positive=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>0;
    if(positive(total)||positive(average)){
      if(positive(total))basic.push({key:'watch_time_ms',value:total});
      if(positive(average))basic.push({key:'average_watch_time_ms',value:average});
      if(typeof completion==='number'&&Number.isFinite(completion)&&completion>=0&&completion<=1)basic.push({key:'completion_rate',value:completion});
    }
  }
  return basic;
}
export function mergeZernioAnalytics(
  s: State,
  account: Account,
  rows: AnalyticsRow[],
  daily: Daily | undefined,
  capturedAt = new Date().toISOString(),
) {
  let imported = 0,
    count = 0;
  const measuredOn = jstDay(new Date(capturedAt));
  for (const row of rows) {
    const target = [...(row.platforms || []), ...(row.platformAnalytics || [])].find(
      (p) =>
        p.accountId === account.zernio!.accountId &&
        p.platform === accountPlatform(account),
    );
    if (
      !target &&
      !(
        row.accountId === account.zernio!.accountId &&
        row.platform === accountPlatform(account)
      )
    )
      continue;
    const remoteId = target?.platformPostId || row.postId;
    if ((target?.status || row.status) === "deleted" || (target ? target.isDeleted : row.isDeleted) === true || (target?.errorCode || row.errorCode) === "post_not_found") {
      const existing = s.posts.find(p => p.accountId === account.id &&
        ((!!remoteId && p.externalId === remoteId) || (!!row.latePostId && p.zernioPostId === row.latePostId)));
      if (existing?.status === "published" && !existing.deletedAt && existing.placement !== "story") {
        existing.deletedAt = capturedAt;
        existing.updatedAt = capturedAt;
        existing.version++;
      }
      continue;
    }
    if (
      (target?.status || row.status) !== "published" ||
      !row.publishedAt ||
      !Number.isFinite(Date.parse(row.publishedAt))
    )
      continue;
    const nativeId = target?.platformPostId || row.postId;
    if (typeof nativeId !== "string" || nativeId.length > 200) continue;
    const remoteType = row.mediaType?.toLowerCase();
    const permalink = target?.platformPostUrl || row.platformPostUrl || "";
    const isTikTok = accountPlatform(account) === "tiktok";
    // Explicit provider media metadata wins: TikTok may use /video/ URLs for photo posts too.
    const detectedFormat = remoteType === "video" ? "video" as const
      : remoteType === "carousel" ? "carousel" as const
      : ["image", "photo"].includes(remoteType || "") ? "image" as const
      : row.mediaItems?.some(m => m.type?.toLowerCase() === "video") ? "video" as const
      : row.mediaItems?.some(m => m.type?.toLowerCase() === "image") ? "image" as const
      : isTikTok && /^https:\/\/(?:www\.)?tiktok\.com\/@[^/]+\/video\//.test(permalink) ? "video" as const
      : isTikTok && /^https:\/\/(?:www\.)?tiktok\.com\/@[^/]+\/photo\//.test(permalink) ? "image" as const : undefined;
    const providerId = row.latePostId || undefined;
    let post = s.posts.find(
      (p) =>
        p.accountId === account.id &&
        (p.externalId === nativeId ||
          (!!providerId && p.zernioPostId === providerId)),
    );
    if (!post) {
      const caption = String(row.content || "").slice(0, 2200);
      const urls = row.mediaItems?.length
        ? row.mediaItems
        : row.thumbnailUrl
          ? [{ url: row.thumbnailUrl, type: "image" }]
          : [];
      post = {
        id: crypto.randomUUID(),
        accountId: account.id,
        title: caption.slice(0, 80) || "SNSから取り込んだ投稿",
        caption,
        ...(row.mediaProductType?.toUpperCase() === "STORY" ? { placement: "story" as const } : {}),
        format: detectedFormat || "image",
        media: urls
          .slice(0, 10)
          .filter((m) => m.url?.startsWith("https://"))
          .map((m, i) => ({
            id: crypto.randomUUID(),
            path: `external/${account.id}/${encodeURIComponent(nativeId)}/${i}`,
            url: m.url,
            mime: m.type === "video" ? "video/mp4" : "image/jpeg",
            width: 1080,
            height: 1080,
          })),
        status: "published",
        scheduledAt: null,
        publishedAt: row.publishedAt,
        externalId: nativeId,
        permalink: target?.platformPostUrl || row.platformPostUrl || null,
        version: 1,
        approvedVersion: null,
        attempts: 0,
        containerId: null,
        publishRequestedAt: null,
        lastError: null,
        updatedAt: capturedAt,
        source: "external",
        leaseUntil: null,
        ...(providerId ? { zernioPostId: providerId } : {}),
      };
      s.posts.push(post);
      imported++;
    }
    if (post.status !== "published" || post.deletedAt) continue;
    // Provider media URLs expire. Refresh imported media on every sync, while
    // keeping uploaded assets and retention tombstones untouched.
    const urls = row.mediaItems?.length ? row.mediaItems : row.thumbnailUrl ? [{url:row.thumbnailUrl,type:"image"}] : [];
    if (post.source === "external" && !post.media.some(m => m.removedAt || !m.path.startsWith("external/"))) {
      const fresh = urls.slice(0,10).filter(m => m.url?.startsWith("https://")).map((m,i) => ({
        id:post.media[i]?.id || crypto.randomUUID(),
        path:`external/${account.id}/${encodeURIComponent(nativeId)}/${i}`,
        url:m.url, mime:m.type === "video" ? "video/mp4" : "image/jpeg",
        width:post.media[i]?.width || 1080,height:post.media[i]?.height || 1080,
      }));
      if(fresh.length) post.media = fresh;
    }
    if (post.source === "external" && detectedFormat) post.format = detectedFormat;
    post.permalink = target?.platformPostUrl || row.platformPostUrl || post.permalink;

    const values = target?.analytics || row.analytics;
    const syncStatus = target?.syncStatus || row.syncStatus;
    if (values && syncStatus === "synced")
      for (const m of metricsFor(account, values)) {
        upsertMetric(s, {
          accountId: account.id,
          postId: post.id,
          ...m,
          period: "lifetime",
          measuredOn,
          capturedAt,
        });
        count++;
      }
  }
  for (const day of daily?.dailyData || []) {
    if (!/^20\d{2}-\d{2}-\d{2}$/.test(day.date)) continue;
    if (
      !rows.length &&
      !Object.values(day.metrics || {}).some(
        (v) => typeof v === "number" && v > 0,
      )
    )
      continue;
    for (const m of metricsFor(account, day.metrics || {})) {
      upsertMetric(s, {
        accountId: account.id,
        postId: null,
        ...m,
        period: "day",
        measuredOn: day.date,
        capturedAt,
      });
      count++;
    }
  }
  return { imported, metrics: count };
}
export function importedPostStart(state:State,accountId:string,recentStart:string){
  return state.posts.filter(p=>p.accountId===accountId&&p.status==="published"&&!p.deletedAt&&p.publishedAt&&Number.isFinite(Date.parse(p.publishedAt)))
    .map(p=>jstDay(new Date(p.publishedAt!))).reduce((start,date)=>date<start?date:start,recentStart);
}
export async function runZernioSync(
  actor: Actor,
  account: Account,
  svc = { store: withState, request: zernioRequest as ZernioRequest },
) {
  const id = crypto.randomUUID(),
    at = new Date().toISOString();
  await svc.store(actor, true, (s) => {
    s.runs.push({
      id,
      job: "daily_insights",
      source: actor.system ? "scheduled" : "manual",
      accountId: account.id,
      status: "running",
      startedAt: at,
      finishedAt: null,
      error: null,
    });
  });
  const rows: AnalyticsRow[] = [],
    failures: string[] = [];
  let daily: Daily | undefined;
  let stories: InstagramStory[] = [];
  try {
    const recentStart = jstDay(new Date(Date.now() - 90 * 86400000)),
      toDate = jstDay();
    // Refresh images for already imported older posts too. Daily aggregates keep
    // their rolling window so extending thumbnail coverage cannot rewrite old days.
    const fromDate = await svc.store(actor,false,s=>importedPostStart(s,account.id,recentStart));
    const query = new URLSearchParams({
      profileId: account.zernio!.profileId,
      accountId: account.zernio!.accountId,
      platform: accountPlatform(account),
      fromDate,
      toDate,
      source: "all",
      limit: "50",
    });
    for (let page = 1; page <= 5; page++) {
      const result = await svc.request<AnalyticsPage>(
        actor,
        account,
        `analytics?${query}&page=${page}`,
      );
      if (result.hasAnalyticsAccess === false)
        throw new AppError(
          402,
          "Zernioの分析機能を利用できません。契約内容を確認してください。",
        );
      if (!Array.isArray(result.posts))
        throw new AppError(502, "分析データを読み取れませんでした。");
      rows.push(...result.posts);
      if (page >= (result.pagination?.pages || 1)) break;
      if (page === 5)
        failures.push(
          "最新250件まで保存しました。取得期間を絞って過去分を確認してください。",
        );
    }
    // Analytics lists can omit deleted entries. Probe missing known posts explicitly;
    // absence, generic 404s, permissions and transport errors are never deletion proof.
    const missing = await svc.store(actor, false, s => s.posts.filter(p =>
      p.accountId === account.id && p.status === "published" && !p.deletedAt && p.externalId &&
      p.placement !== "story" && !rows.some(r => r.postId === p.externalId ||
        r.latePostId === p.zernioPostId && !!p.zernioPostId ||
        [...(r.platforms || []), ...(r.platformAnalytics || [])].some(t =>
          t.accountId === account.zernio!.accountId && t.platformPostId === p.externalId))));
    for (const post of missing) {
      try {
        const detail = await svc.request<AnalyticsRow>(actor, account,
          `analytics?${new URLSearchParams({postId: post.zernioPostId || post.externalId!, accountId: account.zernio!.accountId, profileId: account.zernio!.profileId, platform: accountPlatform(account)})}`);
        // merge validates exact account and platform before consuming any status.
        if (detail && typeof detail === "object") rows.push(detail);
      } catch { /* Preserve the post when remote availability cannot be confirmed. */ }
    }
    try {
      daily = await svc.request<Daily>(
        actor,
        account,
        `analytics/daily-metrics?${new URLSearchParams({...Object.fromEntries(query),fromDate:recentStart})}&attribution=received`,
      );
      if (!Array.isArray(daily.dailyData))
        throw new AppError(502, "日次データを読み取れませんでした。");
    } catch {
      failures.push(
        "日次データは未取得です。投稿別の取得済みデータを保存しました。",
      );
    }
    if (accountPlatform(account) === "instagram") {
      try {
        const result = await svc.request<{data:InstagramStory[]}>(actor,account,`accounts/${account.zernio!.accountId}/instagram/stories?includeExpired=true&limit=250`);
        if (!Array.isArray(result.data)) throw new AppError(502,"ストーリーズを読み取れませんでした。");
        stories = result.data;
        // Archived metrics are already available; only live stories need individual reads.
        const live=stories.filter(x=>!x.expired && typeof x.id === "string" && /^\d{1,100}$/.test(x.id));
        for(let offset=0;offset<live.length;offset+=5) {
          const results=await Promise.allSettled(live.slice(offset,offset+5).map(async story=>{
            const insights=await svc.request<{data:{source:string;metrics:Record<string,unknown>}}>(actor,account,`accounts/${account.zernio!.accountId}/instagram/stories/${encodeURIComponent(story.id)}/insights`);
            if (["live","archived","cached"].includes(insights.data?.source)) story.metrics=insights.data.metrics;
          }));
          if(results.some(r=>r.status === "rejected") && !failures.includes("一部のストーリーズの指標は未取得です。")) failures.push("一部のストーリーズの指標は未取得です。");
        }
      } catch { failures.push("ストーリーズは未取得です。接続権限を確認して再同期してください。"); }
    }
    return await svc.store(actor, true, (s) => {
      const result = mergeZernioAnalytics(s, account, rows, daily, at),
        run = s.runs.find((r) => r.id === id)!;
      const storyResult=mergeInstagramStoriesSafe(s,account,stories,at);
      result.imported+=storyResult.imported;result.metrics+=storyResult.metrics;
      run.counts={imported:result.imported,metrics:result.metrics,unavailable:failures.length};
      run.status = failures.length ? "partial" : "success";
      run.finishedAt = new Date().toISOString();
      run.error = failures.join(" ") || null;
      const a = s.accounts.find((a) => a.id === account.id)!;
      a.lastSyncedAt = run.finishedAt;
      return {
        ...result,
        message:
          failures[0] ||
          (rows.length
            ? `投稿${result.imported}件・指標${result.metrics}件を同期しました。`
            : "接続先への同期は完了しました。Zernio側で取得できる投稿データはまだありません。"),
      };
    });
  } catch (error) {
    await svc.store(actor, true, (s) => {
      const run = s.runs.find((r) => r.id === id)!;
      run.status = "failed";
      run.finishedAt = new Date().toISOString();
      run.error =
        error instanceof AppError
          ? error.message
          : "分析データの同期に失敗しました。時間をおいて再試行してください。";
    });
    if (error instanceof AppError) throw error;
    throw new AppError(
      502,
      "分析データの同期に失敗しました。時間をおいて再試行してください。",
    );
  }
}

function mergeInstagramStoriesSafe(s:State,a:Account,stories:InstagramStory[],at:string) { return accountPlatform(a)==="instagram" ? mergeInstagramStories(s,a,stories,at) : {imported:0,metrics:0}; }
