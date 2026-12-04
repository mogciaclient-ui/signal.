import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import {
  AppError,
  assertRole,
  demo,
  type Actor,
  type State,
  type Account,
} from "./model";
import { accountPlatform, type SocialPlatform } from "./accounts";
export function zernioSettings() {
  let local: Record<string, string | undefined> = {};
  if (process.env.NODE_ENV !== "production") {
    try {
      local = parseEnv(readFileSync(".env.local", "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  const get = (key: string) => local[key] ?? process.env[key];
  return {
    key: get("ZERNIO_API_KEY")?.trim(),
    workspaceId: get("ZERNIO_WORKSPACE_ID"),
    profileId: get("ZERNIO_PROFILE_ID"),
  };
}
export function zernioConfigured(actor: Actor) {
  const c = zernioSettings();
  return !!(
    c.key &&
    c.profileId &&
    (demo() || c.workspaceId === actor.workspaceId)
  );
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
  const c = zernioSettings();
  if (!zernioConfigured(actor))
    throw new AppError(503, "このワークスペースのZernio接続設定が必要です。");
  const response = await fetch(
    `https://zernio.com/api/v1/accounts?profileId=${encodeURIComponent(c.profileId!)}`,
    {
      headers: { Authorization: `Bearer ${c.key}` },
      signal: AbortSignal.timeout(25000),
      cache: "no-store",
    },
  );
  if (!response.ok)
    throw new AppError(
      response.status === 429 ? 429 : 502,
      "Zernioの接続を確認できません。設定・利用権限を確認してください。",
    );
  const data = await response.json();
  if (!Array.isArray(data.accounts))
    throw new AppError(502, "Zernioの接続一覧を読み取れませんでした。");
  return data.accounts
    .filter(
      (a: ZernioAccount) =>
        ["instagram", "facebook", "tiktok"].includes(a.platform) &&
        (typeof a.profileId === "string" ? a.profileId : a.profileId?._id) ===
          c.profileId,
    )
    .map((a: ZernioAccount) => ({
      _id: a._id,
      platform: a.platform,
      username: a.username,
      platformUserId: a.platformUserId,
      isActive: a.isActive,
      profileId: c.profileId!,
    }));
}
export function importZernioAccounts(
  state: State,
  actor: Actor,
  accounts: ZernioAccount[],
) {
  assertRole(actor, ["owner"]);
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
    const existing =
      state.accounts.find((a) => a.zernio?.accountId === remote._id) ||
      state.accounts.find(
        (a) =>
          accountPlatform(a) === remote.platform &&
          (a.username.toLowerCase() === remote.username.toLowerCase() ||
            (!!remote.platformUserId &&
              a.externalId === remote.platformUserId)),
      );
    if (existing) {
      existing.platform = remote.platform;
      existing.zernio = { accountId: remote._id, profileId };
      if (existing.provider === "zernio") {
        existing.username = remote.username;
        existing.status =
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
      zernio: { accountId: remote._id, profileId },
    };
    state.accounts.push(account);
  }
  return { imported: accounts.length };
}

export function authorizeZernioAccount(actor: Actor, account: Account) {
  const c = zernioSettings();
  if (
    !zernioConfigured(actor) ||
    !account.zernio ||
    account.zernio.profileId !== c.profileId
  )
    throw new AppError(403, "このワークスペースのSNS接続を確認してください。");
}
export async function zernioRequest<T>(
  actor: Actor,
  account: Account,
  route: string,
  body?: unknown,
  idempotencyKey?: string,
): Promise<T> {
  authorizeZernioAccount(actor, account);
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
