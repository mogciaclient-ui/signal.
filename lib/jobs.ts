import { reconcileInstagramMedia } from "./remote-posts";
import { runZernioPublish } from "./zernio-publish";
import { runZernioSync } from "./zernio-sync";
import { zernioAccount, directInstagram } from "./accounts";
import { googleAuthOptions } from "./google-auth";
import { CloudTasksClient } from "@google-cloud/tasks";
import {
  Actor,
  Account,
  AppError,
  event,
  getPost,
  demo,
  jstDay,
  upsertMetric,
} from "./model";
import { withState } from "./store";
import {
  env,
  graph,
  instagram,
  reveal,
  type PlatformAdapter,
} from "./platform";
export async function enqueue(
  workspace: string,
  id: string,
  version: number,
  at: string,
) {
  if (demo()) return;
  const client = new CloudTasksClient(googleAuthOptions());
  const parent = client.queuePath(
    env("GOOGLE_CLOUD_PROJECT"),
    env("TASKS_LOCATION"),
    env("TASKS_QUEUE"),
  );
  const url = `${process.env.JOB_BASE_URL || env("APP_URL")}/api/jobs/publish/${id}?workspace=${workspace}`;
  try {
    await client.createTask({
      parent,
      task: {
        name: `${parent}/tasks/post-${id}-v${version}-${Math.floor(Date.parse(at) / 1000)}`,
        scheduleTime: {
          seconds: Math.floor(Date.parse(at) / 1000),
          nanos: (Date.parse(at) % 1000) * 1_000_000,
        },
        httpRequest: {
          httpMethod: "POST",
          url,
          oidcToken: {
            serviceAccountEmail: env("JOB_SERVICE_ACCOUNT"),
            audience: env("JOB_AUDIENCE"),
          },
        },
      },
    });
  } catch (e) {
    if ((e as { code?: number }).code !== 6) throw e;
  }
}
export type PublishingServices = {
  store: typeof withState;
  adapter: PlatformAdapter;
  checkLimit: (account: Account) => Promise<void>;
};
const publishingServices: PublishingServices = {
  store: withState,
  adapter: instagram,
  async checkLimit(account) {
    const limit = await graph<{
      data: Array<{ quota_usage: number; config: { quota_total: number } }>;
    }>(
      `${account.externalId}/content_publishing_limit?fields=quota_usage,config`,
      await reveal(account.tokenEncrypted!),
    );
    const q = limit.data[0];
    if (q && q.quota_usage >= q.config.quota_total)
      throw new AppError(429, "直近24時間のAPI投稿上限に達しています。");
  },
};
export async function runPublish(
  actor: Actor,
  id: string,
  services: PublishingServices = publishingServices,
) {
  const target = await services.store(actor, false, (s) =>
    s.accounts.find((a) => a.id === getPost(s, id).accountId),
  );
  if (zernioAccount(target)) return runZernioPublish(actor, id);
  const claim = await services.store(actor, true, (state) => {
    const p = getPost(state, id);
    if (p.status === "published") return null;
    if (!directInstagram(state.accounts.find((a) => a.id === p.accountId)))
      throw new AppError(409, "このSNSの投稿連携は準備中です。");
    if (!["scheduled", "publishing"].includes(p.status)) return null;
    if (p.scheduledAt && Date.parse(p.scheduledAt) > Date.now())
      throw new AppError(503, "予約日時まで待機します。");
    if (p.leaseUntil && Date.parse(p.leaseUntil) > Date.now())
      throw new AppError(503, "投稿処理中です。");

    if (p.attempts >= 3 && !p.publishRequestedAt) return null;
    p.status = "publishing";
    p.leaseUntil = new Date(Date.now() + 120_000).toISOString();
    p.attempts++;
    const a = state.accounts.find((a) => a.id === p.accountId);
    if (!a) throw new AppError(404, "接続が見つかりません。");
    return { post: structuredClone(p), account: structuredClone(a) };
  });
  if (!claim) return { skipped: true };
  const { post, account } = claim;
  try {
    if (!post.containerId) {
      await services.checkLimit(account);
      post.containerId = await services.adapter.createContainer(account, post);
      await services.store(actor, true, (s) => {
        const p = getPost(s, id);
        if (p.attempts !== post.attempts)
          throw new AppError(409, "投稿処理が引き継がれました。");
        p.containerId = post.containerId;
      });
    }
    const status = await services.adapter.containerStatus(
      account,
      post.containerId,
    );
    if (status.status_code === "PUBLISHED") {
      // Resolve the published ID only via an exact container/media relationship
      // when supported. Never guess using caption/time; hold for reconciliation.
      throw new AppError(
        409,
        "Metaで公開済みです。投稿IDの照合が必要です。再公開は行いません。",
      );
    }
    if (post.publishRequestedAt)
      throw new AppError(
        409,
        "公開リクエスト送信済みです。結果照合が必要なため再公開しません。",
      );
    if (status.status_code === "IN_PROGRESS")
      throw new AppError(503, "画像を処理中です。");
    if (status.status_code !== "FINISHED")
      throw new AppError(
        400,
        "メディア処理に失敗しました。画像を確認してください。",
      );
    await services.store(actor, true, (s) => {
      const p = getPost(s, id);
      if (p.status!=="publishing"||p.version!==post.version||p.contractEpoch!==post.contractEpoch||p.attempts !== post.attempts || p.publishRequestedAt)
        throw new AppError(409, "公開処理は既に実行されています。");
      p.publishRequestedAt = new Date().toISOString();
    });
    const result = await services.adapter.publish(account, post.containerId);
    await services.store(actor, true, (s) => {
      const p = getPost(s, id);
      if (p.attempts !== post.attempts) return;
      p.status = "published";
      p.externalId = result.id;
      p.publishedAt = new Date().toISOString();
      p.lastError = null;
      p.leaseUntil = null;
      event(s, p, actor, "published");
    });
    return { published: true };
  } catch (error) {
    const message =
      error instanceof AppError
        ? error.message
        : "公開結果を確認できませんでした。接続を確認してください。";
    const retry = await services.store(actor, true, (s) => {
      const p = getPost(s, id);
      if (p.attempts !== post.attempts) return false;
      p.leaseUntil = null;
      p.lastError = message;
      const again =
        !p.publishRequestedAt &&
        p.attempts < 3 &&
        (!(error instanceof AppError) ||
          error.status >= 500 ||
          error.status === 429);
      p.status = again ? "scheduled" : "failed";
      if (again)
        p.scheduledAt = new Date(
          Date.now() + p.attempts * 120_000,
        ).toISOString();
      event(s, p, actor, "publish_error", message);
      return again;
    });
    if (retry) throw new AppError(503, message);
    return { failed: true, message };
  }
}
export async function runSync(actor: Actor, accountId: string) {
  const account = await withState(actor, false, (s) =>
    s.accounts.find((a) => a.id === accountId),
  );
  if (!account) throw new AppError(404, "接続が見つかりません。");
  if (zernioAccount(account)) return runZernioSync(actor, account);
  if (!directInstagram(account))
    throw new AppError(409, "このSNSのデータ同期は利用できません。");
  const runId = crypto.randomUUID();
  const startedAt = new Date().toISOString();
  await withState(actor, true, (s) => {
    s.runs.push({
      id: runId,
      job: "daily_insights",
      source: actor.system ? "scheduled" : "manual",
      accountId,
      status: "running",
      startedAt,
      finishedAt: null,
      error: null,
    });
  });
  try {
    const token = await reveal(account.tokenEncrypted!);
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    since.setUTCDate(since.getUTCDate() - 1);
    const end = Math.floor(since.getTime() / 1000) + 86400;
    const start = Math.floor(since.getTime() / 1000);
    const metrics: Array<{
      postId: string | null;
      key: string;
      value: number;
      period: "day" | "lifetime";
      measuredOn: string;
    }> = [];
    const failures: string[] = [];
    // Fetch separately: one unsupported metric must not discard every other metric.
    for (const key of [
      "reach",
      "views",
      "total_interactions",
      "accounts_engaged",
    ]) {
      try {
        const result = await graph<{
          data: Array<{ total_value?: { value: number } }>;
        }>(
          `${account.externalId}/insights?metric=${key}&period=day&metric_type=total_value&since=${start}&until=${end}`,
          token,
        );
        const v = result.data[0]?.total_value?.value;
        if (typeof v === "number")
          metrics.push({
            postId: null,
            key,
            value: v,
            period: "day",
            measuredOn: since.toISOString().slice(0, 10),
          });
      } catch (e) {
        failures.push(key);
        if (e instanceof AppError && e.status === 401) throw e;
      }
    }
    const imported: Array<{
      id: string;
      caption?: string;
      media_type: string;
      media_url?: string;
      timestamp: string;
      permalink?: string;
    }> = [];
    let after: string | undefined;
    const seen = new Set<string>();
    do {
      const result = await graph<{
        data: typeof imported;
        paging?: { next?: string; cursors?: { after?: string } };
      }>(
        `${account.externalId}/media?fields=id,caption,media_type,media_url,timestamp,permalink&limit=100${after ? `&after=${encodeURIComponent(after)}` : ""}`,
        token,
      );
      if (!Array.isArray(result.data) || result.data.some(p => !p || typeof p.id !== "string" || !p.id))
        throw new AppError(502, "投稿一覧を読み取れませんでした。");
      imported.push(...result.data);
      after = result.paging?.next ? result.paging.cursors?.after : undefined;
      if (result.paging?.next && !after) throw new AppError(502, "投稿一覧の続きが取得できませんでした。");
      if (after && seen.has(after)) throw new AppError(502, "投稿一覧のページ送りが重複しました。");
      if (after) seen.add(after);
    } while (after);
    await withState(actor, true, (s) => {
      reconcileInstagramMedia(s, accountId, imported.map(p => p.id));
      for (const external of imported) {
        let p = s.posts.find(
          (p) => p.accountId === accountId && p.externalId === external.id,
        );
        if (!p) {
          const id = crypto.randomUUID();
          p = {
            id,
            accountId,
            title:
              external.caption?.split("\n")[0]?.slice(0, 80) ||
              "Instagramからの投稿",
            caption: external.caption || "",
            format:
              external.media_type === "CAROUSEL_ALBUM" ? "carousel" : external.media_type === "VIDEO" ? "video" : "image",
            status: "published",
            media: external.media_url
              ? [
                  {
                    id: crypto.randomUUID(),
                    path: `external/${external.id}`,
                    url: external.media_url,
                    mime: external.media_type === "VIDEO" ? "video/mp4" : "image/jpeg",
                    width: 0,
                    height: 0,
                  },
                ]
              : [],
            scheduledAt: null,
            publishedAt: external.timestamp,
            externalId: external.id,
            permalink: external.permalink || null,
            version: 1,
            approvedVersion: null,
            attempts: 0,
            containerId: null,
            publishRequestedAt: null,
            lastError: null,
            updatedAt: new Date().toISOString(),
            source: "external",
            leaseUntil: null,
          };
          s.posts.push(p);
        } else {
          p.permalink = external.permalink || p.permalink;
          if (p.source === "external" && external.media_url?.startsWith("https://") &&
              !p.media.some(m => m.removedAt || !m.path.startsWith("external/"))) {
            p.media = [{id:p.media[0]?.id || crypto.randomUUID(),path:`external/${external.id}`,
              url:external.media_url,mime:external.media_type === "VIDEO" ? "video/mp4" : "image/jpeg",width:0,height:0}];
          }
        }
      }
    });
    // The fully paginated media list is authoritative for current availability.
    // Preserve historical rows and metrics; deleted rows are hidden from active views.
    const availableMedia = new Set(imported.map((p) => p.id));
    const posts = await withState(actor, false, (s) =>
      s.posts.filter(
        (p) =>
          p.accountId === accountId &&
          p.externalId &&
          availableMedia.has(p.externalId) &&
          p.publishedAt &&
          Date.parse(p.publishedAt) > Date.now() - 90 * 86400000,
      ),
    );
    for (const p of posts)
      for (const key of ["reach", "views", "saved", "shares"]) {
        try {
          const result = await graph<{
            data: Array<{
              values?: Array<{ value: number }>;
              total_value?: { value: number };
            }>;
          }>(`${p.externalId}/insights?metric=${key}`, token);
          const d = result.data[0];
          const value = d?.total_value?.value ?? d?.values?.at(-1)?.value;
          if (typeof value === "number")
            metrics.push({
              postId: p.id,
              key,
              value,
              period: "lifetime",
              measuredOn: jstDay(),
            });
        } catch (e) {
          failures.push(`${p.id}:${key}`);
          if (e instanceof AppError && e.status === 401) throw e;
        }
      }
    await withState(actor, true, (s) => {
      for (const m of metrics)
        upsertMetric(s, {
          accountId,
          ...m,
          capturedAt: new Date().toISOString(),
        });
      const a = s.accounts.find((a) => a.id === accountId)!;
      a.lastSyncedAt = new Date().toISOString();
      a.status = "connected";
      const r = s.runs.find((r) => r.id === runId)!;
      r.counts={imported:imported.length,metrics:metrics.length,unavailable:failures.length};
      r.status = failures.length ? "partial" : "success";
      r.finishedAt = new Date().toISOString();
      r.error = failures.length
        ? `${failures.length}件の指標を取得できませんでした（未取得として表示）。`
        : null;
    });
    return {
      imported: imported.length,
      metrics: metrics.length,
      unavailable: failures.length,
    };
  } catch (e) {
    await withState(actor, true, (s) => {
      const r = s.runs.find((r) => r.id === runId)!;
      r.status = "failed";
      r.finishedAt = new Date().toISOString();
      r.error = e instanceof AppError ? e.message : "同期に失敗しました。";
      if (e instanceof AppError && e.status === 401)
        s.accounts.find((a) => a.id === accountId)!.status = "disconnected";
    });
    throw e;
  }
}

export async function enqueueGeneration(workspace:string,id:string,kind:"strategy"|"production-memo"="strategy"){
 if(demo())return;
 const client=new CloudTasksClient(googleAuthOptions()),parent=client.queuePath(env("GOOGLE_CLOUD_PROJECT"),env("TASKS_LOCATION"),env("TASKS_QUEUE"));
 try{await client.createTask({parent,task:{name:`${parent}/tasks/${kind}-${id}`,dispatchDeadline:{seconds:1200},httpRequest:{httpMethod:"POST",url:`${process.env.JOB_BASE_URL||env("APP_URL")}/api/jobs/${kind}/${id}?workspace=${encodeURIComponent(workspace)}`,oidcToken:{serviceAccountEmail:env("JOB_SERVICE_ACCOUNT"),audience:env("JOB_AUDIENCE")}}}})}catch(e){if((e as {code?:number}).code!==6)throw e;}
}
