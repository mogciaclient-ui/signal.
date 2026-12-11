import type { Account, State, StrategyPlan } from "./model";
export type SocialPlatform = "instagram" | "facebook" | "tiktok";
export const platformNames: Record<SocialPlatform, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
};
export function accountPlatform(account?: Account): SocialPlatform {
  return account?.platform || "instagram";
}
export function platformName(account?: Account) {
  return platformNames[accountPlatform(account)];
}
export function directInstagram(account?: Account) {
  return (
    !!account &&
    accountPlatform(account) === "instagram" &&
    account.provider !== "zernio"
  );
}
export function plansForAccount(
  state: Pick<State, "workspace" | "accounts">,
  accountId?: string,
  includeDeleted = false,
): StrategyPlan[] {
  const legacyOwner =
    state.accounts.find((a) => directInstagram(a))?.id || state.accounts[0]?.id;
  return (state.workspace.strategies || []).filter((p) => !p.profileLedger && !p.reportLedger && (includeDeleted || !p.deletedAt)).filter((p) =>
    p.accountId
      ? p.accountId === accountId
      : !accountId || accountId === legacyOwner,
  );
}
export function findAccountPlan(
  state: Pick<State, "workspace" | "accounts">,
  month: string,
  accountId?: string,
) {
  return plansForAccount(state, accountId).find((p) => p.month === month);
}
export function storedAccount(
  accounts: Account[],
  preferred: string | null,
  fallback = "",
) {
  return (
    accounts.find((a) => a.id === preferred && !a.replacedBy)?.id ||
    accounts.find((a) => a.id === fallback && !a.replacedBy)?.id ||
    accounts.find(a=>!a.replacedBy)?.id ||
    ""
  );
}

export function zernioAccount(account?: Account) {
  return (
    !!account &&
    account.provider === "zernio" &&
    !!account.zernio &&
    ["instagram", "facebook", "tiktok"].includes(accountPlatform(account))
  );
}
export function publishingAvailable(account?: Account) {
  return directInstagram(account) || zernioAccount(account);
}
