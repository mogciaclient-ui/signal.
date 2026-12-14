import {requiresPostApproval} from "./post-approval";
import {plannedPublishAt} from "./planned-publishing";
import {validateDesign} from "./brand-design";
import {assertMediaAvailable} from "./media-policy";
import {postNeedsRevision} from "./review-flow";
import { assertDirectionApproved } from "./creative-direction";
import { assertContentEditor } from "./model";
import { validateTikTok } from "./zernio-publish";
import {
  publishingAvailable,
  accountPlatform,
  zernioAccount,
} from "./accounts";
import {
  Actor,
  AppError,
  State,
  Post,
  assertRole,
  event,
  getPost,
} from "./model";
import { parseDraft } from "./ai-schema";
export function saveDraft(
  state: State,
  actor: Actor,
  input: Partial<Post> & { id?: string; topic?: string },
  expectedVersion?: number,
) {
  assertContentEditor(actor);
  const old = input.id ? getPost(state, input.id) : null;
  if (
    actor.role === "operator" &&
    old &&
    !["draft", "rejected", "pending_approval"].includes(old.status)
  )
    throw new AppError(
      403,
      "運営担当は下書き・承認待ち・修正依頼の投稿だけ編集できます。",
    );
  if (
    old &&
    !["draft", "rejected", "pending_approval", "scheduled", "failed"].includes(
      old.status,
    )
  )
    throw new AppError(409, "公開済み・処理中の投稿は変更できません。");
  if (old && old.version !== expectedVersion)
    throw new AppError(
      409,
      "別の担当者が更新しました。再読み込みしてください。",
    );
  if (old?.publishRequestedAt)
    throw new AppError(409, "公開結果を確認中のため編集できません。");
  const accountId = input.accountId || old?.accountId;
  if (!state.accounts.some((a) => a.id === accountId))
    throw new AppError(400, "接続アカウントを選択してください。");
  const caption = String(input.caption || "");
  if ([...caption].length > 2200)
    throw new AppError(400, "キャプションは2,200文字以内で入力してください。");
  if ((caption.match(/#[^\s#]+/gu) || []).length > 5)
    throw new AppError(400, "ハッシュタグは5個以内にしてください。");
  const media = (input.media || []).map(({removedAt,...m})=>{void removedAt;return m});
  for(const m of media)if(!assertMediaAvailable(state,m.path))throw new AppError(410,"保存期限が終了した素材です。新しくアップロードしてください");
  const account = state.accounts.find((a) => a.id === accountId)!;
  if (input.placement !== undefined && input.placement !== "story") throw new AppError(400,"投稿先の形式が正しくありません。");
  const placement = input.placement;
  if (placement === "story" && (accountPlatform(account) !== "instagram" || !zernioAccount(account))) throw new AppError(400,"ストーリーズはZernio経由のInstagram接続を選択してください。");
  const format =
    input.format === "video"
      ? "video"
      : input.format === "carousel"
        ? "carousel"
        : "image";
  const reelCover=input.reelCover;
  if(reelCover && (accountPlatform(account)!=='instagram'||format!=='video'||placement==='story'||!['image/jpeg','image/png'].includes(reelCover.mime)||!reelCover.path.startsWith(`workspaces/${actor.workspaceId}/`)||!assertMediaAvailable(state,reelCover.path)||reelCover.removedAt))throw new AppError(400,'このアカウントにアップロードしたリールのサムネイル画像を選択してください');
  if (placement === "story" && format === "carousel") throw new AppError(400,"ストーリーズは画像または動画を1つ選択してください。");
  if (media.length > (format === "carousel" ? 10 : 1))
    throw new AppError(400, "選択した投稿タイプの画像枚数を超えています。");
  // Only media already owned by this workspace may be used. Uploaded media is
  // validated by the API; edits may retain previous/external media.
  for (const m of media)
    if (
      !m.path.startsWith(`workspaces/${actor.workspaceId}/`) &&
      !old?.media.some((existing) => existing.path === m.path)
    )
      throw new AppError(400, "このワークスペースの画像を選択してください。");
  let studioDraft = old?.studioDraft;
  if (input.studioDraft) {
    try {
      studioDraft = parseDraft(
        input.studioDraft,
        input.studioDraft.slides.length > 1,
      );
    } catch {
      throw new AppError(400, "制作原稿の形式が正しくありません。");
    }
    if(input.studioDraft.design!==undefined)studioDraft.design=validateDesign(input.studioDraft.design);
    if (input.studioDraft.signature !== undefined) {
      if (
        typeof input.studioDraft.signature !== "string" ||
        input.studioDraft.signature.length > 80
      )
        throw new AppError(400, "署名は80文字以内で入力してください。");
      studioDraft.signature = input.studioDraft.signature;
    }
    if (input.studioDraft.id !== undefined) {
      if (
        typeof input.studioDraft.id !== "string" ||
        !/^[a-f\d-]{36}$/i.test(input.studioDraft.id)
      )
        throw new AppError(400, "制作原稿のIDが正しくありません。");
      studioDraft.id = input.studioDraft.id;
    }
    if (
      input.studioDraft.sourceMonth !== undefined ||
      input.studioDraft.sourceSlotId !== undefined
    ) {
      if (
        typeof input.studioDraft.sourceMonth !== "string" ||
        !/^20\d{2}-(0[1-9]|1[0-2])$/.test(input.studioDraft.sourceMonth) ||
        typeof input.studioDraft.sourceSlotId !== "string" ||
        !/^[a-f\d-]{36}$/i.test(input.studioDraft.sourceSlotId)
      )
        throw new AppError(400, "元の投稿計画を確認してください。");
      studioDraft.sourceMonth = input.studioDraft.sourceMonth;
      studioDraft.sourceSlotId = input.studioDraft.sourceSlotId;
    }
    const ownedMedia = (image: Post["media"][number]) => {
      if (
        typeof image.id !== "string" ||
        !/^[a-f\d-]{36}$/i.test(image.id) ||
        image.path !== `workspaces/${actor.workspaceId}/${image.id}.jpg`
      )
        throw new AppError(
          400,
          "このワークスペースの背景画像・ロゴを選択してください。",
        );
      if(!assertMediaAvailable(state,image.path))throw new AppError(410,"保存期限が終了した画像です");
      return {
        id: image.id,
        path: image.path,
        mime: "image/jpeg",
        width: 1024,
        height: 1024,
      };
    };
    if (input.studioDraft.logo)
      studioDraft.logo = ownedMedia(input.studioDraft.logo);
    studioDraft.slides = studioDraft.slides.map((slide, i) => {
      const background = input.studioDraft!.slides[i].background;
      return background
        ? { ...slide, background: ownedMedia(background) }
        : slide;
    });
  }
  const videoScript = input.videoScript ?? old?.videoScript;
  if (
    videoScript !== undefined &&
    (typeof videoScript !== "string" || videoScript.length > 6000)
  )
    throw new AppError(
      400,
      "動画の制作台本は6,000文字以内で入力してください。",
    );
  let planRef=old?.planRef;
  if(input.planRef) {
    const ref=input.planRef;
    if(typeof ref.month!=="string" || typeof ref.slotId!=="string" || !(state.workspace.strategies||[]).some(p=>p.accountId===accountId&&p.month===ref.month&&p.slots.some(s=>s.id===ref.slotId))) throw new AppError(400,"引き継ぐ投稿計画を確認してください");
    planRef={month:ref.month,slotId:ref.slotId};
  }
  let classification=old?.classification;
  if(input.topic!==undefined){
    if(typeof input.topic!=="string"||input.topic.trim().length>80)throw new AppError(400,"発信テーマは80文字以内で入力してください");
    const topic=input.topic.trim();
    if(topic!==(classification?.topic||""))classification={topic,purpose:classification?.purpose||"",source:"manual",revision:(classification?.revision||0)+1,at:new Date().toISOString()};
  }
  if(input.approvalRequired!==undefined&&typeof input.approvalRequired!=="boolean")throw new AppError(400,"承認設定を確認してください");
  const mayManageApproval=["admin","operator"].includes(actor.role);
  const approvalRequired=input.approvalRequired??old?.approvalRequired;
  if(!mayManageApproval&&input.approvalRequired===false&&requiresPostApproval(state,old||{}))throw new AppError(403,"承認設定の変更は運営・担当者が行えます");
  const post: Post = {
    ...(old?.calendarRequestId?{calendarRequestId:old.calendarRequestId}:{}),
    calendarOnly:false,
    ...(planRef ? {planRef} : {}),
    ...(classification ? {classification} : {}),
    ...(approvalRequired!==undefined?{approvalRequired}:{}),
    id: old?.id || crypto.randomUUID(),
    accountId: accountId!,
    title: String(input.title || "").slice(0, 100),
    caption,
    ...(videoScript !== undefined ? { videoScript } : {}),
    ...(studioDraft ? { studioDraft } : {}),
    ...(actor.role === "operator" || old?.operatorApprovalRequired
      ? { operatorApprovalRequired: true }
      : {}),
    ...(old?.campaignId ? { campaignId: old.campaignId } : {}),
    format,
    ...(placement ? { placement } : {}),
    media,
    ...(reelCover?{reelCover}:{}),
    ...(accountPlatform(account) === "tiktok" && input.tiktok
      ? { tiktok: parseTikTokOptions(input.tiktok) }
      : {}),
    status: "draft",
    scheduledAt: input.scheduledAt || plannedPublishAt(state,{accountId:accountId!,planRef,id:old?.id}) || null,
    publishedAt: null,
    externalId: null,
    permalink: null,
    version: (old?.version || 0) + 1,
    approvedVersion: null,
    attempts: 0,
    containerId: null,
    publishRequestedAt: null,
    lastError: null,
    updatedAt: new Date().toISOString(),
    source: "signal",
    leaseUntil: null,
  };
  if (post.scheduledAt && !Number.isFinite(Date.parse(post.scheduledAt)))
    throw new AppError(400, "公開日時を確認してください。");
  if (old) state.posts[state.posts.indexOf(old)] = post;
  else state.posts.push(post);
  event(
    state,
    post,
    actor,
    old?.approvedVersion ? "approval_invalidated" : "saved",
    old?.approvedVersion
      ? "承認後に内容が変更されたため、再承認が必要です。"
      : "下書きを保存しました。",
  );
  return post;
}
export function transition(
  state: State,
  actor: Actor,
  id: string,
  action: string,
  version: number,
  message = "",
) {
  if(typeof message!=="string"||message.length>1000)throw new AppError(400,"確認メモは1000文字以内で入力してください");
  const post = getPost(state, id);
  if (actor.role === "operator" && action !== "submit" && !(action === "schedule" && post.approvalRequired === false))
    throw new AppError(
      403,
      "運営担当は承認依頼まで行えます。承認・予約・公開はお客さん側で操作してください。",
    );
  if (post.version !== version)
    throw new AppError(
      409,
      "投稿内容が更新されています。再読み込みしてください。",
    );
  if (
    ["submit", "approve", "schedule", "retry"].includes(action) &&
    !publishingAvailable(state.accounts.find((a) => a.id === post.accountId))
  )
    throw new AppError(
      409,
      "このSNSの投稿連携は準備中です。下書き保存をご利用ください。",
    );
  if (post.campaignId && ["submit","approve","schedule"].includes(action)) {
    const campaign = (state.workspace.strategies || []).flatMap(p=>p.campaigns || []).find(c=>c.id===post.campaignId);
    if (!campaign) throw new AppError(409,"制作ラフを確認してください。");
    assertDirectionApproved(campaign);
  }
  if (action === "submit") {
    assertContentEditor(actor);
    if (!["draft", "rejected"].includes(post.status))
      throw new AppError(409, "この投稿は承認依頼できません。");
    validatePublish(
      post,
      state.accounts.find((a) => a.id === post.accountId),
    );
    if(postNeedsRevision(state,post.id)&&!message.trim())throw new AppError(400,"修正した内容を入力してから再提出してください");
    post.status = "pending_approval";
  } else if (action === "reject") {
    assertRole(actor, ["owner", "approver"]);
    if (post.status !== "pending_approval" || !message.trim())
      throw new AppError(
        400,
        "承認待ちの投稿に差し戻し理由を入力してください。",
      );
    post.status = "rejected";
    post.approvedVersion = null;
  } else if (action === "approve") {
    assertRole(actor, ["owner", "approver"]);
    if (post.status !== "pending_approval")
      throw new AppError(409, "承認待ちの投稿を選択してください。");
    validatePublish(
      post,
      state.accounts.find((a) => a.id === post.accountId),
    );
    if(!post.scheduledAt)post.scheduledAt=plannedPublishAt(state,post);
    future(post);
    post.approvedVersion = post.version;
    post.status = "scheduled";
  } else if (action === "schedule") {
    assertContentEditor(actor);
    if (requiresPostApproval(state,post))
      throw new AppError(403, "このワークスペースは承認が必要です。");
    if (!["draft", "rejected"].includes(post.status))
      throw new AppError(409, "下書きの投稿を選択してください。");
    validatePublish(
      post,
      state.accounts.find((a) => a.id === post.accountId),
    );
    if(!post.scheduledAt)post.scheduledAt=plannedPublishAt(state,post);
    future(post);
    post.status = "scheduled";
  } else if (action === "cancel") {
    assertContentEditor(actor);
    if (post.status !== "scheduled")
      throw new AppError(409, "予約済みの投稿だけ取り消せます。");
    post.status = "draft";
    post.approvedVersion = null;
  } else if (action === "retry") {
    assertContentEditor(actor);
    if (post.zernioPostId)
      throw new AppError(
        409,
        "公開に失敗した内容を編集して、再承認・再予約してください。",
      );
    if (
      post.status !== "failed" ||
      post.attempts >= 3 ||
      post.publishRequestedAt
    )
      throw new AppError(
        409,
        "再試行できません。公開結果の確認または投稿の修正が必要です。",
      );
    if (
      (requiresPostApproval(state,post)) &&
      post.approvedVersion !== post.version
    )
      throw new AppError(403, "再承認が必要です。");
    post.status = "scheduled";
    post.scheduledAt = new Date(Date.now() + 30_000).toISOString();
    post.lastError = null;
  } else throw new AppError(400, "未対応の操作です。");
  post.updatedAt = new Date().toISOString();
  event(state, post, actor, action, message);
  return post;
}
export function validatePublish(
  post: Post,
  account?: import("./model").Account,
) {
  if(post.reelCover?.removedAt)throw new AppError(410,"サムネイルの保存期限が終了しています");
  if(post.media.some(m=>m.removedAt))throw new AppError(410,"保存期限が終了した素材は投稿できません");
  if (post.placement === "story") {
    if (!account || accountPlatform(account) !== "instagram" || !zernioAccount(account)) throw new AppError(400,"ストーリーズの接続先を確認してください。");
    if (post.format === "carousel" || post.media.length !== 1) throw new AppError(400,"ストーリーズは画像または動画を1つ選択してください。");
    const m = post.media[0];
    if (post.format === "video" && (!Number.isFinite(m.duration) || m.duration! < 3 || m.duration! > 60)) throw new AppError(400,"ストーリーズの動画は3〜60秒で選択してください。");
  }
  if (account && accountPlatform(account) === "tiktok") validateTikTok(post);
  if (post.format === "video") {
    const m = post.media[0];
    if (!m || !Number.isFinite(m.duration) || m.duration! < 3 || m.duration! > 600 ||
        (m.size !== undefined && (!Number.isSafeInteger(m.size) || m.size <= 0 || m.size > 100 * 1024 * 1024)))
      throw new AppError(400,"動画は3秒〜10分・100MB以内のMP4を選択してください。");
  }
  if (
    post.format === "video" &&
    (post.media.length !== 1 || post.media[0]?.mime !== "video/mp4")
  )
    throw new AppError(400, "MP4動画を1本選択してください。");
  if (
    post.format !== "video" &&
    post.media.some((m) => !m.mime.startsWith("image/"))
  )
    throw new AppError(400, "画像と動画は混在できません。");
  if (post.media.length < (post.format === "carousel" ? 2 : 1))
    throw new AppError(
      400,
      post.format === "carousel"
        ? "カルーセルには画像を2枚以上追加してください。"
        : "画像を追加してください。",
    );
}
function future(post: Post) {
  if (!post.scheduledAt || Date.parse(post.scheduledAt) <= Date.now())
    throw new AppError(400, "承認・予約には未来の公開日時を指定してください。");
}

function parseTikTokOptions(
  value: import("./model").TikTokOptions,
): import("./model").TikTokOptions {
  if (
    !value ||
    typeof value !== "object" ||
    typeof value.privacy !== "string" ||
    value.privacy.length > 80 ||
    typeof value.commercial !== "string" ||
    !["", "none", "brand_organic", "brand_content"].includes(value.commercial)
  )
    throw new AppError(400, "TikTokの公開設定を確認してください。");
  for (const key of [
    "allowComment",
    "allowDuet",
    "allowStitch",
    "aiGenerated",
    "previewConfirmed",
    "consentGiven",
  ] as const)
    if (typeof value[key] !== "boolean")
      throw new AppError(400, "TikTokの公開設定を確認してください。");
  return {
    privacy: value.privacy,
    commercial: value.commercial,
    allowComment: value.allowComment,
    allowDuet: value.allowDuet,
    allowStitch: value.allowStitch,
    aiGenerated: value.aiGenerated,
    previewConfirmed: value.previewConfirmed,
    consentGiven: value.consentGiven,
  };
}
