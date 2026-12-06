"use client";
import {ColorChoices,TextChoices} from "./profile-choices";
import {toneChoices,avoidChoices,actionChoices} from "../lib/brand-design";
import {useToastMessage} from "./toast";
import { planWithProfile, initialProfilePlan, type BusinessProfile } from "../lib/business-profile";
import {editorialSlots,monthDays,relatedPost,inheritPreviousInputs} from "../lib/editorial-plan";
import {persistStrategyDraft,restoreStrategyDraft} from "../lib/strategy-drafts";
import { SignalLoader } from "../components/SignalLoader";
import StrategySelectionsForm from "./strategy-selections";
import StrategyOutcomes from "./strategy-outcomes";
import CampaignPlanner from "./campaign-planner";
import { selectionBrief } from "../lib/strategy-selections";
import type { Post,State } from "../lib/model";
import { useEffect, useState } from "react";
import { contentFor, formatLabel } from "../lib/social-content";
import type { SocialPlatform } from "../lib/accounts";
import StrategyAI from "./strategy-ai";
import Link from "./social-link";
import type { StrategyPlan, StrategySlot } from "../lib/model";
import { blankStrategy } from "../lib/strategy";

export default function StrategyPlanner({
  state,
  profile,
  learning,
  workspaceId,
  plans,
  initialMonth,
  initialSlotId,
  posts = [],
  platform = "instagram",
  accountId,
  onRefresh,
  canEdit,
  connected,
  onSave,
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
  const [roughDirty,setRoughDirty]=useState(false);
  useEffect(()=>{persistStrategyDraft(storage(),`signal.strategy.draft.${workspaceId}.${accountId||platform}.${plan.month}`,plan,dirty)},[plan,dirty,workspaceId,accountId,platform]);
  useEffect(() => {
    onDirtyChange?.(dirty || busy || roughDirty);
  }, [dirty, busy, roughDirty, onDirtyChange]);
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
  const [selectedSlotId,setSelectedSlotId]=useState(initialSlotId||"");
  const [roughSlot,setRoughSlot]=useState<StrategySlot>();
  useEffect(()=>{
    if(!roughSlot)return;
    const previous=document.body.style.overflow,focus=document.activeElement;
    document.body.style.overflow="hidden";
    const dialog=document.querySelector<HTMLElement>('.rough-modal');
    dialog?.querySelector<HTMLButtonElement>('.rough-close')?.focus();
    const keys=(event:KeyboardEvent)=>{
      if(event.key==="Escape"){event.preventDefault();dialog?.querySelector<HTMLButtonElement>('.rough-close')?.click()}
      if(event.key!=="Tab"||!dialog)return;
      const nodes=[...dialog.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled])')].filter(el=>el.offsetParent!==null);
      const first=nodes[0],last=nodes.at(-1);
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
    };
    document.addEventListener("keydown",keys);
    return()=>{document.body.style.overflow=previous;document.removeEventListener("keydown",keys);if(focus instanceof HTMLElement)focus.focus()};
  },[roughSlot]);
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
      <StrategyOutcomes plan={plan} posts={posts} disabled={disabled} onChange={conversion=>change({conversion})}/>
      <section className="panel profile-reference">
        <div><h3>{plan.profileSnapshot ? `${plan.profileSnapshot.name}の情報を参照中` : "共通プロフィールから始める"}</h3><p className="note">{plan.profileSnapshot ? plan.profileSnapshot.services : "会社・サービスの事実と強みを参照します"}</p></div>
        <div className="direction-actions"><Link href="/settings/profile" className="button small">共通プロフィールを確認</Link>{profile && canEdit && (!plan.profileSnapshot || profile.revision!==plan.profileSnapshot.revision) && <button type="button" disabled={busy} className="button small" onClick={()=>{if(window.confirm("共通プロフィールの最新版を方針に取り込みます。SNSの目的・相手・トーンは保持します。続けますか？")) {setPlan(planWithProfile(plan,profile,platform));setDirty(true)}}}>最新版を方針に取り込む</button>}</div>
      </section>
      {learning && <section className="panel learning-reference"><h3>投稿の蓄積を次の計画に活かす</h3><p className="note">直近90日の公開投稿 {learning.published}件 · 分類済み {learning.classified}件。保存した分類と実績をAI提案で参照します</p><div className="learning-topics">{learning.topics.map(topic=><span key={topic.topic}>{topic.topic} <b>{topic.count}件</b></span>)}</div><Link href="/insight" className="text-link">投稿の分類を確認する</Link></section>}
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
              <section className="panel strategy-direction">
                <div className="section-title">
                  <h2>
                    <span className="strategy-step">01</span> 今月の方針
                  </h2>
                  <span className="muted">入力はこのタブで保持されます</span>
                </div>
                <p className="strategy-help">{content.focus}</p>
                <div className="strategy-frequency">
                  <label>今月の投稿本数<select value={plan.cadence?.frequency || ([4,8,12].includes(plan.monthlyPosts)?plan.monthlyPosts:4)} disabled={disabled} onChange={e=>{const frequency=e.target.value==="daily"?"daily":Number(e.target.value) as 4|8|12;change({monthlyPosts:frequency==="daily"?monthDays(plan.month):frequency,cadence:{frequency,weekdays:plan.cadence?.weekdays||[],time:plan.cadence?.time||""}})}}>{[4,8,12].map(n=><option key={n} value={n}>月{n}回</option>)}<option value="daily">毎日</option></select></label>
                  <fieldset className="weekday-choices" disabled={disabled}><legend>投稿曜日</legend><div><button type="button" className={!plan.cadence?.weekdays.length?"selected":""} onClick={()=>change({cadence:{frequency:plan.cadence?.frequency||4,time:plan.cadence?.time||"",weekdays:[]}})}>おまかせ</button>{["日","月","火","水","木","金","土"].map((label,n)=><button type="button" aria-pressed={plan.cadence?.weekdays.includes(n)||false} className={plan.cadence?.weekdays.includes(n)?"selected":""} key={n} onClick={()=>{const days=plan.cadence?.weekdays||[];change({cadence:{frequency:plan.cadence?.frequency||4,time:plan.cadence?.time||"",weekdays:days.includes(n)?days.filter(x=>x!==n):[...days,n].sort()}})}}>{label}</button>)}</div></fieldset>
                  <label>投稿時間（任意）<select value={plan.cadence?.time||""} disabled={disabled} onChange={e=>change({cadence:{frequency:plan.cadence?.frequency||4,weekdays:plan.cadence?.weekdays||[],time:e.target.value}})}><option value="">AIに任せる</option><option value="09:00">朝</option><option value="12:00">昼</option><option value="17:00">夕方</option><option value="20:00">夜</option>{plan.cadence?.time && !["09:00","12:00","17:00","20:00"].includes(plan.cadence.time)&&<option value={plan.cadence.time}>指定時刻 {plan.cadence.time}</option>}</select><input type="time" aria-label="投稿時間を細かく指定" value={plan.cadence?.time||""} disabled={disabled} onChange={e=>change({cadence:{frequency:plan.cadence?.frequency||4,weekdays:plan.cadence?.weekdays||[],time:e.target.value}})}/></label>
                </div>

                <StrategySelectionsForm
                  plan={plan}
                  platform={platform}
                  industry={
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
                <section className="strategy-choice-section"><h3>このSNSのトーン・見せ方</h3><TextChoices label="トーン" value={plan.voice?.tone||""} options={toneChoices} disabled={disabled} onChange={tone=>change({voice:{tone,avoid:plan.voice?.avoid||"",cta:plan.voice?.cta||"",colors:plan.voice?.colors||profile?.colors||["#ff8a15","#ffffff","#1b1b1b"]}})}/><ColorChoices colors={plan.voice?.colors||profile?.colors||["#ff8a15","#ffffff","#1b1b1b"]} disabled={disabled} onChange={colors=>change({voice:{tone:plan.voice?.tone||"",avoid:plan.voice?.avoid||"",cta:plan.voice?.cta||"",colors}})}/><TextChoices label="避けたい表現・注意点" value={plan.voice?.avoid||""} options={avoidChoices} disabled={disabled} onChange={avoid=>change({voice:{tone:plan.voice?.tone||"",avoid,cta:plan.voice?.cta||"",colors:plan.voice?.colors||profile?.colors||["#ff8a15","#ffffff","#1b1b1b"]}})}/><TextChoices label="見た人にしてほしいこと" value={plan.voice?.cta||""} options={actionChoices} disabled={disabled} onChange={cta=>change({voice:{tone:plan.voice?.tone||"",avoid:plan.voice?.avoid||"",cta,colors:plan.voice?.colors||profile?.colors||["#ff8a15","#ffffff","#1b1b1b"]}})}/></section>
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
                  {relatedPost(posts,plan.month,selectedSlot,plans)?<Link className="button" href={`/studio/new?edit=${relatedPost(posts,plan.month,selectedSlot,plans)!.id}`}>下書きを開く</Link>:<button type="button" className="button primary" disabled={disabled||!connected} onClick={async()=>{setBusy(true);try{if(dirty||!plan.updatedAt){const saved=await onSave(plan);setPlan(saved);setDirty(false)}setRoughSlot(selectedSlot)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}}>この投稿の見え方・ラフをつくる</button>}
                  </article>}
                </>}
              </section>
            </div>
            {aiResults}

          </>
        )}
      </StrategyAI>
    </form>
    {roughSlot&&<div className="rough-modal-backdrop"><section className="rough-modal" role="dialog" aria-modal="true" aria-label="投稿の制作ラフ"><button type="button" className="button rough-close" onClick={()=>{if(!roughDirty||window.confirm("未保存の変更があります。ラフを閉じますか？")){setRoughSlot(undefined);setRoughDirty(false)}}}>閉じる</button><CampaignPlanner onDirtyChange={setRoughDirty} key={roughSlot.id} state={state} accountId={accountId||""} canEdit={canEdit} onSaved={onRefresh} planMonth={plan.month} planSlotId={roughSlot.id}/></section></div>}
    </>
  );
}
