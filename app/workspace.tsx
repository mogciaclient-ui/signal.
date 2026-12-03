"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import type { Media, Post, State, Role, StrategySlot } from "../lib/model";
import Login from "./login-form";
import { operatorAnnouncement } from "../lib/announcements";
import AIWriting from "./ai-writing";
import AIReview from "./ai-review";
import StrategyPlanner from "./strategy-planner";
import { dailyTotal, latestPostMetric, saveRate } from "../lib/analytics";

type View = State & { role: Role; demo: boolean };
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
  const pathname = usePathname();
  const router = useRouter();
  const query = useSearchParams();
  const [data, setData] = useState<View | null>(null);
  const [accountId, setAccountId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [login, setLogin] = useState(false);
  const [menu, setMenu] = useState(false);
  const [range, setRange] = useState(30);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [calendar, setCalendar] = useState(false);
  const [selected, setSelected] = useState("");
  const [message, setMessage] = useState("");
  const [pages, setPages] = useState<
    Array<{ id: string; name: string; hasInstagram: boolean }>
  >([]);
  const load = useCallback(async () => {
    try {
      const result: View = await api("state");
      setData(result);
      setLogin(false);
      setAccountId((old) =>
        result.accounts.some((a) => a.id === old)
          ? old
          : result.accounts[0]?.id || "",
      );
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
  const account = data?.accounts.find((a) => a.id === accountId);
  const posts = data?.posts.filter((p) => p.accountId === accountId) || [];
  const metrics = data?.metrics.filter((m) => m.accountId === accountId) || [];
  const edit = data?.role === "owner" || data?.role === "editor";
  const approve = data?.role === "owner" || data?.role === "approver";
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
  async function sync() {
    setBusy(true);
    setError("");
    try {
      const r = await api("sync", { accountId });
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
  const active = pathname.startsWith("/studio") ? "/studio/posts" : pathname;
  const currentTab = pathname.includes("approvals")
    ? "approvals"
    : pathname === "/studio/new"
      ? "new"
      : "posts";
  const currentEdit = posts.find((p) => p.id === query.get("edit"));
  const plannedSlot = data?.workspace.strategies?.find(p => p.month === query.get("planMonth"))?.slots.find(s => s.id === query.get("planSlot"));
  const chosen =
    posts.find((p) => p.id === selected) ||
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
          <label className="account-switch">
            <span className="avatar">
              {data?.workspace.name.slice(0, 1) || "S"}
            </span>
            <span>
              <b>{data?.workspace.name || "ワークスペース"}</b>
              <select
                aria-label="SNSアカウント"
                value={accountId}
                onChange={(e) => {
                  setAccountId(e.target.value);
                  setSelected("");
                }}
              >
                {data?.accounts.length ? (
                  data.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      @{a.username}
                    </option>
                  ))
                ) : (
                  <option>未接続</option>
                )}
              </select>
            </span>
            <span>⌄</span>
          </label>
          <nav aria-label="メインナビゲーション">
            {nav.map(([href, icon, en, ja]) => (
              <Link
                key={href}
                href={href}
                onClick={() => setMenu(false)}
                className={`nav-link ${active === href ? "active" : ""}`}
              >
                <span className="nav-icon">{icon}</span>
                <span>
                  <b>{en}</b>
                  <small>{ja}</small>
                </span>

              </Link>
            ))}
          </nav>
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
              Instagram {account?.status === "connected" ? "接続中" : "未接続"}
            </div>
            <span className="version">{data?.demo ? "サンプル環境 · Instagramには公開されません" : "SIGNAL. WORKSPACE"}</span>
          </div>
        </div>
      </aside>
      <main className="main">
        <aside className="notice-banner" aria-label="運営からのお知らせ">
          <b>運営からのお知らせ</b>
          <p>{operatorAnnouncement?.message || "現在、お知らせはありません。"}</p>
        </aside>
        <header className="page-header">
          <div>
            <div className="overline">{data?.demo ? "SAMPLE WORKSPACE" : "YOUR SOCIAL WORKSPACE"}</div>
            <h1>
              {pathname.startsWith("/studio")
                ? "Studio"
                : pathname === "/insight"
                  ? "Insight"
                  : pathname === "/settings"
                    ? "Settings"
                    : pathname === "/strategy"
                      ? "Strategy"
                      : pathname === "/review"
                        ? "Review"
                        : "Today"}
              <span>
                {pathname.startsWith("/studio")
                  ? currentTab === "approvals"
                    ? "承認待ち"
                    : currentTab === "posts"
                      ? "投稿一覧"
                      : "投稿をつくる"
                  : pathname === "/insight"
                    ? "数字を読む"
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
        {error && (
          <div className="alert error" role="alert">
            <span>{error}</span>
            <button onClick={() => setError("")} aria-label="エラーを閉じる">
              ×
            </button>
          </div>
        )}
        {notice && (
          <div className="alert success" role="status">
            <span>✓ {notice}</span>
            <button onClick={() => setNotice("")} aria-label="通知を閉じる">
              ×
            </button>
          </div>
        )}
        {!data ? (
          <div className="panel empty">
            {error
              ? "設定を確認してから再読み込みしてください。"
              : "ワークスペースを読み込んでいます…"}
            <button className="button" onClick={load}>
              再読み込み
            </button>
          </div>
        ) : (
          <>
            {pathname === "/dashboard" && (
              <>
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
                      <span>Instagramアカウントの接続が必要です。</span>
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
                        data.workspace.strategies?.some(p => p.month === day(new Date()).slice(0, 7)) ? "計画を保存済み" : "計画から始める",
                        "データがなくても、月間計画をつくれます",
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
                        "実績から改善仮説をつくる",
                        "/review",
                      ],
                    ].map(([n, en, v, sub, href]) => (
                      <Link
                        key={en}
                        href={href}
                        className={
                          en === "Studio" ? "cycle-card current" : "cycle-card"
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
                <Summary metrics={metrics} accountId={accountId} range={30} />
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
                              <small>
                                {p.format === "carousel"
                                  ? "カルーセル"
                                  : "フィード"}
                              </small>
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
                          画像とキャプションをプレビューで確認。
                          {data.workspace.approvalRequired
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
                          日次でデータを保存し、投稿ごとの反応を見比べます。まだ取得できない数値は「—」で表示します。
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
            {pathname.startsWith("/studio") &&
              currentTab === "new" &&
              (edit ? (
                <Composer
                  key={`${accountId}-${currentEdit?.id || plannedSlot?.id || "new"}`}
                  accountId={accountId}
                  accountName={account?.username || ""}
                  initial={currentEdit}
                  plannedSlot={plannedSlot}
                  approvalRequired={data.workspace.approvalRequired}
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
                      router.push("/studio/posts");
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
            {pathname.startsWith("/studio") && currentTab === "posts" && (
              <section className="panel posts-panel">
                <div className="list-toolbar">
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
                  <div className="list-tools">
                    <input
                      aria-label="投稿を検索"
                      placeholder="投稿を検索"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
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
                          <th>公開日時（日本時間）</th>
                          <th>リーチ</th>
                          <th>保存</th>
                          <th>操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {posts
                          .filter(
                            (p) =>
                              (filter === "all" || p.status === filter) &&
                              (p.title + p.caption).includes(search),
                          )
                          .sort((a, b) =>
                            b.updatedAt.localeCompare(a.updatedAt),
                          )
                          .map((p) => (
                            <tr
                              key={p.id}
                              className={
                                p.status === "failed" ? "failed-row" : ""
                              }
                            >
                              <td>
                                <div className="post-title">
                                  <img
                                    src={p.media[0]?.url || "/sample-0.svg"}
                                    alt=""
                                  />
                                  <div>
                                    <b>{p.title || "タイトル未設定"}</b>
                                    <small>
                                      {p.lastError ||
                                        `最終更新 ${date(p.updatedAt)}`}
                                    </small>
                                  </div>
                                </div>
                              </td>
                              <td>
                                {p.format === "carousel"
                                  ? "カルーセル"
                                  : "フィード"}
                              </td>
                              <td>
                                <Badge status={p.status} />
                              </td>
                              <td>{date(p.publishedAt || p.scheduledAt)}</td>
                              <td>
                                {fmt(latestPostMetric(metrics, p.id, "reach"))}
                              </td>
                              <td>
                                {fmt(latestPostMetric(metrics, p.id, "saved"))}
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
                                  ) : edit && p.status !== "publishing" ? (
                                    <Link
                                      className="button small"
                                      href={`/studio/new?edit=${p.id}`}
                                    >
                                      編集
                                    </Link>
                                  ) : null}
                                  {p.status === "scheduled" && edit && (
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
                                  {p.status === "failed" && edit && (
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
                  <span>保存・リーチは取得済みの最新累計です。</span>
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
                          {p.format === "carousel" ? "カルーセル" : "フィード"}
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
                      <img src={chosen.media[0]?.url} alt="投稿プレビュー" />
                      <p className="caption-text">{chosen.caption}</p>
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
                      コメント <span>差し戻すときは理由を入力してください</span>
                    </label>
                    <textarea
                      id="approval-message"
                      rows={3}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="確認した内容や修正してほしい点を記入"
                    />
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
                      onClick={sync}
                      disabled={busy || !accountId}
                    >
                      {busy ? "同期中…" : "データを同期"}
                    </button>
                  )}
                </div>
                <Summary
                  metrics={metrics}
                  accountId={accountId}
                  range={range}
                />
                <Chart metrics={metrics} range={range} />
                <section className="panel">
                  <div className="section-title">
                    <h2>投稿別の成績</h2>
                    <span className="muted">
                      期間内公開の投稿・取得済みの最新累計
                    </span>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>投稿</th>
                          <th>リーチ</th>
                          <th>閲覧数</th>
                          <th>保存</th>
                          <th>シェア</th>
                          <th>保存率</th>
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
                              (saveRate(metrics, b.id) || 0) -
                              (saveRate(metrics, a.id) || 0),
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
                              {["reach", "views", "saved", "shares"].map(
                                (key) => (
                                  <td key={key}>
                                    {fmt(latestPostMetric(metrics, p.id, key))}
                                  </td>
                                ),
                              )}
                              <td>
                                <b>
                                  {fmt(saveRate(metrics, p.id), 1)}
                                  {saveRate(metrics, p.id) !== null ? "%" : ""}
                                </b>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="note">
                    保存率＝保存数 ÷
                    リーチ。未取得の数値は「—」です。公開日時は日本時間、アカウントの日次集計はMetaのUTC日境界で保存します。
                  </p>
                </section>
                <section className="panel">
                  <div className="section-title">
                    <h2>データ保存の状況</h2>
                    <span className="muted">部分的な取得失敗も記録します</span>
                  </div>
                  {data.runs
                    .filter((r) => r.accountId === accountId)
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
                                ? "保存中"
                                : "保存失敗"}
                        </b>
                        <span>{r.error}</span>
                      </div>
                    ))}
                  {!data.runs.length && (
                    <p className="muted">
                      {data.demo
                        ? "デモ環境では日次ジョブを実行しません。"
                        : "まだ保存履歴がありません。初回同期後、日次ジョブで蓄積します。"}
                    </p>
                  )}
                </section>
              </>
            )}
            {pathname === "/settings" && (
              <>
                <section className="panel">
                  <div className="section-title">
                    <h2>SNSの接続</h2>
                    <span className="eyebrow-label">CONNECTED ACCOUNTS</span>
                  </div>
                  <div className="settings-grid">
                    <div className="account-card">
                      <div className="section-title">
                        <div className="social-name">
                          <span className="social-icon">IG</span>
                          <div>
                            <h3>Instagram</h3>
                            <p>@{account?.username || "未接続"}</p>
                          </div>
                        </div>
                        <span className="badge published">
                          {account?.status === "connected"
                            ? "接続中"
                            : "未接続"}
                        </span>
                      </div>
                      <div className="connection-facts">
                        <div>
                          <small>Facebookページ</small>
                          <b>{account?.pageName || "—"}</b>
                        </div>
                        <div>
                          <small>接続の有効期限</small>
                          <b>
                            {account?.tokenExpiresAt
                              ? date(account.tokenExpiresAt)
                              : "未取得・次回接続時に確認"}
                          </b>
                        </div>
                        <div>
                          <small>最終同期</small>
                          <b>{date(account?.lastSyncedAt || null)}</b>
                        </div>
                      </div>
                      <h3 className="divider-heading">使える機能</h3>
                      {[
                        ["投稿・予約投稿", true],
                        ["投稿一覧とプロフィールの取得", true],
                        ["アカウント・投稿の分析", true],
                        ["コメントの確認・返信", false],
                        ["広告の成果レポート", false],
                      ].map(([label, enabled]) => (
                        <div className="capability" key={String(label)}>
                          <span>{label}</span>
                          <span
                            className={`badge ${enabled && account?.status === "connected" ? "published" : "draft"}`}
                          >
                            {enabled && account?.status === "connected"
                              ? "利用中"
                              : enabled
                                ? "接続が必要"
                                : "追加予定"}
                          </span>
                        </div>
                      ))}
                      {data.role === "owner" && (
                        <div className="settings-actions">
                          <a
                            className="button primary"
                            href={data.demo ? "#" : "/api/oauth/start"}
                            onClick={(e) => {
                              if (data.demo) {
                                e.preventDefault();
                                setNotice(
                                  "デモ環境ではFacebookに接続しません。",
                                );
                              }
                            }}
                          >
                            {account ? "Facebookに再接続" : "Facebookで接続"}
                          </a>
                          {account && (
                            <button
                              className="button"
                              disabled={busy}
                              onClick={async () => {
                                if (
                                  !confirm(
                                    "Instagramの接続を解除しますか？保存済みデータは保持し、予約投稿を下書きに戻します。",
                                  )
                                )
                                  return;
                                try {
                                  await api("disconnect", { accountId });
                                  await load();
                                  setNotice("接続を解除しました。");
                                } catch (e) {
                                  setError((e as Error).message);
                                }
                              }}
                            >
                              接続を解除
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="settings-side">
                      <div className="coming-card">
                        <span className="social-icon subtle">TT</span>
                        <h3>TikTok</h3>
                        <p>対応を準備しています。</p>
                        <span className="badge draft">準備中</span>
                      </div>
                      <div className="coming-card">
                        <h3>アカウントを追加</h3>
                        <p>
                          店舗や事業ごとにInstagramアカウントを切り替えて管理できます。
                        </p>
                        {data.role === "owner" && (
                          <a
                            className="button"
                            href={data.demo ? "#" : "/api/oauth/start"}
                            onClick={(e) => {
                              if (data.demo) {
                                e.preventDefault();
                                setNotice(
                                  "アカウント追加は本番接続設定後に利用できます。",
                                );
                              }
                            }}
                          >
                            Instagramを接続する
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </section>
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
                    <span className="badge draft">{data.role}</span>
                  </div>
                  <label className="toggle-row">
                    <input
                      type="checkbox"
                      checked={data.workspace.approvalRequired}
                      disabled={data.role !== "owner"}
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
                  <p className="note">
                    メンバーの招待・プラン管理は次のフェーズで追加します。役割の判定はサーバーでも行います。
                  </p>
                </section>
              </>
            )}
            {pathname === "/strategy" && <StrategyPlanner
              key={data.workspace.id}
              accountId={account?.id}
              onRefresh={load}
              plans={data.workspace.strategies || []}
              canEdit={edit}
              connected={!!account && account.status === "connected"}
              onSave={async plan => { const result = await api("strategy", plan); await load(); return result.plan; }}
            />}
            {pathname === "/review" && (
              <AIReview sampleData={data.demo} plans={data.workspace.strategies || []} accountId={account?.id} canEdit={edit} onRefresh={load}/>
            )}
          </>
        )}
      </main>
    </div>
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
}: {
  metrics: State["metrics"];
  accountId: string;
  range: number;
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
      {[
        [
          "リーチ",
          dailyTotal(metrics, accountId, "reach", start, end),
          "日別合計・重複あり",
        ],
        [
          "閲覧数",
          dailyTotal(metrics, accountId, "views", start, end),
          `直近${range}日`,
        ],
        ["保存", latestTotal("saved"), "取得済み投稿の最新累計"],
        ["シェア", latestTotal("shares"), "取得済み投稿の最新累計"],
      ].map(([label, value, note]) => (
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
}: {
  metrics: State["metrics"];
  range: number;
}) {
  const [key, setKey] = useState("reach");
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
        <h2>{key === "reach" ? "リーチ" : "閲覧数"}の推移</h2>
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
            <option value="reach">リーチ</option>
            <option value="views">閲覧数</option>
          </select>
        </div>
      </div>
      {values.length ? (
        <svg
          className="chart"
          viewBox="0 0 950 250"
          role="img"
          aria-label={`${values.length}日分の${key === "reach" ? "リーチ" : "閲覧数"}推移`}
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
  accountId,
  accountName,
  initial,
  plannedSlot,
  approvalRequired,
  busy,
  onSave,
}: {
  accountId: string;
  accountName: string;
  initial?: Post;
  plannedSlot?: StrategySlot;
  approvalRequired: boolean;
  busy: boolean;
  onSave: (p: Partial<Post>, action?: string) => Promise<void>;
}) {
  const [title, setTitle] = useState(initial?.title || plannedSlot?.title || "");
  const [caption, setCaption] = useState(initial?.caption || "");
  const [format, setFormat] = useState<"image" | "carousel">(
    initial?.format || plannedSlot?.format || "image",
  );
  const [media, setMedia] = useState<Media[]>(initial?.media || []);
  const [at, setAt] = useState(
    initial?.scheduledAt ? localInput(initial.scheduledAt) : "",
  );
  const [when, setWhen] = useState<"now" | "later">("later");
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
      format,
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
        const form = new FormData();
        form.set("file", file);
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
          管理用タイトル <span>Instagramには表示されません</span>
        </label>
        <input
          id="post-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="例：冬限定メニューの紹介"
          maxLength={100}
        />
        <div className="field-label">投稿タイプ</div>
        <div className="format-tabs">
          <button
            type="button"
            className={format === "image" ? "on" : ""}
            onClick={() => {
              if (media.length > 1) {
                setError("フィードに変更する前に画像を1枚にしてください。");
                return;
              }
              setFormat("image");
            }}
          >
            フィード
          </button>
          <button
            type="button"
            className={format === "carousel" ? "on" : ""}
            onClick={() => setFormat("carousel")}
          >
            カルーセル
          </button>
          <span>
            リール <small>準備中</small>
          </span>
          <span>
            ストーリーズ <small>準備中</small>
          </span>
        </div>
        <div className="field-label">
          メディア{" "}
          <span>
            {format === "carousel" ? "画像2〜10枚" : "画像1枚"} · JPEG / PNG ·
            8MBまで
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
                <img src={m.url} alt={`画像${i + 1}`} />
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
              {uploading ? "変換中…" : "画像を追加"}
            </button>
          )}
          <input
            ref={input}
            hidden
            type="file"
            accept="image/jpeg,image/png"
            multiple={format === "carousel"}
            onChange={(e) => void upload(e.target.files)}
          />
        </div>
        <p className="note">
          ドラッグまたは画像下のボタンで並べ替え。アップロード時にJPEGへ変換します。
        </p>
        <div className="field-label">
          <label htmlFor="caption">キャプション</label>
          <span>AIで文章を調整できます</span>
        </div>
        <textarea
          id="caption"
          className="caption-input"
          rows={8}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="届けたいことを、あなたの言葉で。"
        />
        <div className="input-count">
          <span>ハッシュタグ {hashtags} / 30</span>
          <span className={[...caption].length > 2200 ? "invalid" : ""}>
            {[...caption].length.toLocaleString()} / 2,200
          </span>
        </div>
        <AIWriting text={caption} accountId={accountId} disabled={busy} onApply={setCaption}/>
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
            disabled={busy || uploading || !accountId}
            onClick={() => save()}
          >
            下書き保存
          </button>
          <button
            className="button primary"
            disabled={busy || uploading || !accountId || !valid}
            onClick={() => save(approvalRequired ? "submit" : "schedule")}
          >
            {busy
              ? "保存中…"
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
        <div className="instagram-preview">
          <div className="preview-profile">
            <span className="avatar">
              {accountName.slice(0, 1).toUpperCase() || "S"}
            </span>
            <b>{accountName || "Instagram"}</b>
            <span>•••</span>
          </div>
          <div className="preview-image">
            {media.length ? (
              <>
                <img
                  src={media[Math.min(slide, media.length - 1)]?.url}
                  alt="Instagram投稿プレビュー"
                />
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
                <p>ここに画像が表示されます</p>
              </div>
            )}
          </div>
          <div className="preview-reactions">
            <span>♡</span>
            <span>♧</span>
            <span>⌁</span>
            <span>♧</span>
          </div>
          <div className="preview-caption">
            <b>{accountName || "Instagram"}</b>{" "}
            {caption || "キャプションのプレビュー"}
          </div>
        </div>
        <section className="panel publish-check">
          <h3>投稿前チェック</h3>
          {[
            [valid ? "✓" : "○", "画像の枚数・形式"],
            [
              [...caption].length <= 2200 ? "✓" : "!",
              "キャプション 2,200文字以内",
            ],
            [hashtags <= 30 ? "✓" : "!", "ハッシュタグ 30個以内"],
          ].map(([icon, label]) => (
            <div key={label}>
              <span>{icon}</span>
              {label}
            </div>
          ))}
          <p>API投稿上限は公開処理の直前にMetaへ確認します。</p>
        </section>
        <p className="preview-note">
          表示はイメージです。Instagramアプリの表示とは異なる場合があります。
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
