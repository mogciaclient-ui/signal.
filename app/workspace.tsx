"use client";
import { SignalLoader } from "../components/SignalLoader";
import { SidebarIcon } from "../components/SidebarIcon";
import { storyMetricLabels } from "../lib/instagram-stories";
import { canDeleteFacebookPost } from "../lib/post-actions";
import CampaignPlanner from "./campaign-planner";
import AIVideoScript from "./ai-video-script";
import { contentFor, formatLabel, metricNames } from "../lib/social-content";
import InstagramComments from "./instagram-comments";
import InstagramAds from "./instagram-ads";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link, { SocialNavigationContext } from "./social-link";
import { socialRoute, socialUrl, routeAccount } from "../lib/social-routing";
import type {
  Media,
  Post,
  State,
  Role,
  StrategySlot,
  StudioDraft,
  TikTokOptions,
} from "../lib/model";
import Login from "./login-form";
import OperatorConsole, { OperatorAssignments } from "./operator-console";
import type { Access, Notice } from "../lib/operators";
import TikTokSettings, {
  blankTikTok,
  tiktokPrivacyLabels,
  tiktokCommercialLabels,
} from "./tiktok-settings";
import { uploadVideo } from "./video-upload";
import AccountSettings from "./account-settings";
import AccountSwitcher from "./account-switcher";
import {
  accountPlatform,
  directInstagram,
  publishingAvailable,
  plansForAccount,
  storedAccount,
  platformNames,
} from "../lib/accounts";
import AIStudio from "./ai-studio";
import AIWriting from "./ai-writing";
import AIReview from "./ai-review";
import StrategyPlanner from "./strategy-planner";
import { dailyTotal, latestPostMetric, saveRate } from "../lib/analytics";

type View = State & {
  role: Role;
  demo: boolean;
  zernioReady?: boolean;
  access?: Access;
  announcement?: Notice | null;
};
const labels: Record<string, string> = {
  draft: "下書き",
  pending_approval: "承認待ち",
  rejected: "差し戻し",
  scheduled: "予約済み",
  publishing: "投稿処理中",
  published: "公開済み",
  failed: "失敗",
};
const nav = [
  ["/dashboard", "⌂", "Today", "今日やること"],
  ["/strategy", "◎", "Strategy", "戦略を立てる"],
  ["/studio/posts", "▤", "Studio", "投稿をつくる"],
  ["/inbox", "✉", "Inbox", "コメント・返信"],
  ["/insight", "⌁", "Insight", "数字を読む"],
  ["/review", "↺", "Review", "振り返り・改善"],
];
const fmt = (v: number | null, digits = 0) =>
  v === null
    ? "—"
    : v.toLocaleString("ja-JP", { maximumFractionDigits: digits });
const date = (v: string | null) =>
  v
    ? new Intl.DateTimeFormat("ja-JP", {
        month: "numeric",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Tokyo",
      }).format(new Date(v))
    : "未設定";
const day = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
function Badge({ status }: { status: string }) {
  return <span className={`badge ${status}`}>{labels[status] || status}</span>;
}
async function api(path: string, body?: unknown) {
  const r = await fetch(
    `/api/${path}`,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const data = await r.json();
  if (!r.ok) throw Object.assign(new Error(data.error), { status: r.status });
  return data;
}
export default function Workspace() {
  const rawPathname = usePathname();
  const route = socialRoute(rawPathname);
  const pathname = route.page;
  const router = useRouter();
  const query = useSearchParams();
  const [data, setData] = useState<View | null>(null);
  const [preferredAccountId, setAccountId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [login, setLogin] = useState(false);
  const [menu, setMenu] = useState(false);
  const [range, setRange] = useState(30);
  const [reportNow] = useState(() => Date.now());
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [calendar, setCalendar] = useState(false);
  const [postKind, setPostKind] = useState("all");
  const [postSort, setPostSort] = useState("published-desc");
  const [selected, setSelected] = useState("");
  const [message, setMessage] = useState("");
  const [pages, setPages] = useState<
    Array<{ id: string; name: string; hasInstagram: boolean }>
  >([]);
  const load = useCallback(async () => {
    try {
      const access = (await api("access")) as Access & {
        selectedWorkspaceId: string | null;
        needsWorkspaceSelection: boolean;
      };
      if (access.needsWorkspaceSelection && access.selectedWorkspaceId)
        await api("workspaces/select", {
          workspaceId: access.selectedWorkspaceId,
        });
      const result: View = access.selectedWorkspaceId
        ? { ...(await api("state")), access }
        : {
            workspace: {
              id: "",
              name: "運営コンソール",
              approvalRequired: true,
            },
            accounts: [],
            posts: [],
            events: [],
            metrics: [],
            runs: [],
            role: access.admin ? "admin" : "operator",
            demo: false,
            access,
          };
      setData(result);
      setLogin(false);
      setAccountId((old) => {
        let preferred: string | null = null;
        try {
          preferred = localStorage.getItem(
            `signal.account.${result.workspace.id}`,
          );
        } catch {
          /* Storage may be unavailable; use an accessible account. */
        }
        return storedAccount(result.accounts, preferred, old);
      });
    } catch (e) {
      if ((e as { status?: number }).status === 401) setLogin(true);
      else setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (query.get("selectPage") === "1")
      void api("oauth/pages")
        .then((r) => setPages(r.pages))
        .catch((e) => setError(e.message));
  }, [query]);
  const connectionStatus = query.get("connection");
  const connectionNotice = ({
    connected: "SNSアカウントを接続しました",
    limited: "SNSを接続しました。一部の権限が未許可です。使えない機能がある場合は再接続してください",
    cancelled: "SNSの接続をキャンセルしました",
    failed: "SNSの接続を完了できませんでした。Settingsから接続をやり直してください",
  } as Record<string,string>)[connectionStatus || ""];
  const accountId = data
    ? routeAccount(
        data.accounts,
        route.platform,
        query.get("account"),
        preferredAccountId,
      )
    : "";
  const account = data?.accounts.find((a) => a.id === accountId);
  const platform = route.platform || accountPlatform(account);
  const scopedAccount =
    data &&
    data.accounts.filter((a) => !a.replacedBy && accountPlatform(a) === platform).length > 1
      ? accountId
      : undefined;
  const socialName = platformNames[platform];
  function pageUrl(href: string) {
    return socialUrl(platform, href, scopedAccount);
  }
  useEffect(() => {
    if (!data || route.platform || pathname === "/operator") return;
    router.replace(
      socialUrl(
        platform,
        `${pathname}${query.size ? `?${query}` : ""}`,
        scopedAccount,
      ),
    );
  }, [
    data,
    preferredAccountId,
    route.platform,
    platform,
    pathname,
    query,
    scopedAccount,
    router,
  ]);
  useEffect(() => {
    if (
      data?.access?.operator &&
      !data.workspace.id &&
      pathname !== "/operator" && pathname !== "/settings"
    )
      router.replace("/operator");
  }, [data, pathname, router]);
  const content = contentFor(platform);
  const metricKeys = content.metrics;
  const metricLabels: Record<string, string> = {
    ...metricNames,
    views: platform === "tiktok" ? "再生数" : "閲覧数",
  };
  const native = directInstagram(account);
  const instagramContext = platform === "instagram";
  const supported = publishingAvailable(account);
  const accountPlans =
    data && (accountId || platform === "instagram")
      ? plansForAccount(data, accountId || undefined)
      : [];
  async function importConnections() {
    setBusy(true);
    setError("");
    try {
      const result = await api("integrations/zernio", { platform });
      await load();
      setNotice(`${result.imported}件のSNS接続を反映しました。`);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function switchAccount(next: string) {
    if (next === accountId) return;
    if (
      dirty &&
      !window.confirm(
        "未保存の変更があります。変更を破棄してSNSアカウントを切り替えますか？",
      )
    )
      return;
    setDirty(false);
    const target = data?.accounts.find((a) => a.id === next);
    if (!target || !data) return;
    try {
      localStorage.setItem(`signal.account.${data.workspace.id}`, next);
    } catch {
      /* Keep the in-memory selection when storage is unavailable. */
    }
    setAccountId(next);
    setSelected("");
    setFilter("all");
    setSearch("");
    setMessage("");
    setError("");
    setNotice("");
    setPages([]);
    const clean = new URLSearchParams(query.toString());
    for (const key of ["edit", "post", "planMonth", "planSlot", "selectPage"])
      clean.delete(key);
    clean.delete("account");
    const targetPlatform = accountPlatform(target);
    const targetAccount =
      data.accounts.filter((a) => !a.replacedBy && accountPlatform(a) === targetPlatform)
        .length > 1
        ? target.id
        : undefined;
    router.push(
      socialUrl(
        targetPlatform,
        `${pathname}${clean.size ? `?${clean}` : ""}`,
        targetAccount,
      ),
    );
  }
  const posts = data?.posts.filter((p) => p.accountId === accountId && !p.deletedAt) || [];
  const metrics = data?.metrics.filter((m) => m.accountId === accountId) || [];
  const edit =
    data?.role === "admin" ||
    data?.role === "owner" ||
    data?.role === "editor" ||
    data?.role === "operator";
  const approve = data?.role === "admin" || data?.role === "owner" || data?.role === "approver";
  const managePolicy = data?.role === "admin" || data?.role === "operator";
  const canConnect = managePolicy || data?.role === "owner";
  async function connectSocial(platform: "instagram" | "facebook" | "tiktok", instagramMethod: "instagram_login" | "facebook_login" = "instagram_login", targetAccountId?: string) {
    if (dirty && !window.confirm("保存していない変更があります。SNSの接続画面へ移動しますか？")) return;
    setBusy(true); setError("");
    try {
      const result = await api("connections/start", { platform, ...(platform === "instagram" ? { instagramMethod } : {}), ...(targetAccountId ? { accountId: targetAccountId } : {}) });
      window.location.assign(result.authUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "SNSの接続を開始できませんでした");
      setBusy(false);
    }
  }
  async function verifyConnection(id: string) {
    setBusy(true); setError("");
    try { const result=await api("connections/check",{accountId:id}); setNotice(result.check.message); await load(); }
    catch(e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function deleteFacebookPost(post: Post) {
    if (!window.confirm(`「${post.title || "タイトル未設定"}」をFacebookから削除しますか？\n投稿とコメント・リアクションが削除されます。この操作は取り消せません。`)) return;
    setBusy(true); setError("");
    try {
      await api(`posts/${post.id}/delete`, { version: post.version, confirmed: true });
      setNotice("Facebookの投稿を削除しました");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "削除できませんでした。Facebookで投稿を確認してください。"); }
    finally { setBusy(false); }
  }
  async function act(id: string, action: string, version: number, text = "") {
    setBusy(true);
    setError("");
    try {
      const result = await api(`posts/${id}`, {
        action,
        version,
        message: text,
      });
      setNotice(
        result.warning ||
          (
            {
              approve: "承認して予約しました。",
              submit: "承認を依頼しました。",
              reject: "差し戻しました。",
              cancel: "予約を取り消しました。",
              retry: "再試行を予約しました。",
            } as Record<string, string>
          )[action] ||
          "更新しました。",
      );
      setMessage("");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function sync(targetAccountId = accountId) {
    setBusy(true);
    setError("");
    try {
      const r = await api("sync", { accountId: targetAccountId });
      setNotice(
        r.message || `投稿${r.imported}件・指標${r.metrics}件を同期しました。`,
      );
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (login) return <Login onSuccess={load} />;
  const active = pathname.startsWith("/studio")
    ? "/studio/posts"
    : pathname.startsWith("/insight")
      ? "/insight"
      : pathname;
  const currentTab =
    pathname === "/studio/campaigns"
      ? "campaigns"
      : pathname.includes("approvals")
        ? "approvals"
        : pathname === "/studio/new"
          ? "new"
          : "posts";
  const currentEdit = posts.find((p) => p.id === query.get("edit"));
  const plannedSlot = accountPlans
    .find((p) => p.month === query.get("planMonth"))
    ?.slots.find((s) => s.id === query.get("planSlot"));
  const chosen =
    posts.find((p) => p.id === selected) ||
    posts.find((p) => ["pending_approval", "rejected"].includes(p.status));
  const tabs = (
    <div className="tabs">
      <Link className={currentTab === "new" ? "on" : ""} href="/studio/new">
        新規作成
      </Link>
      <Link
        className={currentTab === "campaigns" ? "on" : ""}
        href="/studio/campaigns"
      >
        企画からつくる
      </Link>
      <Link className={currentTab === "posts" ? "on" : ""} href="/studio/posts">
        投稿一覧
      </Link>
      <Link
        className={currentTab === "approvals" ? "on" : ""}
        href="/studio/approvals"
      >
        承認待ち{" "}
        <span className="tab-count">
          {posts.filter((p) => p.status === "pending_approval").length}
        </span>
      </Link>
    </div>
  );
  return (
    <SocialNavigationContext.Provider
      value={{ platform, accountId: scopedAccount }}
    >
      <div className="app">
        <aside className={`sidebar ${menu ? "expanded" : ""}`}>
          <Link href="/dashboard" className="brand">
            <img src="/signal-mark.svg" alt="" />
            <span>
              Signal<span className="brand-dot">.</span>
            </span>
          </Link>
          <button
            className="mobile-toggle"
            aria-label="メニューを開閉"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            ☰
          </button>
          <div className="sidebar-body">
            {data?.access &&
              (data.access.operator || data.access.workspaces.length > 1) && (
                <label className="workspace-switch">
                  ワークスペース
                  <select
                    value={data.workspace.id}
                    disabled={busy || !data.access.workspaces.length}
                    onChange={async (e) => {
                      if (
                        dirty &&
                        !window.confirm(
                          "未保存の変更を破棄して担当先を切り替えますか？",
                        )
                      )
                        return;
                      setBusy(true);
                      setError("");
                      try {
                        await api("workspaces/select", {
                          workspaceId: e.target.value,
                        });
                        setData(null);
                        setDirty(false);
                        setAccountId("");
                        setSelected("");
                        router.push(pathname === "/settings" ? "/instagram/settings" : "/instagram/dashboard");
                        await load();
                      } catch (error) {
                        setError((error as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {!data.workspace.id && (
                      <option value="">担当先を追加してください</option>
                    )}
                    {data.access.workspaces.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            <AccountSwitcher
              platform={platform}
              accounts={data?.accounts || []}
              value={accountId}
              busy={busy}
              onChange={switchAccount}
            />
            <nav aria-label="メインナビゲーション">
              {nav.map(([href, icon, en, ja]) => (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setMenu(false)}
                  className={`nav-link ${active === href ? "active" : ""}`}
                >
                  <span className="nav-icon"><SidebarIcon path={href} fallback={icon} /></span>
                  <span>
                    <b>{en}</b>
                    <small>{ja}</small>
                  </span>
                </Link>
              ))}
            </nav>
            {data?.access?.operator && (
              <Link
                href="/operator"
                className={`nav-link ${pathname === "/operator" ? "active" : ""}`}
              >
                <span className="nav-icon">▣</span>
                <span>
                  <b>運営管理</b>
                  <small>お知らせ・担当先</small>
                </span>
              </Link>
            )}
            <div className="sidebar-bottom">
              <Link
                href="/settings"
                className={`nav-link ${active === "/settings" ? "active" : ""}`}
              >
                <span className="nav-icon">⚙</span>
                <span>
                  <b>Settings</b>
                  <small>設定・アカウント接続</small>
                </span>
              </Link>
              <div className="connection">
                <i
                  className={account?.status === "connected" ? "green" : "grey"}
                />
                {socialName}{" "}
                {account?.status === "connected" ? "接続中" : "未接続"}
              </div>
              <span className="version">
                {data?.demo
                  ? "サンプル環境 · SNSには公開されません"
                  : "SIGNAL. WORKSPACE"}
              </span>
            </div>
          </div>
        </aside>
        <main className="main">
          <aside className="notice-banner" aria-label="運営からのお知らせ">
            <b>運営からのお知らせ</b>
            <p>
              {data?.announcement?.message || "現在、お知らせはありません。"}
            </p>
          </aside>
          <header className="page-header">
            <div>
              <div className="overline">{pathname === "/settings" ? `${data?.workspace.name || "WORKSPACE"} · ${socialName.toUpperCase()} SETTINGS` : `${socialName.toUpperCase()} · ${data?.demo ? "SAMPLE WORKSPACE" : "YOUR SOCIAL WORKSPACE"}`}</div>
              <h1>
                <b className="page-title-name">
                  {pathname === "/operator"
                    ? "運営管理"
                    : pathname.startsWith("/studio")
                      ? "Studio"
                      : pathname === "/inbox"
                        ? "Inbox"
                        : pathname.startsWith("/insight")
                          ? "Insight"
                          : pathname === "/settings"
                            ? "Settings"
                            : pathname === "/strategy"
                              ? "Strategy"
                              : pathname === "/review"
                                ? "Review"
                                : "Today"}
                  <span className="page-title-dot" aria-hidden="true">
                    .
                  </span>
                </b>
                <span>
                  {pathname === "/operator"
                    ? "お知らせ・担当先"
                    : pathname.startsWith("/studio")
                      ? currentTab === "approvals"
                        ? "承認待ち"
                        : currentTab === "posts"
                          ? "投稿一覧"
                          : "投稿をつくる"
                      : pathname === "/inbox"
                        ? "コメントを読む・返信する"
                        : pathname.startsWith("/insight")
                          ? pathname === "/insight/ads"
                            ? "広告の成果を読む"
                            : "数字を読む"
                          : pathname === "/settings"
                            ? "設定・アカウント接続"
                            : pathname === "/strategy"
                              ? "戦略を立てる"
                              : pathname === "/review"
                                ? "振り返り・改善"
                                : "今日やること"}
                </span>
              </h1>
            </div>
            {pathname.startsWith("/studio") ? (
              tabs
            ) : pathname === "/dashboard" ? (
              <div className="header-actions">
                <span className="today-date">
                  {new Intl.DateTimeFormat("en-GB", {
                    year: "numeric",
                    month: "2-digit",
                    day: "2-digit",
                    weekday: "short",
                  })
                    .format(new Date())
                    .toUpperCase()}
                </span>
                {edit && (
                  <Link className="button primary" href="/studio/new">
                    ＋ 新規投稿
                  </Link>
                )}
              </div>
            ) : pathname === "/insight" ? (
              <div className="tabs">
                {[7, 30, 90].map((n) => (
                  <button
                    key={n}
                    className={n === range ? "on" : ""}
                    onClick={() => setRange(n)}
                  >
                    {n}日
                  </button>
                ))}
              </div>
            ) : null}
          </header>
          {error && data && (
            <div className="alert error" role="alert">
              <span>{error}</span>
              <button onClick={() => setError("")} aria-label="エラーを閉じる">
                ×
              </button>
            </div>
          )}
          {(notice || connectionNotice) && (
            <div className="alert success" role="status">
              <span>{connectionStatus === "failed" && !notice ? "" : "✓ "}{notice || connectionNotice}</span>
              <button onClick={() => setNotice("")} aria-label="通知を閉じる">
                ×
              </button>
            </div>
          )}
          {!data ? (
            <SignalLoader key={error ? "error" : "loading"} size="page" error={error ? {code:"WORKSPACE_LOAD_FAILED"} : null} onRetry={() => void load()} />
          ) : (
            <>
              {pathname.startsWith("/insight") && instagramContext && (
                <div className="tabs engagement-tabs">
                  <Link
                    className={pathname === "/insight" ? "on" : ""}
                    href="/insight"
                  >
                    投稿の分析
                  </Link>
                  <Link
                    className={pathname === "/insight/ads" ? "on" : ""}
                    href="/insight/ads"
                  >
                    広告の成果
                  </Link>
                </div>
              )}
              {pathname === "/inbox" && (
                <>
                  {instagramContext && account ? (
                    <InstagramComments
                      key={`${data.workspace.id}-${accountId}`}
                      accountId={accountId}
                      canReply={data.role !== "operator" && (edit || !!approve)}
                      demo={!!data.demo}
                    />
                  ) : (
                    <Empty
                      text={`${socialName}のコメント取得・返信は準備中です。現在のInboxはInstagramに対応しています。`}
                    />
                  )}
                </>
              )}
              {pathname === "/insight/ads" &&
                (instagramContext && account ? (
                  <InstagramAds
                    key={`${data.workspace.id}-${accountId}`}
                    accountId={accountId}
                  />
                ) : (
                  <Empty
                    text={`${socialName}の広告レポートは準備中です。現在はInstagram配信分のレポートに対応しています。`}
                  />
                ))}
              {account &&
                !supported &&
                pathname !== "/settings" &&
                pathname !== "/inbox" &&
                pathname !== "/insight/ads" && (
                  <div className="notice-banner platform-notice">
                    <b>{socialName}</b>
                    <p>
                      計画・制作・下書き保存が利用できます。実投稿・分析データの同期は連携準備中です。
                    </p>
                  </div>
                )}
              {pathname === "/dashboard" && (
                <>
                  <div className="notice-banner platform-notice">
                    <b>{socialName}の運用</b>
                    <p>{content.focus}</p>
                  </div>
                  <section className="attention">
                    <div className="section-title">
                      <h2>
                        要対応{" "}
                        <span className="count">
                          {posts.filter((p) =>
                            ["failed", "pending_approval"].includes(p.status),
                          ).length + (account?.status !== "connected" ? 1 : 0)}
                        </span>
                      </h2>
                      <span className="muted">まずは、ここから。</span>
                    </div>
                    {account?.status !== "connected" && (
                      <div className="attention-row">
                        <span className="alert-icon">!</span>
                        <span>{socialName}アカウントの接続が必要です。</span>
                        <Link className="button small" href="/settings">
                          接続する
                        </Link>
                      </div>
                    )}
                    {posts
                      .filter((p) =>
                        ["failed", "pending_approval"].includes(p.status),
                      )
                      .map((p) => (
                        <div className="attention-row" key={p.id}>
                          <span className="alert-icon">
                            {p.status === "failed" ? "!" : "✓"}
                          </span>
                          <div>
                            <b>{p.title || "タイトル未設定"}</b>
                            <small>
                              {p.status === "failed"
                                ? p.lastError
                                : "投稿の内容確認・承認をお願いします。"}
                            </small>
                          </div>
                          <Link
                            className="button small"
                            href={
                              p.status === "failed"
                                ? "/studio/posts"
                                : "/studio/approvals"
                            }
                          >
                            確認する
                          </Link>
                        </div>
                      ))}
                    {!posts.some((p) =>
                      ["failed", "pending_approval"].includes(p.status),
                    ) &&
                      account?.status === "connected" && (
                        <p className="muted">対応が必要な項目はありません。</p>
                      )}
                  </section>
                  <section className="panel cycle">
                    <div className="section-title">
                      <h2>今月のサイクル</h2>
                      <span className="muted">ひとつずつ、前へ。</span>
                    </div>
                    <div className="cycle-grid">
                      {[
                        [
                          "01",
                          "Strategy",
                          accountPlans.some(
                            (p) =>
                              p.month === day(new Date()).slice(0, 7) &&
                              !!p.updatedAt,
                          )
                            ? "計画を保存済み"
                            : "計画から始める",
                          content.focus,
                          "/strategy",
                        ],
                        [
                          "02",
                          "Studio",
                          `${posts.filter((p) => p.status === "published").length} 件公開`,
                          `予約 ${posts.filter((p) => p.status === "scheduled").length} 件・下書き ${posts.filter((p) => p.status === "draft").length} 件`,
                          "/studio/posts",
                        ],
                        [
                          "03",
                          "Insight",
                          account?.lastSyncedAt ? "データ蓄積中" : "未同期",
                          `最終更新 ${date(account?.lastSyncedAt || null)}`,
                          "/insight",
                        ],
                        [
                          "04",
                          "Review",
                          "振り返り",
                          content.reviewGuide,
                          "/review",
                        ],
                      ].map(([n, en, v, sub, href]) => (
                        <Link
                          key={en}
                          href={href}
                          className={
                            en === "Studio"
                              ? "cycle-card current"
                              : "cycle-card"
                          }
                        >
                          <small>
                            {n} · {en}
                          </small>
                          <strong>{v}</strong>
                          <span>{sub}</span>
                        </Link>
                      ))}
                    </div>
                  </section>
                  <Summary
                    metrics={metrics}
                    accountId={accountId}
                    range={30}
                    keys={metricKeys}
                    labels={metricLabels}
                  />
                  <div className="two-column">
                    <section className="panel">
                      <div className="section-title">
                        <h2>これからの投稿予定</h2>
                        <Link href="/studio/posts" className="text-link">
                          すべて見る
                        </Link>
                      </div>
                      <div className="agenda">
                        {posts
                          .filter((p) =>
                            ["scheduled", "pending_approval", "draft"].includes(
                              p.status,
                            ),
                          )
                          .sort((a, b) =>
                            (a.scheduledAt || "z").localeCompare(
                              b.scheduledAt || "z",
                            ),
                          )
                          .slice(0, 5)
                          .map((p) => (
                            <Link
                              key={p.id}
                              href={`/studio/new?edit=${p.id}`}
                              className="agenda-row"
                            >
                              <span className="agenda-date">
                                {date(p.scheduledAt)}
                              </span>
                              <span>
                                <small>{p.placement === "story" ? "ストーリーズ" : formatLabel(platform, p.format)}</small>
                                <b>{p.title || "タイトル未設定"}</b>
                              </span>
                              <Badge status={p.status} />
                            </Link>
                          ))}
                        {!posts.length && (
                          <Empty text="最初の投稿をつくってみましょう。" />
                        )}
                      </div>
                    </section>
                    <section className="panel">
                      <div className="section-title">
                        <h2>運用のチェックポイント</h2>
                        <span className="eyebrow-label">WORKSPACE GUIDE</span>
                      </div>
                      <div className="guide-item">
                        <span>01</span>
                        <div>
                          <h3>投稿前に、ひと呼吸。</h3>
                          <p>
                            {content.publishGuide}
                            {!supported
                              ? `${socialName}の原稿・画像を下書きに保存して準備できます。`
                              : data.workspace.approvalRequired
                                ? "担当者の承認後に、自動で公開されます。"
                                : "公開日時を設定して予約できます。"}
                          </p>
                          <Link className="button small" href="/studio/new">
                            投稿をつくる
                          </Link>
                        </div>
                      </div>
                      <div className="guide-item">
                        <span>02</span>
                        <div>
                          <h3>数字は、毎日の積み重ねから。</h3>
                          <p>
                            {supported
                              ? `${content.insightGuide} 取得できない数値は「—」で表示します。`
                              : `${socialName}のデータ同期は連携準備中です。取得前の数値は「—」で表示します。`}
                          </p>
                          <Link className="button small" href="/insight">
                            分析を見る
                          </Link>
                        </div>
                      </div>
                    </section>
                  </div>
                </>
              )}
              {pathname === "/studio/new" && currentEdit?.campaignId && (
                <p className="note">
                  共通企画：
                  {data.workspace.strategies
                    ?.flatMap((p) => p.campaigns || [])
                    .find((c) => c.id === currentEdit.campaignId)?.title ||
                    "保存済みの企画"}
                  　
                  <Link
                    href={`/studio/campaigns?campaign=${currentEdit.campaignId}`}
                  >
                    企画とSNS別の下書きを見る
                  </Link>
                </p>
              )}
              {pathname.startsWith("/studio") &&
                currentTab === "new" &&
                (edit ? (
                  <Composer
                    key={`${platform}-${accountId}-${currentEdit?.id || plannedSlot?.id || "new"}`}
                    accountId={accountId}
                    accountName={account?.username || ""}
                    socialName={socialName}
                    publishingEnabled={supported}
                    storyEnabled={account?.provider === "zernio"}
                    platform={platform}
                    onDirtyChange={setDirty}
                    initial={currentEdit}
                    plannedSlot={plannedSlot}
                    planMonth={query.get("planMonth") || undefined}
                    approvalRequired={
                      data.workspace.approvalRequired ||
                      data.role === "operator" ||
                      !!currentEdit?.operatorApprovalRequired
                    }
                    busy={busy}
                    onSave={async (input, action) => {
                      setBusy(true);
                      setError("");
                      try {
                        const r = await api("posts", { ...input, action });
                        setNotice(
                          r.warning ||
                            (action === "submit"
                              ? "承認を依頼しました。"
                              : action === "schedule"
                                ? "予約を保存しました。"
                                : "下書きを保存しました。"),
                        );
                        await load();
                        router.push(pageUrl("/studio/posts"));
                      } catch (e) {
                        setError((e as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  />
                ) : (
                  <Empty text="投稿を作成する権限がありません。" />
                ))}
              {pathname === "/studio/campaigns" && (
                <CampaignPlanner
                  key={`${data.workspace.id}-${accountId}`}
                  state={data}
                  accountId={accountId}
                  canEdit={edit}
                  onSaved={load}
                  selectedId={query.get("campaign")}
                />
              )}
              {pathname.startsWith("/studio") && currentTab === "posts" && (
                <section className="panel posts-panel">
                  <div className="list-toolbar">
                    <div className="posts-filter-row">
                    <div className="filter-tabs">
                      {[
                        "all",
                        "scheduled",
                        "pending_approval",
                        "draft",
                        "published",
                        "failed",
                      ].map((s) => (
                        <button
                          key={s}
                          onClick={() => setFilter(s)}
                          className={filter === s ? "selected" : ""}
                        >
                          {s === "all" ? "すべて" : labels[s]}
                          <span>
                            {
                              posts.filter((p) => s === "all" || p.status === s)
                                .length
                            }
                          </span>
                        </button>
                      ))}
                    </div>
                      <input
                        aria-label="投稿を検索"
                        placeholder="投稿を検索"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </div>
                    <div className="list-tools">
                      {platform === "instagram" && <select aria-label="投稿形式で絞り込み" value={postKind} onChange={e=>setPostKind(e.target.value)}>
                        <option value="all">すべての形式</option><option value="feed">フィード</option><option value="reel">リール</option><option value="story">ストーリーズ</option>
                      </select>}
                      <select aria-label="投稿の並べ替え" value={postSort} onChange={e=>setPostSort(e.target.value)}>
                        <option value="published-desc">公開日時：新しい順</option>
                        <option value="published-asc">公開日時：古い順</option>
                        <option value="updated-desc">更新日時：新しい順</option>
                        <option value="updated-asc">更新日時：古い順</option>
                        <option value="title-asc">投稿名順</option>
                      </select>
                      <button
                        className="button small"
                        onClick={() => setCalendar(!calendar)}
                      >
                        {calendar ? "リスト表示" : "カレンダー表示"}
                      </button>
                    </div>
                  </div>
                  {calendar ? (
                    <Calendar
                      posts={posts.filter(
                        (p) =>
                          (filter === "all" || p.status === filter) &&
                          (postKind === "all" || (postKind === "story" ? p.placement === "story" : p.placement !== "story" && (postKind === "reel" ? p.format === "video" : p.format !== "video"))) &&
                          p.title.includes(search),
                      )}
                    />
                  ) : (
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>投稿</th>
                            <th>タイプ</th>
                            <th>ステータス</th>
                            <th>公開日時</th>
                            <th>
                              {accountPlatform(account) === "tiktok"
                                ? "閲覧数"
                                : "リーチ"}
                            </th>
                            <th>{instagramContext ? "保存／返信" : "いいね"}</th>
                            <th>操作</th>
                          </tr>
                        </thead>
                        <tbody>
                          {posts
                            .filter(
                              (p) =>
                                (filter === "all" || p.status === filter) &&
                          (postKind === "all" || (postKind === "story" ? p.placement === "story" : p.placement !== "story" && (postKind === "reel" ? p.format === "video" : p.format !== "video"))) &&
                                (p.title + p.caption).includes(search),
                            )
                            .sort((a, b) => {
                              if (postSort === "title-asc") return a.title.localeCompare(b.title, "ja") || a.id.localeCompare(b.id);
                              const published = postSort.startsWith("published");
                              const left = published ? a.publishedAt || a.scheduledAt : a.updatedAt;
                              const right = published ? b.publishedAt || b.scheduledAt : b.updatedAt;
                              if (!left || !right) return left ? -1 : right ? 1 : a.id.localeCompare(b.id);
                              const order = Date.parse(left) - Date.parse(right);
                              return (postSort.endsWith("asc") ? order : -order) || a.id.localeCompare(b.id);
                            })
                            .map((p) => (
                              <tr
                                key={p.id}
                                className={
                                  p.status === "failed" ? "failed-row" : ""
                                }
                              >
                                <td>
                                  <div className="post-title">
                                    {p.format === "video" ? (
                                      <video
                                        src={p.media[0]?.url}
                                        muted
                                        preload="metadata"
                                        aria-label="動画サムネイル"
                                      />
                                    ) : (
                                      <img
                                        src={p.media[0]?.url || "/sample-0.svg"}
                                        alt=""
                                      />
                                    )}
                                    <div>
                                      <b>{p.title || "タイトル未設定"}</b>
                                      <small>
                                        {p.lastError ||
                                          `最終更新 ${date(p.updatedAt)}`}
                                      </small>
                                      {p.placement === "story" && <small>{p.storyExpired ? "公開終了" : "ストーリーズ"}</small>}
                                    </div>
                                  </div>
                                </td>
                                <td className="post-format-cell">{p.placement === "story" ? "ストーリーズ" : formatLabel(platform, p.format)}</td>
                                <td>
                                  <Badge status={p.status} />
                                </td>
                                <td>{date(p.publishedAt || p.scheduledAt)}</td>
                                <td>
                                  {fmt(
                                    latestPostMetric(
                                      metrics,
                                      p.id,
                                      accountPlatform(account) === "tiktok"
                                        ? "views"
                                        : "reach",
                                    ),
                                  )}
                                </td>
                                <td>
                                  {fmt(
                                    latestPostMetric(
                                      metrics,
                                      p.id,
                                      instagramContext ? p.placement === "story" ? "replies" : "saved" : "likes",
                                    ),
                                  )}
                                </td>
                                <td>
                                  <div className="row-actions">
                                    {p.status === "published" ? (
                                      <Link
                                        className="button small"
                                        href={`/insight?post=${p.id}`}
                                      >
                                        分析を見る
                                      </Link>
                                    ) : p.status === "pending_approval" ? (
                                      <Link
                                        className="button small"
                                        href="/studio/approvals"
                                        onClick={() => setSelected(p.id)}
                                      >
                                        確認
                                      </Link>
                                    ) : edit &&
                                      p.status !== "publishing" &&
                                      (data.role !== "operator" ||
                                        [
                                          "draft",
                                          "rejected",
                                          "pending_approval",
                                        ].includes(p.status)) ? (
                                      <Link
                                        className="button small"
                                        href={`/studio/new?edit=${p.id}`}
                                      >
                                        編集
                                      </Link>
                                    ) : null}
                                    {canDeleteFacebookPost(account, p, data.role) && (
                                      <button className="text-link post-delete" disabled={busy} onClick={() => deleteFacebookPost(p)}>投稿を削除</button>
                                    )}
                                    {p.status === "scheduled" &&
                                      edit &&
                                      data.role !== "operator" && (
                                        <button
                                          className="text-link"
                                          disabled={busy}
                                          onClick={() =>
                                            act(p.id, "cancel", p.version)
                                          }
                                        >
                                          予約取消
                                        </button>
                                      )}
                                    {p.status === "failed" &&
                                      edit &&
                                      data.role !== "operator" && (
                                        <button
                                          className="button small"
                                          disabled={
                                            busy ||
                                            !!p.publishRequestedAt ||
                                            p.attempts >= 3
                                          }
                                          onClick={() =>
                                            act(p.id, "retry", p.version)
                                          }
                                        >
                                          再試行
                                        </button>
                                      )}
                                  </div>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                      {!posts.length && (
                        <Empty text="まだ投稿がありません。新規作成から投稿を追加してください。" />
                      )}
                    </div>
                  )}
                  <footer className="table-footer">
                    {posts.length} 件の投稿
                    <span>指標は取得済みの最新累計です。</span>
                  </footer>
                </section>
              )}
              {pathname.startsWith("/studio") && currentTab === "approvals" && (
                <div className="approval-layout">
                  <section className="panel approval-list">
                    <h2>承認待ち・差し戻し</h2>
                    {posts
                      .filter((p) =>
                        ["pending_approval", "rejected"].includes(p.status),
                      )
                      .map((p) => (
                        <button
                          key={p.id}
                          className={
                            chosen?.id === p.id
                              ? "approval-item chosen"
                              : "approval-item"
                          }
                          onClick={() => {
                            setSelected(p.id);
                            setMessage("");
                          }}
                        >
                          <b>{p.title || "タイトル未設定"}</b>
                          <Badge status={p.status} />
                          <small>
                            {date(p.scheduledAt)} ·{" "}
                            {p.placement === "story" ? "ストーリーズ" : formatLabel(platform, p.format)}
                          </small>
                        </button>
                      ))}
                    {!chosen && <Empty text="承認待ちの投稿はありません。" />}
                  </section>
                  {chosen && (
                    <section className="panel approval-detail">
                      <div className="section-title">
                        <div>
                          <h2>{chosen.title || "タイトル未設定"}</h2>
                          <p className="muted">
                            公開予定 {date(chosen.scheduledAt)} · バージョン{" "}
                            {chosen.version}
                          </p>
                        </div>
                        <Badge status={chosen.status} />
                      </div>
                      <div className="approval-preview">
                        {chosen.format === "video" ? (
                          <video
                            src={chosen.media[0]?.url}
                            controls
                            preload="metadata"
                            aria-label="動画プレビュー"
                          />
                        ) : (
                          <img
                            src={chosen.media[0]?.url}
                            alt="投稿プレビュー"
                          />
                        )}
                        <p className="caption-text">{chosen.caption}</p>
                        {chosen.tiktok && (
                          <p className="note">
                            TikTok公開範囲：
                            {tiktokPrivacyLabels[chosen.tiktok.privacy] ||
                              chosen.tiktok.privacy}{" "}
                            · 商用区分：
                            {tiktokCommercialLabels[chosen.tiktok.commercial] ||
                              chosen.tiktok.commercial}{" "}
                            · AI生成：
                            {chosen.tiktok.aiGenerated ? "あり" : "なし"}
                          </p>
                        )}
                      </div>
                      <h3 className="divider-heading">やりとり</h3>
                      <div className="event-list">
                        {data.events
                          .filter((e) => e.postId === chosen.id)
                          .map((e) => (
                            <div key={e.id}>
                              <b>
                                {e.actor === "demo-owner"
                                  ? "店舗オーナー"
                                  : e.actor === "scheduler"
                                    ? "自動投稿"
                                    : e.actor}
                              </b>
                              <time>{date(e.at)}</time>
                              <p>
                                {e.message ||
                                  (
                                    {
                                      submit: "承認を依頼しました。",
                                      approve: "承認して予約しました。",
                                      reject: "差し戻しました。",
                                      saved: "下書きを保存しました。",
                                    } as Record<string, string>
                                  )[e.kind] ||
                                  e.kind}
                              </p>
                            </div>
                          ))}
                      </div>
                      <label className="field-label" htmlFor="approval-message">
                        コメント{" "}
                        <span>差し戻すときは理由を入力してください</span>
                      </label>
                      <textarea
                        id="approval-message"
                        rows={3}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="確認した内容や修正してほしい点を記入"
                      />
                      {data.role === "operator" &&
                        edit &&
                        ["pending_approval", "rejected"].includes(
                          chosen.status,
                        ) && (
                          <Link
                            className="button"
                            href={`/studio/new?edit=${chosen.id}`}
                          >
                            修正して承認依頼する
                          </Link>
                        )}
                      {approve && chosen.status === "pending_approval" && (
                        <div className="approval-actions">
                          <button
                            className="button"
                            disabled={busy || !message.trim()}
                            onClick={() =>
                              act(chosen.id, "reject", chosen.version, message)
                            }
                          >
                            差し戻す
                          </button>
                          {edit && (
                            <Link
                              className="button"
                              href={`/studio/new?edit=${chosen.id}`}
                            >
                              編集する（再承認が必要）
                            </Link>
                          )}
                          <button
                            className="button primary"
                            disabled={busy}
                            onClick={() =>
                              act(chosen.id, "approve", chosen.version, message)
                            }
                          >
                            承認して予約する
                          </button>
                        </div>
                      )}
                      <p className="note">
                        承認後に内容を編集すると、再承認が必要になります。予定日時を過ぎた投稿は日時を修正してください。
                      </p>
                    </section>
                  )}
                </div>
              )}
              {pathname === "/insight" && (
                <>
                  <div className="analysis-meta">
                    <span>
                      データ最終更新 {date(account?.lastSyncedAt || null)}
                    </span>
                    {edit && (
                      <button
                        className="button small"
                        onClick={() => void sync()}
                        disabled={busy || !accountId || !supported}
                      >
                        {busy ? <SignalLoader size="inline" /> : "データを同期"}
                      </button>
                    )}
                  </div>
                  <Summary
                    metrics={metrics}
                    accountId={accountId}
                    range={range}
                    keys={metricKeys}
                    labels={metricLabels}
                  />
                  <div className="notice-banner platform-notice">
                    <b>{socialName}の見方</b>
                    <p>{content.insightGuide}</p>
                  </div>
                  <Suspense fallback={<SignalLoader size="section" />}>
                  <Chart
                    key={`${data.workspace.id}-${accountId}`}
                    labels={metricLabels}
                    metrics={metrics}
                    range={range}
                    defaultMetric={content.primaryMetric}
                  />
                  </Suspense>
                  {instagramContext && <section className="panel">
                    <div className="section-title"><h2>ストーリーズの成績</h2><span className="muted">公開中・保存済み · 未取得は「—」</span></div>
                    <div className="table-scroll"><table><thead><tr><th>公開日時</th><th>状態</th>{Object.entries(storyMetricLabels).map(([key,label])=><th key={key}>{label}</th>)}</tr></thead><tbody>
                      {posts.filter(p=>p.placement === "story" && p.status === "published" && p.publishedAt && Date.parse(p.publishedAt)>=reportNow-range*86400000).sort((a,b)=>(b.publishedAt||"").localeCompare(a.publishedAt||"")).map(p=><tr key={p.id}><td>{date(p.publishedAt)}</td><td>{p.storyExpired ? "公開終了" : "公開中"}</td>{Object.keys(storyMetricLabels).map(key=><td key={key}>{fmt(latestPostMetric(metrics,p.id,key))}</td>)}</tr>)}
                    </tbody></table></div>
                    {!posts.some(p=>p.placement === "story") && <Empty text="ストーリーズはまだ取得されていません。最新データを同期してください。"/>}
                  </section>}
                  <section className="panel">
                    <div className="section-title">
                      <h2>投稿別の成績</h2>
                      <span className="muted">
                        {metricLabels[content.rankingMetric]}順 ·
                        期間内公開の投稿・取得済みの最新累計
                      </span>
                    </div>
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>投稿</th>
                            {metricKeys.map((key) => (
                              <th key={key}>{metricLabels[key]}</th>
                            ))}
                            {instagramContext && <th>保存率</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {posts
                            .filter(
                              (p) =>
                                p.status === "published" &&
                                p.publishedAt &&
                                Date.parse(p.publishedAt) >=
                                  Date.now() - range * 86400000,
                            )
                            .sort(
                              (a, b) =>
                                (latestPostMetric(
                                  metrics,
                                  b.id,
                                  content.rankingMetric,
                                ) ?? -1) -
                                (latestPostMetric(
                                  metrics,
                                  a.id,
                                  content.rankingMetric,
                                ) ?? -1),
                            )
                            .map((p) => (
                              <tr
                                key={p.id}
                                className={
                                  query.get("post") === p.id
                                    ? "highlight-row"
                                    : ""
                                }
                              >
                                <td>
                                  <div className="post-title">
                                    <img src={p.media[0]?.url} alt="" />
                                    <div>
                                      <b>{p.title}</b>
                                      <small>{date(p.publishedAt)}</small>
                                    </div>
                                  </div>
                                </td>
                                {metricKeys.map((key) => (
                                  <td key={key}>
                                    {fmt(latestPostMetric(metrics, p.id, key))}
                                  </td>
                                ))}
                                {instagramContext && (
                                  <td>
                                    <b>
                                      {fmt(saveRate(metrics, p.id), 1)}
                                      {saveRate(metrics, p.id) !== null
                                        ? "%"
                                        : ""}
                                    </b>
                                  </td>
                                )}
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="note">
                      {instagramContext ? "保存率＝保存数 ÷ リーチ。" : ""}
                      未取得の数値は「—」です。公開日時は日本時間、
                      {native
                        ? "アカウントの日次集計はMetaのUTC日境界で保存します。"
                        : "Zernioの投稿別指標と、受け取った日ごとの増分を保存しています。SNSが提供しない指標は「—」で表示します。"}
                    </p>
                  </section>
                  <section className="panel">
                    <div className="section-title">
                      <h2>データ保存の状況</h2>
                      <span className="muted">
                        部分的な取得失敗も記録します
                      </span>
                    </div>
                    {data.runs
                      .filter(
                        (r) =>
                          r.accountId === accountId &&
                          !r.job.startsWith("comment-reply:"),
                      )
                      .slice(-5)
                      .reverse()
                      .map((r) => (
                        <div className="run-row" key={r.id}>
                          <span>{date(r.startedAt)}</span>
                          <b>
                            {r.status === "success"
                              ? "保存完了"
                              : r.status === "partial"
                                ? "一部未取得"
                                : r.status === "running"
                                  ? <SignalLoader size="inline" />
                                  : "保存失敗"}
                          </b>
                          <span>{r.error}</span>
                        </div>
                      ))}
                    {!data.runs.some(
                      (r) =>
                        r.accountId === accountId &&
                        !r.job.startsWith("comment-reply:"),
                    ) && (
                      <p className="muted">
                        {data.demo
                          ? "デモ環境では日次ジョブを実行しません。"
                          : "まだ保存履歴がありません。初回同期後、日次ジョブで蓄積します。"}
                      </p>
                    )}
                  </section>
                </>
              )}
              {pathname === "/settings" && !!data.workspace.id && (
                <>
                  {data.access?.admin && !data.demo && <OperatorAssignments key={data.workspace.id} />}
                  <AccountSettings
                    key={data.workspace.id}
                    workspaceName={data.workspace.name}
                    selectedPlatform={platform}
                    onConnect={(social, method, id) => void connectSocial(social, method, id)}
                    accounts={data.accounts}
                    demo={data.demo}
                    canConnect={canConnect}
                    busy={busy}
                    zernioReady={!!data.zernioReady}
                    onImport={() => void importConnections()}
                    onSync={(id) => void sync(id)}
                    onVerify={(id) => void verifyConnection(id)}
                  />
                  {pages.length > 0 && (
                    <section className="panel">
                      <h2>Facebookページを選択</h2>
                      {pages.map((p) => (
                        <div key={p.id} className="capability">
                          <span>{p.name}</span>
                          <button
                            className="button"
                            disabled={!p.hasInstagram}
                            onClick={async () => {
                              try {
                                await api("oauth/connect", { pageId: p.id });
                                setPages([]);
                                await load();
                                setNotice("Instagramを接続しました。");
                              } catch (e) {
                                setError((e as Error).message);
                              }
                            }}
                          >
                            {p.hasInstagram
                              ? "このページを接続"
                              : "Instagram未連携"}
                          </button>
                        </div>
                      ))}
                    </section>
                  )}
                  <section className="panel">
                    <div className="section-title">
                      <h2>投稿の承認ルール</h2>
                      <span className="badge draft">{data.role === "admin" ? "運営管理者" : data.role === "operator" ? "運用代行" : "クライアント"}</span>
                    </div>
                    {managePolicy ? (
                    <label className="toggle-row">
                      <input
                        type="checkbox"
                        checked={data.workspace.approvalRequired}
                        disabled={!managePolicy || busy}
                        onChange={async (e) => {
                          try {
                            await api("workspace", {
                              approvalRequired: e.target.checked,
                            });
                            await load();
                          } catch (e) {
                            setError((e as Error).message);
                          }
                        }}
                      />
                      <span>
                        <b>公開前に承認を必須にする</b>
                        <small>
                          編集者が依頼し、オーナーまたは承認者が承認すると予約されます。
                        </small>
                      </span>
                    </label>
                    ) : <div className="approval-rule-readonly"><b>公開前の承認</b><span className="badge draft">{data.workspace.approvalRequired ? "必須" : "任意"}</span></div>}
                    <p className="note">
                      承認ルールは運営管理者または担当する運用代行が設定します。クライアントは閲覧のみです。
                    </p>
                  </section>
                </>
              )}
              {pathname === "/settings" && !data.workspace.id && <Empty text="担当するワークスペースがまだありません。運営管理者による割り当てをお待ちください。" />}
              {pathname === "/strategy" && (
                <StrategyPlanner
                  initialMonth={query.get("month") || undefined}
                  posts={posts}
                  platform={platform}
                  key={`${data.workspace.id}-${platform}-${accountId}-${query.get("month") || "current"}`}
                  accountId={account?.id}
                  onDirtyChange={setDirty}
                  onRefresh={load}
                  plans={accountPlans}
                  canEdit={edit && (!!accountId || platform === "instagram")}
                  connected={!!account && account.status === "connected"}
                  onSave={async (plan) => {
                    const result = await api("strategy", {
                      ...plan,
                      accountId: accountId || undefined,
                    });
                    await load();
                    return result.plan;
                  }}
                />
              )}
              {pathname === "/operator" && data.access?.operator && (
                <OperatorConsole
                  access={data.access}
                  onSaved={load}
                  onDirtyChange={setDirty}
                />
              )}
              {pathname === "/review" && (
                <AIReview
                  onDirtyChange={setDirty}
                  platform={platform}
                  key={`${data.workspace.id}-${accountId}`}
                  sampleData={data.demo}
                  plans={accountPlans}
                  accountId={account?.id}
                  canEdit={edit}
                  onRefresh={load}
                />
              )}
            </>
          )}
        </main>
      </div>
    </SocialNavigationContext.Provider>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <span className="empty-icon">▤</span>
      <p>{text}</p>
    </div>
  );
}
function Summary({
  metrics,
  accountId,
  range,
  keys,
  labels = metricNames,
}: {
  labels?: Record<string, string>;
  metrics: State["metrics"];
  accountId: string;
  range: number;
  keys: string[];
}) {
  const end = day(new Date());
  const start = day(new Date(Date.now() - (range - 1) * 86400000));
  const postIds = [
    ...new Set(metrics.filter((m) => m.postId).map((m) => m.postId!)),
  ];
  const latestTotal = (key: string) => {
    const values = postIds
      .map((id) => latestPostMetric(metrics, id, key))
      .filter((v): v is number => v !== null);
    return values.length ? values.reduce((s, v) => s + v, 0) : null;
  };
  return (
    <div className="summary-grid">
      {keys
        .map((key) => [
          labels[key],
          !["reach", "views"].includes(key)
            ? latestTotal(key)
            : dailyTotal(metrics, accountId, key, start, end),
          !["reach", "views"].includes(key)
            ? "取得済み投稿の最新累計"
            : key === "reach"
              ? "日別合計・重複あり"
              : `直近${range}日`,
        ])
        .map(([label, value, note]) => (
          <article className="summary-card" key={String(label)}>
            <small>{label}</small>
            <strong>{fmt(value as number | null)}</strong>
            <div className="metric-rule" />
            <span>{note}</span>
          </article>
        ))}
    </div>
  );
}
function Chart({
  metrics,
  range,
  defaultMetric,
  labels = metricNames,
}: {
  labels?: Record<string, string>;
  metrics: State["metrics"];
  range: number;
  defaultMetric: string;
}) {
  const [key, setKey] = useState(defaultMetric);
  const values = metrics
    .filter(
      (m) =>
        !m.postId &&
        m.key === key &&
        m.period === "day" &&
        m.measuredOn >= day(new Date(Date.now() - (range - 1) * 86400000)),
    )
    .sort((a, b) => a.measuredOn.localeCompare(b.measuredOn));
  const max = Math.max(1, ...values.map((m) => m.value));
  const points = values
    .map(
      (m, i) =>
        `${50 + i * (850 / Math.max(1, values.length - 1))},${205 - (m.value / max) * 155}`,
    )
    .join(" ");
  return (
    <section className="panel chart-panel">
      <div className="section-title">
        <h2>{labels[key]}の推移</h2>
        <div className="chart-controls">
          <span className="legend">
            <i />
            取得済みの日次データ
          </span>
          <select
            aria-label="グラフの指標"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          >
            {defaultMetric !== "views" && <option value="reach">リーチ</option>}
            <option value="views">{labels.views}</option>
          </select>
        </div>
      </div>
      {values.length ? (
        <svg
          className="chart"
          viewBox="0 0 950 250"
          role="img"
          aria-label={`${values.length}日分の${labels[key]}推移`}
        >
          {[0, 1, 2, 3].map((i) => (
            <g key={i}>
              <line
                x1="50"
                x2="910"
                y1={50 + i * 52}
                y2={50 + i * 52}
                stroke="#E6E6E6"
                strokeDasharray="3 5"
              />
              <text x="5" y={54 + i * 52} fill="#777" fontSize="11">
                {Math.round(max * (1 - i / 3))}
              </text>
            </g>
          ))}
          <polygon
            points={`50,205 ${points} ${50 + (values.length - 1) * (850 / Math.max(1, values.length - 1))},205`}
            fill="#FFF1E2"
          />
          <polyline
            points={points}
            fill="none"
            stroke="#FF8A15"
            strokeWidth="2.5"
          />
          {values.map((m, i) => (
            <circle
              key={m.measuredOn}
              cx={50 + i * (850 / Math.max(1, values.length - 1))}
              cy={205 - (m.value / max) * 155}
              r="3"
              fill="#FF8A15"
            >
              <title>
                {m.measuredOn}: {fmt(m.value)}
              </title>
            </circle>
          ))}
          {values
            .filter(
              (_, i) =>
                i === 0 ||
                i === values.length - 1 ||
                i === Math.floor(values.length / 2),
            )
            .map((m) => (
              <text
                key={m.measuredOn}
                x={
                  50 +
                  values.indexOf(m) * (850 / Math.max(1, values.length - 1))
                }
                y="238"
                textAnchor="middle"
                fontSize="12"
                fill="#555"
              >
                {m.measuredOn.slice(5).replace("-", "/")}
              </text>
            ))}
        </svg>
      ) : (
        <Empty text="日次データはまだありません。接続後の同期から蓄積します。" />
      )}
      <p className="note">
        取得できた日のみを表示しています。空白期間は0として補完しません。
      </p>
    </section>
  );
}
function Composer({
  storyEnabled,
  accountId,
  accountName,
  socialName,
  publishingEnabled,
  platform,
  onDirtyChange,
  initial,
  plannedSlot,
  planMonth,
  approvalRequired,
  busy,
  onSave,
}: {
  storyEnabled: boolean;
  accountId: string;
  accountName: string;
  socialName: string;
  publishingEnabled: boolean;
  platform: "instagram" | "facebook" | "tiktok";
  onDirtyChange: (dirty: boolean) => void;
  initial?: Post;
  plannedSlot?: StrategySlot;
  planMonth?: string;
  approvalRequired: boolean;
  busy: boolean;
  onSave: (p: Partial<Post>, action?: string) => Promise<void>;
}) {
  const content = contentFor(platform);
  const [videoScript, setVideoScript] = useState(initial?.videoScript || "");
  const [title, setTitle] = useState(
    initial?.title || plannedSlot?.title || "",
  );
  const [caption, setCaption] = useState(initial?.caption || "");
  const [studioDraft, setStudioDraft] = useState<StudioDraft | undefined>(
    initial?.studioDraft,
  );
  const [aiBusy, setAIBusy] = useState(false);
  const [format, setFormat] = useState<Post["format"]>(
    initial?.format || plannedSlot?.format || content.defaultFormat,
  );
  const [placement, setPlacement] = useState<"feed"|"story">(initial?.placement || "feed");
  const [media, setMedia] = useState<Media[]>(initial?.media || []);
  const [tiktok, setTikTok] = useState<TikTokOptions>(() => ({
    ...blankTikTok,
    ...initial?.tiktok,
    previewConfirmed: false,
    consentGiven: false,
  }));
  const [tiktokValid, setTikTokValid] = useState(false);
  const [at, setAt] = useState(
    initial?.scheduledAt ? localInput(initial.scheduledAt) : "",
  );
  const [when, setWhen] = useState<"now" | "later">("later");
  const designSnapshot = JSON.stringify({
    videoScript,
    title,
    caption,
    format,
    placement,
    media,
    at,
    when,
    studioDraft,
    tiktok,
  });
  const initialSnapshot = useRef(designSnapshot);
  useEffect(() => {
    onDirtyChange(designSnapshot !== initialSnapshot.current);
  }, [designSnapshot, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [slide, setSlide] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const timeInput = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const hashtags = (caption.match(/#[^\s#]+/gu) || []).length;
  const valid =
    media.length >= (format === "carousel" ? 2 : 1) &&
    [...caption].length <= 2200 &&
    hashtags <= 30;
  function payload(): Partial<Post> {
    return {
      id: initial?.id,
      accountId,
      title,
      caption,
      studioDraft,
      videoScript,
      ...(platform === "tiktok" ? { tiktok } : {}),
      format,
      placement: placement === "story" ? "story" : undefined,
      media,
      scheduledAt:
        when === "now"
          ? new Date(Date.now() + 60000).toISOString()
          : timeInput.current?.value || at
            ? new Date(
                `${timeInput.current?.value || at}:00+09:00`,
              ).toISOString()
            : null,
      version: initial?.version,
    };
  }
  async function upload(files: FileList | null) {
    if (!files) return;
    setUploading(true);
    setError("");
    try {
      const additions: Media[] = [];
      for (const file of Array.from(files)) {
        if (format === "video") {
          if (file.type !== "video/mp4")
            throw new Error("MP4動画を選択してください。");
          if (placement === "story") {
            const uploaded = await uploadVideo(file, accountId, 60); additions.push(uploaded);
          } else additions.push(await uploadVideo(file, accountId));
          continue;
        }
        if (!["image/jpeg", "image/png"].includes(file.type))
          throw new Error("JPEGまたはPNGを選択してください。");
        const form = new FormData();
        form.set("file", file);
        if (placement === "story") form.set("placement", "story");
        const response = await fetch("/api/upload", {
          method: "POST",
          body: form,
        });
        const value = await response.json();
        if (!response.ok) throw new Error(value.error);
        additions.push(value);
      }
      setMedia((old) =>
        [...old, ...additions].slice(0, format === "carousel" ? 10 : 1),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
    }
  }
  async function save(action?: string) {
    setError("");
    if (action && !valid) {
      setError("画像とキャプションの入力内容を確認してください。");
      return;
    }
    if (
      action &&
      when === "later" &&
      (!(timeInput.current?.value || at) ||
        Date.parse(`${timeInput.current?.value || at}:00+09:00`) <= Date.now())
    ) {
      setError("未来の公開日時を指定してください。");
      return;
    }
    await onSave(payload(), action);
  }
  return (
    <div className="composer-layout">
      <section className="panel composer">
        <label className="field-label" htmlFor="post-title">
          管理用タイトル <span>{socialName}には表示されません</span>
        </label>
        <input
          id="post-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={
            platform === "tiktok"
              ? "例：よくある失敗を実演で解説"
              : platform === "facebook"
                ? "例：導入事例と相談のご案内"
                : "例：保存できる冬のチェックリスト"
          }
          maxLength={100}
        />
        {format !== "video" && placement !== "story" && (
          <AIStudio
            accountId={accountId}
            accountName={accountName}
            title={title}
            format={format}
            planMonth={planMonth}
            plannedSlot={plannedSlot}
            draft={studioDraft}
            onDraft={setStudioDraft}
            disabled={busy || uploading}
            onBusy={setAIBusy}
            onCaption={setCaption}
            onMedia={(m) => {
              if (format === "image") {
                setMedia([m]);
                return;
              }
              const index = media.findIndex(
                (old) => m.studioPage && old.studioPage === m.studioPage,
              );
              if (index < 0 && media.length >= 10)
                throw new Error(
                  "画像は10枚までです。不要な画像を削除してください。",
                );
              setMedia(
                index < 0
                  ? [...media, m]
                  : media.map((old, i) => (i === index ? m : old)),
              );
            }}
          />
        )}
        {!publishingEnabled && (
          <p className="note">
            {socialName}
            の投稿連携は準備中です。原稿・画像を制作し、下書きとして保存できます。
          </p>
        )}
        {format === "video" && placement !== "story" && (
          <AIVideoScript
            platform={platform}
            accountId={accountId}
            title={title}
            script={videoScript}
            planMonth={planMonth}
            plannedSlot={plannedSlot}
            disabled={busy}
            onBusy={setAIBusy}
            onScript={setVideoScript}
            onCaption={setCaption}
          />
        )}
        <div className="field-label">投稿タイプ</div>
        {platform === "instagram" && <div className="format-tabs" aria-label="公開先">
          {(["feed","story"] as const).map(kind=><button type="button" key={kind} disabled={kind === "story" && !storyEnabled} title={kind === "story" && !storyEnabled ? "ストーリーズにはInstagramで直接接続してください" : undefined} className={placement===kind?"on":""} onClick={()=>{
            if (placement===kind) return;
            if(media.length && !confirm("公開先を変更すると選択したメディアを外します。変更しますか？")) return;
            setPlacement(kind);setFormat("image");setMedia([]);setStudioDraft(undefined);setCaption("");
          }}>{kind==="feed"?"フィード":"ストーリーズ"}</button>)}
        </div>}
        {placement === "story" && <p className="note">画像または動画1つを公開します。縦長9:16推奨 · 動画3〜60秒。文字は画像・動画に入れてください。リンクスタンプは付けられません</p>}
        <div className="format-tabs">
          <button
            type="button"
            className={format === "image" ? "on" : ""}
            onClick={() => {
              if (media.some((m) => m.mime.startsWith("video/"))) {
                setError("動画を削除してから画像に切り替えてください。");
                return;
              }
              if (media.length > 1) {
                setError("フィードに変更する前に画像を1枚にしてください。");
                return;
              }
              setFormat("image");
            }}
          >
            {placement === "story" ? "画像" : formatLabel(platform, "image")}
          </button>
          {placement !== "story" && <button
            type="button"
            className={format === "carousel" ? "on" : ""}
            onClick={() => {
              if (media.some((m) => m.mime.startsWith("video/"))) {
                setError("動画を削除してから画像に切り替えてください。");
                return;
              }
              setFormat("carousel");
            }}
          >
            {formatLabel(platform, "carousel")}
          </button>}
          {platform !== "instagram" || placement === "story" ? (
            <button
              type="button"
              className={format === "video" ? "on" : ""}
              onClick={() => {
                if (media.length) {
                  setError("メディアを削除してから動画に切り替えてください。");
                  return;
                }
                setFormat("video");
              }}
            >
              {placement === "story" ? "動画" : formatLabel(platform, "video")}
            </button>
          ) : (
            <span>
              リール <small>準備中</small>
            </span>
          )}

        </div>
        <div className="field-label">
          メディア{" "}
          <span>
            {format === "video"
              ? placement === "story" ? "MP4 · 1本 · 3〜60秒 · 100MBまで" : "MP4 · 1本 · 3秒〜10分 · 100MBまで"
              : format === "carousel"
                ? "JPEG / PNG · 画像2〜10枚 · 8MBまで"
                : "JPEG / PNG · 画像1枚 · 8MBまで"}
          </span>
        </div>
        <div className="media-tray" onDragOver={(e) => e.preventDefault()}>
          {media.map((m, i) => (
            <div
              className="media-thumb"
              draggable
              key={m.id}
              onDragStart={() => setDrag(i)}
              onDrop={(e) => {
                e.preventDefault();
                if (drag === null) return;
                setMedia((old) => {
                  const next = [...old];
                  const [item] = next.splice(drag, 1);
                  next.splice(i, 0, item);
                  return next;
                });
                setDrag(null);
              }}
            >
              <button
                className="thumb-preview"
                onClick={() => setSlide(i)}
                aria-label={`画像${i + 1}をプレビュー`}
              >
                {m.mime.startsWith("video/") ? (
                  <video
                    src={m.url}
                    muted
                    preload="metadata"
                    aria-label="動画"
                  />
                ) : (
                  <img src={m.url} alt={`画像${i + 1}`} />
                )}
                <span>{i + 1}</span>
              </button>
              <div className="media-controls">
                <button
                  aria-label={`画像${i + 1}を前へ`}
                  disabled={i === 0}
                  onClick={() =>
                    setMedia((old) => {
                      const a = [...old];
                      [a[i - 1], a[i]] = [a[i], a[i - 1]];
                      return a;
                    })
                  }
                >
                  ‹
                </button>
                <button
                  aria-label={`画像${i + 1}を削除`}
                  onClick={() => {
                    setMedia(media.filter((x) => x.id !== m.id));
                    setSlide(0);
                  }}
                >
                  ×
                </button>
                <button
                  aria-label={`画像${i + 1}を後ろへ`}
                  disabled={i === media.length - 1}
                  onClick={() =>
                    setMedia((old) => {
                      const a = [...old];
                      [a[i + 1], a[i]] = [a[i], a[i + 1]];
                      return a;
                    })
                  }
                >
                  ›
                </button>
              </div>
            </div>
          ))}
          {media.length < (format === "carousel" ? 10 : 1) && (
            <button
              className="upload-button"
              disabled={uploading}
              onClick={() => input.current?.click()}
            >
              <span>＋</span>
              {uploading
                ? <SignalLoader size="inline" />
                : format === "video"
                  ? "動画を追加"
                  : "画像を追加"}
            </button>
          )}
          <input
            ref={input}
            hidden
            type="file"
            accept={format === "video" ? "video/mp4" : "image/jpeg,image/png"}
            multiple={format === "carousel"}
            onChange={(e) => void upload(e.target.files)}
          />
        </div>
        <p className="note">
          {format === "video"
            ? "動画はMP4で保存します。プレビューで確認してから投稿してください。"
            : "ドラッグまたは画像下のボタンで並べ替え。アップロード時にJPEGへ変換します。"}
        </p>
        <div className="field-label">
          <label htmlFor="caption">{placement === "story" ? "制作メモ（公開されません）" : content.captionLabel}</label>
          <span>AIで文章を調整できます</span>
        </div>
        <textarea
          id="caption"
          className="caption-input"
          rows={8}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder={content.captionPlaceholder}
        />
        <div className="input-count">
          <span>ハッシュタグ {hashtags} / 30</span>
          <span className={[...caption].length > 2200 ? "invalid" : ""}>
            {[...caption].length.toLocaleString()} / 2,200
          </span>
        </div>
        <AIWriting
          platform={platform}
          text={caption}
          accountId={accountId}
          disabled={busy}
          onApply={setCaption}
        />
        {platform === "tiktok" && (
          <TikTokSettings
            key={`${accountId}-${format}`}
            accountId={accountId}
            video={format === "video"}
            value={tiktok}
            onChange={setTikTok}
            onValid={setTikTokValid}
            contentKey={JSON.stringify({
              title,
              caption,
              media,
              format,
              studioDraft,
            })}
            aiGenerated={!!studioDraft?.slides.some((s) => s.background)}
          />
        )}
        <div className="field-label">公開日時</div>
        <div className="schedule-row">
          {!approvalRequired && (
            <label>
              <input
                type="radio"
                checked={when === "now"}
                onChange={() => setWhen("now")}
              />
              今すぐ公開
            </label>
          )}
          <label>
            <input
              type="radio"
              checked={when === "later"}
              onChange={() => setWhen("later")}
            />
            {approvalRequired ? "公開予定日時" : "予約する"}
          </label>
          <input
            aria-label="公開予定日時（日本時間）"
            type="datetime-local"
            ref={timeInput}
            defaultValue={at}
            disabled={when === "now"}
            onChange={(e) => setAt(e.target.value)}
          />
          <span className="muted">日本時間</span>
        </div>
        <div className="inline-info">
          {approvalRequired
            ? "このワークスペースは公開前の承認が必要です。承認された内容だけが予約されます。"
            : "予約した日時になると自動で公開します。「今すぐ」は約1分後の公開処理になります。"}
        </div>
        {initial?.approvedVersion && (
          <div className="inline-info">
            内容を保存すると現在の承認・予約が解除され、下書きに戻ります。
          </div>
        )}
        {error && (
          <div className="alert error" role="alert">
            {error}
          </div>
        )}
        <div className="composer-actions">
          <button
            className="button"
            disabled={busy || uploading || aiBusy || !accountId}
            onClick={() => save()}
          >
            下書き保存
          </button>
          <button
            className="button primary"
            disabled={
              busy ||
              uploading ||
              aiBusy ||
              !accountId ||
              !valid ||
              !publishingEnabled ||
              (platform === "tiktok" && !tiktokValid)
            }
            onClick={() => save(approvalRequired ? "submit" : "schedule")}
          >
            {busy
              ? <SignalLoader size="inline" />
              : !publishingEnabled
                ? "投稿連携を準備中"
                : approvalRequired
                  ? "承認を依頼する"
                  : when === "now"
                    ? "公開を予約する"
                    : "予約する"}
          </button>
        </div>
      </section>
      <aside className="preview-column">
        <h2 className="preview-heading">プレビュー</h2>
        <div className={`instagram-preview social-preview preview-${platform}`}>
          <div className="preview-profile">
            <span className="avatar">
              {accountName.slice(0, 1).toUpperCase() || "S"}
            </span>
            <b>{accountName || socialName}</b>
            <span>•••</span>
          </div>
          {platform === "facebook" && (
            <div className="preview-caption">
              {caption || content.captionPlaceholder}
            </div>
          )}
          <div className={`preview-image${placement === "story" ? " story-preview" : ""}`}>
            {media.length ? (
              <>
                {media[0]?.mime.startsWith("video/") ? (
                  <video
                    src={media[0].url}
                    controls
                    preload="metadata"
                    aria-label={`${socialName}動画プレビュー`}
                  />
                ) : (
                  <img
                    src={media[Math.min(slide, media.length - 1)]?.url}
                    alt={`${socialName}投稿プレビュー`}
                  />
                )}
                {media.length > 1 && (
                  <button
                    className="slide-count"
                    onClick={() => setSlide((slide + 1) % media.length)}
                  >
                    {Math.min(slide + 1, media.length)} / {media.length}
                  </button>
                )}
              </>
            ) : (
              <div className="preview-placeholder">
                <span>＋</span>
                <p>
                  {format === "video"
                    ? "アップロードした動画が表示されます"
                    : "ここに画像が表示されます"}
                </p>
              </div>
            )}
          </div>
          {placement !== "story" && <div className="preview-reactions" aria-hidden="true">
            {(platform === "facebook"
              ? ["いいね", "コメント", "シェア"]
              : platform === "tiktok"
                ? ["♡", "コメント", "シェア"]
                : ["♡", "コメント", "シェア", "保存"]
            ).map((label) => (
              <span key={label}>{label}</span>
            ))}
          </div>}
          {platform !== "facebook" && placement !== "story" && (
            <div className="preview-caption">
              <b>{accountName || socialName}</b>{" "}
              {caption || content.captionPlaceholder}
            </div>
          )}
        </div>
        <section className="panel publish-check">
          <h3>投稿前チェック</h3>
          {[
            [
              valid ? "✓" : "○",
              format === "video"
                ? "動画ファイル・長さ・公開設定"
                : "画像の枚数・形式",
            ],
            [
              [...caption].length <= 2200 ? "✓" : "!",
              `${content.captionLabel} 2,200文字以内`,
            ],
            [hashtags <= 30 ? "✓" : "!", "ハッシュタグ 30個以内"],
          ].map(([icon, label]) => (
            <div key={label}>
              <span>{icon}</span>
              {label}
            </div>
          ))}
          <p>
            {publishingEnabled
              ? "投稿先SNSの上限・公開設定を確認してから公開します。"
              : `${socialName}への公開・予約は連携準備中です。`}
          </p>
        </section>
        <p className="preview-note">
          表示はイメージです。{socialName}アプリの表示とは異なる場合があります。
        </p>
      </aside>
    </div>
  );
}
function localInput(value: string) {
  const d = new Date(value);
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(d)
    .replace(" ", "T");
}
function Calendar({ posts }: { posts: Post[] }) {
  const [offset, setOffset] = useState(0);
  const today = new Date();
  const d = new Date(today.getFullYear(), today.getMonth() + offset, 1);
  const days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const blank = (d.getDay() + 6) % 7;
  return (
    <div>
      <div className="calendar-heading">
        <button className="button small" onClick={() => setOffset(offset - 1)}>
          前月
        </button>
        <h3>
          {d.getFullYear()}年 {d.getMonth() + 1}月
        </h3>
        <button className="button small" onClick={() => setOffset(offset + 1)}>
          翌月
        </button>
      </div>
      <div className="calendar-grid">
        {["月", "火", "水", "木", "金", "土", "日"].map((day) => (
          <div className="calendar-weekday" key={day}>
            {day}
          </div>
        ))}
        {Array.from({ length: Math.ceil((blank + days) / 7) * 7 }, (_, i) => {
          const n = i - blank + 1;
          const target = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
          return (
            <div
              className={`calendar-day ${n < 1 || n > days ? "outside" : ""}`}
              key={i}
            >
              {n > 0 && n <= days && (
                <>
                  <span>{n}</span>
                  {posts
                    .filter(
                      (p) =>
                        (p.scheduledAt || p.publishedAt) &&
                        day(new Date(p.publishedAt || p.scheduledAt!)) ===
                          target,
                    )
                    .map((p) => (
                      <Link
                        key={p.id}
                        href={
                          p.status === "published"
                            ? `/insight?post=${p.id}`
                            : `/studio/new?edit=${p.id}`
                        }
                        className={`calendar-post ${p.status}`}
                        title={p.title}
                      >
                        {p.title || "タイトル未設定"}
                      </Link>
                    ))}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
