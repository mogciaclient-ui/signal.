"use client";
import Link from "./social-link";
import {confirmAction} from "./confirm-action";
import Image from "next/image";

import { SignalLoader } from "../components/SignalLoader";
import {useSearchParams} from "next/navigation";
import { useEffect, useRef, useState, useEffectEvent } from "react";
import {notify} from "./toast";
import AdsDelivery from './ads-delivery';
import AdsLibrary from "./ads-library";
import AdsPlanner from "./ads-planner";
import {websiteSummary,websiteEventLabel,adNumber} from "../lib/ads-website-results";
import styles from "./ads-report.module.css";
import type {AdsPlan} from "../lib/ads-plan";
import type { AdAccount, AdRow, AdCampaign } from "../lib/instagram-engagement";
async function request(path: string, body: unknown) {
  const r = await fetch(`/api/instagram/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok) {if(d.code==="REAUTH_REQUIRED")window.dispatchEvent(new Event("signal:reauth-required"));throw new Error(d.error || "広告データを読み込めませんでした。");}
  return d;
}
const day = (offset = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(
    new Date(Date.now() + offset * 86400000),
  );
export default function InstagramAds({accountId,accountName='',canConnect=false,canEdit=false,plans=[],strategy,platform='instagram'}:{accountId:string;platform?:'instagram'|'facebook';accountName?:string;canConnect?:boolean;canEdit?:boolean;plans?:AdsPlan[];strategy?:import("../lib/model").StrategyPlan;evidence?:import("../lib/model").Account["adsEvidence"]}){
 const query=useSearchParams();const tab=(query.has('adsConnection')||query.get('tab')==='report'?'report':query.get('tab')==='list'?'list':query.get('tab')==='delivery'?'delivery':'plan') as 'plan'|'list'|'report'|'delivery';
 const setTab=(next:typeof tab)=>{const url=new URL(window.location.href);url.searchParams.set('tab',next);window.history.replaceState(null,'',url)};

 const [library,setLibrary]=useState(plans),[initial,setInitial]=useState<AdsPlan>(),[editorKey,setEditorKey]=useState(0);
 const open=(plan?:AdsPlan)=>{setInitial(plan);setEditorKey(n=>n+1);setTab('plan')};
 const saved=(plan:AdsPlan)=>setLibrary(old=>[plan,...old.filter(p=>p.id!==plan.id)]);
 return <><div className="tabs" role="tablist" aria-label="広告のメニュー">{[{key:'plan',label:'計画・制作'},{key:'list',label:'広告一覧'},{key:'delivery',label:'配信'},{key:'report',label:'成果レポート'}].map(t=><button key={t.key} type="button" role="tab" aria-selected={tab===t.key} className={tab===t.key?'on':''} onClick={()=>setTab(t.key as typeof tab)}>{t.label}</button>)}</div><div hidden={tab!=='delivery'}>{tab==='delivery'&&<AdsDelivery accountId={accountId} accountName={accountName} plans={library} canEdit={canEdit} onSaved={saved} onEdit={open} onReport={()=>setTab('report')}/>}</div><div hidden={tab!=='plan'}><AdsPlanner strategy={strategy} key={editorKey} accountId={accountId} accountName={accountName} platform={platform} initial={initial} canEdit={canEdit} onSaved={saved}/></div><div hidden={tab!=='list'}><AdsLibrary plans={library} onOpen={open} onNew={()=>open()} canEdit={canEdit}/></div><div hidden={tab!=='report'}>{tab==='report'&&<AdsReport accountId={accountId} canConnect={canConnect} platform={platform}/>}</div></>;
}

function AdsReport({ accountId,canConnect=false,platform='instagram' }: { accountId: string;canConnect?:boolean;platform?:'instagram'|'facebook' }) {
  const query=useSearchParams();
  const result=query.get("adsConnection");
  const remember=(key:string,value:string)=>{const url=new URL(window.location.href);if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);window.history.replaceState(null,'',url)};
  const queryDate=(key:string)=>{const value=query.get(key);return value&&/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value)?value:undefined};
  const notified=useRef(false);
  useEffect(()=>{
    if(result!=="connected"||notified.current)return;
    notified.current=true;
    notify("広告アカウントを接続しました");
    const url=new URL(window.location.href);
    url.searchParams.delete("adsConnection");
    window.history.replaceState(window.history.state,"",url.pathname+url.search+url.hash);
  },[result]);
  const [cached]=useState(()=>{try{const raw=sessionStorage.getItem(`signal.ads.report.v2.${accountId}`);if(!raw||raw.length>400000)return null;const v=JSON.parse(raw);if(v.accountId!==accountId||Date.now()-v.savedAt>86400000||!Number.isFinite(v.savedAt)||!Array.isArray(v.rows)||!v.rows.every((row:AdRow)=>typeof row.campaign_id==="string"&&typeof row.campaign_name==="string"&&typeof row.publisher_platform==="string")||typeof v.report?.account?.id!=="string"||typeof v.report?.account?.name!=="string"||typeof v.report?.scope!=="string"||!/^20\d{2}-\d{2}-\d{2}$/.test(v.report.range?.from)||!/^20\d{2}-\d{2}-\d{2}$/.test(v.report.range?.to))return null;return v as {accountId:string;savedAt:number;rows:AdRow[];report:{account:AdAccount;range:{from:string;to:string};scope:string};cursor?:string}}catch{return null}});
  const [binding,setBinding]=useState("");
  const [retrievedAt,setRetrievedAt]=useState(cached?.savedAt||0);
  const [inquiryEvent,setInquiryEvent]=useState(""),[applicationEvent,setApplicationEvent]=useState("");
  const [accounts, setAccounts] = useState<AdAccount[]>(cached?[cached.report.account]:[]),
    [selected, setSelected] = useState(query.get("adsAccount")||cached?.report.account.id||""),
    [from, setFrom] = useState(() => queryDate("from")||cached?.report.range.from||day(-29)),
    [to, setTo] = useState(() => queryDate("to")||cached?.report.range.to||day()),
    [rows, setRows] = useState<AdRow[]>(cached?.rows||[]),
    [report, setReport] = useState<{
      account: AdAccount;
      range: { from: string; to: string };
      scope: string;
    }|undefined>(cached?.report),
    [cursor, setCursor] = useState<string|undefined>(cached?.cursor),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [showDetails,setShowDetails]=useState(false);
  const [placement,setPlacement]=useState<'all'|'instagram'|'facebook'>(()=>query.get('placement')==='instagram'?'instagram':query.get('placement')==='facebook'?'facebook':'all');
  const [campaigns,setCampaigns]=useState<AdCampaign[]>([]),[campaignPage,setCampaignPage]=useState<number|null>(null),[campaignError,setCampaignError]=useState('');
  useEffect(()=>{let active=true;request("ad-accounts",{accountId}).then(r=>{if(active){setAccounts(r.accounts);setSelected(old=>r.accounts.some((a:AdAccount)=>a.id===old)?old:r.accounts[0]?.id||'');if(!r.accounts.some((a:AdAccount)=>a.id===cached?.report.account.id))reset()}}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[accountId,cached?.report.account.id]);
  const autoLoad=useEffectEvent(()=>{void load()});
  useEffect(()=>{if(selected)autoLoad()},[selected]);
  useEffect(()=>{if(!report||!retrievedAt)return;try{const snapshot=JSON.stringify({accountId,savedAt:retrievedAt,rows,report:{account:report.account,range:report.range,scope:report.scope},cursor});if(snapshot.length<=400000)sessionStorage.setItem(`signal.ads.report.v2.${accountId}`,snapshot)}catch{/* Reading the report remains possible without browser storage. */}},[accountId,rows,report,cursor,retrievedAt]);
  const visibleRows=rows.filter(r=>placement==='all'||r.publisher_platform===placement);
  const sum=(key:'spend'|'impressions'|'clicks')=>{const values=visibleRows.map(r=>adNumber(r[key])).filter((n):n is number=>n!==null);return values.length?values.reduce((a,b)=>a+b,0):null};
  const eventTypes=[...new Set(rows.flatMap(r=>r.website?.events.map(e=>e.action_type)||[]))].sort();
  const totals=websiteSummary(visibleRows,inquiryEvent,applicationEvent);
  const eventValue=(row:AdRow,key:string)=>key?adNumber(row.website?.events.find(e=>e.action_type===key)?.value):null;
  const display=(n:number|null|undefined)=>n===null||n===undefined?"—":n.toLocaleString("ja-JP",{maximumFractionDigits:2});
  function reset() {
    setInquiryEvent("");setApplicationEvent("");
    setCampaigns([]);setCampaignPage(null);setCampaignError("");
    setReport(undefined);
    setRows([]);
    setCursor(undefined);
  }
  async function load(more = false) {
    setBusy(true);
    setError("");
    if (!more && !(report?.account.id===selected&&report.range.from===from&&report.range.to===to)) reset();
    try {
      const r = await request("ad-report", {
        accountId,
        adAccountId: selected,
        fromDate: from,
        toDate: to,
        cursor: more ? cursor : undefined,
        placements:"all",
      });
      setRows((old) => (more ? [...old, ...r.rows] : r.rows));
      setReport(r);setRetrievedAt(Date.now());
      setCursor(r.nextCursor);
      if(!more)await loadCampaigns();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function loadCampaigns(page=1){
    setCampaignError('');
    try{const r=await request('ad-campaigns',{accountId,adAccountId:selected,page:String(page)});setCampaigns(old=>page===1?r.campaigns:[...old,...r.campaigns.filter((c:AdCampaign)=>!old.some(o=>o.id===c.id))]);setCampaignPage(r.nextPage)}catch(e){setCampaignError((e as Error).message)}
  }
  const campaignStatus=(status:string)=>({active:'有効',paused:'停止中',campaign_paused:'停止中',adset_paused:'広告セット停止中',deleted:'削除済み',archived:'終了',in_process:'処理中',pending_review:'審査中',disapproved:'不承認',with_issues:'要確認',limited:'制限あり'} as Record<string,string>)[status.toLowerCase()]||'状態未取得';
  function number(value?: string) {
    return value === undefined
      ? "—"
      : Number(value).toLocaleString("ja-JP", { maximumFractionDigits: 2 });
  }
  return (
    <section className="panel">
      <div className={styles.reportHeader}><div className={styles.reportTitle}><Image src={`/social/${platform}.png`} alt="" width={32} height={32} sizes="32px"/><div><h2>広告の成果レポート</h2><p>{accounts.length?'確認済みの広告アカウントから、期間を選んで表示':'広告アカウントを確認して、配信結果を表示'}</p></div></div><div className={styles.connectionActions}>{canConnect&&<button type="button" className={styles.connectionLink} disabled={busy} onClick={async()=>{setBusy(true);setError("");try{const result=await request("ads-connect",{accountId});window.location.assign(result.authUrl)}catch(e){setError((e as Error).message);setBusy(false)}}}>接続を設定</button>}</div></div>
      {report&&retrievedAt>0&&<p className="note">最終取得：{new Date(retrievedAt).toLocaleString("ja-JP")} {busy?"· 更新中":""}</p>}
      {result&&result!=="connected"&&<p role="alert" className="alert error">{result==="cancelled"?"接続をキャンセルしました":result==="limited"?"権限が不足しているため接続を保存しませんでした。再接続してください":"接続を確認できませんでした。もう一度接続してください"}</p>}
      {!accounts.length&&!error&&<p className="note">広告アカウントを確認すると、配信状況と成果を表示できます。まだ接続していない場合は「接続を設定」から接続してください</p>}
      {canConnect&&<details><summary>この会社の広告アカウントを登録</summary><p className="note">Metaで所有会社を確認し、この会社に使う広告アカウントのIDだけ登録してください。登録前の広告は表示・取得しません。</p><label>広告アカウントID<input value={binding} placeholder="act_123456789" onChange={e=>setBinding(e.target.value)}/></label><button type="button" className="button" disabled={busy||!/^act_\d+$/.test(binding)} onClick={async()=>{if(!(await confirmAction('この広告アカウントが選択中の会社のものだと確認しましたか？')))return;setBusy(true);setError('');try{const r=await request('ad-account-bind',{accountId,adAccountId:binding,confirmOwnership:true});setAccounts(r.accounts);setSelected(binding);setBinding('')}catch(e){setError((e as Error).message)}finally{setBusy(false)}}}>確認して登録</button></details>}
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
                setSelected(e.target.value);remember("adsAccount",e.target.value);
                reset();
              }}
            >
              {accounts.map((a) => (
                <option value={a.id} key={a.id}>
                  {a.name} ({a.id.slice(-4)}) · {a.currency}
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
                setFrom(e.target.value);remember("from",e.target.value);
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
                setTo(e.target.value);remember("to",e.target.value);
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
          <section className={styles.campaignSection}><div className={styles.heading}><h3>広告の配信状況</h3></div>{campaignError&&<p role="alert" className="invalid">{campaignError}</p>}<div className={styles.campaignList}>{campaigns.map(c=><article key={c.id}><div><b>{c.name}</b><small>{c.adCount===null?'広告数未取得':`広告 ${c.adCount}件`}</small>{c.status.toLowerCase()==='paused'&&c.campaignStatus.toLowerCase()==='active'&&<small> · キャンペーンは有効・広告は停止中</small>}</div><span className={c.status.toLowerCase()==='active'?styles.activeStatus:styles.status}>{campaignStatus(c.status)}</span>{!['unknown','approved','none',''].includes(c.reviewStatus.toLowerCase())&&<small>審査：{({pending:'審査中',pending_review:'審査中',disapproved:'不承認',rejected:'不承認',in_review:'審査中',in_process:'審査中'} as Record<string,string>)[c.reviewStatus.toLowerCase()]||'確認が必要'}</small>}</article>)}</div>{!campaignError&&!campaigns.length&&<p className="note">この広告アカウントで取得できるキャンペーンはありません</p>}{campaignPage&&<button type="button" className="button primary small" disabled={busy} onClick={()=>{setBusy(true);void loadCampaigns(campaignPage).finally(()=>setBusy(false))}}>キャンペーンをさらに表示</button>}</section>
          <div className={styles.placementTabs} role="group" aria-label="成果の配信先">{([['all','すべて'],['instagram','Instagram'],['facebook','Facebook']] as const).map(([key,label])=><button type="button" key={key} aria-pressed={placement===key} onClick={()=>{setPlacement(key);remember("placement",key)}}>{label}</button>)}</div>
          <div className={styles.metricSummary}>{[{label:`消化金額 (${report.account.currency})`,value:sum('spend')},{label:'表示回数',value:sum('impressions')},{label:'クリック全体',value:sum('clicks')}].map(m=><article key={m.label}><span>{m.label}</span><strong>{display(m.value)}</strong></article>)}</div>
          <div className={styles.funnel} aria-label="サイトへの訪問と成果">{[
            {label:"サイトへのクリック",stat:totals.outboundClicks,detail:"Metaの外部リンククリック"},
            {label:"ページ閲覧",stat:totals.landingPageViews,detail:"リンク先ページの読み込み"},
            {label:"問い合わせ",stat:totals.inquiries,detail:inquiryEvent?websiteEventLabel(inquiryEvent):"計測イベントを選択してください"},
            {label:"応募",stat:totals.applications,detail:applicationEvent?websiteEventLabel(applicationEvent):"計測イベントを選択してください"},
          ].map(c=><article key={c.label}><span>{c.label}</span><strong>{display(c.stat.value)}<small>{c.stat.value===null?"":"回"}</small></strong><p>{c.detail}</p>{c.detail==="計測イベントを選択してください"&&<Link href="/settings/tracking">サイトの成果計測を設定する →</Link>}{c.stat.known>0&&c.stat.known<c.stat.total&&<small>取得できた{c.stat.known}/{c.stat.total}件の配信先別データ</small>}</article>)}</div>
          <div className={styles.mapping}><div><h3>サイトの成果イベント</h3><p>問い合わせ・応募の完了に対応するイベントを、それぞれ選んでください</p></div>{[{label:"問い合わせ",value:inquiryEvent,other:applicationEvent,set:setInquiryEvent},{label:"応募",value:applicationEvent,other:inquiryEvent,set:setApplicationEvent}].map(m=><label key={m.label}>{m.label}のイベント<select value={m.value} onChange={e=>m.set(e.target.value)}><option value="">未選択</option>{eventTypes.map(type=><option key={type} value={type} disabled={type===m.other}>{websiteEventLabel(type)}</option>)}</select></label>)}</div>
          {!eventTypes.length&&rows.length>0&&<p className={styles.measurement}>サイト内の成果イベントは取得できていません。リンク先サイトのMetaピクセル／コンバージョンAPIと、問い合わせ・応募完了のイベント設定を確認してください</p>}
          <p className="note">「—」は未取得です。未計測と0件は区別しています。件数は人数ではなく、Metaの広告成果の計測設定に基づく回数です{cursor?" · 取得済みのキャンペーン分を表示しています":""}</p>
          <button type="button" className="text-button" aria-expanded={showDetails} onClick={()=>setShowDetails(!showDetails)}>詳しく見る（CTR・CPC・CPM）</button>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "キャンペーン",
                    "配信先",
                    `消化金額 (${report.account.currency})`,
                    "表示回数",
                    "クリック全体",
                    "サイトへのクリック",
                    "ページ閲覧",
                    "問い合わせ",
                    "応募",
                    ...(showDetails?["CTR (%)","CPC","CPM"]:[]),
                  ].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((r, i) => (
                  <tr key={`${r.campaign_id}:${i}`}>
                    <td>{r.campaign_name}</td><td>{r.publisher_platform==="instagram"?"Instagram":"Facebook"}</td>
                    {[
                      r.spend,
                      r.impressions,
                      r.clicks,
                      r.website?.outboundClicks==null?undefined:String(r.website.outboundClicks),
                      r.website?.landingPageViews==null?undefined:String(r.website.landingPageViews),
                      eventValue(r,inquiryEvent)==null?undefined:String(eventValue(r,inquiryEvent)),
                      eventValue(r,applicationEvent)==null?undefined:String(eventValue(r,applicationEvent)),
                      ...(showDetails?[r.ctr,r.cpc,r.cpm]:[]),
                    ].map((v, j) => (
                      <td key={j}>{number(v)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!visibleRows.length && (
            <p>指定期間に取得できる広告の成果はありません。</p>
          )}
          {cursor && (
            <button
              className="button"
              disabled={busy}
              onClick={() => void load(true)}
            >
              成果をさらに取得
            </button>
          )}
        </>
      )}
    </section>
  );
}
