import { accountPlatform, type SocialPlatform } from "./accounts";
import type { Account } from "./model";
const platforms: SocialPlatform[] = ["instagram", "facebook", "tiktok"];
export function socialRoute(path: string): { platform?: SocialPlatform; page: string } {
  const [first, ...rest] = path.replace(/^\//, "").split("/");
  if (platforms.includes(first as SocialPlatform)) {
    const page = rest.join("/");
    return { platform: first as SocialPlatform, page: page === "studio/approvals" ? "/studio/posts" : page === "insight/ads" ? "/ads" : page === "strategy/profile" ? "/settings/profile" : page === "studio/campaigns" ? "/strategy/briefs" : page === "studio/comments" ? "/inbox" : page ? `/${page}` : "/dashboard" };
  }
  return { page: path === "/studio/approvals" ? "/studio/posts" : path === "/insight/ads" ? "/ads" : path === "/strategy/profile" ? "/settings/profile" : path === "/studio/campaigns" ? "/strategy/briefs" : path === "/studio/comments" ? "/inbox" : path };
}
export function socialUrl(platform: SocialPlatform, href: string, accountId?: string): string {
  if (!href.startsWith("/") || href.startsWith("//")) return href;
  const u = new URL(href, "https://signal.invalid");
  const route = socialRoute(u.pathname);
  const page = ((route.page === "/inbox" && platform !== "instagram") || (route.page === "/ads" && platform === "tiktok")) ? "/dashboard" : route.page;
  if (!["dashboard", "strategy", "studio", "inbox", "ads", "insight", "review", "settings"].includes(page.split("/")[1])) return href;
  if (accountId) u.searchParams.set("account", accountId);
  else u.searchParams.delete("account");
  return `/${platform}${page}${u.search}${u.hash}`;
}
export function routeAccount(accounts: Account[], platform: SocialPlatform | undefined, requested: string | null, preferred: string): string {
  const active = accounts.filter(a=>!a.replacedBy);
  const choices = platform ? active.filter(a => accountPlatform(a) === platform) : active;
  return choices.find(a => a.id === requested)?.id || choices.find(a => a.id === preferred)?.id || choices[0]?.id || "";
}
