import { AppError, assertRole, demo, type Actor } from "./model";
import { zernioSettings } from "./zernio-settings";
export type ZernioPlatformAPI = <T>(route: string, body?: unknown, key?: string) => Promise<T>;
export const zernioPlatformRequest: ZernioPlatformAPI = async <T>(route: string, body?: unknown, key?: string) => {
  const config = zernioSettings();
  if (!config.key) throw new AppError(503, "SNSの接続設定が準備されていません。運営にお問い合わせください。");
  const response = await fetch(`https://zernio.com/api/v1/${route}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store", signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) throw new AppError(response.status === 409 ? 409 : response.status === 429 ? 429 : 502,
    response.status === 429 ? "SNS連携が混み合っています。しばらくしてからお試しください。" : "SNS連携を開始できませんでした。契約の接続上限・API設定を確認してください。");
  return await response.json() as T;
};
type Profile = { _id: string; externalId?: string };
const validId = (id: unknown): id is string => typeof id === "string" && /^[a-f\d]{24}$/i.test(id);
export async function profileForWorkspace(
  actor: Actor, create = false, request: ZernioPlatformAPI = zernioPlatformRequest,
): Promise<string | null> {
  if (!/^[-a-f0-9]{36}$/i.test(actor.workspaceId)) throw new AppError(400, "ワークスペースの接続設定が不正です。");
  const config = zernioSettings();
  // Keep the already connected legacy workspace on its original profile.
  if (config.profileId && (config.workspaceId === actor.workspaceId || demo())) return config.profileId;
  const externalId = `signal:${actor.workspaceId}`;
  const find = async () => {
    const data = await request<{ profiles: Profile[] }>(`profiles?${new URLSearchParams({ externalId })}`);
    if (!Array.isArray(data.profiles)) throw new AppError(502, "接続先を確認できませんでした。");
    const profiles = data.profiles.filter(p => p.externalId === externalId && validId(p._id));
    if (profiles.length > 1) throw new AppError(409, "接続先が重複しています。運営にお問い合わせください。");
    if (data.profiles.length && !profiles.length) throw new AppError(502, "接続先の所属を確認できませんでした。");
    return profiles[0]?._id || null;
  };
  const existing = await find();
  if (existing || !create) return existing;
  assertRole(actor, ["owner", "operator", "editor", "approver"]);
  if (demo()) throw new AppError(400, "サンプル環境ではSNSに接続できません。");
  try {
    const result = await request<{ profile: Profile }>("profiles", {
      name: `Signal ${actor.workspaceId}`, externalId, timezone: "Asia/Tokyo",
    }, `signal-profile:${actor.workspaceId}`);
    if (!validId(result.profile?._id) || result.profile.externalId !== externalId)
      throw new AppError(502, "作成した接続先を確認できませんでした。");
    return result.profile._id;
  } catch (error) {
    // A concurrent create or lost response is recovered by the exact tenant key.
    const recovered = await find();
    if (recovered) return recovered;
    throw error;
  }
}
