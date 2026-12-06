import { AppError, assertRole, demo, event, getPost, type Actor } from "./model";
import { canDeleteFacebookPost } from "./post-actions";
import { withState } from "./store";
import { zernioRequest } from "./zernio";
import type { RemotePost, ZernioRequest } from "./zernio-publish";

export async function deletePublishedPost(
  actor: Actor, id: string, version: number, confirmed: boolean,
  services = { store: withState, request: zernioRequest as ZernioRequest, demo },
) {
  return services.store(actor, true, async (state) => {
    assertRole(actor, ["owner", "editor"]);
    if (confirmed !== true) throw new AppError(400, "投稿の削除を確認してください。");
    const post = getPost(state, id);
    if (post.deletedAt) return { deleted: true };
    if (post.version !== version) throw new AppError(409, "投稿が更新されました。再読み込みしてください。");
    const account = state.accounts.find((a) => a.id === post.accountId);
    if (!canDeleteFacebookPost(account, post, actor.role) || !account || !post.externalId)
      throw new AppError(400, "この投稿はSignalから削除できません。SNSで開いて確認してください。");
    if (account.status !== "connected") throw new AppError(409, "Facebookの接続を確認してください。");
    if (services.demo()) throw new AppError(400, "サンプル環境から実際の投稿は削除できません。");
    const route = `posts/${encodeURIComponent(post.zernioPostId!)}`;
    const remote = await services.request<{ post: RemotePost }>(actor, account, route);
    const target = remote.post?.platforms?.find((p) => p.platform === "facebook" &&
      (typeof p.accountId === "string" ? p.accountId : p.accountId?._id) === account.zernio!.accountId);
    if (!target || target.platformPostId !== post.externalId || !["published", "cancelled"].includes(target.status))
      throw new AppError(409, "削除対象を照合できませんでした。Facebookで投稿を確認してください。");
    // A cancelled platform copy reconciles a previous successful deletion whose response was lost.
    if (target.status === "published") {
      const result = await services.request<{ success: boolean }>(actor, account, `${route}/unpublish`, {
        platform: "facebook", accountId: account.zernio!.accountId,
      });
      if (result.success !== true) throw new AppError(502, "削除結果を確認できません。Facebookで投稿を確認し、再読み込みしてください。");
    }
    post.deletedAt = new Date().toISOString();
    post.updatedAt = post.deletedAt;
    post.version++;
    event(state, post, actor, "deleted_from_facebook", "Facebookの公開投稿を削除しました");
    return { deleted: true };
  });
}
