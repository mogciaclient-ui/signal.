"use client";
import { SignalLoader } from "../components/SignalLoader";
import {useSearchParams} from "next/navigation";
import { useState } from "react";
import type { AdAccount, AdRow } from "../lib/instagram-engagement";
async function request(path: string, body: unknown) {
  const r = await fetch(`/api/instagram/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || "広告データを読み込めませんでした。");
  return d;
}
const day = (offset = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(
    new Date(Date.now() + offset * 86400000),
  );
export default function InstagramAds({ accountId,canConnect=false }: { accountId: string;canConnect?:boolean }) {
  const query=useSearchParams();
  const result=query.get("adsConnection");
  const [accounts, setAccounts] = useState<AdAccount[]>([]),
    [selected, setSelected] = useState(""),
    [from, setFrom] = useState(() => day(-29)),
    [to, setTo] = useState(() => day()),
    [rows, setRows] = useState<AdRow[]>([]),
    [report, setReport] = useState<{
      account: AdAccount;
      range: { from: string; to: string };
      scope: string;
    }>(),
    [cursor, setCursor] = useState<string>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  function reset() {
    setReport(undefined);
    setRows([]);
    setCursor(undefined);
  }
  async function connect() {
    setBusy(true);
    setError("");
    reset();
    try {
      const r = await request("ad-accounts", { accountId });
      setAccounts(r.accounts);
      setSelected(r.accounts[0]?.id || "");
      if (!r.accounts.length)
        setError(
          "広告アカウントがありません。ZernioでFacebookの広告閲覧権限を確認してください。",
        );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function load(more = false) {
    setBusy(true);
    setError("");
    if (!more) reset();
    try {
      const r = await request("ad-report", {
        accountId,
        adAccountId: selected,
        fromDate: from,
        toDate: to,
        cursor: more ? cursor : undefined,
      });
      setRows((old) => (more ? [...old, ...r.rows] : r.rows));
      setReport(r);
      setCursor(r.nextCursor);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function number(value?: string) {
    return value === undefined
      ? "—"
      : Number(value).toLocaleString("ja-JP", { maximumFractionDigits: 2 });
  }
  return (
    <section className="panel">
      <div className="section-title">
        <h2>Instagram広告の成果</h2>
        {canConnect&&<button className="button primary" disabled={busy} onClick={async()=>{setBusy(true);setError("");try{const result=await request("ads-connect",{accountId});window.location.assign(result.authUrl)}catch(e){setError((e as Error).message);setBusy(false)}}}>広告アカウントを接続</button>}
        <button className="button" disabled={busy} onClick={connect}>
          広告アカウントを取得
        </button>
      </div>
      {result&&<p role={result==="connected"?"status":"alert"} className={`alert ${result==="connected"?"success":"error"}`}>{result==="connected"?"広告用の接続を確認しました。「広告アカウントを取得」で閲覧できる広告アカウントを確認してください":result==="cancelled"?"接続をキャンセルしました":result==="limited"?"権限が不足しているため接続を保存しませんでした。再接続してください":"接続を確認できませんでした。もう一度接続してください"}</p>}
      <p className="note">
        広告アカウントのInstagram配信分を集計します。広告の作成・配信・予算変更は行いません。金額は広告アカウントの通貨、日付は広告アカウントのタイムゾーンに基づきます。
      </p>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {accounts.length > 0 && (
        <div className="ads-controls">
          <label>
            広告アカウント
            <select
              aria-label="広告アカウント"
              value={selected}
              disabled={busy}
              onChange={(e) => {
                setSelected(e.target.value);
                reset();
              }}
            >
              {accounts.map((a) => (
                <option value={a.id} key={a.id}>
                  {a.name} · {a.currency}
                </option>
              ))}
            </select>
          </label>
          <label>
            開始日
            <input
              type="date"
              value={from}
              disabled={busy}
              onChange={(e) => {
                setFrom(e.target.value);
                reset();
              }}
            />
          </label>
          <label>
            終了日
            <input
              type="date"
              value={to}
              disabled={busy}
              onChange={(e) => {
                setTo(e.target.value);
                reset();
              }}
            />
          </label>
          <button
            className="button primary"
            disabled={busy || !selected}
            onClick={() => void load()}
          >
            {busy ? <SignalLoader size="inline" /> : "成果を取得"}
          </button>
        </div>
      )}
      {busy && !report && <SignalLoader size="section" />}
      {report && (
        <>
          <p>
            {report.account.name} · {report.account.currency} ·{" "}
            {report.range.from}〜{report.range.to}
          </p>
          <p className="note">{report.scope}</p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "キャンペーン",
                    `消化金額 (${report.account.currency})`,
                    "表示回数",
                    "クリック",
                    "CTR (%)",
                    "CPC",
                    "CPM",
                  ].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.campaign_id}:${i}`}>
                    <td>{r.campaign_name}</td>
                    {[
                      r.spend,
                      r.impressions,
                      r.clicks,
                      r.ctr,
                      r.cpc,
                      r.cpm,
                    ].map((v, j) => (
                      <td key={j}>{number(v)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows.length && (
            <p>指定期間に取得できるInstagram広告の成果はありません。</p>
          )}
          {cursor && (
            <button
              className="button"
              disabled={busy}
              onClick={() => void load(true)}
            >
              次のキャンペーンを取得
            </button>
          )}
        </>
      )}
    </section>
  );
}
