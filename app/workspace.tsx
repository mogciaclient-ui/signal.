"use client";
import {MediaFiles,MediaThumbnail} from "./media-files";
import {prepareImage} from "./image-upload";
import {postNeedsRevision} from "../lib/review-flow";
import {ClassificationEditor,ClassifyPostsButton} from "./post-classification";
import {classificationEvidence} from "../lib/post-classification-view";
import BusinessProfileForm from "./business-profile";
import NotificationCenter from "./notification-center";
import { SignalLoader } from "../components/SignalLoader";
import { SidebarIcon } from "../components/SidebarIcon";
import { storyMetricLabels } from "../lib/instagram-stories";
import { canDeleteFacebookPost } from "../lib/post-actions";
import CampaignPlanner from "./campaign-planner";
import { contentFor, formatLabel, metricNames } from "../lib/social-content";
import InstagramComments from "./instagram-comments";
import InstagramAds from "./instagram-ads";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link, { SocialNavigationContext } from "./social-link";
import { socialRoute, socialUrl, routeAccount } from "../lib/social-routing";
import type {
  Media,
  Campaign,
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
import {postPerformance} from "../lib/post-performance";
import PostReaction from "./post-reaction";
import WorkspaceName from "./workspace-name";
import DashboardOverview from "./dashboard-overview";
import {relatedPost} from "../lib/editorial-plan";
import type {StrategyPlan} from "../lib/model";
import MonthlyReports,{ReportSettingsForm} from "./monthly-reports";
import {useToastMessage} from "./toast";
import StrategyPlanner from "./strategy-planner";
import InsightBreakdown from "./insight-breakdown";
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
  ["/dashboard", "⌂", "ダッシュボード", "今日やること"],
  ["/strategy", "◎", "戦略・計画", "方針と投稿予定"],
  ["/studio/posts", "▤", "投稿", "制作・予約・承認"],
  ["/inbox", "✉", "コメント", "確認・返信"],
  ["/insight", "⌁", "分析・レポート", "数字と月次レポート"],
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
  const [notice, setNotice] = useToastMessage();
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
  const loadRequest = useRef(0);
  const load = useCallback(async () => {
    const request = ++loadRequest.current;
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
      if (request !== loadRequest.current) return;
      setError("");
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
      if (request !== loadRequest.current) return;
      if ((e as { status?: number }).status === 401) setLogin(true);
      else setError((e as Error).message);
    }
  }, []);
  const invalidateLoad=useCallback(()=>{loadRequest.current++},[]);
  useEffect(() => {
    void Promise.resolve().then(load);
    return () => { invalidateLoad(); };
  }, [load,invalidateLoad]);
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
  const active = pathname === "/review" ? "/insight" : pathname.startsWith("/studio")
    ? "/studio/posts"
    : pathname.startsWith("/insight")
      ? "/insight"
      : pathname.startsWith("/settings") ? "/settings"
      : pathname.startsWith("/strategy") ? "/strategy"
      : pathname;
  const currentTab =
    pathname === "/strategy/briefs"
      ? "campaigns"
      : pathname.includes("approvals")
        ? "approvals"
        : pathname === "/studio/new"
          ? "new"
          : "posts";
  async function removeDraft(post:Post){if(!window.confirm("この下書きを削除しますか？"))return;setBusy(true);setError("");try{await api(`posts/${post.id}/delete-draft`,{version:post.version});await load();router.push(pageUrl("/studio/posts"));setNotice("下書きを削除しました")}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
  const currentEdit = posts.find((p) => p.id === query.get("edit"));
  const plannedSlot = accountPlans
    .find((p) => p.month === query.get("planMonth"))
    ?.slots.find((s) => s.id === query.get("planSlot"));
  const chosen =
    posts.find((p) => p.id === (query.get("post") || selected)) ||
    posts.find((p) => ["pending_approval", "rejected"].includes(p.status));
  const tabs = (
    <div className="tabs">
      <Link className={currentTab === "new" ? "on" : ""} href="/studio/new">
        新規作成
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
                        router.push(pathname.startsWith("/settings") ? "/instagram/settings" : "/instagram/dashboard");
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
              {nav.filter(([href]) => href !== "/inbox" || platform === "instagram").map(([href, icon, en, ja]) => (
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
              <div className="overline">{pathname.startsWith("/settings") ? `${data?.workspace.name || "WORKSPACE"} · ${socialName.toUpperCase()} SETTINGS` : `${socialName.toUpperCase()} · ${data?.demo ? "SAMPLE WORKSPACE" : "YOUR SOCIAL WORKSPACE"}`}</div>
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
                          : pathname.startsWith("/settings")
                            ? "Settings"
                            : pathname.startsWith("/strategy")
                              ? "Strategy"
                              : pathname === "/review"
                                ? "月次レポート"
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
                          : query.get("edit") ? "投稿を編集" : "投稿をつくる"
                      : pathname === "/inbox"
                        ? "コメントを読む・返信する"
                        : pathname.startsWith("/insight")
                          ? pathname === "/insight/ads"
                            ? "広告の成果を読む"
                            : "数字を読む"
                          : pathname.startsWith("/settings")
                            ? "設定・アカウント接続"
                            : pathname.startsWith("/strategy")
                              ? "戦略を立てる"
                              : pathname === "/review"
                                ? "月ごとの実績と次の取り組み"
                                : "今日やること"}
                </span>
              </h1>
            </div>
            <div className="page-header-actions">
            {data && <NotificationCenter state={data}/>}
            {pathname.startsWith("/studio") ? (
              tabs
            ) : pathname === "/dashboard" ? (
              <div className="header-actions">
                <span className="today-date">
                  {new Intl.DateTimeFormat("ja-JP", {
                    year: "numeric",
                    month: "2-digit",
                    day: "2-digit",
                    timeZone: "Asia/Tokyo",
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
            ) : pathname === "/insight" || pathname === "/review" ? (
              <div className="tabs"><Link href="/insight" className={pathname==="/insight"?"on":""}>投稿の分析</Link><Link href="/review" className={pathname==="/review"?"on":""}>月次レポート</Link>
                {pathname === "/insight" && [7, 30, 90].map((n) => (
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
            </div>
          </header>
          {error && data && (
            <div className="alert error" role="alert">
              <span>{error}</span>
              <button onClick={() => setError("")} aria-label="エラーを閉じる">
                ×
              </button>
            </div>
          )}
          {connectionNotice && (
            <div className="alert success" role="status">
              <span>{connectionStatus === "failed" && !notice ? "" : "✓ "}{notice || connectionNotice}</span>
              <button onClick={() => setNotice("")} aria-label="通知を閉じる">
                ×
              </button>
            </div>
          )}
          {!data && error.startsWith("Signalの契約は停止中") ? <section className="empty-state" role="alert"><h2>Signalの利用を停止しています</h2><p>{error}</p><p>契約の再開後も、停止前の予約は内容を確認して再承認・再予約してください</p><button onClick={()=>void load()}>契約の状態を再確認</button></section> : !data ? (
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
                  <InstagramAds canConnect={canConnect}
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
                  {(posts.some(p => ["failed", "pending_approval"].includes(p.status)) || account?.status !== "connected") && <section className="panel attention">
                    <h2>要対応</h2>
                    {account?.status !== "connected" && <div className="attention-row"><span>アカウントが未接続です</span><Link className="button small" href="/settings">接続する</Link></div>}
                    {posts.filter(p => ["failed", "pending_approval"].includes(p.status)).map(p => <div className="attention-row" key={p.id}><div><b>{p.title || "タイトル未設定"}</b><small>{p.status === "failed" ? "投稿に失敗しました" : "承認待ち"}</small></div><Link className="button small" href={p.status === "failed" ? "/studio/posts" : "/studio/approvals"}>確認する</Link></div>)}
                  </section>}
                  <div className="dashboard-stats">
                    {[["今月の公開",posts.filter(p=>p.status==="published" && p.publishedAt && day(new Date(p.publishedAt)).slice(0,7)===day(new Date()).slice(0,7)).length],["予約済み",posts.filter(p=>p.status==="scheduled").length],["下書き",posts.filter(p=>p.status==="draft").length],["承認待ち",posts.filter(p=>p.status==="pending_approval").length]].map(([label,value])=><Link key={label} href="/studio/posts" className="panel dashboard-stat"><span>{label}</span><strong>{value}<small>件</small></strong></Link>)}
                  </div>
                  <DashboardOverview key={`${data.workspace.id}-${accountId}`} accountId={accountId}/>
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
                        {!posts.some(p=>["scheduled","pending_approval","draft"].includes(p.status)) && (
                          <Empty text="予定している投稿はありません" />
                        )}
                      </div>
                    </section>
                    <section className="panel"><div className="section-title"><h2>最近公開した投稿</h2><Link href="/insight" className="text-link">成果を見る</Link></div>
                      {posts.filter(p=>p.status==="published").sort((a,b)=>(b.publishedAt||"").localeCompare(a.publishedAt||"")).slice(0,5).map(p=><Link key={p.id} href={`/insight?post=${p.id}`} className="agenda-row"><span className="agenda-date">{date(p.publishedAt)}</span><span><small>{p.placement==="story"?"ストーリーズ":formatLabel(platform,p.format)}</small><b>{p.title||"タイトル未設定"}</b></span><strong>{fmt(latestPostMetric(metrics,p.id,content.rankingMetric))}<small className="muted"> {metricLabels[content.rankingMetric]}</small></strong></Link>)}
                      {!posts.some(p=>p.status==="published") && <Empty text="公開した投稿がここに表示されます"/>}
                    </section>
                  </div>
                </>
              )}
              {pathname==="/dashboard"&&posts.some(p=>p.status==="published")&&<section className="panel"><h2>投稿の反応を読み解く</h2><div className="reaction-posts">{posts.filter(p=>p.status==="published").sort((a,b)=>(b.publishedAt||"").localeCompare(a.publishedAt||"")).slice(0,3).map(p=><article key={p.id}><MediaThumbnail media={p.media[0]} video={p.format==="video"}/><h3>{p.title}</h3><p className="note">{postPerformance(data,p,reportNow).label}</p><PostReaction postId={p.id} canGenerate={edit&&!data.demo} saved={accountPlans.flatMap(plan=>plan.aiResults||[]).filter(r=>r.analysisPostId===p.id).sort((a,b)=>b.generatedAt.localeCompare(a.generatedAt))[0]}/></article>)}</div></section>}
              {pathname === "/studio/new" && currentEdit?.campaignId && (
                <p className="note">
                  共通企画：
                  {data.workspace.strategies
                    ?.flatMap((p) => p.campaigns || [])
                    .find((c) => c.id === currentEdit.campaignId)?.title ||
                    "保存済みの企画"}
                  {" "}
                  <Link
                    href={`/strategy/briefs?campaign=${currentEdit.campaignId}`}
                  >
                    企画とSNS別の下書きを見る
                  </Link>
                </p>
              )}
              {pathname==="/studio/new"&&!currentEdit&&!plannedSlot&&<section className="panel"><label>計画から選ぶ<select aria-label="計画から選ぶ" defaultValue="" onChange={e=>{if(e.target.value)router.push(pageUrl(`/studio/new?${e.target.value}`))}}><option value="">白紙からつくる</option>{accountPlans.flatMap(plan=>plan.slots.filter(slot=>!slot.sourcePostId&&slot.basis!=="published"&&!relatedPost(posts,plan.month,slot,accountPlans)).map(slot=><option key={slot.id} value={`planMonth=${plan.month}&planSlot=${slot.id}`}>{slot.date} · {slot.title}</option>))}</select></label></section>}
              {pathname.startsWith("/studio") &&
                currentTab === "new" &&
                (edit ? (
                  <Composer
                    key={`${platform}-${accountId}-${currentEdit?.id || plannedSlot?.id || "new"}`}
                    accountId={accountId}
                    accountName={account?.username || ""}
                    socialName={socialName}
                    publishingEnabled={supported}
                    frequentTags={[...new Set(posts.flatMap(p=>p.caption.match(/#[\p{L}\p{N}_]+/gu)||[]))].slice(0,12)}
                    profileColors={data.workspace.profile?.colors}
                    storyEnabled={account?.provider === "zernio"}
                    platform={platform}
                    onDirtyChange={setDirty}
                    revisionRequested={!!currentEdit&&postNeedsRevision(data,currentEdit.id)}
                    reviewEvents={data.events.filter(e=>e.postId===currentEdit?.id)}
                    initial={currentEdit}
                    creativeBrief={data.workspace.strategies?.flatMap(p=>p.campaigns || []).find(c=>c.id===currentEdit?.campaignId)}
                    plannedSlot={plannedSlot}
                    planMonth={query.get("planMonth") || undefined}
                    approvalRequired={
                      data.workspace.approvalRequired ||
                      data.role === "operator" ||
                      !!currentEdit?.operatorApprovalRequired
                    }
                    busy={busy}
                    onDelete={currentEdit&&["draft","rejected"].includes(currentEdit.status)?()=>removeDraft(currentEdit):undefined}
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
                        router.push(action === "draft" || !action ? pageUrl(`/studio/new?edit=${r.post.id}`) : pageUrl("/studio/posts"));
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
              {pathname.startsWith("/strategy") && <div className="tabs strategy-tabs"><Link className={pathname === "/strategy" ? "on" : ""} href="/strategy">今月の戦略</Link><Link className={pathname === "/strategy/briefs" ? "on" : ""} href="/strategy/briefs">制作ラフ</Link></div>}
              {pathname.startsWith("/settings") && <div className="tabs"><Link href="/settings" className={pathname === "/settings" ? "on" : ""}>SNS接続・設定</Link><Link href="/settings/profile" className={pathname === "/settings/profile" ? "on" : ""}>共通プロフィール</Link></div>}
              {pathname === "/settings" && canConnect && <WorkspaceName key={data.workspace.id} name={data.workspace.name} onSaved={load}/>}
              {pathname === "/settings" && managePolicy && <ReportSettingsForm key={data.workspace.id}/>}
              {pathname === "/settings/profile" && <BusinessProfileForm key={data.workspace.id} profile={data.workspace.profile} canEdit={edit} onSaved={load} onDirtyChange={setDirty}/>}
              {pathname === "/strategy/briefs" && (
                <CampaignPlanner
                  key={`${data.workspace.id}-${accountId}-${query.get("campaign")||""}-${query.get("planMonth")||""}-${query.get("planSlot")||""}`}
                  planMonth={query.get("planMonth")}
                  planSlotId={query.get("planSlot")}
                  state={data}
                  accountId={accountId}
                  canEdit={edit}
                  onSaved={load}
                  onDirtyChange={setDirty}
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
                    <Calendar plans={accountPlans}
                      posts={posts.filter(
                        (p) =>
                          (filter === "all" || p.status === filter) &&
                          (postKind === "all" || (postKind === "story" ? p.placement === "story" : p.placement !== "story" && (postKind === "reel" ? p.format === "video" : p.format !== "video"))) &&
                          p.title.includes(search),
                      )}
                    />
                  ) : (
                    <div className="table-scroll responsive-post-table">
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
                                    <MediaThumbnail media={p.media[0]} video={p.format === "video"}/>

                                    <div>
                                      <b>{p.title || "タイトル未設定"}</b>
                                      <MediaFiles post={p} workspaceId={data.workspace.id}/>
                                      {p.lastError && <small>{p.lastError}</small>}
                                      {p.placement === "story" && <small>{p.storyExpired ? "公開終了" : "ストーリーズ"}</small>}
                                    </div>
                                  </div>
                                </td>
                                <td data-label="形式" className="post-format-cell">{p.placement === "story" ? "ストーリーズ" : formatLabel(platform, p.format)}</td>
                                <td data-label="状態">
                                  <Badge status={p.status} />
                                </td>
                                <td data-label="公開日時">{date(p.publishedAt || p.scheduledAt)}</td>
                                <td data-label={platform === "tiktok" ? "再生数" : "リーチ"}>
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
                                <td data-label={instagramContext ? "保存／返信" : "いいね"}>
                                  {fmt(
                                    latestPostMetric(
                                      metrics,
                                      p.id,
                                      instagramContext ? p.placement === "story" ? "replies" : "saved" : "likes",
                                    ),
                                  )}
                                </td>
                                <td data-label="操作">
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
                                        href={`/studio/approvals?post=${p.id}`}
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
                                    {edit&&["draft","rejected"].includes(p.status)&&<button type="button" className="text-button danger" disabled={busy} onClick={()=>void removeDraft(p)}>下書きを削除</button>}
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
                      {!posts.some(p=>["scheduled","pending_approval","draft"].includes(p.status)) && (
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
                            router.replace(pageUrl(`/studio/approvals?post=${p.id}`));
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
                            controls muted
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
                        修正内容・確認メモ{" "}
                        <span>差し戻すときは理由を入力してください</span>
                      </label>
                      <textarea
                        id="approval-message"
                        maxLength={1000}
                        rows={3}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="確認した内容や修正してほしい点を記入"
                      />
                      {(data.role === "operator" || chosen.status === "rejected") &&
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
                  <section className="panel learning-reference"><h2>今月の投稿の内訳</h2><p className="note">{classificationEvidence(data,accountId,day(new Date()).slice(0,7)).classified}件を分類済み。分類した内容は運用計画と振り返りのAI提案に参照します</p><div className="learning-topics">{classificationEvidence(data,accountId,day(new Date()).slice(0,7)).topics.map(topic=><span key={topic.topic}>{topic.topic} <b>{topic.count}件</b></span>)}</div></section>
                  <InsightBreakdown posts={posts} metrics={metrics} platform={platform} range={range} />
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
                    {edit && <ClassifyPostsButton accountId={accountId} onSaved={load} disabled={busy}/>}
                    <div className="table-scroll responsive-post-table">
                      <table>
                        <thead>
                          <tr>
                            <th>投稿</th><th>内容の分類・目的</th>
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
                                  reportNow - range * 86400000,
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
                                    <MediaThumbnail media={p.media[0]} video={p.format === "video"}/>
                                    <div>
                                      <b>{p.title}</b>
                                      <small>{date(p.publishedAt)}</small>
                                      <MediaFiles post={p} workspaceId={data.workspace.id}/>
                                    </div>
                                  </div>
                                </td>
                                <td data-label="分類"><ClassificationEditor industry={accountPlans.find(plan=>plan.month===day(new Date(p.publishedAt!)).slice(0,7))?.selections?.industry||data.workspace.profile?.industry} goal={accountPlans.find(plan=>plan.month===day(new Date(p.publishedAt!)).slice(0,7))?.selections?.goal} post={p} canEdit={edit} onSaved={load}/></td>
                                {metricKeys.map((key) => (
                                  <td key={key} data-label={metricLabels[key]}>
                                    {fmt(latestPostMetric(metrics, p.id, key))}
                                  </td>
                                ))}
                                {instagramContext && (
                                  <td data-label="保存率">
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
                        : "投稿別の指標と、受け取った日ごとの増分を保存しています。SNSが提供しない指標は「—」で表示します。"}
                    </p>
                  </section>

                </>
              )}

              {pathname === "/settings" && !!data.workspace.id && (
                <>
                  <section className="panel"><h2>素材の保存</h2><p>投稿用の画像・動画は、公開成功から7日後以降に自動削除します</p><p className="note">下書き・確認待ち・予約済み・失敗した投稿の素材は保持します。必要な素材は投稿一覧の「素材を保存」からダウンロードしてください。同じ素材を複数の投稿で使っている場合は、すべての公開完了後まで保持します。SNS上の投稿・文章・分析データは削除しません</p></section>
                  <details className="panel sync-history"><summary>同期履歴</summary>
                    <div className="section-title">
                      <h2>直近の同期</h2>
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
                          <span>{date(r.startedAt)} {r.source === "manual" ? "· 手動" : r.source === "scheduled" ? "· 自動" : ""}</span>
                          <b>
                            {r.status === "success"
                              ? "保存完了"
                              : r.status === "partial"
                                ? "一部未取得"
                                : r.status === "running"
                                  ? <SignalLoader size="inline" />
                                  : "保存失敗"}
                          </b>
                          <span>{r.counts&&`投稿 ${r.counts.imported}件 · 指標 ${r.counts.metrics}件 · 未取得 ${r.counts.unavailable}件`}{r.error&&` ${r.error}`}</span>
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
                  </details>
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
                    <label className="toggle-row" aria-label="公開前の承認を必須にする">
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
              {pathname.startsWith("/settings") && !data.workspace.id && <Empty text="担当するワークスペースがまだありません。運営管理者による割り当てをお待ちください。" />}

              {pathname === "/strategy" && (
                <StrategyPlanner
                  state={data}
                  initialSlotId={query.get("slot")||undefined}
                  profile={data.workspace.profile}
                  workspaceId={data.workspace.id}
                  learning={classificationEvidence(data,accountId)}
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
                <MonthlyReports onDirtyChange={setDirty} accountId={accountId} manage={managePolicy} initialMonth={query.get("month")||undefined} onRefresh={load} key={`${data.workspace.id}-${accountId}-${query.get("month")||""}`}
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
  const [now]=useState(()=>Date.now());
  const end = day(new Date(now));
  const start = day(new Date(now - (range - 1) * 86400000));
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
  const [now]=useState(()=>Date.now());
  const values = metrics
    .filter(
      (m) =>
        !m.postId &&
        m.key === key &&
        m.period === "day" &&
        m.measuredOn >= day(new Date(now - (range - 1) * 86400000)),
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
  onDelete,
  profileColors,
  revisionRequested,
  reviewEvents,
  creativeBrief,
  storyEnabled,
  accountId,
  accountName,
  socialName,
  publishingEnabled,
  frequentTags,
  platform,
  onDirtyChange,
  initial,
  plannedSlot,
  planMonth,
  approvalRequired,
  busy,
  onSave,
}: {
  onDelete?:()=>Promise<void>;
  profileColors?:string[];
  frequentTags:string[];
  revisionRequested: boolean;
  reviewEvents: State["events"];
  storyEnabled: boolean;
  accountId: string;
  accountName: string;
  socialName: string;
  publishingEnabled: boolean;
  platform: "instagram" | "facebook" | "tiktok";
  onDirtyChange: (dirty: boolean) => void;
  initial?: Post;
  creativeBrief?: Campaign;
  plannedSlot?: StrategySlot;
  planMonth?: string;
  approvalRequired: boolean;
  busy: boolean;
  onSave: (p: Partial<Post>&{message?:string}, action?: string) => Promise<void>;
}) {
  const content = contentFor(platform);
  const [revisionMessage,setRevisionMessage]=useState("");
  const [videoScript] = useState(initial?.videoScript || "");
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
    plannedSlot && (!initial || ["draft", "rejected", "failed"].includes(initial.status)) ? `${plannedSlot.date}T${plannedSlot.time || "12:00"}` : initial?.scheduledAt ? localInput(initial.scheduledAt) : "",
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
  function payload(): Partial<Post>&{message?:string} {
    return {
      message:revisionMessage,
      id: initial?.id,
      accountId,
      title,
      caption,
      ...(plannedSlot && planMonth ? {planRef:{month:planMonth,slotId:plannedSlot.id}} : {}),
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
      const selected = Array.from(files);
      const maxFiles = placement !== "story" && format !== "video" ? 10 : 1;
      if (media.length + selected.length > maxFiles) throw new Error(`メディアは${maxFiles}件まで追加できます`);
      for (const file of selected) {
        if (file.size > (format === "video" ? 100 : 25) * 1024 * 1024) throw new Error(format === "video" ? "動画は100MB以内で選択してください" : "画像は1枚25MB以内で選択してください");
        if (!(format === "video" ? ["video/mp4"] : ["image/jpeg","image/png"]).includes(file.type)) throw new Error("ファイル形式を確認してください");
      }
      const additions: Media[] = [];
      for (const file of selected) {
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
        form.set("file", await prepareImage(file,placement === "story" || platform === "tiktok"));
        form.set("accountId",accountId);
        if (placement === "story") form.set("placement", "story");
        const response = await fetch("/api/upload", {
          method: "POST",
          body: form,
        });
        const value = await response.json();
        if (!response.ok) throw new Error(value.error);
        additions.push(value);
      }
      const combined = [...media, ...additions].slice(0, placement !== "story" && format !== "video" ? 10 : 1);
      setMedia(combined);
      if (placement !== "story" && format !== "video") setFormat(combined.length > 1 ? "carousel" : "image");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
    }
  }
  async function save(action?: string) {
    if(action==="submit"&&revisionRequested&&!revisionMessage.trim()){setError("修正した内容を入力してください");return}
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
        <h2>{initial?"投稿を編集":"投稿をつくる"}</h2>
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
        <label className="composer-type">投稿タイプ
          <select aria-label="投稿タイプ" value={platform === "instagram" ? placement === "story" ? `story-${format}` : format === "video" ? "reel" : "feed" : format === "video" ? "video" : "photo"} disabled={busy || uploading || aiBusy} onChange={e => {
            const next = e.target.value;
            const targetPlacement = next.startsWith("story-") ? "story" : "feed";
            const targetFormat = next === "reel" || next === "video" || next === "story-video" ? "video" : "image";
            if (media.length && (targetPlacement !== placement || (targetFormat === "video") !== (format === "video"))) {
              if (!confirm("投稿タイプを変更すると選択したメディアを外します。変更しますか？")) return;
              setMedia([]); setSlide(0);
            }
            setPlacement(targetPlacement);
            setFormat(targetFormat === "video" ? "video" : targetPlacement !== "story" && media.length > 1 && format !== "video" ? "carousel" : "image");
            setStudioDraft(undefined);
          }}>
            {platform === "instagram" ? <>
              <option value="feed">フィード（画像1〜10枚）</option>
              <option value="reel">リール（動画）</option>
              <option value="story-image" disabled={!storyEnabled}>ストーリーズ（画像）</option>
              <option value="story-video" disabled={!storyEnabled}>ストーリーズ（動画）</option>
            </> : <><option value="photo">写真（1〜10枚）</option><option value="video">動画</option></>}
          </select>
        </label>
        {format !== "video" && placement !== "story" && (
          <AIStudio
            colors={profileColors}
            accountId={accountId}
            campaignId={creativeBrief?.id}
            accountName={accountName}
            title={title}
            format={format}
            planMonth={creativeBrief?.month || planMonth}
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
        {format === "video" && videoScript && <details className="video-script-result"><summary>保存した撮影台本を見る</summary><p className="caption-text">{videoScript}</p></details>}
        <div className="field-label">
          メディア{" "}
          <span>
            {format === "video"
              ? placement === "story" ? "MP4（H.264／AAC）· 1本 · 3〜60秒 · 100MBまで" : "MP4（H.264／AAC）· 1本 · 3秒〜10分 · 100MBまで"
              : placement === "story" ? "JPEG / PNG · 画像1枚 · 自動調整 · 元画像25MBまで" : "JPEG / PNG · 画像1〜10枚 · 自動調整 · 元画像1枚25MBまで"}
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
                    const remaining = media.filter((x) => x.id !== m.id);
                    setMedia(remaining);
                    if (placement !== "story" && format !== "video") setFormat(remaining.length > 1 ? "carousel" : "image");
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
          {media.length < (placement !== "story" && format !== "video" ? 10 : 1) && (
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
            multiple={placement !== "story" && format !== "video"}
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
        {frequentTags.length>0&&<div className="frequent-tags"><small>よく使うタグ</small>{frequentTags.map(tag=><button type="button" className="button small" key={tag} disabled={busy||caption.includes(tag)} onClick={()=>setCaption(value=>value+"\n"+tag)}>{tag}</button>)}</div>}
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
          campaignId={creativeBrief?.id}
          month={creativeBrief?.month}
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
        {!!reviewEvents.length && <details className="review-history"><summary>確認・修正の履歴</summary>{reviewEvents.filter(e=>["submit","reject","approve"].includes(e.kind)).map(e=><div className="review-history-item" key={e.id}><b>{e.kind==="submit"?"公開承認を依頼":e.kind==="reject"?"修正依頼":"公開承認OK"}</b>{e.message&&<p className="caption-text">{e.message}</p>}</div>)}</details>}
        {revisionRequested&&<label>修正した内容<textarea maxLength={1000} value={revisionMessage} onChange={e=>setRevisionMessage(e.target.value)} placeholder="依頼された点にどう対応したかを記入"/></label>}
        {onDelete&&<button type="button" className="text-button danger" disabled={busy||uploading||aiBusy} onClick={()=>void onDelete()}>下書きを削除</button>}
        <div className="field-label">公開日時（未定でも下書き保存できます）</div>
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
          {!approvalRequired&&<label>
            <input
              type="radio"
              checked={when === "later"}
              onChange={() => setWhen("later")}
            />
            予約する
          </label>}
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
        {!media.length&&<p className="note">{format === "video" ? "動画を1本追加してください" : "画像を1枚以上追加してください"}</p>}
      </section>
      <aside className="preview-column">

        <div className={`instagram-preview social-preview preview-${platform}`}>
          <div className="preview-profile">
            <span className={`avatar social-logo social-logo-${platform}`}><img src={`/social/${platform}.png`} alt={socialName} width={32} height={32}/></span>
            <b>{accountName || socialName}</b>
            <span>•••</span>
          </div>
          {platform === "facebook" && (
            <div className="preview-caption">
              {caption}
            </div>
          )}
          <div className={`preview-image${placement === "story" ? " story-preview" : ""}`}>
            {media.length ? (
              <>
                {media[0]?.mime.startsWith("video/") ? (
                  <video
                    src={media[0].url}
                    controls muted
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
              {caption}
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
function Calendar({ posts,plans }: { posts: Post[];plans:StrategyPlan[] }) {
  const [offset, setOffset] = useState(0);
  const today = new Date(day(new Date())+"T12:00:00");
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
      {posts.some(p=>!p.scheduledAt&&!p.publishedAt&&["draft","rejected"].includes(p.status))&&<div className="undated-drafts"><h3>日付未定の下書き</h3>{posts.filter(p=>!p.scheduledAt&&!p.publishedAt&&["draft","rejected"].includes(p.status)).map(p=><Link key={p.id} href={`/studio/new?edit=${p.id}`} className="button small">{p.title||"タイトル未設定"}</Link>)}</div>}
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
                  {plans.flatMap(plan=>plan.slots.filter(slot=>slot.date===target&&!relatedPost(posts,plan.month,slot,plans)).map(slot=><Link className="calendar-post planned" key={slot.id} href={`/strategy?month=${plan.month}&slot=${slot.id}`}>{slot.title||"未作成の投稿"}</Link>))}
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
