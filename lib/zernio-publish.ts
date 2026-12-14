import {requiresPostApproval} from "./post-approval";
import {
  AppError,
  event,
  getPost,
  type Account,
  type Actor,
  type Post,
  type TikTokCreator,
} from "./model";
import { accountPlatform, zernioAccount } from "./accounts";
import { zernioRequest, tiktokCreator } from "./zernio";
import { validatePublish } from "./workflow";
import { signedMedia } from "./platform";
import { withState } from "./store";
export type RemotePost = {
  _id: string;
  status: string;
  externalId?: string;
  platforms: {
    platform: string;
    accountId: string | { _id: string };
    status: string;
    platformPostId?: string;
    platformPostUrl?: string;
    publishedAt?: string;
  }[];
};
export type ZernioRequest = <T>(
  actor: Actor,
  account: Account,
  route: string,
  body?: unknown,
  key?: string,
) => Promise<T>;
const remoteAccountId = (v: string | { _id: string }) =>
  typeof v === "string" ? v : v?._id;
export function validateTikTok(post: Post, creator?: TikTokCreator) {
  const o = post.tiktok;
  if (
    !o ||
    !o.privacy ||
    !["none", "brand_organic", "brand_content"].includes(o.commercial) ||
    !o.previewConfirmed ||
    !o.consentGiven
  )
    throw new AppError(
      400,
      "TikTokの公開範囲・商用コンテンツ区分を選び、プレビュー確認と投稿への同意を行ってください。",
    );
  if (o.commercial === "brand_content" && o.privacy === "SELF_ONLY")
    throw new AppError(400, "タイアップ投稿は非公開にできません。");
  if (creator) {
    if (!creator.creator?.canPostMore)
      throw new AppError(
        429,
        "TikTokの投稿上限に達しています。時間をおいて再試行してください。",
      );
    if (
      !creator.privacyLevels?.some((p) => p.value === o.privacy) ||
      !creator.commercialContentTypes?.some((c) => c.value === o.commercial)
    )
      throw new AppError(
        400,
        "TikTokの公開設定が変わりました。設定を選び直してください。",
      );
    for (const [name, value] of [
      ["allow_comment", o.allowComment],
      ["allow_duet", o.allowDuet],
      ["allow_stitch", o.allowStitch],
    ] as const) {
      const control = creator.postingLimits?.interactionSettings?.[name];
      if (value && (!control || !control.enabled))
        throw new AppError(400, "TikTokで許可されていない交流設定があります。");
    }
    if (
      post.format === "video" &&
      (post.media[0].duration || 0) > creator.postingLimits.maxVideoDurationSec
    )
      throw new AppError(400, "TikTokの動画の長さ上限を超えています。");
  }
}
export function zernioBody(
  actor: Actor,
  account: Account,
  post: Post,
  urls: string[],
  coverUrl?: string,
) {
  if (!zernioAccount(account) || !account.zernio)
    throw new AppError(400, "投稿先の接続を確認してください。");
  if (
    urls.length !== post.media.length ||
    urls.some((u) => !u.startsWith("https://"))
  )
    throw new AppError(400, "投稿画像・動画を確認してください。");
  validatePublish(post, account);
  const tiktok = accountPlatform(account) === "tiktok";
  if (tiktok) validateTikTok(post);
  return {
    title: post.title,
    content:
      post.placement === "story" ? "" : tiktok && post.format !== "video"
        ? post.caption.slice(0, 90)
        : post.caption,
    externalId: `signal:${actor.workspaceId}:${post.id}:v${post.version}`,
    publishNow: true,
    platforms: [
      {
        platform: accountPlatform(account),
        accountId: account.zernio.accountId,
        ...(post.placement === "story" ? { platformSpecificData: { contentType: "story" } } : {}),
      },
    ],
    mediaItems: urls.map((url, i) => ({
      url,
      ...(coverUrl?{instagramThumbnail:coverUrl}:{}),
      type: post.media[i].mime.startsWith("video/") ? "video" : "image",
    })),
    ...(tiktok
      ? {
          tiktokSettings: {
            privacy_level: post.tiktok!.privacy,
            allow_comment: post.tiktok!.allowComment,
            ...(post.format === "video"
              ? {
                  allow_duet: post.tiktok!.allowDuet,
                  allow_stitch: post.tiktok!.allowStitch,
                }
              : {
                  media_type: "photo",
                  description: post.caption,
                  photo_cover_index: 0,
                  auto_add_music: false,
                }),
            commercialContentType: post.tiktok!.commercial,
            isBrandOrganicPost: post.tiktok!.commercial === "brand_organic",
            brandPartnerPromote: post.tiktok!.commercial === "brand_content",
            videoMadeWithAi:
              post.tiktok!.aiGenerated ||
              !!post.studioDraft?.slides.some((s) => s.background),
            content_preview_confirmed: true,
            express_consent_given: true,
          },
        }
      : {}),
  };
}
export type ZernioPublishingServices = {
  store: typeof withState;
  request: ZernioRequest;
  url: (path: string) => Promise<string>;
  creator: typeof tiktokCreator;
};
export const zernioPublishingServices: ZernioPublishingServices = {
  store: withState,
  request: zernioRequest,
  url: signedMedia,
  creator: tiktokCreator,
};
export async function runZernioPublish(
  actor: Actor,
  id: string,
  svc: ZernioPublishingServices = zernioPublishingServices,
) {
  const claim = await svc.store(actor, true, (s) => {
    const p = getPost(s, id),
      a = s.accounts.find((a) => a.id === p.accountId);
    if (
      p.status === "published" ||
      !["scheduled", "publishing"].includes(p.status)
    )
      return null;
    if (!a || !zernioAccount(a) || a.status !== "connected")
      throw new AppError(409, "投稿先の接続を確認してください。");
    if (p.scheduledAt && Date.parse(p.scheduledAt) > Date.now())
      throw new AppError(503, "予約日時まで待機します。");
    if (p.leaseUntil && Date.parse(p.leaseUntil) > Date.now())
      throw new AppError(503, "投稿処理中です。");
    if (p.zernioNextCheckAt && Date.parse(p.zernioNextCheckAt) > Date.now())
      return null;
    if (
      (requiresPostApproval(s,p)) &&
      p.approvedVersion !== p.version
    )
      throw new AppError(409, "再承認が必要です。");
    if (!p.zernioKey) p.zernioKey = crypto.randomUUID();
    p.status = "publishing";
    p.leaseUntil = new Date(Date.now() + 120000).toISOString();
    return { post: structuredClone(p), account: structuredClone(a) };
  });
  if (!claim) return { skipped: true };
  const { post, account } = claim;
  try {
    let remote: RemotePost | undefined;
    if (post.zernioPostId)
      remote = (
        await svc.request<{ post: RemotePost }>(
          actor,
          account,
          `posts/${post.zernioPostId}`,
        )
      ).post;
    else {
      if (post.publishRequestedAt) {
        const lookup = await svc.request<{ posts: RemotePost[] }>(
          actor,
          account,
          `posts?profileId=${account.zernio!.profileId}&externalId=${encodeURIComponent(`signal:${actor.workspaceId}:${post.id}:v${post.version}`)}`,
        );
        const matches = (lookup.posts || []).filter(
          (r) =>
            r.externalId ===
              `signal:${actor.workspaceId}:${post.id}:v${post.version}` &&
            r.platforms?.some(
              (p) =>
                remoteAccountId(p.accountId) === account.zernio!.accountId &&
                p.platform === accountPlatform(account),
            ),
        );
        if (matches.length > 1)
          throw new AppError(
            409,
            "公開結果が複数あります。照合が必要なため再公開しません。",
          );
        remote = matches[0];
        if (
          !remote &&
          (Date.now() - Date.parse(post.publishRequestedAt) > 23 * 3600000 ||
            post.attempts >= 3)
        )
          throw new AppError(
            409,
            "公開結果の照合が必要です。二重投稿を避けるため再公開しません。",
          );
      }
      if (!remote) {
        if (accountPlatform(account) === "tiktok")
          validateTikTok(
            post,
            await svc.creator(actor, account, post.format === "video"),
          );
        const urls = await Promise.all(post.media.map((m) => svc.url(m.path)));
        const body = zernioBody(actor, account, post, urls, post.reelCover?await svc.url(post.reelCover.path):undefined);
        await svc.store(actor, true, (s) => {
          const p = getPost(s, id);
          if(p.status!=="publishing"||p.version!==post.version||p.contractEpoch!==post.contractEpoch)throw new AppError(409,"契約または予約が変更されています 再確認してください");
          p.publishRequestedAt ||= new Date().toISOString();
          p.attempts++;
        });
        remote = (
          await svc.request<{ post: RemotePost }>(
            actor,
            account,
            "posts",
            body,
            post.zernioKey,
          )
        ).post;
      }
    }
    if (!remote || !/^[a-f\d]{24}$/i.test(remote._id))
      throw new AppError(502, "Zernioの公開結果を確認できませんでした。");
    const target = remote.platforms?.find(
      (p) =>
        remoteAccountId(p.accountId) === account.zernio!.accountId &&
        p.platform === accountPlatform(account),
    );
    if (!target)
      throw new AppError(
        409,
        "Zernioの投稿先を照合できません。再公開せず確認してください。",
      );
    return await svc.store(actor, true, (s) => {
      const p = getPost(s, id);
      p.zernioPostId = remote!._id;
      p.leaseUntil = null;
      p.zernioChecks = (p.zernioChecks || 0) + 1;
      if (target.status === "published") {
        p.status = "published";
        p.externalId = target.platformPostId || null;
        p.permalink = target.platformPostUrl?.startsWith("https://")
          ? target.platformPostUrl
          : null;
        p.publishedAt =
          target.publishedAt && Number.isFinite(Date.parse(target.publishedAt))
            ? target.publishedAt
            : new Date().toISOString();
        p.lastError = null;
        p.zernioNextCheckAt = undefined;
        event(s, p, actor, "published");
        return { published: true };
      }
      if (target.status === "failed" || target.status === "cancelled") {
        p.status = "failed";
        p.lastError =
          "SNS側で公開に失敗しました。接続・メディア・公開設定を確認してください。";
        p.publishRequestedAt = null;
        p.zernioNextCheckAt = undefined;
        event(s, p, actor, "publish_error", p.lastError);
        return { failed: true };
      }
      p.status = "publishing";
      p.lastError = "SNS側で処理中です。公開完了を確認しています。";
      p.zernioNextCheckAt = new Date(
        Date.now() +
          Math.min(3600000, 60000 * 2 ** Math.min(p.zernioChecks, 6)),
      ).toISOString();
      return { pending: true };
    });
  } catch (error) {
    const message =
      error instanceof AppError
        ? error.message
        : "公開結果を確認できませんでした。照合を続けています。";
    return await svc.store(actor, true, (s) => {
      const p = getPost(s, id);
      p.leaseUntil = null;
      p.lastError = message;
      const uncertain = !!p.publishRequestedAt || !!p.zernioPostId;
      const retry =
        !(error instanceof AppError) ||
        error.status >= 500 ||
        error.status === 429;
      p.status = retry ? (uncertain ? "publishing" : "scheduled") : "failed";
      p.zernioChecks = (p.zernioChecks || 0) + 1;
      p.zernioNextCheckAt = retry
        ? new Date(
            Date.now() +
              Math.min(3600000, 60000 * 2 ** Math.min(p.zernioChecks, 6)),
          ).toISOString()
        : undefined;
      if (!uncertain && !retry) p.publishRequestedAt = null;
      event(s, p, actor, "publish_error", message);
      return { failed: !retry, pending: retry };
    });
  }
}
