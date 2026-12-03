import { config } from "../config.js";

export const unifiedPermissions = [
  "instagram_basic", "instagram_content_publish", "instagram_manage_insights",
] as const;

export function unifiedAuthorizationUrl(state: string) {
  if (!config.unifiedConfigId) throw new Error("Unified Login is not configured");
  const url = new URL("https://www.facebook.com/dialog/oauth");
  url.search = new URLSearchParams({
    client_id: config.appId, config_id: config.unifiedConfigId,
    redirect_uri: config.redirectUri, response_type: "code", prompt: "login", state,
  }).toString();
  return url.toString();
}

async function unifiedGraph<T>(path: string, token: string): Promise<T> {
  const response = await fetch(`https://graph.facebook.com/v27.0/${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await response.json() as T & { error?: { message?: string } };
  if (!response.ok || data.error) throw new Error("Could not verify Unified Login access. Please reconnect.");
  return data;
}

export async function exchangeUnifiedCode(code: string) {
  const url = new URL("https://graph.facebook.com/v27.0/oauth/access_token");
  url.search = new URLSearchParams({
    client_id: config.appId, client_secret: config.appSecret, code,
    redirect_uri: config.redirectUri,
  }).toString();
  const response = await fetch(url);
  const token = await response.json() as { access_token?: string; expires_in?: number; error?: unknown };
  if (!response.ok || token.error || !token.access_token) throw new Error("Unified Login code exchange failed");
  // Business integration system user tokens must not use fb_exchange_token.
  const debug = await unifiedGraph<{ data: {
    app_id?: string; is_valid?: boolean; scopes?: string[]; expires_at?: number;
  } }>(`debug_token?input_token=${encodeURIComponent(token.access_token)}`, `${config.appId}|${config.appSecret}`);
  if (!debug.data.is_valid || debug.data.app_id !== config.appId ||
      unifiedPermissions.some(permission => !debug.data.scopes?.includes(permission))) {
    throw new Error("Unified Login did not grant all required Instagram permissions");
  }
  const business = await unifiedGraph<{ client_business_id?: string }>("me?fields=client_business_id", token.access_token);
  if (!business.client_business_id) throw new Error("No business portfolio was shared");
  return {
    accessToken: token.access_token, clientBusinessId: business.client_business_id,
    tokenExpiresAt: debug.data.expires_at ? debug.data.expires_at * 1000 :
      token.expires_in ? Date.now() + token.expires_in * 1000 : null,
  };
}

export async function unifiedAccounts(token: string) {
  const accounts: Array<{ id: string; username: string }> = [];
  let after: string | undefined;
  const seen = new Set<string>();
  do {
    const query = new URLSearchParams({ fields: "id,username", limit: "100" });
    if (after) query.set("after", after);
    const page = await unifiedGraph<{ data: Array<{ id: string; username: string }>; paging?: { next?: string; cursors?: { after?: string } } }>(`me/assigned_instagram_accounts?${query}`, token);
    accounts.push(...page.data);
    after = page.paging?.next ? page.paging.cursors?.after : undefined;
    if (after && seen.has(after)) throw new Error("Invalid account pagination");
    if (after) seen.add(after);
  } while (after);
  return accounts;
}
