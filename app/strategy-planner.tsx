"use client";
import {strategyGoalForPurpose} from "../lib/strategy-purpose";
import {actionChoices} from "../lib/brand-design";
import {useToastMessage} from "./toast";
import { planWithProfile, initialProfilePlan, type BusinessProfile } from "../lib/business-profile";
import {editorialSlots,monthDays,relatedPost,inheritPreviousInputs} from "../lib/editorial-plan";
import {persistStrategyDraft,restoreStrategyDraft} from "../lib/strategy-drafts";
import { SignalLoader } from "../components/SignalLoader";
import StrategySelectionsForm from "./strategy-selections";
import { emptySelections, strategyCandidates, selectionBrief } from "../lib/strategy-selections";
import {jstDay,type Post,type State} from "../lib/model";
import { useEffect, useRef, useState } from "react";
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
    if(existing && (existing.updatedAt || existing.objective || existing.slots.length)) return existing;
    const base=inheritPreviousInputs(existing && profile ? planWithProfile(existing,profile,platform) : initialProfilePlan(key,profile,platform),plans);
    try {return {...base,slots:editorialSlots(base,undefined,platform,plans,posts).filter(s=>s.eventId||s.carryFrom||s.sourcePostId)}}catch{return base}
  }
  const key=(month:string)=>`signal.strategy.draft.${workspaceId}.${accountId||platform}.${month}`;
  const storage=()=>{try{return typeof window!=="undefined"?window.sessionStorage:undefined}catch{return undefined}};
  const [initial]=useState(()=>{const base=initialPlan(initialMonth);return restoreStrategyDraft(storage(),key(base.month),base)});
  const [plan,setPlan]=useState(initial.plan);
  const [dirty,setDirty]=useState(initial.dirty);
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
    setDirty(true);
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
    const recovered=restoreStrategyDraft(storage(),key(value),initialPlan(value));
    setPlan(recovered.plan);
    setDirty(recovered.dirty);
    setMessage("");
    setError("");
  }
  function assemble() {
    try {
      change({ slots: editorialSlots(plan, undefined, platform,plans,posts) });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const editorRef=useRef<HTMLElement>(null);
  const selectedPurpose=plan.voice?.cta||plan.selections?.goal||plan.objective||"";
  const savedPlans=plans.filter(p=>!p.deletedAt&&!!p.updatedAt).slice().sort((a,b)=>b.month.localeCompare(a.month));
  function openSaved(saved:StrategyPlan){
    if(dirty&&!window.confirm("未保存の変更を破棄して、保存した計画を開きますか？"))return;
    persistStrategyDraft(storage(),key(plan.month),plan,false);
    persistStrategyDraft(storage(),key(saved.month),saved,false);
    setPlan(structuredClone(saved));setDirty(false);setSelectedSlotId("");setError("");setMessage(`${saved.month.replace('-','/')}の保存した計画を開きました`);
    requestAnimationFrame(()=>{editorRef.current?.focus({preventScroll:true});editorRef.current?.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth",block:"start"})});
  }
  async function removePlan(saved:StrategyPlan){
    if(!window.confirm(`${saved.month.replace('-','/')}の計画を削除しますか？作成済みの投稿・予約は残ります。`))return;
    setBusy(true);setError("");
    try{const result=await onDelete(saved);persistStrategyDraft(storage(),key(saved.month),saved,false);if(plan.month===saved.month){setPlan({...blankStrategy(saved.month),accountId});setDirty(false);setSelectedSlotId("")}setMessage(result.localOnly?"ローカルの計画を削除しました。本番・作成済みの投稿・予約は変更していません":"計画を削除しました。作成済みの投稿・予約は残しています")}catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  const [selectedSlotId,setSelectedSlotId]=useState(initialSlotId||"");
  const upcoming=plan.slots.filter(s=>!s.sourcePostId&&s.basis!=="published"&&relatedPost(posts,plan.month,s,plans)?.status!=="published");
  const selectedSlot=upcoming.find(s=>s.id===selectedSlotId)||upcoming[0];
  const [year, month] = plan.month.split("-").map(Number);
  const lastDate = `${plan.month}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}`;
  return (
    <>
    <form
      className="strategy-planner"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        setMessage("");
        try {
          const saved = await onSave(plan);
          setPlan(saved);
          setDirty(false);
          setMessage("月間方針を保存しました。");
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <section className="panel saved-strategies" aria-labelledby="saved-strategies-title"><div className="section-title"><h2 id="saved-strategies-title">保存した計画</h2><span className="muted">{savedPlans.length}件</span></div>
      {savedPlans.length?<div className="saved-strategy-list">{savedPlans.map(saved=><article key={saved.month} className={saved.month===plan.month?"saved-strategy-current":""}><div><span className="saved-strategy-month">{saved.month.replace('-','/')} {saved.month===jstDay().slice(0,7)&&<small>今月</small>}</span><h3>{saved.voice?.cta||saved.objective||"目的未設定"}</h3><p>月{saved.monthlyPosts}本 · 投稿枠{saved.slots.filter(slot=>slot.basis!=="published").length}件</p></div><div className="saved-strategy-actions"><button type="button" className="button primary small" disabled={busy} onClick={()=>openSaved(saved)}>{canEdit?"確認・編集":"確認する"}</button>{canEdit&&<button type="button" className="icon-button" title="計画を削除" aria-label={`${saved.month}の計画を削除`} disabled={busy} onClick={()=>void removePlan(saved)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button>}</div></article>)}</div>:<p className="note">このSNSアカウントに保存した計画はありません</p>}</section>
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
          <button type="submit" className="button primary" disabled={disabled}>
            {busy ? <SignalLoader size="inline" /> : "方針を保存"}
          </button>
        </div>
      </section>
      {!!plan.reviewInputs?.length && (
        <section className="panel">
          <h2>前月から引き継いだ振り返り</h2>
          <p className="muted">
            今月のAI提案にも参照されます。改善案は検証前の仮説であり、成果を保証するものではありません。
          </p>
          {plan.reviewInputs.map((r) => (
            <details key={r.id}>
              <summary>
                {r.sourceMonth}の振り返り · 改善案 {r.actions.length}件
              </summary>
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
          setDirty(false);
          return saved;
        }}
        onUpdate={async (saved) => {
          setPlan(saved);
          setDirty(false);
          setMessage(
            "提案を保存しました。今月の方向を選んでください",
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
                    <span className="strategy-step">01</span> 今月の方針
                  </h2>
                  <span className="muted">{plan.month.replace("-","/")}の計画</span>
                </div>

                <div className="strategy-frequency">
                  <label>今月の投稿本数<select value={plan.cadence?.frequency || ([4,8,12].includes(plan.monthlyPosts)?plan.monthlyPosts:4)} disabled={disabled} onChange={e=>{const frequency=e.target.value==="daily"?"daily":Number(e.target.value) as 4|8|12;change({monthlyPosts:frequency==="daily"?monthDays(plan.month):frequency,cadence:{frequency,weekdays:plan.cadence?.weekdays||[],time:plan.cadence?.time||""}})}}>{[4,8,12].map(n=><option key={n} value={n}>月{n}回</option>)}<option value="daily">毎日</option></select></label>
                  <label>目的<select value={selectedPurpose} disabled={disabled} onChange={e=>{const cta=e.target.value,goal=strategyGoalForPurpose(cta),selections={...(plan.selections||emptySelections(platform)),industry:profile?.industry||plan.selections?.industry||"",goal};const options=strategyCandidates(selections.industry,goal);selections.strengths=selections.strengths.filter(v=>options.strengths.includes(v));selections.themes=selections.themes.filter(v=>options.themes.includes(v));change({selections,...selectionBrief(selections),cta,voice:{tone:plan.voice?.tone||"",avoid:plan.voice?.avoid||"",colors:plan.voice?.colors||profile?.colors||["#ff8a15","#ffffff","#1b1b1b"],cta}})}}><option value="">選んでください</option>{actionChoices.map(v=><option key={v} value={v}>{v}</option>)}{selectedPurpose&&!actionChoices.includes(selectedPurpose)&&<option value={selectedPurpose}>{selectedPurpose}</option>}</select></label>
                  <label>投稿曜日<select value={plan.cadence?.weekdays.join(',')||''} disabled={disabled} onChange={e=>change({cadence:{...plan.cadence,frequency:plan.cadence?.frequency||4,time:plan.cadence?.time||'',weekdays:e.target.value?e.target.value.split(',').map(Number):[]}})}><option value="">おまかせ</option>{['日','月','火','水','木','金','土'].map((v,i)=><option key={i} value={String(i)}>{v}曜日</option>)}<option value="1,3,5">月・水・金曜日</option><option value="2,4">火・木曜日</option>{!!plan.cadence?.weekdays.length&&!['0','1','2','3','4','5','6','1,3,5','2,4'].includes(plan.cadence.weekdays.join(','))&&<option value={plan.cadence.weekdays.join(',')}>保存した曜日</option>}</select></label>
                  <label>投稿時間<select value={plan.cadence?.time||''} disabled={disabled} onChange={e=>change({cadence:{...plan.cadence,frequency:plan.cadence?.frequency||4,weekdays:plan.cadence?.weekdays||[],time:e.target.value}})}><option value="">実績を参考に決める</option><option value="09:00">朝 9:00</option><option value="12:00">昼 12:00</option><option value="17:00">夕方 17:00</option><option value="20:00">夜 20:00</option>{plan.cadence?.time&&!['09:00','12:00','17:00','20:00'].includes(plan.cadence.time)&&<option value={plan.cadence.time}>保存した時刻 {plan.cadence.time}</option>}</select></label>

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
                <button
                  type="button"
                  className="button strategy-assemble"
                  disabled={disabled}
                  onClick={assemble}
                >
                  {plan.slots.length
                    ? "空いている投稿枠を埋める"
                    : "イベント・方針から投稿枠をつくる"}{" "}
                  <span aria-hidden="true">→</span>
                </button>
              </section>
              <section className="panel strategy-calendar"><div className="section-title"><h2>これから制作する投稿</h2><span>{upcoming.length}件</span></div>
                {!plan.slots.length?<p className="note">方針から投稿を提案すると、ここで1件ずつ確認できます</p>:<>
                  {upcoming.length>0&&<label>投稿を選ぶ<select value={selectedSlot?.id||""} onChange={e=>setSelectedSlotId(e.target.value)}>{upcoming.map(s=><option value={s.id} key={s.id}>{s.date.slice(5)} · {s.title}</option>)}</select></label>}
                  <div className="strategy-mini-calendar" aria-label="投稿予定のカレンダー">{Array.from({length:monthDays(plan.month)},(_,n)=>{const date=`${plan.month}-${String(n+1).padStart(2,"0")}`,slots=plan.slots.filter(s=>s.date===date);return <div key={date}><small>{n+1}</small>{slots.map(s=><button key={s.id} type="button" className={relatedPost(posts,plan.month,s,plans)?.status==="published"?"published":""} disabled={!!s.sourcePostId||s.basis==="published"||relatedPost(posts,plan.month,s,plans)?.status==="published"} aria-pressed={selectedSlot?.id===s.id} onClick={()=>setSelectedSlotId(s.id)}>{s.title}</button>)}</div>})}</div>
                  {selectedSlot&&<article className="strategy-slot" key={selectedSlot.id}><h3>{selectedSlot.title}</h3><div className="profile-grid"><label>予定日<input type="date" min={`${plan.month}-01`} max={lastDate} value={selectedSlot.date} disabled={disabled} onChange={e=>slotChange(selectedSlot.id,{date:e.target.value})}/></label><label>時間<input type="time" value={selectedSlot.time||""} disabled={disabled} onChange={e=>slotChange(selectedSlot.id,{time:e.target.value})}/></label></div><label>テーマ<input value={selectedSlot.theme} maxLength={120} disabled={disabled} onChange={e=>slotChange(selectedSlot.id,{theme:e.target.value})}/></label><label>タイトル<input value={selectedSlot.title} maxLength={200} disabled={disabled} onChange={e=>slotChange(selectedSlot.id,{title:e.target.value})}/></label><label>形式<select value={platform==="instagram"&&selectedSlot.format==="carousel"?"image":platform==="tiktok"&&selectedSlot.format==="image"?"carousel":selectedSlot.format} disabled={disabled} onChange={e=>slotChange(selectedSlot.id,{format:e.target.value as StrategySlot["format"]})}>{content.formats.filter(f=>platform==="instagram"?f!=="carousel":platform==="tiktok"?f!=="image":true).map(f=><option key={f} value={f}>{formatLabel(platform,f)}</option>)}</select></label><label>制作メモ<textarea value={selectedSlot.note} maxLength={1000} disabled={disabled} onChange={e=>slotChange(selectedSlot.id,{note:e.target.value})}/></label>
                  {relatedPost(posts,plan.month,selectedSlot,plans)&&<Link className="button primary" href={`/studio/new?edit=${relatedPost(posts,plan.month,selectedSlot,plans)!.id}`}>下書きを開く</Link>}
                  </article>}
                </>}
              </section>
            </div>
            {aiResults}

          </>
        )}
      </StrategyAI>
    </form>

    </>
  );
}
