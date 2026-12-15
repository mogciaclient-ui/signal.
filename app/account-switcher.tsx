"use client";
import Image from "next/image";

import { useEffect, useId, useRef } from "react";
import type { Account } from "../lib/model";
import { accountPlatform, platformNames, type SocialPlatform } from "../lib/accounts";

function AccountLabel({ account, fallback }: { account?: Account; fallback?: SocialPlatform }) {
  const platform = account ? accountPlatform(account) : fallback || "instagram";
  return <>
    <span className={`avatar social-logo social-logo-${platform}`} aria-hidden="true"><Image src={`/social/${platform}.png`} alt="" width={32} height={32} priority sizes="32px"/></span>
    <span className="account-switch-copy">
      <small>{platformNames[platform]}{platform === "instagram" && account ? account.provider === "zernio" ? " · IG" : " · FB" : ""}</small>
      <b title={account?.username}>{account ? `${platform === "facebook" ? "" : "@"}${account.username}` : "未接続"}</b>
    </span>
  </>;
}

export default function AccountSwitcher({ accounts, value, busy, onChange, platform }: {
  accounts: Account[]; value: string; busy: boolean; onChange: (id: string) => void; platform?: SocialPlatform;
}) {
  const root = useRef<HTMLDetailsElement>(null);
  const id = useId();
  accounts = accounts.filter(a=>!a.replacedBy && (a.status === "connected" || a.id === value));
  const selected = accounts.find(a => a.id === value);
  useEffect(() => {
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target) && root.current) root.current.open = false;
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && root.current?.open && event.target instanceof Node && root.current.contains(event.target)) {
        root.current.open = false;
        root.current.querySelector("summary")?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  if (accounts.length <= 1) return <div className="account-switch account-switch-static"><AccountLabel account={selected || accounts[0]} fallback={platform}/></div>;
  return <details className="account-switch" ref={root}>
    <summary aria-label={`SNSアカウント: ${platformNames[selected ? accountPlatform(selected) : platform || "instagram"]} ${selected?.username || "未接続"}`} aria-controls={id}>
      <AccountLabel account={selected} fallback={platform} />
      <svg className="account-switch-chevron" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="m7 10 5 5 5-5" stroke="currentColor" strokeWidth="1.5" /></svg>
    </summary>
    <div className="account-switch-menu" id={id} aria-label="接続したSNS">
      {accounts.length ? accounts.map(account => <button type="button" aria-label={`${platformNames[accountPlatform(account)]} ${account.username} に切り替え`} key={account.id} disabled={busy} aria-pressed={account.id === value} onClick={() => {
        onChange(account.id);
        if (root.current) { root.current.open = false; root.current.querySelector("summary")?.focus(); }
      }}>
        <AccountLabel account={account} />
        {account.id === value && <span className="account-switch-check" aria-hidden="true">✓</span>}
      </button>) : <p>接続したアカウントはありません。</p>}
    </div>
  </details>;
}
