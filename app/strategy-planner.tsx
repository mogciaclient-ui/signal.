"use client";
import {monthCalendar,slotOverdue} from "../lib/calendar";
import ProductionMemoCard,{useMemoJob,MemoCost} from "./production-memo-card";
import {useAIConfig} from "./ai-client";
import {memoType} from "../lib/production-memo";
import {confirmAction} from "./confirm-action";
import {strategyGoalForPurpose,strategyPurposes} from "../lib/strategy-purpose";
import {actionChoices} from "../lib/brand-design";
import {useToastMessage} from "./toast";
import { planWithProfile, initialProfilePlan, type BusinessProfile } from "../lib/business-profile";
import {editorialSlots,suggestedTime,monthDays,relatedPost,inheritPreviousInputs} from "../lib/editorial-plan";
import {persistStrategyDraft,restoreStrategyDraft,strategyInputSnapshot} from "../lib/strategy-drafts";
import { SignalLoader } from "../components/SignalLoader";
import StrategySelectionsForm from "./strategy-selections";
import { emptySelections, selectionBrief } from "../lib/strategy-selections";
import {jstDay,type Post,type State} from "../lib/model";
import { useEffect, useRef, useState,useEffectEvent } from "react";
import { contentFor, formatLabel } from "../lib/social-content";
import type { SocialPlatform } from "../lib/accounts";
import StrategyAI from "./strategy-ai";
import Link from "./social-link";
import type { StrategyPlan, StrategySlot } from "../lib/model";
import { blankStrategy } from "../lib/strategy";

export default function StrategyPlanner({
  profile,
  workspaceId,
  plans,
  initialMonth,
  initialSlotId,
  posts = [],
  platform = "instagram",
  accountId,
  onRefresh,
  canEdit,
  onSave,
  onDelete,
  onDirtyChange,
}: {
  state:State;
  learning?: ReturnType<typeof import("../lib/post-classification-view").classificationEvidence>;
  profile?: BusinessProfile;
  workspaceId:string;
  onDirtyChange?: (dirty: boolean) => void;
  initialMonth?: string;
  initialSlotId?:string;
  plans: StrategyPlan[];
  posts?: Post[];
  platform?: SocialPlatform;
  accountId?: string;
  onRefresh: () => Promise<void>;
  canEdit: boolean;
  connected: boolean;
  onSave: (plan: StrategyPlan) => Promise<StrategyPlan>;
  onDelete:(plan:StrategyPlan)=>Promise<{localOnly?:boolean}>;
}) {
  const content = contentFor(platform);
  function initialPlan(month?:string) {
    const key = /^20\d{2}-(0[1-9]|1[0-2])$/.test(month || "") ? month : blankStrategy().month;
    const existing=plans.find(p=>p.month===key);
    if(existing && (existing.updatedAt || existing.objective || existing.slots.length)) return profile&&!existing.selections?.strengths.length?planWithProfile(existing,profile,platform):existing;
    const base=inheritPreviousInputs(existing && profile ? planWithProfile(existing,profile,platform) : initialProfilePlan(key,profile,platform),plans);
    try {return {...base,slots:editorialSlots(base,undefined,platform,plans,posts).filter(s=>s.eventId||s.carryFrom||s.sourcePostId)}}catch{return base}
  }
  const key=(month:string)=>`signal.strategy.draft.${workspaceId}.${accountId||platform}.${month}`;
  const storage=()=>{try{return typeof window!=="undefined"?window.sessionStorage:undefined}catch{return undefined}};
  const [initial]=useState(()=>{const base=initialPlan(initialMonth);return {...restoreStrategyDraft(storage(),key(base.month),base),baseline:strategyInputSnapshot(base)}});
  const [plan,setPlan]=useState(initial.plan);
  const [baseline,setBaseline]=useState(initial.baseline);
  const dirty=strategyInputSnapshot(plan)!==baseline;
  const [busy, setBusy] = useState(false);
  useEffect(()=>{persistStrategyDraft(storage(),`signal.strategy.draft.${workspaceId}.${accountId||platform}.${plan.month}`,plan,dirty)},[plan,dirty,workspaceId,accountId,platform]);
  useEffect(() => {
    onDirtyChange?.(dirty || busy);
  }, [dirty, busy, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const [message, setMessage] = useToastMessage();
  const [error, setError] = useState("");
  const disabled = !canEdit || busy;
  function change(patch: Partial<StrategyPlan>) {
    setPlan((p) => ({ ...p, ...patch }));

    setMessage("");
    setError("");
  }
  function slotChange(id: string, patch: Partial<StrategySlot>) {
    change({
      slots: plan.slots.map((s) => (s.id === id ? { ...s, ...patch,basis:s.eventId || s.carryFrom ? s.basis : "manual" } : s)),
    });
  }
  function chooseMonth(value: string) {
    if(!value || value===plan.month)return;
    persistStrategyDraft(storage(),key(plan.month),plan,dirty);
    const base=initialPlan(value);
    const recovered=restoreStrategyDraft(storage(),key(value),base);
    const url=new URL(window.location.href);url.searchParams.set("month",value);window.history.replaceState(null,"",url);
    setPlan(recovered.plan);
    setBaseline(strategyInputSnapshot(base));
    setMessage("");
    setError("");
  }
  const followMonth=useEffectEvent((month:string)=>{if(month!==plan.month)chooseMonth(month)});
  useEffect(()=>{if(!initialMonth)return;const frame=requestAnimationFrame(()=>followMonth(initialMonth));return()=>cancelAnimationFrame(frame)},[initialMonth]);
  const {config:memoConfig}=useAIConfig();
  const [showMemo,setShowMemo]=useState(false);
  const memoJob=useMemoJob(plan.productionMemoJob,async r=>{if(r.plan){setPlan(current=>({...current,productionMemoJob:r.plan!.productionMemoJob,slots:current.slots.map(s=>({...s,brief:r.plan!.slots.find(x=>x.id===s.id)?.brief||s.brief}))}));await onRefresh()}},`${accountId}:${plan.month}`);
  async function assemble() {
    try {
      if((!profile?.name||!profile.services)&&!(await confirmAction("会社のプロフィールが未入力のため、制作メモが一般的な内容になります。このまま作成しますか？")))return;
      const next={...plan,slots:editorialSlots(plan,undefined,platform,plans,posts)};
      const saved=await onSave(next);setPlan(saved);setBaseline(strategyInputSnapshot(saved));
      if((memoConfig?.ready||memoConfig?.productionMemoReady)&&saved.slots.some(s=>!s.brief&&!relatedPost(posts,saved.month,s,plans)))await memoJob.start({accountId,month:saved.month,all:true});
      else setMessage(saved.slots.every(s=>s.brief)?"投稿枠を保存しました。編集済みの制作メモはそのまま残しています":"投稿枠を保存しました。制作メモの生成にはAIの接続設定が必要です");
    } catch(e){setError((e as Error).message)}
  }
  const editorRef=useRef<HTMLElement>(null);
  const selectedPurposes=strategyPurposes(plan);
  const tooManyPurposes=selectedPurposes.length>3;
  const [slotView,setSlotView]=useState<"list"|"calendar">("list");
  const grid=monthCalendar(plan.month);
  const monthLabel=plan.month.replace("-","/");
  const [showPast,setShowPast]=useState(false);
  const savedPlans=plans.filter(p=>!p.deletedAt&&!!p.updatedAt).slice().sort((a,b)=>{const current=jstDay().slice(0,7);return a.month===current?-1:b.month===current?1:a.month>=current&&b.month>=current?a.month.localeCompare(b.month):a.month>=current?-1:b.month>=current?1:b.month.localeCompare(a.month)});
  async function openSaved(saved:StrategyPlan){
    let target=saved;
    if(dirty&&!(await confirmAction("未保存の変更があります。保存した計画を開きますか？",{onSave:async()=>{const result=await onSave(plan);if(saved.month===plan.month)target=result}})))return;
    persistStrategyDraft(storage(),key(plan.month),plan,false);
    persistStrategyDraft(storage(),key(saved.month),saved,false);
    const url=new URL(window.location.href);url.searchParams.set("month",target.month);window.history.replaceState(null,"",url);
    setPlan(structuredClone(target));setBaseline(strategyInputSnapshot(target));setSelectedSlotId("");setError("");setMessage(`${saved.month.replace('-','/')}の保存した計画を開きました`);
    requestAnimationFrame(()=>{editorRef.current?.focus({preventScroll:true});editorRef.current?.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth",block:"start"})});
  }
  async function removePlan(saved:StrategyPlan){
    if(!(await confirmAction(`${saved.month.replace('-','/')}の計画を削除しますか？作成済みの投稿・予約は残ります。`)))return;
    setBusy(true);setError("");
    try{const result=await onDelete(saved);persistStrategyDraft(storage(),key(saved.month),saved,false);if(plan.month===saved.month){const blank={...blankStrategy(saved.month),accountId};setPlan(blank);setBaseline(strategyInputSnapshot(blank));setSelectedSlotId("")}setMessage(result.localOnly?"ローカルの計画を削除しました。本番・作成済みの投稿・予約は変更していません":"計画を削除しました。作成済みの投稿・予約は残しています")}catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  const [selectedSlotId,setSelectedSlotId]=useState(initialSlotId||"");
  const upcoming=plan.slots.filter(s=>!s.sourcePostId&&s.basis!=="published"&&relatedPost(posts,plan.month,s,plans)?.status!=="published").sort((a,b)=>Number(slotOverdue(b))-Number(slotOverdue(a))||a.date.localeCompare(b.date));
  const selectedSlot=upcoming.find(s=>s.id===selectedSlotId)||upcoming[0];
  const [year, month] = plan.month.split("-").map(Number);
  const lastDate = `${plan.month}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}`;
  return (
    <>
    <form
      className="strategy-planner"
      onSubmit={async (e) => {
        e.preventDefault();
        if(tooManyPurposes){setError(`目的が${selectedPurposes.length}つ選ばれています。3つまでに減らしてください`);return;}
        setBusy(true);
        setError("");
        setMessage("");
        try {
          const saved = await onSave(plan);
          setPlan(saved);
          setBaseline(strategyInputSnapshot(saved));
          setMessage("月間方針を保存しました。");
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <section className="panel saved-strategies" aria-labelledby="saved-strategies-title"><div className="section-title"><h2 id="saved-strategies-title">保存した計画</h2><span className="muted">{savedPlans.length}件</span></div>
      {savedPlans.length?<div className="saved-strategy-list">{savedPlans.slice(0,showPast?undefined:3).map((saved,index,visible)=><article key={saved.month} className={saved.month===plan.month?"saved-strategy-current":""}>{(index===0||Math.sign(saved.month.localeCompare(jstDay().slice(0,7)))!==Math.sign(visible[index-1].month.localeCompare(jstDay().slice(0,7))))&&<small className="saved-strategy-group">{saved.month===jstDay().slice(0,7)?"今月の計画":saved.month>jstDay().slice(0,7)?"これからの計画":"過去の計画"}</small>}<div><span className="saved-strategy-month">{saved.month.replace('-','/')} {saved.month===jstDay().slice(0,7)&&<small>今月</small>}</span><h3>{strategyPurposes(saved)[0]||saved.objective||"目的未設定"}{strategyPurposes(saved).length>1?` ほか${strategyPurposes(saved).length-1}つ`:""}</h3><p>月{saved.monthlyPosts}本 · 投稿枠{saved.slots.filter(slot=>slot.basis!=="published").length}件</p></div><div className="saved-strategy-actions"><button type="button" className="button primary small" disabled={busy} onClick={()=>openSaved(saved)}>{canEdit?"確認・編集":"確認する"}</button>{canEdit&&<button type="button" className="icon-button" title="計画を削除" aria-label={`${saved.month}の計画を削除`} disabled={busy} onClick={()=>void removePlan(saved)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button>}</div></article>)}</div>:<p className="note">このSNSアカウントに保存した計画はありません</p>}{savedPlans.length>3&&<button type="button" className="text-button" onClick={()=>setShowPast(v=>!v)}>{showPast?"閉じる":"すべて見る"}</button>}</section>
      <section className="panel strategy-intro">
        <div className="strategy-save">
          <label>
            対象月
            <input
              aria-label="対象月"
              type="month"
              value={plan.month}
              onChange={(e) => chooseMonth(e.target.value)}
              onBlur={(e) => chooseMonth(e.target.value)}
              disabled={busy}
            />
          </label>
          {(dirty || plan.updatedAt) && (
            <span className="muted">
              {dirty ? "未保存の変更あり" : "保存済み"}
            </span>
          )}
          <button type="submit" className="button primary" disabled={disabled||tooManyPurposes}>
            {busy ? <SignalLoader size="inline" /> : "方針を保存"}
          </button>
        </div>
      </section>
      {!!plan.reviewInputs?.length && (
        <section className="panel">
          <h2>前月から引き継いだ振り返り</h2>
          <p className="muted">
            {monthLabel}のAI提案にも参照されます。改善案は検証前の仮説であり、成果を保証するものではありません。
          </p>
          {plan.reviewInputs.map((r) => (
            <details key={r.id}>
              <summary className="disclosure-heading"><span>{r.sourceMonth}の振り返り · 改善案 {r.actions.length}件 · {r.actions[0]?.title||""}</span><span aria-hidden="true">⌄</span></summary>
              <p className="caption-text">{r.summary}</p>
              <ul>
                {r.actions.map((a) => (
                  <li key={a.id}>
                    {a.decision === "continue"
                      ? "続ける"
                      : a.decision === "adjust"
                        ? "調整して試す"
                        : "やめる"}
                    ：{a.title}
                    <p>{a.criterion}</p>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </section>
      )}
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="alert success" role="status">
          {message}
        </p>
      )}
      {!canEdit && (
        <p className="note">
          計画の編集・保存はオーナーまたは編集者が行えます。
        </p>
      )}
      <StrategyAI
        platform={platform}
        onBusy={setBusy}
        plan={plan}
        accountId={accountId}
        disabled={disabled}
        onPrepare={async () => {
          if (!dirty && plan.updatedAt) return plan;
          const saved = await onSave(plan);
          setPlan(saved);
          setBaseline(strategyInputSnapshot(saved));
          return saved;
        }}
        onUpdate={async (saved) => {
          setPlan(saved);
          setBaseline(strategyInputSnapshot(saved));
          setMessage(
            `${monthLabel}の提案を保存しました。方向を選んでください`,
          );
          await onRefresh();
        }}
      >
        {(aiControls, aiResults) => (
          <>
            <div className="strategy-layout">
              <section className="panel strategy-direction" ref={editorRef} tabIndex={-1} aria-label={`${plan.month.replace("-","/")}の計画を編集`}>
                <div className="section-title">
                  <h2>
                    <span className="strategy-step">01</span> {monthLabel}の方針
                  </h2>
                  <span className="muted">{plan.month.replace("-","/")}の計画</span>
                </div>

                <div className="strategy-frequency">
                  <label>投稿本数（回／月）<input type="number" min={1} max={31} value={plan.monthlyPosts} disabled={disabled} onChange={e=>{const n=Number(e.target.value);change({monthlyPosts:n,cadence:{...plan.cadence,frequency:n,weekdays:plan.cadence?.weekdays||[],time:plan.cadence?.time||""}})}}/></label>
                  <div className="weekday-options">{[4,8,12,'daily'].map(n=><button type="button" className={`button small ${plan.monthlyPosts===(n==='daily'?monthDays(plan.month):Number(n))?'selected':''}`} aria-pressed={plan.monthlyPosts===(n==='daily'?monthDays(plan.month):Number(n))} key={n} disabled={disabled} onClick={()=>{const count=n==='daily'?monthDays(plan.month):Number(n);change({monthlyPosts:count,cadence:{...plan.cadence,frequency:n==='daily'?'daily':count,weekdays:plan.cadence?.weekdays||[],time:plan.cadence?.time||''}})}}>{n==='daily'?'毎日':`月${n}回`}</button>)}</div>
                  <fieldset className="strategy-choice-group" disabled={disabled}><legend>目的（3つまで）</legend>{tooManyPurposes&&<p className="invalid" role="alert">目的が{selectedPurposes.length}つ選ばれています。3つまでに減らしてください</p>}<div className="strategy-choice-chips">{[...new Set([...actionChoices,...selectedPurposes])].map(value=><label key={value} className={selectedPurposes.includes(value)?'selected':''}><input type="checkbox" checked={selectedPurposes.includes(value)} onChange={e=>{if(e.target.checked&&selectedPurposes.length>=3){setError('目的は3つまでです。どれかを外してから選んでください');return}const purposes=e.target.checked?[...selectedPurposes,value]:selectedPurposes.filter(v=>v!==value),cta=purposes.join(' / '),goal=strategyGoalForPurpose(purposes[0]||'');change({purposes,cta,selections:{...(plan.selections||emptySelections(platform)),goal},voice:{tone:plan.voice?.tone||'',avoid:plan.voice?.avoid||'',colors:plan.voice?.colors||['#ff8a15','#ffffff','#1b1b1b'],cta}})}}/><span>{value}</span></label>)}</div></fieldset>
                  <fieldset className="weekday-options" disabled={disabled}><legend>投稿曜日</legend><label><input type="checkbox" checked={!plan.cadence?.weekdays.length} onChange={()=>change({cadence:{...plan.cadence,frequency:plan.cadence?.frequency||plan.monthlyPosts,time:plan.cadence?.time||'',weekdays:[]}})}/>おまかせ</label>{['日','月','火','水','木','金','土'].map((v,i)=><label key={v}><input type="checkbox" checked={plan.cadence?.weekdays.includes(i)||false} onChange={e=>change({cadence:{...plan.cadence,frequency:plan.cadence?.frequency||plan.monthlyPosts,time:plan.cadence?.time||'',weekdays:e.target.checked?[...(plan.cadence?.weekdays||[]),i]:(plan.cadence?.weekdays||[]).filter(n=>n!==i)}})}/>{v}</label>)}</fieldset>
                  <label>投稿時間<input type="time" step={900} value={plan.cadence?.time||''} disabled={disabled} onChange={e=>change({cadence:{...plan.cadence,frequency:plan.cadence?.frequency||plan.monthlyPosts,weekdays:plan.cadence?.weekdays||[],time:e.target.value}})}/></label><div className="weekday-options">{['','09:00','12:00','17:00','20:00'].map(time=><button type="button" key={time} aria-pressed={(plan.cadence?.time||'')===time} className={`button small ${(plan.cadence?.time||'')===time?'selected':''}`} disabled={disabled} onClick={()=>change({cadence:{...plan.cadence,frequency:plan.cadence?.frequency||plan.monthlyPosts,weekdays:plan.cadence?.weekdays||[],time}})}>{time||'実績を参考に決める'}</button>)}</div>{!plan.cadence?.time&&<p className="note">実績から自動：{suggestedTime(posts)}（取得済みの実績がない場合は標準時刻）</p>}

                </div>

                <div className="strategy-frequency"><label className="check strategy-auto-schedule"><input type="checkbox" disabled={disabled} checked={plan.cadence?.autoSchedule!==false} onChange={e=>change({cadence:{frequency:plan.cadence?.frequency||4,weekdays:plan.cadence?.weekdays||[],time:plan.cadence?.time||'',...plan.cadence,autoSchedule:e.target.checked}})}/>指定した曜日・時間で予約する</label><label>公開前のリマインド<select disabled={disabled} value={(plan.cadence?.reminderHours||[24,1]).join(',')} onChange={e=>change({cadence:{frequency:plan.cadence?.frequency||4,weekdays:plan.cadence?.weekdays||[],time:plan.cadence?.time||'',...plan.cadence,reminderHours:e.target.value?e.target.value.split(',').map(Number):[]}})}><option value="24,1">1日前と1時間前</option><option value="72,24">3日前と1日前</option><option value="24">1日前</option><option value="6">6時間前</option><option value="1">1時間前</option><option value="">通知しない</option></select></label></div>
                <StrategySelectionsForm
                  plan={plan}
                  platform={platform}
                  industry={profile?.industry ||
                    plans
                      .slice()
                      .sort((a, b) =>
                        (b.updatedAt || "").localeCompare(a.updatedAt || ""),
                      )
                      .find((p) => p.selections?.industry)?.selections?.industry
                  }
                  profileStrengths={profile?.strengths}
                  disabled={disabled}
                  onChange={(selections) =>
                    change({ selections, ...selectionBrief(selections) })
                  }
                />

                {((!plan.selections && plan.updatedAt) || plan.legacyBrief) && (
                  <details className="strategy-legacy">
                    <summary>以前の自由入力の方針を見る</summary>
                    <p className="note">
                      選択式に切り替えても、以前の方針と投稿枠は保存されます。
                    </p>
                    <dl>
                      {Object.entries(
                        plan.legacyBrief || {
                          objective: plan.objective,
                          audience: plan.audience,
                          offer: plan.offer,
                          pillars: plan.pillars,
                          cta: plan.cta,
                          notes: plan.notes,
                        },
                      ).map(([key, value]) => (
                        <div key={key}>
                          <dt>
                            {
                              {
                                objective: "目的",
                                audience: "相手",
                                offer: "強み",
                                pillars: "テーマ",
                                cta: "行動",
                                notes: "メモ",
                              }[key]
                            }
                          </dt>
                          <dd>
                            {Array.isArray(value)
                              ? value.join("・")
                              : value || "未設定"}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                )}

                {aiControls}
                {aiResults}
                <p className="note">②はAIの提案がなくても、入力した方針・イベントから投稿枠を作れます</p>
                <button
                  type="button"
                  className="button strategy-assemble"
                  disabled={disabled||memoJob.pending}
                  onClick={()=>void assemble()}
                >
                  {plan.slots.length
                    ? "② 空いている投稿枠を埋める"
                    : "② イベント・方針から投稿枠をつくる"}{" "}
                  <span aria-hidden="true">→</span>
                </button><MemoCost/>
              </section>
              <section className="panel strategy-calendar">{memoJob.pending&&<p role="status"><SignalLoader size="inline"/>各枠の制作メモを作成中…</p>}{memoJob.error&&<p className="invalid" role="alert">{memoJob.error} <button type="button" className="button small" disabled={!canEdit||memoJob.pending} onClick={()=>void memoJob.retry()}>もう一度作る</button><MemoCost/></p>}<div className="section-title"><h2><span className="strategy-step">08</span>これから制作する投稿</h2><span>{upcoming.length}件</span></div><div className="tabs" role="group" aria-label="投稿枠の表示">{(["list","calendar"] as const).map(view=><button type="button" key={view} aria-pressed={slotView===view} onClick={()=>setSlotView(view)}>{view==="list"?"リスト":"カレンダー"}</button>)}</div>{upcoming.some(s=>!s.brief)&&<button type="button" className="button" disabled={disabled||tooManyPurposes||memoJob.pending||!(memoConfig?.ready||memoConfig?.productionMemoReady)} onClick={()=>void(async()=>{try{if(dirty){const saved=await onSave(plan);setPlan(saved);setBaseline(strategyInputSnapshot(saved))}await memoJob.start({accountId,month:plan.month,all:true})}catch(e){setError((e as Error).message)}})()}>この月の制作メモをまとめて作る（AIを1回使います）</button>}
                {!plan.slots.length?<p className="note">方針から投稿を提案すると、ここで1件ずつ確認できます</p>:<>
                  {slotView==="list"&&upcoming.length>0&&<div className="memo-upcoming-list">{upcoming.map(slot=><article key={slot.id} className={selectedSlot?.id===slot.id?'selected':''}><button type="button" className="memo-slot-title" onClick={()=>{setSelectedSlotId(slot.id);setShowMemo(true)}}><small>{slot.date.slice(5)}</small>{slotOverdue(slot)&&<strong className="invalid">予定日を過ぎています</strong>}<b>{slot.title}</b>{slot.brief?<><span>{slot.brief.common.goal}</span><p>{slot.brief.common.keyMessage}</p>{slot.brief.reel&&<small>{slot.brief.reel.durationSec}秒</small>}{slot.brief.stale&&<small>方針が変わりました</small>}</>:<span>{memoJob.pending?'制作メモを作成中…':'制作メモを作成できます'}</span>}</button><Link className="button primary small" href={relatedPost(posts,plan.month,slot,plans)?`/studio/new?edit=${relatedPost(posts,plan.month,slot,plans)!.id}`:`/studio/new?planMonth=${plan.month}&planSlot=${slot.id}`}>制作する →</Link></article>)}</div>}
                  <div hidden={slotView!=="calendar"} className="strategy-mini-calendar" aria-label="投稿予定のカレンダー">{["月","火","水","木","金","土","日"].map(w=><b key={w}>{w}</b>)}{Array.from({length:grid.cells},(_,i)=>{const n=i-grid.offset;if(n<0||n>=grid.days)return <div key={i}/>;const date=`${plan.month}-${String(n+1).padStart(2,"0")}`,slots=plan.slots.filter(s=>s.date===date);return <div key={date} className={date===jstDay()?"calendar-today":""}><small>{n+1}</small>{slots.map(s=><button key={s.id} type="button" className={relatedPost(posts,plan.month,s,plans)?.status==="published"?"published":""} disabled={!!s.sourcePostId||s.basis==="published"||relatedPost(posts,plan.month,s,plans)?.status==="published"} aria-pressed={selectedSlot?.id===s.id} onClick={()=>setSelectedSlotId(s.id)}>{s.title}</button>)}</div>})}</div>
                  {selectedSlot&&<article className="strategy-slot" key={selectedSlot.id}><h3>{selectedSlot.title}</h3>{selectedSlot.brief&&<div className="memo-slot-summary"><b>{selectedSlot.brief.common.goal}</b><p>{selectedSlot.brief.common.keyMessage}</p>{selectedSlot.brief.reel&&<small>{selectedSlot.brief.reel.durationSec}秒リール</small>}{selectedSlot.brief.editedByUser&&<small>編集済み</small>}{selectedSlot.brief.stale&&<strong>方針が変わりました</strong>}</div>}{memoJob.pending&&!selectedSlot.brief&&<p>制作メモを作成中…</p>}<div className="memo-slot-actions"><button type="button" className="button small" onClick={()=>setShowMemo(!showMemo)}>{showMemo?'制作メモを閉じる':'制作メモを見る'}</button><Link className="button primary" href={relatedPost(posts,plan.month,selectedSlot,plans)?`/studio/new?edit=${relatedPost(posts,plan.month,selectedSlot,plans)!.id}`:`/studio/new?planMonth=${plan.month}&planSlot=${selectedSlot.id}`}>制作する →</Link></div><div className="profile-grid"><label>予定日<input type="date" min={`${plan.month}-01`} max={lastDate} value={selectedSlot.date} disabled={disabled} onChange={e=>slotChange(selectedSlot.id,{date:e.target.value})}/></label><label>時間<input type="time" value={selectedSlot.time||""} disabled={disabled} onChange={e=>slotChange(selectedSlot.id,{time:e.target.value})}/></label></div><label>テーマ<input value={selectedSlot.theme} maxLength={120} disabled={disabled} onChange={e=>slotChange(selectedSlot.id,{theme:e.target.value})}/></label><label>タイトル<input value={selectedSlot.title} maxLength={200} disabled={disabled} onChange={e=>slotChange(selectedSlot.id,{title:e.target.value})}/></label><label>形式<select value={platform==="instagram"&&selectedSlot.format==="carousel"?"image":platform==="tiktok"&&selectedSlot.format==="image"?"carousel":selectedSlot.format} disabled={disabled} onChange={e=>slotChange(selectedSlot.id,{format:e.target.value as StrategySlot["format"]})}>{content.formats.filter(f=>platform==="instagram"?f!=="carousel":platform==="tiktok"?f!=="image":true).map(f=><option key={f} value={f}>{formatLabel(platform,f)}</option>)}</select></label><label>補足メモ<textarea value={selectedSlot.note} maxLength={1000} disabled={disabled} onChange={e=>slotChange(selectedSlot.id,{note:e.target.value})}/></label>
                  {showMemo&&<ProductionMemoCard fallbackNote={selectedSlot.note} fromSlot key={selectedSlot.id+String(selectedSlot.brief?.revision)} memo={selectedSlot.brief} type={memoType(selectedSlot.format)} disabled={!canEdit||busy} pending={memoJob.pending} error={memoJob.error} onRetry={memoJob.retry} title={selectedSlot.title} date={selectedSlot.date} profileEmpty={!profile?.name||!profile.services} onMemo={async brief=>{const r=await fetch('/api/production-memo/edit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({accountId,month:plan.month,slotId:selectedSlot.id,revision:selectedSlot.brief?.revision,brief})});const data=await r.json();if(!r.ok)throw Error(data.error);setPlan(current=>({...current,slots:current.slots.map(s=>s.id===selectedSlot.id?{...s,brief:data.plan.slots.find((x:StrategySlot)=>x.id===s.id)?.brief}:s)}));await onRefresh()}} onGenerate={(typeOnly,goal,keyMessage,currentMemo)=>void(async()=>{if(dirty){const saved=await onSave(plan);setPlan(saved);setBaseline(strategyInputSnapshot(saved))}await memoJob.start({accountId,month:plan.month,slotId:selectedSlot.id,type:memoType(selectedSlot.format),typeOnly,goal,keyMessage,currentMemo})})().catch(e=>setError((e as Error).message))}/>}
                  {relatedPost(posts,plan.month,selectedSlot,plans)&&<Link className="button primary" href={`/studio/new?edit=${relatedPost(posts,plan.month,selectedSlot,plans)!.id}`}>下書きを開く</Link>}
                  </article>}
                </>}
              </section>
            </div>
          </>
        )}
      </StrategyAI>
    </form>

    </>
  );
}
