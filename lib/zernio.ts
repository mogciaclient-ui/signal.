import {
  AppError,
  assertRole,
  demo,
  type Actor,
  type State,
  type Account,
} from "./model";
import { accountPlatform, type SocialPlatform } from "./accounts";
export { zernioSettings } from "./zernio-settings";
import { zernioSettings } from "./zernio-settings";
import { profileForWorkspace, zernioPlatformRequest } from "./zernio-profiles";
export function zernioConfigured(actor: Actor) {
  return !!zernioSettings().key && /^[-a-f0-9]{36}$/i.test(actor.workspaceId);
}
export type ZernioAccount = {
  _id: string;
  platform: SocialPlatform;
  username: string;
  platformUserId?: string;
  isActive?: boolean;
  profileId: string | { _id: string };
};
export async function listZernioAccounts(
  actor: Actor,
): Promise<ZernioAccount[]> {
  const profileId = await profileForWorkspace(actor);
  if (!profileId) return [];
  const data = await zernioPlatformRequest<{ accounts: ZernioAccount[] }>(
    `accounts?profileId=${encodeURIComponent(profileId)}`,
  );
  if (!Array.isArray(data.accounts))
    throw new AppError(502, "SNSの接続一覧を読み取れませんでした。");
  return data.accounts
    .filter(
      (a: ZernioAccount) =>
        ["instagram", "facebook", "tiktok"].includes(a.platform) &&
        (typeof a.profileId === "string" ? a.profileId : a.profileId?._id) ===
          profileId,
    )
    .map((a: ZernioAccount) => ({
      _id: a._id,
      platform: a.platform,
      username: a.username,
      platformUserId: a.platformUserId,
      isActive: a.isActive,
      profileId,
    }));
}
export function importZernioAccounts(
  state: State,
  actor: Actor,
  accounts: ZernioAccount[],
  options: { instagramLogin?: boolean } = {},
) {
  assertRole(actor, ["owner", "operator", "editor", "approver"]);
  for (const remote of accounts) {
    if (
      !/^[a-f\d]{24}$/i.test(remote._id) ||
      typeof remote.username !== "string" ||
      remote.username.length > 200 ||
      !["instagram", "facebook", "tiktok"].includes(remote.platform)
    )
      throw new AppError(502, "Zernioのアカウント形式を確認できませんでした。");
    const profileId =
      typeof remote.profileId === "string"
        ? remote.profileId
        : remote.profileId._id;
    const candidates = options.instagramLogin && remote.platform === "instagram"
      ? state.accounts.filter(a => a.provider === "zernio") : state.accounts;
    const existing =
      candidates.find((a) => a.zernio?.accountId === remote._id) ||
      candidates.find(
        (a) =>
          accountPlatform(a) === remote.platform &&
          (a.username.toLowerCase() === remote.username.toLowerCase() ||
            (!!remote.platformUserId &&
              a.externalId === remote.platformUserId)),
      );
    if (existing) {
      existing.platform = remote.platform;
      existing.zernio = { accountId: remote._id, profileId,
        ...(existing.zernio?.accountId === remote._id && existing.zernio.loginMethod ? { loginMethod: existing.zernio.loginMethod } : {}),
        ...(remote.platform === "instagram" && options.instagramLogin ? { loginMethod: "instagram_login" as const } : {}),
      };
      if (existing.provider === "zernio") {
        existing.username = remote.username;
        if (!existing.replacedBy) existing.status =
          remote.isActive === false ? "disconnected" : "connected";
      }
      continue;
    }
    const account: Account = {
      id: crypto.randomUUID(),
      platform: remote.platform,
      provider: "zernio",
      username: remote.username,
      externalId: `zernio:${remote._id}`,
      pageId: "",
      pageName: "",
      status: remote.isActive === false ? "disconnected" : "connected",
      scopes: [],
      tokenExpiresAt: null,
      lastSyncedAt: null,
      zernio: { accountId: remote._id, profileId, ...(remote.platform === "instagram" && options.instagramLogin ? { loginMethod: "instagram_login" as const } : {}) },
    };
    state.accounts.push(account);
  }
  return { imported: accounts.length };
}

export async function authorizeZernioAccount(actor: Actor, account: Account) {
  const profileId = await profileForWorkspace(actor);
  if (!profileId || !account.zernio || account.zernio.profileId !== profileId)
    throw new AppError(403, "このワークスペースのSNS接続を確認してください。");
}
export async function zernioRequest<T>(
  actor: Actor,
  account: Account,
  route: string,
  body?: unknown,
  idempotencyKey?: string,
): Promise<T> {
  await authorizeZernioAccount(actor, account);
  if (
    demo() &&
    body &&
    route === "posts" &&
    !(body as { isDraft?: boolean }).isDraft &&
    !(body as { dryRun?: boolean }).dryRun
  )
    throw new AppError(400, "サンプル環境からSNSには公開しません。");
  const response = await fetch(`https://zernio.com/api/v1/${route}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${zernioSettings().key}`,
      "Content-Type": "application/json",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(55000),
    cache: "no-store",
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    const conflict =
      response.status === 409 && detail.code === "idempotency_conflict";
    throw new AppError(
      conflict ? 503 : response.status >= 500 ? 502 : response.status,
      response.status === 402
        ? "Zernioの分析機能・利用枠を確認してください。"
        : conflict
          ? "Zernioが処理中です。結果の照合を続けています。"
          : response.status === 429
            ? "Zernioの利用上限です。しばらくしてから再試行してください。"
            : "Zernioの処理を完了できませんでした。接続・投稿設定を確認してください。",
    );
  }
  return (await response.json()) as T;
}
export async function tiktokCreator(
  actor: Actor,
  account: Account,
  video: boolean,
) {
  return zernioRequest<import("./model").TikTokCreator>(
    actor,
    account,
    `accounts/${account.zernio!.accountId}/tiktok/creator-info?mediaType=${video ? "video" : "photo"}`,
  );
}
