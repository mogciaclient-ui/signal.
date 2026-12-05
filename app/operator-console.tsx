"use client";
import { useEffect, useState } from "react";
import type { Access, Notice } from "../lib/operators";
async function request(path: string, body?: unknown) {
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
  const value = await r.json();
  if (!r.ok) throw new Error(value.error || "保存できませんでした。");
  return value;
}
export default function OperatorConsole({
  access,
  onSaved,
  onDirtyChange,
}: {
  access: Access;
  onSaved: () => Promise<void>;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [scope, setScope] = useState("global"),
    [notice, setNotice] = useState<Notice | null>(null),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  useEffect(() => {
    let active = true;
    request("operator/notice", { action: "read", scope })
      .then((r) => {
        if (active) {
          setNotice(r.notice);
          setDirty(false);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [scope]);
  return (
    <section className="panel operator-console">
      <span className="eyebrow-label">OPERATOR</span>
      <h2>運営からのお知らせ</h2>
      <p className="muted">
        全ワークスペース、または担当先へ表示するお知らせを管理します。SNSには投稿されません。
      </p>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="note" role="status">
          {message}
        </p>
      )}
      {!access.canManageNotices ? (
        <p>お知らせの編集権限はありません。</p>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!notice || notice.scope !== scope) return;
            setBusy(true);
            setError("");
            setMessage("");
            try {
              const r = await request("operator/notice", {
                ...notice,
                action: "save",
              });
              setNotice(r.notice);
              setDirty(false);
              setMessage(
                r.notice.active
                  ? "お知らせを公開しました。"
                  : "お知らせを非表示にしました。",
              );
              await onSaved();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            表示先
            <select
              value={scope}
              disabled={busy}
              onChange={(e) => {
                if (dirty && !window.confirm("未保存の変更を破棄しますか？"))
                  return;
                setNotice(null);
                setError("");
                setDirty(false);
                setScope(e.target.value);
                setMessage("");
              }}
            >
              <option value="global">すべてのワークスペース</option>
              {access.workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          {notice?.scope === scope && (
            <>
              <label>
                お知らせ本文
                <textarea
                  maxLength={500}
                  rows={5}
                  value={notice.message}
                  disabled={busy}
                  onChange={(e) => {
                    setNotice({ ...notice, message: e.target.value });
                    setDirty(true);
                  }}
                />
              </label>
              <label className="operator-toggle">
                <input
                  type="checkbox"
                  checked={notice.active}
                  disabled={busy}
                  onChange={(e) => {
                    setNotice({ ...notice, active: e.target.checked });
                    setDirty(true);
                  }}
                />
                表示する
              </label>
              <button
                className="button primary"
                disabled={
                  busy || !dirty || (notice.active && !notice.message.trim())
                }
              >
                {busy ? "保存中…" : "お知らせを保存"}
              </button>
              <small className="muted">
                変更履歴と編集したUIDを記録します。担当先のお知らせがある場合は、全体向けより優先します。
              </small>
            </>
          )}
        </form>
      )}
      <hr />
      <h3>担当ワークスペース</h3>
      {access.uid && (
        <p className="muted">
          あなたのUID：<code>{access.uid}</code>
        </p>
      )}
      {access.workspaces.length ? (
        <p>
          左上のワークスペース切り替えから担当先を選び、Studioで投稿を作成して承認依頼を送れます。
        </p>
      ) : (
        <p>
          まだ担当先がありません。お客さんのオーナーに、Settingsの「運営担当」からあなたのUIDを追加してもらってください。
        </p>
      )}
      <p className="muted">
        運営担当は下書きと承認依頼まで操作できます。承認・予約・公開、SNSの接続変更はお客さん側で行います。
      </p>
    </section>
  );
}
export function OperatorAssignments() {
  const [rows, setRows] = useState<{ uid: string }[]>([]),
    [uid, setUid] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    request("workspace/operators")
      .then((r) => {
        if (active) setRows(r.operators);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  async function update(action: string, value: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await request("workspace/operators", { action, uid: value });
      setRows(r.operators);
      setUid("");
      setMessage(
        action === "assign"
          ? "運営担当を追加しました。"
          : "運営担当のアクセスを解除しました。",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h2>運営担当</h2>
      <p className="muted">
        登録済みの運営担当に、このワークスペースの投稿作成・承認依頼を許可します。承認・公開の権限は付与しません。
      </p>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="note" role="status">
          {message}
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void update("assign", uid);
        }}
      >
        <label>
          運営担当のUID
          <input
            required
            value={uid}
            maxLength={128}
            disabled={busy}
            onChange={(e) => setUid(e.target.value)}
          />
        </label>
        <button className="button" disabled={busy || !uid.trim()}>
          担当に追加
        </button>
      </form>
      {rows.map((row) => (
        <div className="operator-assignment" key={row.uid}>
          <code>{row.uid}</code>
          <button
            className="button small"
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  "この運営担当のアクセスを解除しますか？作成した投稿は残ります。",
                )
              )
                void update("revoke", row.uid);
            }}
          >
            アクセスを解除
          </button>
        </div>
      ))}
    </section>
  );
}
