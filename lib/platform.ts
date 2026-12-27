import { validatePublish } from "./workflow";
import { KeyManagementServiceClient } from "@google-cloud/kms";
import { googleAuthOptions } from "./google-auth";
import { Storage } from "@google-cloud/storage";
import { Account, AppError, Post } from "./model";
export const requiredScopes = [
  "pages_show_list",
  "pages_read_engagement",
  "instagram_basic",
  "instagram_manage_insights",
  "instagram_content_publish",
];
export function env(name: string) {
  const value = process.env[name];
  if (!value) throw new AppError(503, `${name} が未設定です。`);
  return value;
}
const version = () => process.env.META_API_VERSION || "v24.0";
export async function graph<T>(
  path: string,
  token: string,
  params?: Record<string, string>,
): Promise<T> {
  const response = await fetch(
    `https://graph.facebook.com/${version()}/${path}`,
    {
      method: params ? "POST" : "GET",
      headers: { Authorization: `Bearer ${token}` },
      body: params ? new URLSearchParams(params) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    },
  );
  const data = await response.json();
  if (!response.ok || data.error)
    throw new AppError(
      data.error?.code === 190 ? 401 : 502,
      `Instagram APIエラー（${data.error?.code || response.status}）。接続と画像を確認してください。`,
    );
  return data;
}
export async function protect(token: string) {
  const [result] = await new KeyManagementServiceClient(
    googleAuthOptions(),
  ).encrypt({
    name: env("TOKEN_KMS_KEY"),
    plaintext: Buffer.from(token),
  });
  return Buffer.from(result.ciphertext!).toString("base64");
}
export async function reveal(cipher: string) {
  const [result] = await new KeyManagementServiceClient(
    googleAuthOptions(),
  ).decrypt({
    name: env("TOKEN_KMS_KEY"),
    ciphertext: Buffer.from(cipher, "base64"),
  });
  return Buffer.from(result.plaintext!).toString();
}
export function storage() {
  return new Storage(googleAuthOptions()).bucket(env("MEDIA_BUCKET"));
}
const signedMediaCache=new Map<string,{until:number;value:Promise<string>}>();
export async function signedMedia(path:string){
 const cached=signedMediaCache.get(path);if(cached&&cached.until>Date.now())return cached.value;
 const value=storage().file(path).getSignedUrl({action:'read',version:'v4',expires:Date.now()+2*3600_000}).then(([url])=>url);
 if(signedMediaCache.size>2000)for(const [key,item]of signedMediaCache){if(item.until<=Date.now()||signedMediaCache.size>2000)signedMediaCache.delete(key);}
 signedMediaCache.set(path,{until:Date.now()+45*60_000,value});
 try{return await value}catch(error){if(signedMediaCache.get(path)?.value===value)signedMediaCache.delete(path);throw error}
}
export interface PlatformAdapter {
  platform: "instagram";
  capabilities(account: Account): string[];
  createContainer(account: Account, post: Post): Promise<string>;
  containerStatus(
    account: Account,
    id: string,
  ): Promise<{ status_code: string; id: string }>;
  publish(account: Account, containerId: string): Promise<{ id: string }>;
}
export const instagram: PlatformAdapter = {
  platform: "instagram",
  capabilities(a) {
    return a.status === "connected" &&
      requiredScopes.every((s) => a.scopes.includes(s))
      ? ["profile", "image", "carousel", "video", "insights"]
      : [];
  },
  async createContainer(a, p) {
    validatePublish(p,a);
    const token = await reveal(a.tokenEncrypted!);
    if (p.format === "video") return (await graph<{id:string}>(`${a.externalId}/media`, token, {
      media_type: "REELS", video_url: await signedMedia(p.media[0].path), caption: p.caption, share_to_feed: "true", ...(p.reelCover?{cover_url:await signedMedia(p.reelCover.path)}:{}),
    })).id;
    const ids: string[] = [];
    for (const m of p.media) {
      const item = await graph<{ id: string }>(`${a.externalId}/media`, token, {
        image_url: await signedMedia(m.path),
        ...(p.format === "carousel"
          ? { is_carousel_item: "true" }
          : { caption: p.caption }),
      });
      ids.push(item.id);
    }
    if (p.format === "image") return ids[0];
    return (
      await graph<{ id: string }>(`${a.externalId}/media`, token, {
        media_type: "CAROUSEL",
        children: ids.join(","),
        caption: p.caption,
      })
    ).id;
  },
  async containerStatus(a, id) {
    return graph(
      `${id}?fields=id,status_code`,
      await reveal(a.tokenEncrypted!),
    );
  },
  async publish(a, id) {
    return graph(
      `${a.externalId}/media_publish`,
      await reveal(a.tokenEncrypted!),
      { creation_id: id },
    );
  },
};
