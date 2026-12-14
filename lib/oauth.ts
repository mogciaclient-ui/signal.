import {assertAccountCapacity} from "./account-capacity";
import { replaceConnection } from "./replace-connection";
import { createHash, randomBytes } from "node:crypto";
import { Actor, AppError, assertRole } from "./model";
import { database, withState } from "./store";
import { env, graph, protect, requiredScopes, reveal } from "./platform";
export async function startOAuth(a: Actor, accountId?: string, replaceId?:string) {
  const expectedId=await withState(a, false, s => {
    assertRole(a, ["owner", "operator", "editor", "approver"]);
    if(replaceId){if(!s.accounts.some(x=>x.id===replaceId&&!x.replacedBy&&(!x.platform||x.platform==="instagram")))throw new AppError(404,"変更前の接続を確認してください");return undefined;}
    if(!accountId){assertAccountCapacity(s,"instagram");return undefined;}
    const account=s.accounts.find(account=>account.id===accountId && account.provider!=="zernio" && (!account.platform || account.platform==="instagram") && !account.replacedBy);
    if(!account || !/^\d+$/.test(account.externalId)) throw new AppError(404,"再接続するInstagramを確認してください。");
    return account.externalId;
  });
  const state = `${replaceId?"replace_"+replaceId+".":expectedId ? expectedId+"." : ""}${randomBytes(32).toString("base64url")}`;
  await database().query(
    "INSERT INTO oauth_states(digest,auth_subject,workspace_id,expires_at) VALUES($1,$2,$3,$4)",
    [
      createHash("sha256").update(state).digest("hex"),
      a.subject,
      a.workspaceId,
      new Date(Date.now() + 600000),
    ],
  );
  const url = new URL(
    `https://www.facebook.com/${process.env.META_API_VERSION || "v24.0"}/dialog/oauth`,
  );
  url.search = new URLSearchParams({
    client_id: env("META_APP_ID"),
    redirect_uri: `${env("APP_URL")}/api/oauth/callback`,
    response_type: "code",
    scope: requiredScopes.join(","),
    state,
    auth_type: "rerequest",
  }).toString();
  return url.toString();
}
async function exchange(params: Record<string, string>) {
  const url = new URL(
    `https://graph.facebook.com/${process.env.META_API_VERSION || "v24.0"}/oauth/access_token`,
  );
  url.search = new URLSearchParams({
    client_id: env("META_APP_ID"),
    client_secret: env("META_APP_SECRET"),
    ...params,
  }).toString();
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  const v = await r.json();
  if (!r.ok || v.error || !v.access_token)
    throw new AppError(
      502,
      "Facebookとの接続に失敗しました。もう一度お試しください。",
    );
  return v as { access_token: string; expires_in?: number };
}
export async function finishOAuth(a: Actor, url: URL) {
  const state = url.searchParams.get("state") || "";
  const found = await database().query(
    "DELETE FROM oauth_states WHERE digest=$1 AND auth_subject=$2 AND workspace_id=$3 AND expires_at>now() RETURNING digest",
    [
      createHash("sha256").update(state).digest("hex"),
      a.subject,
      a.workspaceId,
    ],
  );
  if (!found.rowCount) throw new AppError(400, "接続の有効期限が切れました。");
  if (url.searchParams.has("error")) return;
  const code = url.searchParams.get("code");
  if (!code) throw new AppError(400, "接続コードがありません。");
  const short = await exchange({
    code,
    redirect_uri: `${env("APP_URL")}/api/oauth/callback`,
  });
  const long = await exchange({
    grant_type: "fb_exchange_token",
    fb_exchange_token: short.access_token,
  });
  const permission = await graph<{
    data: Array<{ permission: string; status: string }>;
  }>("me/permissions", long.access_token);
  if (
    requiredScopes.some(
      (s) =>
        !permission.data.some(
          (p) => p.permission === s && p.status === "granted",
        ),
    )
  )
    throw new AppError(400, "必要な権限が許可されていません。");
  await database().query(
    "INSERT INTO oauth_pending(workspace_id,auth_subject,token_encrypted,expires_at) VALUES($1,$2,$3,$4) ON CONFLICT(workspace_id) DO UPDATE SET auth_subject=$2,token_encrypted=$3,expires_at=$4",
    [
      a.workspaceId,
      a.subject,
      await protect(state.startsWith("replace_")?JSON.stringify({token:long.access_token,replaceAccountId:state.split(".")[0].slice(8)}):state.includes(".") ? JSON.stringify({token:long.access_token,expectedInstagramId:state.split(".")[0]}) : long.access_token),
      new Date(Date.now() + 600000),
    ],
  );
}
async function pendingConnection(a: Actor): Promise<{token:string;expectedInstagramId?:string;replaceAccountId?:string}> {
  await withState(a, false, () => assertRole(a, ["owner", "operator", "editor", "approver"]));
  const r = await database().query("SELECT token_encrypted FROM oauth_pending WHERE workspace_id=$1 AND auth_subject=$2 AND expires_at>now()",[a.workspaceId,a.subject]);
  if(!r.rows[0])throw new AppError(400,"Facebookに接続し直してください。");
  const plain=await reveal(r.rows[0].token_encrypted);
  if(!plain.startsWith("{"))return{token:plain};
  const value=JSON.parse(plain);
  if(typeof value.token!=="string" || !(typeof value.expectedInstagramId==="string"&&/^\d+$/.test(value.expectedInstagramId)||typeof value.replaceAccountId==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value.replaceAccountId)))throw new AppError(400,"接続の確認情報が不正です。");
  return value;
}
export async function pendingToken(a: Actor) { return (await pendingConnection(a)).token; }
type Page = {
  id: string;
  name: string;
  access_token: string;
  instagram_business_account?: { id: string };
};
export async function pages(a: Actor) {
  const pending=await pendingConnection(a);
  const result = (
    await graph<{ data: Page[] }>(
      "me/accounts?fields=id,name,access_token,instagram_business_account&limit=100",
      pending.token,
    )
  ).data;
  if(!pending.expectedInstagramId)return result;
  const matching=result.filter(page=>page.instagram_business_account?.id===pending.expectedInstagramId);
  if(!matching.length)throw new AppError(409,"元のInstagramを確認できません。同じFacebookアカウントで再接続するか、接続先の変更をご利用ください。");
  return matching;
}
export async function connectPage(a: Actor, pageId: string) {
  const pending=await pendingConnection(a);
  const page = (await pages(a)).find((p) => p.id === pageId);
  if (!page?.instagram_business_account)
    throw new AppError(
      400,
      "Instagramプロアカウントに接続したページを選択してください。",
    );
  const profile = await graph<{ id: string; username: string }>(
    `${page.instagram_business_account.id}?fields=id,username`,
    page.access_token,
  );
  const tokenEncrypted = await protect(page.access_token);
  await withState(a, true, (s) => {
    assertRole(a, ["owner", "operator", "editor", "approver"]);
    const old = s.accounts.find((x) => x.externalId === profile.id);
    const account = {
      id: old?.id || crypto.randomUUID(),
      username: profile.username,
      externalId: profile.id,
      pageId: page.id,
      pageName: page.name,
      status: "connected",
      scopes: requiredScopes,
      tokenEncrypted,
      tokenExpiresAt: null,
      lastSyncedAt: old?.lastSyncedAt || null,
    };
    if (old) s.accounts[s.accounts.indexOf(old)] = account;
    else s.accounts.push(account);
    if(pending.replaceAccountId)replaceConnection(s,a,account.id,pending.replaceAccountId);
  });
  await database().query(
    "DELETE FROM oauth_pending WHERE workspace_id=$1 AND auth_subject=$2",
    [a.workspaceId, a.subject],
  );
}
