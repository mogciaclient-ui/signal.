"use client";
import {monthCalendar,nextAvailableTime,slotOverdue} from "../lib/calendar";
import ProfileGrid from "./profile-grid";
import ImageCropper from "./image-cropper";
import ReelCoverEditor from "./reel-cover-editor";
import {jstDay} from "../lib/model";
import {confirmAction} from "./confirm-action";
import ProductionMemoCard,{CaptionMemo,useMemoJob} from "./production-memo-card";
import {memoType,replaceCaptionHook,parseProductionMemo,type ProductionMemo} from "../lib/production-memo";
import {AIConfigProvider,AIStatus} from "./ai-client";
import {studioReadiness} from "../lib/studio-readiness";
import PageHeading from "./page-heading";
import MediaUploadButton from "./media-upload-button";
import {displayError} from "../lib/display-error";
import {retirePostApprovals} from "../lib/post-approval";
import Image from "next/image";

import PostMetricsDialog from "./post-metrics-dialog";
import {readWorkspaceResponse} from "../lib/workspace-read";
import {MediaFiles,MediaThumbnail} from "./media-files";
import {prepareImage} from "./image-upload";
import {classificationEvidence} from "../lib/post-classification-view";
import SiteTrackingSettings from "./site-tracking-settings";
import BusinessProfileForm from "./business-profile";
import NotificationCenter from "./notification-center";
import { SignalLoader } from "../components/SignalLoader";
import { SidebarIcon } from "../components/SidebarIcon";
import { canDeleteFacebookPost } from "../lib/post-actions";
import CampaignPlanner from "./campaign-planner";
import { contentFor, formatLabel } from "../lib/social-content";
import InstagramComments from "./instagram-comments";
import InstagramAds from "./instagram-ads";
import { useCallback, useEffect, useRef, useState } from "react";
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
} from "./tiktok-settings";
import { uploadVideo } from "./video-upload";
import AccountSettings from "./account-settings";
import AccountSwitcher from "./account-switcher";
import {
  accountPlatform,
  publishingAvailable,
  plansForAccount,
  storedAccount,
  platformNames,
} from "../lib/accounts";
import AIStudio from "./ai-studio";
import DashboardOverview from "./dashboard-overview";
import SchedulePostDialog from "./schedule-post-dialog";
import {relatedPost} from "../lib/editorial-plan";
import type {StrategyPlan} from "../lib/model";
import MonthlyReports,{ReportSettingsForm} from "./monthly-reports";
import {useToastMessage} from "./toast";
import StrategyPlanner from "./strategy-planner";
import InsightReport from "./insight-report";
import { latestPostMetric } from "../lib/analytics";

type View = State & {
  role: Role;
  demo: boolean;
  zernioReady?: boolean;
  access?: Access;
  announcement?: Notice | null;
};
const labels: Record<string, string> = {
  draft: "下書き",
  pending_approval: "下書き",
  rejected: "下書き",
  scheduled: "予約済み",
  publishing: "投稿処理中",
  published: "公開済み",
  failed: "失敗",
};
const nav = [
  ["/dashboard", "⌂", "Today", "今日やること"],
  ["/strategy", "◎", "Strategy", "方針と投稿予定"],
  ["/studio/posts", "▤", "Studio", "制作・予約・公開"],
  ["/inbox", "✉", "Inbox", "確認・返信"],
  ["/insight", "⌁", "Insight", "数字と月次レポート"],
  ["/ads", "◇", "Ads", "計画・成果レポート"],
];
const fmt = (v: number | null, digits = 0) =>
  v === null
    ? <span title="SNSから数値をまだ取得していません">未取得</span>
    : v.toLocaleString("ja-JP", { maximumFractionDigits: digits });
const date = (v: string | null) =>
  v
    ? new Intl.DateTimeFormat("ja-JP", {
        year: "numeric",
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
  const r = !body && ["access","state"].includes(path) ? await readWorkspaceResponse(`/api/${path}`) : await fetch(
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
  if (!r.ok) {if(data.code==="REAUTH_REQUIRED")window.dispatchEvent(new Event("signal:reauth-required"));throw Object.assign(new Error(displayError(data.error||"読み込めませんでした")), { status: r.status,code:data.code });}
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
  const [checking,setChecking]=useState(false);
  const [dirty, setDirty] = useState(false);
  const composerSave=useRef<(()=>Promise<void>)|null>(null);
  const beforeNavigate=async()=>!dirty||await confirmAction("未保存の変更があります。別の画面を開きますか？",composerSave.current?{onSave:()=>composerSave.current!(),saveLabel:"下書き保存して移動"}:{});
  const [login, setLogin] = useState(false);
  const [reauthPath,setReauthPath]=useState<string|null>(null);
  const [menu, setMenu] = useState(false);
  const [pendingPath,setPendingPath]=useState<string|null>(null);
  const updateViewQuery=(name:string,value:string,fallback='')=>{const url=new URL(window.location.href);if(value===fallback)url.searchParams.delete(name);else url.searchParams.set(name,value);window.history.replaceState(null,'',url)};
  const filter=query.get('status')||'all',setFilter=(value:string)=>updateViewQuery('status',value,'all');
  const search=query.get('search')||'',setSearch=(value:string)=>updateViewQuery('search',value);
  const calendar=query.get('view')==='calendar';
  const setCalendar=(value:boolean)=>{const url=new URL(window.location.href);url.searchParams.set('view',value?'calendar':'list');window.history.replaceState(null,'',url)};
  const postKind=query.get('type')||'all',setPostKind=(value:string)=>updateViewQuery('type',value,'all');
  const postSort=query.get('sort')||'published-desc',setPostSort=(value:string)=>updateViewQuery('sort',value,'published-desc');
  const [, setSelected] = useState("");
  const [analysisPostId,setAnalysisPostId]=useState<string|null>(null);

  const [, setMessage] = useState("");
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
              approvalRequired: false,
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
      retirePostApprovals(result);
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
      if ((e as { status?: number }).status === 401){setData(null);setLogin(true);}
      else if((e as {status?:number}).status===403){setData(null);setError((e as Error).message);}
      else setError((e as Error).message);
    }
  }, []);
  const invalidateLoad=useCallback(()=>{loadRequest.current++},[]);
  useEffect(() => {
    void Promise.resolve().then(load);
    return () => { invalidateLoad(); };
  }, [load,invalidateLoad]);
  useEffect(()=>{const requireAuth=()=>setReauthPath(rawPathname);window.addEventListener('signal:reauth-required',requireAuth);return()=>window.removeEventListener('signal:reauth-required',requireAuth)},[rawPathname]);
  useEffect(()=>{const frame=requestAnimationFrame(()=>setPendingPath(null));return()=>cancelAnimationFrame(frame)},[pathname]);
  const loaded=Boolean(data);
  useEffect(()=>{
    if(!loaded||login)return;
    const refresh=()=>{if(!dirty&&document.visibilityState==='visible')void load()};
    const timer=setInterval(refresh,300000);window.addEventListener('focus',refresh);
    return()=>{clearInterval(timer);window.removeEventListener('focus',refresh)};
  },[loaded,login,dirty,load]);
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
        route.platform || (!route.platform && pathname === "/dashboard" && data.accounts.some(a=>!a.replacedBy&&accountPlatform(a)==="instagram") ? "instagram" : undefined),
        query.get("account"),
        preferredAccountId,
      )
    : "";
  useEffect(()=>{if(!route.platform||!accountId||accountId===preferredAccountId)return;const frame=requestAnimationFrame(()=>setAccountId(accountId));try{localStorage.setItem(`signal.account.${data?.workspace.id}`,accountId)}catch{/* Keep the selection in memory. */}return()=>cancelAnimationFrame(frame)},[route.platform,accountId,preferredAccountId,data?.workspace.id]);
  const account = data?.accounts.find((a) => a.id === accountId);
  const platform = route.platform || accountPlatform(data?.accounts.find(a=>a.id===preferredAccountId) || account);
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
  async function switchAccount(next: string) {
    if (next === accountId) return;
    if (
      dirty &&
      !(await confirmAction(
        "未保存の変更があります。変更を破棄してSNSアカウントを切り替えますか？",))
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
    for (const key of ["edit", "post", "planMonth", "planSlot", "selectPage", "ideaTitle"])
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
    data?.role === "approver" ||
    data?.role === "operator";
  const approve = data?.role === "admin" || data?.role === "owner" || data?.role === "approver";
  const managePolicy = data?.role === "admin" || data?.role === "operator";
  const canConnect = edit;
  async function connectSocial(platform: "instagram" | "facebook" | "tiktok", instagramMethod: "instagram_login" | "facebook_login" = "instagram_login", targetAccountId?: string,replace=false) {
    if (dirty && !(await confirmAction("保存していない変更があります。SNSの接続画面へ移動しますか？"))) return;
    setBusy(true); setError("");
    try {
      const result = await api("connections/start", { platform, ...(platform === "instagram" ? { instagramMethod } : {}), ...(targetAccountId ? { accountId: targetAccountId,replace } : {}) });
      window.location.assign(result.authUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "SNSの接続を開始できませんでした");
      setBusy(false);
    }
  }
  async function verifyConnection(id: string) {
    setChecking(true); setError("");
    try { const result=await api("connections/check",{accountId:id}); setNotice(result.check.message); await load(); }
    catch(e) { setError((e as Error).message); } finally { setChecking(false); }
  }
  async function deleteFacebookPost(post: Post) {
    if (!(await confirmAction(`「${post.title || "タイトル未設定"}」をFacebookから削除しますか？\n投稿とコメント・リアクションが削除されます。この操作は取り消せません。`))) return;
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
  if (login) return <Login onSuccess={async()=>{router.replace("/dashboard");await load();}} />;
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
      : pathname === "/studio/new"
          ? "new"
          : "posts";
  async function removeDraft(post:Post){if(!(await confirmAction("この下書きを削除しますか？")))return;setBusy(true);setError("");try{await api(`posts/${post.id}/delete-draft`,{version:post.version});await load();router.push(pageUrl("/studio/posts"));setNotice("下書きを削除しました")}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
  const currentEdit = posts.find((p) => p.id === query.get("edit"));
  const plannedSlot = accountPlans
    .find((p) => p.month === query.get("planMonth"))
    ?.slots.find((s) => s.id === query.get("planSlot"));
  const tabs = (
    <div className="tabs">
      <Link className={currentTab === "new" ? "on" : ""} href="/studio/new">
        新規作成
      </Link>

      <Link className={currentTab === "posts" ? "on" : ""} href="/studio/posts">
        投稿一覧
      </Link>
    </div>
  );
  return (
    <SocialNavigationContext.Provider
      value={{ platform, accountId: scopedAccount,beforeNavigate }}
    >
      <AIConfigProvider key={data?.workspace.id||"workspace"}><div className="app" data-platform={platform}>
        <aside className={`sidebar ${menu ? "expanded" : ""}`}>
          <Link href="/dashboard" className="brand">
            <Image src="/signal-mark.svg" alt=""  width={40} height={40} priority sizes="40px"/>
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
              data.access.workspaces.length > 1 && (
                <label className="workspace-switch">
                  <select
                    aria-label="会社を切り替える"
                    value={data.workspace.id}
                    disabled={busy || !data.access.workspaces.length}
                    onChange={async (e) => {
                      if (
                        dirty &&
                        !(await confirmAction(
                          "未保存の変更を破棄して担当先を切り替えますか？",))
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
              {nav.filter(([href]) => href!=="/inbox"&&href!=="/ads" || href==="/inbox"&&platform==="instagram" || href==="/ads"&&["instagram","facebook"].includes(platform)).map(([href, icon, en, ja]) => (
                <Link
                  key={href}
                  href={href}
                  onClick={async e => {e.preventDefault();if(!(await beforeNavigate()))return;setMenu(false);setPendingPath(href);router.push(pageUrl(href))}}
                  className={`nav-link ${(pendingPath||active) === href ? "active" : ""}`}
                >
                  <span className="nav-icon"><SidebarIcon path={href} fallback={icon} /></span>
                  <span>
                    <b>{en}<span className="nav-title-dot" aria-hidden="true">.</span></b>
                    <small>{ja}</small>
                  </span>
                </Link>
              ))}
            </nav>
            {data?.access?.admin && (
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

              <button type="button" className="text-button sidebar-logout" disabled={busy} onClick={async()=>{
                if(dirty&&!(await confirmAction('未保存の変更を破棄してログアウトしますか？')))return;
                setBusy(true);setError('');
                try{await api('logout',{});setData(null);setDirty(false);setLogin(true);window.location.replace('/');}
                catch(error){setError((error as Error).message);setBusy(false);}
              }}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 4H4v16h5M13 8l4 4-4 4M8 12h13"/></svg>ログアウト</button>
            </div>
          </div>
        </aside>
        <main className={`main ${pathname === "/insight" ? "analysis-main" : ""}`}>
          {data?.announcement?.message && <aside className="notice-banner" aria-label="運営からのお知らせ">
            <b>運営からのお知らせ</b>
            <p>
              {data?.announcement?.message || "現在、お知らせはありません。"}
            </p>
          </aside>}
          <PageHeading className={pathname==="/dashboard"?"dashboard-page-header":pathname==="/insight"?"insight-hidden-header":""} label={pathname==="/operator"?"OPERATOR":`${data?.workspace.name||''} · ${socialName.toUpperCase()}`} title={pathname==="/operator"?"運営管理":pathname==="/review"?"月次レポート":pathname.startsWith("/settings")?"Settings":pathname.startsWith("/strategy")?"Strategy":pathname.startsWith("/studio")?"Studio":nav.find(([href])=>href===active)?.[2]||"Today"} subtitle={pathname==="/operator"?"お知らせ・担当先":pathname==="/review"?"数字と月次レポート":pathname.startsWith("/settings")?"設定・アカウント接続":nav.find(([href])=>href===active)?.[3]||"今日やること"} actions={<>
            {data && pathname!=="/insight" && <NotificationCenter state={data}/>}
            {pathname === "/dashboard" ? (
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
                  <Link className={pathname==="/dashboard"?"button":"button primary"} href="/studio/new">
                    ＋ 新規投稿
                  </Link>
                )}
              </div>
            ) : null}

          </>}/>
          {data&&<AIStatus/>}
          {pendingPath&&<div role="status" className="navigation-loading"><SignalLoader size="section"/></div>}
          {pathname.startsWith("/studio")&&tabs}
          {reauthPath===rawPathname&&data&&<div className="alert" role="alert"><p>安全のため、この設定を変更する前に本人確認してください</p><button type="button" className="button primary" onClick={()=>setLogin(true)}>メール・パスワードでログインし直す</button><button type="button" className="text-button" onClick={()=>setReauthPath(null)}>閉じる</button></div>}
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
          {!data && error.startsWith("Signalの契約は停止中") ? <section className="empty-state" role="alert"><h2>Signalの利用を停止しています</h2><p>{error}</p><p>契約の再開後も、停止前の予約は内容を確認して再予約してください</p><button onClick={()=>void load()}>契約の状態を再確認</button></section> : !data ? (
            <SignalLoader key={error ? "error" : "loading"} size="page" error={error ? {code:"WORKSPACE_LOAD_FAILED"} : null} onRetry={() => void load()} />
          ) : (
            <>
              {pathname === "/inbox" && (
                <>
                  {instagramContext && account ? (
                    <InstagramComments
                      key={`${data.workspace.id}-${accountId}`}
                      accountId={accountId}
                      localPosts={posts}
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
              {pathname === "/ads" &&
                (["instagram","facebook"].includes(platform) && account ? (
                  <InstagramAds strategy={accountPlans.find(p=>p.month===jstDay().slice(0,7))} platform={platform as "instagram"|"facebook"} accountName={account.username} canConnect={canConnect} canEdit={edit} plans={account.adsPlans||[]} evidence={account.adsEvidence}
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
                pathname !== "/ads" && (
                  <div className="notice-banner platform-notice">
                    <b>{socialName}</b>
                    <p>
                      計画・制作・下書き保存が利用できます。実投稿・分析データの同期は連携準備中です。
                    </p>
                  </div>
                )}
              {(pathname==="/dashboard"||pathname==="/strategy")&&(!data.workspace.profile?.name||!data.workspace.profile?.services)&&<aside className="alert onboarding-guide"><b>はじめに、会社の情報を設定しましょう</b><p>共通プロフィールを入れるとAIの提案が具体的になります</p><ol><li><Link href="/settings/profile">会社プロフィールを入力</Link></li><li><Link href="/settings">SNSの接続を確認</Link></li><li><Link href="/strategy">方針と投稿予定を決める</Link></li></ol></aside>}
              {pathname === "/dashboard" && (
                <>

                  {(posts.some(p=>p.status==="failed") || account?.status!=="connected") && <div className="dashboard-notice" role="status">{account?.status!=="connected"?<Link className="button" href="/settings">アカウントの接続を確認 →</Link>:<Link className="button" href="/studio/posts">公開できなかった投稿が{posts.filter(p=>p.status==="failed").length}件あります →</Link>}</div>}
                  <DashboardOverview key={`${data.workspace.id}-${accountId}`} accountId={accountId} stateVersion={data} canEdit={edit} onRefresh={load}/>
                </>
              )}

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

              {pathname.startsWith("/studio") &&
                currentTab === "new" &&
                (edit ? (
                  <Composer
                    key={`${platform}-${accountId}-${currentEdit?.id || plannedSlot?.id || query.get("ideaTitle") || "new"}`}
                    accountId={accountId}
                    accountName={account?.username || ""}
                    socialName={socialName}
                    publishingEnabled={supported}
                    registerSave={handler=>{composerSave.current=handler}}
                    posts={posts}
                    onRefresh={load}
                    frequentTags={[...new Set(posts.flatMap(p=>p.caption.match(/#[\p{L}\p{N}_]+/gu)||[]))].slice(0,12)}
                    profileEmpty={!data.workspace.profile?.name||!data.workspace.profile?.services}
                    profileColors={data.workspace.profile?.colors}
                    storyEnabled={account?.provider === "zernio"}
                    platform={platform}
                    onDirtyChange={setDirty}
                    initial={currentEdit}
                    ideaTitle={query.get("ideaTitle")?.slice(0,200)}
                    creativeBrief={data.workspace.strategies?.flatMap(p=>p.campaigns || []).find(c=>c.id===currentEdit?.campaignId)}
                    planMemoJob={accountPlans.find(p=>p.month===query.get("planMonth"))?.productionMemoJob}
                    plannedSlot={plannedSlot}
                    occupiedTimes={[...posts.filter(p=>p.id!==currentEdit?.id&&p.scheduledAt).map(p=>p.scheduledAt!),...accountPlans.flatMap(p=>p.slots.filter(s=>s.id!==plannedSlot?.id&&s.date).map(s=>`${s.date}T${s.time||p.cadence?.time||"12:00"}:00+09:00`))]}
                    suggestedAt={accountPlans.flatMap(p=>p.slots.filter(s=>!s.sourcePostId&&s.basis!=="published"&&!relatedPost(posts,p.month,s,accountPlans)).map(s=>s.date?`${s.date}T${s.time||p.cadence?.time||"20:00"}`:"")).filter(at=>at&&Date.parse(at+":00+09:00")>new Date().getTime()).sort()[0]}
                    planMonth={query.get("planMonth") || undefined}
                    planOptions={accountPlans.flatMap(plan=>plan.slots.filter(slot=>!slot.sourcePostId&&slot.basis!=="published"&&!relatedPost(posts,plan.month,slot,accountPlans)).map(slot=>({value:`planMonth=${plan.month}&planSlot=${slot.id}`,label:`${slot.date} · ${slot.title}${slotOverdue(slot)?" · 予定日を過ぎています":""}`})))}
                    onPlanChange={value=>router.push(pageUrl(`/studio/new${value?'?'+value:''}`))}
                    busy={busy}
                    onSave={async (input, action) => {
                      setBusy(true);
                      setError("");
                      try {
                        const r = await api("posts", { ...input, action:action==="draft-navigation"?undefined:action });
                        setNotice(
                          r.warning ||
                            (action === "schedule"
                                ? "予約を保存しました。"
                                : "下書きを保存しました。"),
                        );
                        await load();
                        if(action!=="draft-navigation")router.push(action === "draft" || !action ? pageUrl(`/studio/new?edit=${r.post.id}`) : pageUrl("/studio/posts"));
                      } catch (e) {
                        setError((e as Error).message);throw e;
                      } finally {
                        setBusy(false);
                      }
                    }}
                  />
                ) : (
                  <Empty text="投稿を作成する権限がありません。" />
                ))}

              {pathname.startsWith("/settings") && <div className="tabs"><Link href="/settings" className={pathname === "/settings" ? "on" : ""}>SNS接続・設定</Link><Link href="/settings/profile" className={pathname === "/settings/profile" ? "on" : ""}>共通プロフィール</Link><Link href="/settings/tracking" className={pathname === "/settings/tracking" ? "on" : ""}>サイトの成果計測</Link></div>}
              {pathname === "/settings" && (<>
                  <AccountSettings checking={checking}
                    key={`${data.workspace.id}-${platform}-${query.get("addAccount")||""}`}
                    startAdding={query.get("addAccount")==="1"}
                    workspaceName={data.workspace.name}
                    selectedPlatform={platform}
                    onConnect={(social, method, id, replace) => void connectSocial(social, method, id,replace)}
                    limits={data.workspace.accountLimits}
                    limitError={data.workspace.accountLimitError}
                    accounts={data.accounts}
                    demo={data.demo}
                    canConnect={canConnect}
                    busy={busy}
                    zernioReady={!!data.zernioReady}
                    onImport={() => void importConnections()}
                    onSync={(id) => void sync(id)}
                    onVerify={(id) => void verifyConnection(id)}
                  />
              </>)}
              {pathname === "/settings" && managePolicy && <ReportSettingsForm key={data.workspace.id}/>}
              {pathname === "/settings/tracking" && <SiteTrackingSettings key={`${data.workspace.id}-${accountId}`} accountId={accountId}/>}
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
                      <select hidden={calendar} aria-label="投稿の並べ替え" value={postSort} onChange={e=>setPostSort(e.target.value)}>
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
                    <Calendar plans={accountPlans} accountId={accountId} platform={platform} canEdit={edit} onRefresh={load}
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
                                onPointerUp={e=>{if(e.button!==0||(e.target as Element).closest("a,button,input,video,summary,details")||window.getSelection()?.toString())return;setAnalysisPostId(p.id)}}
                                className={
                                  p.status === "failed" ? "failed-row" : ""
                                }
                              >
                                <td>
                                  <div className="post-title">
                                    <MediaThumbnail media={p.media.find(m=>m.mime.startsWith("image/"))||p.media[0]} video={p.format === "video"} label={p.placement==="story"?"ストーリーズ":p.format==="video"?platform==="instagram"?"リール":"動画":"画像なし"}/>

                                    <div>
                                      <button type="button" className="post-title-button" onClick={()=>setAnalysisPostId(p.id)}>{p.title || "タイトル未設定"}</button>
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
                                      <button type="button" className="button small" onClick={()=>setAnalysisPostId(p.id)}>分析</button>
                                    ) : edit && p.status !== "publishing" ? (
                                      <Link
                                        className="button small primary"
                                        href={`/studio/new?edit=${p.id}`}
                                      >
                                        編集
                                      </Link>
                                    ) : null}
                                    {edit&&["draft","rejected"].includes(p.status)&&<button type="button" className="icon-button post-draft-delete" title="下書きを削除" aria-label={`${p.title||"タイトル未設定"}の下書きを削除`} disabled={busy} onClick={()=>void removeDraft(p)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg></button>}
                                  {canDeleteFacebookPost(account, p, data.role) && (
                                      <button className="text-link post-delete" disabled={busy} onClick={() => deleteFacebookPost(p)}>投稿を削除</button>
                                    )}
                                    {p.status === "scheduled" &&
                                      edit &&
                                      (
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
                                      (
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
                      {!posts.some(p=>(filter==="all"||p.status===filter)&&(postKind==="all"||(postKind==="story"?p.placement==="story":p.placement!=="story"&&(postKind==="reel"?p.format==="video":p.format!=="video")))&&(p.title+p.caption).includes(search)) && (
                        <Empty text={posts.length?"条件に一致する投稿はありません。":"まだ投稿がありません。新規作成から投稿を追加してください。"} />
                      )}
                    </div>
                  )}
                  <footer className="table-footer">
                    {posts.length} 件の投稿
                    <span>指標は取得済みの最新累計です。</span>
                  </footer>
                </section>
              )}
              {pathname === "/insight" && <InsightReport key={`${data.workspace.id}-${accountId}`} state={data} accountId={accountId} canEdit={edit} onRefresh={load}/>}

              {pathname === "/settings" && !!data.workspace.id && (
                <>
                  <section className="panel"><h2>素材の保存</h2><p>投稿用の画像・動画は、公開成功から7日後以降に自動削除します</p><p className="note">下書き・予約済み・失敗した投稿の素材は保持します。必要な素材は投稿一覧の「素材を保存」からダウンロードしてください。同じ素材を複数の投稿で使っている場合は、すべての公開完了後まで保持します。SNS上の投稿・文章・分析データは削除しません</p></section>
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

                </>
              )}
              {pathname.startsWith("/settings") && !data.workspace.id && <Empty text="担当する会社がまだありません。運営管理者による割り当てをお待ちください。" />}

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
                  key={`${data.workspace.id}-${platform}-${accountId}`}
                  accountId={account?.id}
                  onDirtyChange={setDirty}
                  onRefresh={load}
                  plans={accountPlans}
                  canEdit={edit && (!!accountId || platform === "instagram")}
                  connected={!!account && account.status === "connected"}
                  onDelete={async plan=>{const result=await api("strategy/delete",{accountId:accountId||undefined,month:plan.month,revision:plan.revision});await load();return result}}
                  onSave={async (plan) => {
                    const result = await api("strategy", {
                      ...plan,
                      accountId: accountId || undefined,
                    });
                    await load();
                    if(result.localOnly)setNotice("ローカルの確認用として保存しました。本番の計画は変更していません");
                    return result.plan;
                  }}
                />
              )}
              {pathname === "/operator" && data.access?.admin && (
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
          {analysisPostId&&posts.find(p=>p.id===analysisPostId)&&<PostMetricsDialog post={posts.find(p=>p.id===analysisPostId)!} metrics={metrics} platform={platform} onClose={()=>setAnalysisPostId(null)}/>}
        </main>
      </div>
    </AIConfigProvider></SocialNavigationContext.Provider>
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
function whenIsPast(at:string,now:number){const value=Date.parse(at+":00+09:00");return !Number.isFinite(value)||value<=now}
function Composer({
  registerSave,
  posts,
  onRefresh,
  profileEmpty,
  profileColors,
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
  ideaTitle,
  plannedSlot,
  planMemoJob,
  suggestedAt,
  occupiedTimes,
  planMonth,
  planOptions,
  onPlanChange,
  busy,
  onSave,
}: {
  registerSave:(handler:(()=>Promise<void>)|null)=>void;
  posts:Post[];
  onRefresh:()=>Promise<void>;
  profileEmpty?:boolean;
  profileColors?:string[];
  frequentTags:string[];
  storyEnabled: boolean;
  accountId: string;
  accountName: string;
  socialName: string;
  publishingEnabled: boolean;
  platform: "instagram" | "facebook" | "tiktok";
  onDirtyChange: (dirty: boolean) => void;
  initial?: Post;
  ideaTitle?:string;
  creativeBrief?: Campaign;
  plannedSlot?: StrategySlot;
  planMemoJob?: import("../lib/production-memo").MemoJob;
  suggestedAt?:string;
  occupiedTimes:string[];
  planMonth?: string;
  planOptions:{value:string;label:string}[];
  onPlanChange:(value:string)=>void;
  busy: boolean;
  onSave: (p: Partial<Post>&{message?:string;topic?:string}, action?: string) => Promise<void>;
}) {
  const content = contentFor(platform);
  const [productionMemo,setProductionMemo]=useState<ProductionMemo|undefined>(initial?.productionMemo||plannedSlot?.brief);
  const [shotChecks,setShotChecks]=useState<string[]>(initial?.shotChecks||[]);
  const [captionFocused,setCaptionFocused]=useState(false);
  const [memoPostId,setMemoPostId]=useState(initial?.id);
  const [memoPostVersion,setMemoPostVersion]=useState(initial?.version);
  const memoMonth=planMonth||initial?.planRef?.month||jstDay().slice(0,7);
  const memoTask=useMemoJob(initial?.productionMemoJob||planMemoJob,async r=>{const result=r.post?.productionMemo||r.plan?.slots.find(s=>s.id===plannedSlot?.id)?.brief;if(result){setProductionMemo(result);setShotChecks(current=>current.filter(s=>result.reel?.shotList.includes(s)))}if(r.post){setMemoPostId(r.post.id);setMemoPostVersion(r.post.version)}},`${accountId}:${memoMonth}:${initial?.id||plannedSlot?.id||"new"}`);
  const [revisionMessage]=useState("");
  const [videoScript] = useState(initial?.videoScript || "");
  const [title, setTitle] = useState(
    initial?.title || plannedSlot?.title || ideaTitle || "",
  );
  const topic=initial?.classification?.topic||"";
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
  const [confirmedPreview,setConfirmedPreview]=useState("");
  const [reelCover,setReelCover]=useState<Media|undefined>(initial?.reelCover);
  const previewSignature=JSON.stringify([media.map(m=>m.id),reelCover?.id]);
  const [tiktok, setTikTok] = useState<TikTokOptions>(() => ({
    ...blankTikTok,
    ...initial?.tiktok,
    previewConfirmed: false,
    consentGiven: false,
  }));
  const [tiktokValid, setTikTokValid] = useState(false);
  const [originalAt] = useState(() =>
    plannedSlot?.date && (!initial || ["draft", "rejected", "failed"].includes(initial.status)) ? `${plannedSlot.date}T${plannedSlot.time || "12:00"}` : initial?.scheduledAt ? localInput(initial.scheduledAt) : suggestedAt || localInput(new Date(Date.now()+86400000).toISOString()).slice(0,10)+"T20:00",
  );
  const [at,setAt]=useState(()=>slotOverdue({date:originalAt.slice(0,10),time:originalAt.slice(11,16)})?nextAvailableTime(originalAt,occupiedTimes):originalAt);
  const dateAdjusted=originalAt!==at&&slotOverdue({date:originalAt.slice(0,10),time:originalAt.slice(11,16)});
  const [clock,setClock]=useState(()=>Date.now());
  useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),15000);return()=>clearInterval(timer)},[]);
  const pastDate=whenIsPast(at,clock);
  const [when, setWhen] = useState<"now" | "later">("later");
  const designSnapshot = JSON.stringify({
    productionMemo,shotChecks,memoPostId,memoPostVersion,memoJob:memoTask.job,
    videoScript,
    topic,
    title,
    caption,
    format,
    placement,
    media,
    reelCover,
    at,
    when,
    studioDraft,
    tiktok,
  });
  const initialSnapshot = useRef(designSnapshot);
  const recoveryKey=`signal.studio.v1.${accountId}.${initial?.id||`${planMonth||''}.${plannedSlot?.id||'new'}`}`;
  const [recovery,setRecovery]=useState<{title:string;caption:string;format:Post['format'];at:string;when?:"now"|"later";media?:Media[];placement?:"feed"|"story";reelCover?:Media;studioDraft?:StudioDraft;productionMemo?:ProductionMemo;shotChecks?:string[];memoPostId?:string;memoPostVersion?:number;memoJob?:{id:string;status:string;percent:number;error?:string}}|null>(null);
  useEffect(()=>{let frame=0;try{const raw=sessionStorage.getItem(recoveryKey);if(raw){const value=JSON.parse(raw);if(typeof value.title==='string'&&typeof value.caption==='string')frame=requestAnimationFrame(()=>setRecovery(value))}}catch{/* Browser storage may be unavailable. */}return()=>cancelAnimationFrame(frame)},[recoveryKey]);
  useEffect(()=>{const persist=()=>{if(designSnapshot===initialSnapshot.current)return;try{sessionStorage.setItem(recoveryKey,JSON.stringify({title,caption,format,at,when,media,placement,reelCover,studioDraft,productionMemo,shotChecks,memoPostId,memoPostVersion,memoJob:memoTask.job}))}catch{/* Browser storage may be unavailable. */}};persist();window.addEventListener('pagehide',persist);return()=>{persist();window.removeEventListener('pagehide',persist)}},[designSnapshot,recoveryKey,title,caption,format,at,when,media,placement,reelCover,studioDraft,productionMemo,shotChecks,memoPostId,memoPostVersion,memoTask.job]);
  useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(designSnapshot!==initialSnapshot.current){e.preventDefault();e.returnValue=''}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[designSnapshot]);

  useEffect(() => {
    onDirtyChange(designSnapshot !== initialSnapshot.current);
  }, [designSnapshot, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors,setFieldErrors]=useState<ReturnType<typeof studioReadiness>>({});
  const [slide, setSlide] = useState(0);
  const [previewMode,setPreviewMode]=useState<"post"|"grid">("post");
  const input = useRef<HTMLInputElement>(null);
  const timeInput = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const hashtags = (caption.match(/#[^\s#]+/gu) || []).length;
  const valid =
    media.length >= (format === "carousel" ? 2 : 1) &&
    [...caption].length <= 2200 &&
    hashtags <= 5;
  const readyToFinalize=valid&&publishingEnabled&&(platform!=="tiktok"||tiktokValid)&&(when==="now"||!!at&&!pastDate);
  function payload(): Partial<Post>&{message?:string;topic?:string} {
    return {
      message:revisionMessage,
        topic,
      id: memoPostId||initial?.id,
      productionMemo,shotChecks,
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
      reelCover: platform === "instagram" && placement !== "story" && format === "video" ? reelCover : undefined,
      scheduledAt:
        when === "now"
          ? new Date(Date.now() + 60000).toISOString()
          : timeInput.current?.value || at
            ? new Date(
                `${timeInput.current?.value || at}:00+09:00`,
              ).toISOString()
            : null,
      version: memoPostVersion??initial?.version,
    };
  }
  const [cropFiles,setCropFiles]=useState<File[]|null>(null);
  async function upload(files: FileList | File[] | null,prepared=false,originalWidths:number[]=[]) {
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
      if(!prepared&&platform==="instagram"&&format!=="video"&&placement!=="story"){setCropFiles(selected);return;}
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
        additions.push({...value,...(originalWidths[additions.length]?{originalWidth:originalWidths[additions.length]}:{})});
      }
      const combined = [...media, ...additions].slice(0, placement !== "story" && format !== "video" ? 10 : 1);
      setMedia(combined);
      if (placement !== "story" && format !== "video") setFormat(combined.length > 1 ? "carousel" : "image");
    } catch (e) {
      setError((e as Error).message);
      if(prepared)throw e;
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
    }
  }
  useEffect(()=>{registerSave(async()=>{await onSave(payload(),"draft-navigation");initialSnapshot.current=designSnapshot;onDirtyChange(false);try{sessionStorage.removeItem(recoveryKey)}catch{/* Storage is optional. */}});return()=>registerSave(null)});
  async function save(action?: string) {
    setError("");
    if(action){const errors=studioReadiness({mediaCount:media.length,format,caption,when,at:timeInput.current?.value||at,connected:publishingEnabled,tiktokReady:platform!=='tiktok'||tiktokValid,now:Date.now()});setFieldErrors(errors);if(Object.keys(errors).length){setError('赤く表示した項目を確認してください');return}}
    try{await onSave(payload(), action);initialSnapshot.current=designSnapshot;onDirtyChange(false);sessionStorage.removeItem(recoveryKey)}catch(e){setError((e as Error).message)}
  }
  return (
    <div className="composer-layout">
      <section className="panel composer" onInput={()=>setFieldErrors({})}>
        <h2>{initial?"投稿を編集":"投稿をつくる"}</h2>
        {recovery&&<div className="alert" role="status">前回の入力が残っています<button type="button" className="button small" onClick={()=>{setTitle(recovery.title);setCaption(recovery.caption);setFormat(recovery.format);setAt(recovery.at);setWhen(recovery.when||"later");if(recovery.media)setMedia(recovery.media);if(recovery.placement)setPlacement(recovery.placement);setReelCover(recovery.reelCover);setStudioDraft(recovery.studioDraft);setProductionMemo(recovery.productionMemo);setShotChecks(recovery.shotChecks||[]);setMemoPostId(recovery.memoPostId);setMemoPostVersion(recovery.memoPostVersion);memoTask.resume(recovery.memoJob);setRecovery(null)}}>入力を復元</button><button type="button" className="text-button" onClick={()=>{sessionStorage.removeItem(recoveryKey);setRecovery(null)}}>破棄</button></div>}
        {!initial&&!planOptions.length&&<p className="note">まだ投稿枠がありません。<Link href="/strategy">Strategyで投稿枠をつくる →</Link></p>}
        {!initial&&planOptions.length>0&&<label className="composer-plan-picker">計画から選ぶ<select aria-label="計画から選ぶ" value={plannedSlot&&planMonth?`planMonth=${planMonth}&planSlot=${plannedSlot.id}`:""} onChange={e=>onPlanChange(e.target.value)} disabled={busy||aiBusy}><option value="">選択してください</option>{planOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>}
        <div className="composer-title-field"><label className="field-label" htmlFor="post-title">
          管理用タイトル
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
        /></div>
        {dateAdjusted&&<p className="alert" role="status">予定日を過ぎたため、日時を変更しました</p>}{when==="later"&&pastDate&&<p className="invalid" role="alert">過去の日時は予約できません</p>}
        <ProductionMemoCard fallbackNote={plannedSlot?.note} fromSlot={!!plannedSlot} memo={productionMemo} type={memoType(format,placement)} title={title} date={at.replace('T',' ')} profileEmpty={profileEmpty} caption={caption} onCaption={setCaption} checks={shotChecks} onChecks={setShotChecks} disabled={busy||uploading} pending={memoTask.pending} error={memoTask.error} onRetry={memoTask.retry} onMemo={m=>{setProductionMemo({...m,...parseProductionMemo(m,m.type),editedByUser:true})}} onGenerate={(typeOnly,goal,keyMessage,currentMemo)=>void(async()=>{const r=await memoTask.start({accountId,month:memoMonth,...(plannedSlot?{slotId:plannedSlot.id}:{postId:memoPostId}),type:memoType(format,placement),typeOnly,goal,keyMessage,currentMemo,draft:{title,caption}});if(r?.post){setMemoPostId(r.post.id);setMemoPostVersion(r.post.version)}})()}/>
        <label className={`composer-type${platform === "tiktok" ? " composer-type-tiktok" : ""}`}>投稿タイプ
          <select aria-label="投稿タイプ" value={platform === "instagram" ? placement === "story" ? `story-${format}` : format === "video" ? "reel" : "feed" : format === "video" ? "video" : "photo"} disabled={busy || uploading || aiBusy} onChange={e => {
            const next = e.target.value;
            const targetPlacement = next.startsWith("story-") ? "story" : "feed";
            const targetFormat = next === "reel" || next === "video" || next === "story-video" ? "video" : "image";
            if (media.length && (targetPlacement !== placement || (targetFormat === "video") !== (format === "video"))) {
              if (!confirm("投稿タイプを変更すると選択したメディアを外します。変更しますか？")) return;
              setMedia([]); setReelCover(undefined); setSlide(0);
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
        {studioDraft && format !== "video" && placement !== "story" && (
          <AIStudio hideProposal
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
              : placement === "story" ? "JPEG / PNG · 画像1枚 · 自動調整 · 元画像25MBまで" : "JPEG / PNG · 画像1〜10枚 · 追加時に比率と切り取り位置を選択 · 元画像1枚25MBまで"}
          </span>
        </div>
        {fieldErrors.media&&<p role="alert" className="field-error">{fieldErrors.media}</p>}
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
                  m.url ? <Image src={m.url} alt={`画像${i + 1}`}  width={m.width||600} height={m.height||600} sizes="100px" unoptimized/> : null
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
            <MediaUploadButton label={format==='video'?'動画を追加':'画像を追加'} accept={format==='video'?'video/mp4':'image/jpeg,image/png'} multiple={placement!=='story'&&format!=='video'} disabled={busy||aiBusy} busy={uploading} onFiles={files=>void upload(files)}/>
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
        {platform==="instagram"&&format==="video"&&placement!=="story"&&<ReelCoverEditor video={media[0]} cover={reelCover} disabled={busy||uploading} onCover={async file=>{const form=new FormData();form.set('file',await prepareImage(file,true));form.set('accountId',accountId);form.set('placement','reel-cover');const response=await fetch('/api/upload',{method:'POST',body:form});const result=await response.json();if(!response.ok)throw Error(result.error);setReelCover(result)}}/>}
        {cropFiles&&<ImageCropper targetSize={media.length?{width:media[0].width,height:media[0].height}:undefined} files={cropFiles} onClose={()=>setCropFiles(null)} onDone={(files,widths)=>upload(files,true,widths)}/>}
        <p className="note">
          {format === "video"
            ? "動画はMP4で保存します。プレビューで確認してから投稿してください。"
            : "ドラッグまたは画像下のボタンで並べ替え。アップロード時にJPEGへ変換します。"}
        </p>
        <div className="field-label">
          <label htmlFor="caption">{placement === "story" ? "制作メモ（公開されません）" : content.captionLabel}</label>
        </div>
        <textarea
          id="caption"
          className="caption-input"
          rows={8}
          value={caption}
          onFocus={()=>setCaptionFocused(true)}
          onBlur={e=>{if(!e.relatedTarget?.closest(".memo-caption-follow"))setCaptionFocused(false)}}
          onChange={(e) => setCaption(e.target.value)}
          placeholder={content.captionPlaceholder}
        />
        <div className="input-count"><span className={hashtags>5?"invalid":""}>ハッシュタグ {hashtags} / 5</span><span className={[...caption].length>2200?"invalid":""}>{[...caption].length.toLocaleString()} / 2,200</span></div>
        {placement!=="story"&&<p className="note hashtag-help">ハッシュタグはキャプションに直接入力できます（5個まで）</p>}
        {fieldErrors.caption&&<p role="alert" className="field-error">{fieldErrors.caption}</p>}
        {placement!=="story"&&frequentTags.length>0&&<section className="frequent-tags-picker"><h3>よく使うタグから追加</h3><div className="frequent-tags">{[...new Map(frequentTags.map(tag=>[tag.toLowerCase(),tag])).values()].slice(0,20).map(tag=><button type="button" className="button small" key={tag} disabled={busy||hashtags>=5||new Set(caption.match(/#[^\s#]+/gu)||[]).has(tag)} onClick={()=>setCaption(value=>value+"\n"+tag)}>{tag}</button>)}</div></section>}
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
        <div className="field-label">公開日時（未定でも下書き保存できます）</div>
        <div className="schedule-row">
          {(
            <label>
              <input
                type="radio"
                checked={when === "now"}
                onChange={() => setWhen("now")}
              />
              今すぐ公開
            </label>
          )}
          {<label>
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
            value={at}
            min={localInput(new Date().toISOString())}
            disabled={when === "now"}
            onChange={(e) => setAt(e.target.value)}
          />
          <span className="muted">日本時間</span>
        </div>
        {fieldErrors.at&&<p role="alert" className="field-error">{fieldErrors.at}</p>}{fieldErrors.connection&&<p role="alert" className="field-error">{fieldErrors.connection}</p>}{fieldErrors.tiktok&&<p role="alert" className="field-error">{fieldErrors.tiktok}</p>}
        <div className="inline-info">
          {!readyToFinalize ? "画像・公開設定・未来の日時を確認してから公開・予約してください" : "予約した日時になると自動で公開します。「今すぐ」は約1分後の公開処理になります。"}
        </div>
        {error && (
          <div className="alert error" role="alert">
            {error}
          </div>
        )}
        <div className="composer-actions"><button type="button" className="button" disabled={busy||uploading||aiBusy||!accountId} onClick={()=>void save()}>下書き保存</button>
          <button
            className="button primary"
            disabled={
              busy ||
              uploading ||
              aiBusy ||
              !accountId ||
              (when==='later'&&pastDate)
            }
            onClick={()=>void save("schedule")}
          >
            {busy ? <SignalLoader size="inline" /> : when==="now"?"今すぐ公開する":`${at?at.replace("T"," "):"日時を指定して"} に予約する`}
          </button>
        </div>{when==='later'&&pastDate&&<p className="invalid" role="alert">過去の日時は予約できません</p>}
      </section>
      <aside className="preview-column">
        {platform==='instagram'&&placement!=='story'&&<div className="tabs" role="group" aria-label="プレビュー"><button type="button" aria-pressed={previewMode==='post'} onClick={()=>setPreviewMode('post')}>投稿画面</button><button type="button" aria-pressed={previewMode==='grid'} onClick={()=>setPreviewMode('grid')}>プロフィールグリッド</button></div>}
        {platform==='instagram'&&placement!=='story'&&previewMode==='grid'&&<ProfileGrid posts={posts} current={{id:initial?.id,title,scheduledAt:Number.isFinite(Date.parse(at+':00+09:00'))?new Date(at+':00+09:00').toISOString():'',media,cover:reelCover}} canEdit={!busy} onRefresh={onRefresh}/>}


        <div hidden={platform==='instagram'&&previewMode==='grid'} className={`instagram-preview social-preview preview-${platform}`}>
          <div className="preview-profile">
            <span className={`avatar social-logo social-logo-${platform}`}><Image src={`/social/${platform}.png`} alt={socialName} width={32} height={32} sizes="32px"/></span>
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
                    poster={platform === "instagram" ? reelCover?.url : undefined}
                    controls muted
                    preload="metadata"
                    aria-label={`${socialName}動画プレビュー`}
                  />
                ) : (
                  media[Math.min(slide, media.length - 1)]?.url ? <Image
                    src={media[Math.min(slide, media.length - 1)]?.url||""}
                    alt={`${socialName}投稿プレビュー`}
                   width={media[Math.min(slide,media.length-1)]?.width||600} height={media[Math.min(slide,media.length-1)]?.height||600} sizes="(max-width: 800px) 100vw, 560px" unoptimized/> : null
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
        {captionFocused&&productionMemo&&<div className="memo-caption-follow"><CaptionMemo memo={productionMemo} onHook={h=>setCaption(replaceCaptionHook(caption,h))}/></div>}
        <section className="panel publish-check">
          <h3>投稿前チェック</h3>{platform==='instagram'&&placement!=='story'&&<label className="check"><input type="checkbox" checked={confirmedPreview===previewSignature} onChange={e=>setConfirmedPreview(e.target.checked?previewSignature:"")}/>グリッドで文字や顔が切れていないことを確認しました</label>}
          {[
            [
              valid ? "✓" : "○",
              format === "video"
                ? "動画ファイル・長さ・公開設定"
                : "画像の枚数・形式",
            ],
            [
              !caption.trim()?"○":[...caption].length <= 2200 ? "✓" : "!",
              `${content.captionLabel} 2,200文字以内`,
            ],
            [hashtags===0?"○":hashtags <= 5 ? "✓" : "!", "ハッシュタグ 5個以内"],
            ...(platform==='instagram'&&placement!=='story'?[
              [media.length&&media.every(m=>m.mime.startsWith('video/')||m.width/m.height>=0.8&&m.width/m.height<=1.91)?'✓':'!', 'Instagram対応の画像比率（4:5〜1.91:1）'],
              [media.length&&media.every(m=>(m.originalWidth||m.width)>=1080)?'✓':'!', '横幅1080px以上（小さい画像は画質に注意）'],
              ...(format==='video'?[[reelCover?'✓':'!', 'リールの表紙を設定']]:[]),
              [confirmedPreview===previewSignature?'✓':'!', 'グリッドの3:4に文字・顔が収まるか確認（目安）']
            ]:[]),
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
function Calendar({ posts:allPosts,plans,accountId,platform,canEdit,onRefresh }: { posts: Post[];plans:StrategyPlan[];accountId:string;platform:string;canEdit:boolean;onRefresh:()=>Promise<void> }) {
  const [newDate,setNewDate]=useState<string|null>(null);
  const posts=allPosts.filter(p=>p.placement!=="story");
  const query=useSearchParams();
  const m=query.get("month"),offset=m&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(m)?(Number(m.slice(0,4))-new Date().getFullYear())*12+Number(m.slice(5))-1-new Date().getMonth():0;
  const setOffset=(value:number)=>{const d=new Date();d.setMonth(d.getMonth()+value,1);const url=new URL(window.location.href);url.searchParams.set("month",`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`);window.history.replaceState(null,"",url)};
  const today = new Date(day(new Date())+"T12:00:00");
  const d = new Date(today.getFullYear(), today.getMonth() + offset, 1);
  const {days,offset:blank}=monthCalendar(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`);
  return (
    <div>
      {newDate&&<SchedulePostDialog accountId={accountId} platform={platform} date={newDate} onClose={()=>setNewDate(null)} onSaved={onRefresh}/>}
      <div className="calendar-heading">
        <button className="button small" onClick={() => setOffset(offset - 1)}>
          前月
        </button>
        <button className="button small" onClick={() => setOffset(offset + 1)}>
          翌月
        </button>
        <button type="button" className="button small" onClick={()=>setOffset(0)}>今日</button>
        <h3>
          {d.getFullYear()}年 {d.getMonth() + 1}月
        </h3>
      </div>
      {posts.some(p=>!p.scheduledAt&&!p.publishedAt&&["draft","rejected"].includes(p.status))&&<div className="undated-drafts"><h3>日付未定の下書き</h3>{posts.filter(p=>!p.scheduledAt&&!p.publishedAt&&["draft","rejected"].includes(p.status)).map(p=><Link key={p.id} href={`/studio/new?edit=${p.id}`} className="button small primary">{p.title||"タイトル未設定"}</Link>)}</div>}
      <div className="calendar-legend"><span className="badge published">公開済み</span><span className="badge scheduled">予約済み</span><span className="badge draft">下書き</span><span>○ 未作成</span></div>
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
              className={`calendar-day ${target===day(new Date())?"calendar-today":""} ${n < 1 || n > days ? "outside" : ""}`}
              key={i}
            >
              {n > 0 && n <= days && (
                <>
                  <div className="calendar-day-heading"><span>{n}</span>{canEdit&&target>=day(new Date())&&<button type="button" className="calendar-add" aria-label={`${target}に投稿予定を追加`} title="投稿予定を追加" onClick={()=>setNewDate(target)}>＋</button>}</div>
                  {plans.flatMap(plan=>plan.slots.filter(slot=>slot.date===target&&!relatedPost(posts,plan.month,slot,plans)).map(slot=><Link className="calendar-post planned" key={slot.id} title={`${slot.time||"時間未定"} · ${slot.title||"未作成の投稿"}`} href={`/strategy?month=${plan.month}&slot=${slot.id}`}>{slot.time&&`${slot.time} `}{slot.title||"未作成の投稿"}</Link>))}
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
                        className={`calendar-post ${p.status==="published"?"published":p.calendarOnly?"planned":p.status}`}
                        title={`${p.scheduledAt?date(p.scheduledAt):""} ${p.title}`}
                      >
                        {p.scheduledAt&&new Intl.DateTimeFormat("ja-JP",{timeZone:"Asia/Tokyo",hour:"2-digit",minute:"2-digit"}).format(new Date(p.scheduledAt))} {p.title || "タイトル未設定"}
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
