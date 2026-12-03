import {
  Actor,
  AppError,
  State,
  Post,
  assertRole,
  event,
  getPost,
} from "./model";
export function saveDraft(
  state: State,
  actor: Actor,
  input: Partial<Post> & { id?: string },
  expectedVersion?: number,
) {
  assertRole(actor, ["owner", "editor"]);
  const old = input.id ? getPost(state, input.id) : null;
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
  if ((caption.match(/#[^\s#]+/gu) || []).length > 30)
    throw new AppError(400, "ハッシュタグは30個以内にしてください。");
  const media = input.media || [];
  const format = input.format === "carousel" ? "carousel" : "image";
  if (media.length > (format === "image" ? 1 : 10))
    throw new AppError(400, "選択した投稿タイプの画像枚数を超えています。");
  // Only media already owned by this workspace may be used. Uploaded media is
  // validated by the API; edits may retain previous/external media.
  for (const m of media)
    if (
      !m.path.startsWith(`workspaces/${actor.workspaceId}/`) &&
      !old?.media.some((existing) => existing.path === m.path)
    )
      throw new AppError(400, "このワークスペースの画像を選択してください。");
  const post: Post = {
    id: old?.id || crypto.randomUUID(),
    accountId: accountId!,
    title: String(input.title || "").slice(0, 100),
    caption,
    format,
    media,
    status: "draft",
    scheduledAt: input.scheduledAt || null,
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
  const post = getPost(state, id);
  if (post.version !== version)
    throw new AppError(
      409,
      "投稿内容が更新されています。再読み込みしてください。",
    );
  if (action === "submit") {
    assertRole(actor, ["owner", "editor"]);
    if (!["draft", "rejected"].includes(post.status))
      throw new AppError(409, "この投稿は承認依頼できません。");
    validatePublish(post);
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
    validatePublish(post);
    future(post);
    post.approvedVersion = post.version;
    post.status = "scheduled";
  } else if (action === "schedule") {
    assertRole(actor, ["owner", "editor"]);
    if (state.workspace.approvalRequired)
      throw new AppError(403, "このワークスペースは承認が必要です。");
    if (!["draft", "rejected"].includes(post.status))
      throw new AppError(409, "下書きの投稿を選択してください。");
    validatePublish(post);
    future(post);
    post.status = "scheduled";
  } else if (action === "cancel") {
    assertRole(actor, ["owner", "editor"]);
    if (post.status !== "scheduled")
      throw new AppError(409, "予約済みの投稿だけ取り消せます。");
    post.status = "draft";
    post.approvedVersion = null;
  } else if (action === "retry") {
    assertRole(actor, ["owner", "editor"]);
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
      state.workspace.approvalRequired &&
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
export function validatePublish(post: Post) {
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
