import type { Account, Post, Role } from "./model";
import { accountPlatform, zernioAccount } from "./accounts";

export function canDeleteFacebookPost(account: Account | undefined, post: Post, role: Role) {
  return ["admin", "owner", "editor"].includes(role) && accountPlatform(account) === "facebook" &&
    zernioAccount(account) && !!post.zernioPostId && post.status === "published" && !post.deletedAt;
}

export function publishedPostUrl(account: Account | undefined, post: Post) {
  if (post.status !== "published" || post.deletedAt || !post.permalink) return null;
  try {
    const url = new URL(post.permalink);
    const domain = { instagram: "instagram.com", facebook: "facebook.com", tiktok: "tiktok.com" }[accountPlatform(account)];
    return url.protocol === "https:" && !url.username && !url.password &&
      (url.hostname === domain || url.hostname.endsWith(`.${domain}`)) ? url.href : null;
  } catch { return null; }
}
