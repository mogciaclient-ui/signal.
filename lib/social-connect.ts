import {assertAccountCapacity} from "./account-capacity";
import { replaceConnection } from "./replace-connection";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { AppError, assertRole, demo, type Actor } from "./model";
import type { SocialPlatform } from "./accounts";
import { database, withState } from "./store";
import { importZernioAccounts, listZernioAccounts } from "./zernio";
import { profileForWorkspace, zernioPlatformRequest } from "./zernio-profiles";
export type InstagramLoginMethod = "instagram_login" | "facebook_login";
function loginMethod(value: unknown): InstagramLoginMethod {
  if (value !== "instagram_login" && value !== "facebook_login") throw new AppError(400, "Instagramの接続方法を選択してください。");
  return value;
}
const digest = (platform: string, nonce: string, method?: InstagramLoginMethod, target?:string, replacing=false) => createHash("sha256").update(`signal-connect:${platform}:${nonce}${method ? `:${method}` : ""}${target?`:${target}:${replacing?"replace":"reconnect"}`:""}`).digest("hex");
export const connectServices = {
  store: withState, profile: profileForWorkspace, request: zernioPlatformRequest,
  accounts: listZernioAccounts, sample: demo,
  put: async (hash: string, actor: Actor) => {
    await database().query("INSERT INTO oauth_states(digest,auth_subject,workspace_id,expires_at) VALUES($1,$2,$3,$4)",
      [hash, actor.subject, actor.workspaceId, new Date(Date.now() + 600000)]);
  },
  take: async (hash: string, subject: string): Promise<string | null> => {
    const r = await database().query("DELETE FROM oauth_states WHERE digest=$1 AND auth_subject=$2 AND expires_at>now() RETURNING workspace_id", [hash,subject]);
    return r.rows[0]?.workspace_id || null;
  },
};
export type ConnectServices = typeof connectServices;
export function connectPlatform(value: unknown): SocialPlatform {
  if (!["instagram", "facebook", "tiktok"].includes(String(value))) throw new AppError(400, "接続するSNSを選択してください。");
  return value as SocialPlatform;
}
export async function startSocialConnect(actor: Actor, input: unknown, origin: string, svc = connectServices, accountId?: unknown, methodInput: unknown = "instagram_login", replacing=false) {
  const platform = connectPlatform(input);
  const method = platform === "instagram" ? loginMethod(methodInput) : undefined;
  const selected = await svc.store(actor, false, (s) => {
    assertRole(actor, ["owner", "operator", "editor", "approver"]);
    const account = s.accounts.find(a => (a.platform || "instagram") === "instagram" && a.provider !== "zernio" && a.status === "connected" && (!accountId || a.id === accountId));
    if (method === "facebook_login" && !account)
      throw new AppError(400, "先にInstagramの投稿・分析用アカウントを接続してください。");
    if (accountId && !s.accounts.some(a=>a.id===accountId && !a.replacedBy && (a.platform || "instagram")===platform)) throw new AppError(404,"このワークスペースの接続を選択してください。");
    if(!accountId && method!=="facebook_login")assertAccountCapacity(s,platform);
    return accountId ? s.accounts.find(a=>a.id===accountId) : account;
  });
  if (svc.sample()) throw new AppError(400, "サンプル環境ではSNSに接続できません。");
  const profileId = await svc.profile(actor, true);
  if (!profileId) throw new AppError(503, "SNSの接続先を準備できませんでした。");
  const nonce = randomBytes(32).toString("base64url");
  const callback = new URL("/api/connections/callback", origin);
  callback.search = new URLSearchParams({ signal_nonce: nonce, signal_platform: platform, ...(method ? { signal_method: method } : {}), ...(typeof accountId==="string"?{signal_target:accountId,signal_replace:replacing?"1":"0"}:{}) }).toString();
  const query = new URLSearchParams({ profileId, redirect_url: callback.href,
    scopes: platform === "instagram" ? (method === "instagram_login" ? "posting,analytics,comments" : "analytics,comments,ads") : platform === "facebook" ? "posting,analytics,ads" : "posting,analytics",
    welcome: "true", brandName: "Signal.",
  });
  if (platform === "instagram") {
    query.set("loginMethod", method!);
    if (method === "facebook_login") query.set("expectedUsername", selected!.username);
  }
  if (accountId && !replacing && selected?.provider === "zernio") {
    if(selected.zernio?.profileId!==profileId) throw new AppError(403,"接続先のワークスペースが一致しません。");
    query.set("reconnectAccountId", selected.zernio.accountId);
    if(platform==="instagram") query.set("expectedUsername",selected.username);
  }
  const result = await svc.request<{ authUrl: string }>(`connect/${platform}?${query}`);
  let target: URL;
  try { target = new URL(result.authUrl); } catch { throw new AppError(502, "SNSの認証URLを取得できませんでした。"); }
  const allowed = platform === "tiktok" ? ["tiktok.com", "zernio.com"] : ["facebook.com", "instagram.com", "zernio.com"];
  if (target.protocol !== "https:" || target.username || target.password || !allowed.some(d => target.hostname === d || target.hostname.endsWith(`.${d}`)))
    throw new AppError(502, "SNSの認証URLを確認できませんでした。");
  await svc.put(digest(platform, nonce, method,typeof accountId==="string"?accountId:undefined,replacing), actor);
  return { authUrl: target.href, nonce };
}
export async function finishSocialConnect(subject: string, url: URL, cookieNonce: string | undefined, svc = connectServices) {
  const platform = connectPlatform(url.searchParams.get("signal_platform"));
  const methodParam = url.searchParams.get("signal_method");
  const method = platform === "instagram" ? loginMethod(methodParam || "facebook_login") : undefined;
  const nonce = url.searchParams.get("signal_nonce") || "";
  if (!/^[\w-]{43}$/.test(nonce) || !cookieNonce || nonce.length !== cookieNonce.length ||
    !timingSafeEqual(Buffer.from(nonce), Buffer.from(cookieNonce)))
    throw new AppError(400, "接続元を確認できません。Settingsから接続をやり直してください。");
  const target=url.searchParams.get("signal_target")||undefined,replacing=url.searchParams.get("signal_replace")==="1";
  if(target&&!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(target))throw new AppError(400,"接続元を確認できません");
  const workspaceId = await svc.take(digest(platform,nonce, methodParam ? method : undefined,target,replacing), subject);
  if (!workspaceId) throw new AppError(400, "接続の有効期限が切れました。Settingsから接続し直してください。");
  const actor: Actor = { subject, workspaceId, role: "viewer" };
  await svc.store(actor, false, () => assertRole(actor, ["owner", "operator", "editor", "approver"]));
  if (url.searchParams.has("error")) return { workspaceId, platform, status: "cancelled" as const };
  if (url.searchParams.get("connected") !== platform)
    throw new AppError(400, "SNSの接続が完了していません。接続をやり直してください。");
  const profileId = await svc.profile(actor);
  if (!profileId || url.searchParams.get("profileId") !== profileId)
    throw new AppError(403, "接続先のワークスペースが一致しません。");
  // Query Zernio rather than trusting the callback's account ID or username.
  const id = url.searchParams.get("accountId");
  const accounts = (await svc.accounts(actor)).filter(a => a._id === id && a.platform === platform && a.isActive !== false &&
    (typeof a.profileId === "string" ? a.profileId : a.profileId?._id) === profileId);
  if (accounts.length !== 1) throw new AppError(409, "接続したSNSを確認できません。Settingsから接続状況を更新してください。");
  await svc.store(actor, true, s => {
    if (method === "facebook_login" && !s.accounts.some(a => (a.platform || "instagram") === "instagram" && a.provider !== "zernio" && a.status === "connected" && a.username.toLowerCase() === accounts[0].username.toLowerCase()))
      throw new AppError(409, "投稿・分析用に接続したInstagramと一致しません。同じアカウントを選択してください。");
    if(method==='instagram_login'&&!target&&s.accounts.some(a=>!a.replacedBy&&(a.platform||'instagram')==='instagram'&&a.provider!=='zernio'&&a.username.toLowerCase()===accounts[0].username.toLowerCase()))throw new AppError(409,'このInstagramは接続済みです。再接続または接続先の変更を選択してください');
    const imported=importZernioAccounts(s,actor,accounts, { instagramLogin: method === "instagram_login" });
    const connected=s.accounts.find(a=>a.zernio?.accountId===accounts[0]._id && (method!=="instagram_login" || a.provider==="zernio"));
    if(method!=="facebook_login" && connected && target){if(replacing)replaceConnection(s,actor,connected.id,target);else if(connected.id!==target)throw new AppError(409,"再接続するアカウントが一致しません");}
    for (const account of s.accounts) if(accounts.some(remote=>remote._id===account.zernio?.accountId)) account.connectionCheck=undefined;
    return imported;
  });
  return { workspaceId, platform, status: url.searchParams.has("missing_permissions") ? "limited" as const : "connected" as const };
}
