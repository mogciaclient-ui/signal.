"use client";
import {confirmAction} from "./confirm-action";
import { SignalLoader } from "../components/SignalLoader";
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
  const [notices,setNotices]=useState<Notice[]>([]);
  const [scope, setScope] = useState("global"),
    [notice, setNotice] = useState<Notice | null>(null),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  useEffect(()=>{if(access.canManageNotices)request("operator/notice",{action:"list"}).then(r=>setNotices(r.items||[])).catch(e=>setError(e.message))},[access.canManageNotices]);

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
        全会社、または担当先へ表示するお知らせを管理します。SNSには投稿されません。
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
      {access.canManageNotices&&<><h3>表示中のお知らせ</h3>{notices.filter(n=>n.active).map(n=><article key={n.scope}><b>{n.scope==='global'?'すべての会社':access.workspaces.find(w=>w.id===n.scope)?.name||n.scope}</b><p>{n.message.slice(0,120)}</p><small>{n.updatedAt?new Date(n.updatedAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'}):''} · 担当者：{n.updatedBy||'未記録'}</small><button type="button" className="button small" onClick={async()=>{if(dirty&&!(await confirmAction('未保存の変更を破棄しますか？')))return;setScope(n.scope);setNotice(n);setDirty(false)}}>編集・非表示</button></article>)}{!notices.some(n=>n.active)&&<p className="note">表示中のお知らせはありません</p>}<details><summary>過去のお知らせ</summary>{notices.flatMap(n=>(n.history||[]).slice().reverse().map((h,i)=><article key={n.scope+i}><b>{n.scope==='global'?'すべての会社':access.workspaces.find(w=>w.id===n.scope)?.name||n.scope}</b><p>{h.message.slice(0,120)}</p><small>{new Date(h.at).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})} · 担当者：{h.actor} · {h.active?'表示':'非表示'}</small><button type="button" className="button small" onClick={()=>{setScope(n.scope);setNotice({...n,message:h.message});setDirty(true)}}>この本文を編集</button></article>))}</details></>}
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
              request("operator/notice",{action:"list"}).then(r=>setNotices(r.items||[])).catch(()=>{});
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
              onChange={async (e) => {
                if (dirty && !(await confirmAction("未保存の変更を破棄しますか？")))
                  return;
                setNotice(null);
                setError("");
                setDirty(false);
                setScope(e.target.value);
                setMessage("");
              }}
            >
              <option value="global">すべての会社</option>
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
                {busy ? <SignalLoader size="inline" /> : "お知らせを保存"}
              </button>
              <small className="muted">
                変更履歴と編集した担当者を記録します。担当先のお知らせがある場合は、全体向けより優先します。
              </small>
            </>
          )}
        </form>
      )}
      <hr />
      <h3>担当会社</h3>
      {access.workspaces.length ? (
        <p>
          左上の会社切り替えから担当先を選び、Studioで投稿を作成し、予約・公開できます。
        </p>
      ) : (
        <p>
          まだ担当先がありません。運営管理者による割り当てをお待ちください。
        </p>
      )}
      <p className="muted">
        運用代行は担当先の設定・SNS接続・投稿作成を管理します。運営管理者はすべての会社を管理できます。
      </p>
    </section>
  );
}
export function OperatorAssignments() {
  const [rows, setRows] = useState<{ uid: string; name: string }[]>([]),
    [uid, setUid] = useState(""),
    [available, setAvailable] = useState<{uid:string;name:string}[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([request("workspace/operators"),request("operator/registry")])
      .then(([r,registry]) => {
        if (active) { setRows(r.operators); setAvailable(registry.operators); }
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
    <section className="panel operator-assignment-panel">
      <h2>運用代行の割り当て</h2>
      <p className="muted">
        現在選択中の会社を担当する運用代行を設定します。この画面は運営管理者だけに表示されます。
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
          運用代行を選択
          <select required value={uid} disabled={busy} onChange={(e)=>setUid(e.target.value)}>
            <option value="">選択してください</option>
            {available.filter(a=>!rows.some(r=>r.uid===a.uid)).map(a=><option key={a.uid} value={a.uid}>{a.name}</option>)}
          </select>
        </label>
        <button className="button" disabled={busy || !uid.trim()}>
          担当に追加
        </button>{!uid.trim()&&<p className="note">担当者を選択すると追加できます</p>}
      </form>
      {!available.length && <p className="note">登録済みの運用代行はまだありません</p>}
      {rows.map((row) => (
        <div className="operator-assignment" key={row.uid}>
          <span>{row.name || "運用代行"}</span>
          <button
            className="button small"
            disabled={busy}
            onClick={async () => {
              if (
                (await confirmAction(
                  "この運営担当のアクセスを解除しますか？作成した投稿は残ります。",))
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
