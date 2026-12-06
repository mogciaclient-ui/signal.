"use client";
import { planWithProfile, initialProfilePlan, type BusinessProfile } from "../lib/business-profile";
import {editorialSlots,monthDays,relatedPost,inheritPreviousInputs} from "../lib/editorial-plan";
import {persistStrategyDraft,restoreStrategyDraft} from "../lib/strategy-drafts";
import { SignalLoader } from "../components/SignalLoader";
import StrategySelectionsForm from "./strategy-selections";
import HypothesisBoard from "./hypothesis-board";
import { selectionBrief } from "../lib/strategy-selections";
import type { Post } from "../lib/model";
import { useEffect, useState } from "react";
import { contentFor, formatLabel } from "../lib/social-content";
import type { SocialPlatform } from "../lib/accounts";
import StrategyAI from "./strategy-ai";
import Link from "./social-link";
import type { StrategyPlan, StrategySlot } from "../lib/model";
import { blankStrategy } from "../lib/strategy";

export default function StrategyPlanner({
  profile,
  learning,
  workspaceId,
  plans,
  initialMonth,
  posts = [],
  platform = "instagram",
  accountId,
  onRefresh,
  canEdit,
  connected,
  onSave,
  onDirtyChange,
}: {
  learning?: ReturnType<typeof import("../lib/post-classification-view").classificationEvidence>;
  profile?: BusinessProfile;
  workspaceId:string;
  onDirtyChange?: (dirty: boolean) => void;
  initialMonth?: string;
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
  useEffect(()=>{persistStrategyDraft(storage(),`signal.strategy.draft.${workspaceId}.${accountId||platform}.${plan.month}`,plan,dirty)},[plan,dirty,workspaceId,accountId,platform]);
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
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
  const [year, month] = plan.month.split("-").map(Number);
  const lastDate = `${plan.month}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}`;
  return (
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
          setMessage("月間計画を保存しました。");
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
            計画する月
            <input
              aria-label="計画する月"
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
            {busy ? <SignalLoader size="inline" /> : "計画を保存"}
          </button>
        </div>
      </section>
      <section className="panel profile-reference">
        <div><h3>{plan.profileSnapshot ? `${plan.profileSnapshot.name}の情報を参照中` : "共通プロフィールから始める"}</h3><p className="note">{plan.profileSnapshot ? `トーン：${plan.profileSnapshot.tone || "未設定"}` : "会社・サービス、届けたい相手、強みを保存すると方針に引き継げます"}</p>{plan.profileSnapshot?.avoid && <p className="note">避けたい表現：{plan.profileSnapshot.avoid}</p>}</div>
        <div className="direction-actions"><Link href="/settings/profile" className="button small">共通プロフィールを確認</Link>{profile && canEdit && (!plan.profileSnapshot || profile.revision!==plan.profileSnapshot.revision) && <button type="button" disabled={busy} className="button small" onClick={()=>{if(window.confirm("共通プロフィールの最新版を方針に取り込みます。入力済みの方針は置き換わります。続けますか？")) {setPlan(planWithProfile(plan,profile,platform));setDirty(true)}}}>最新版を方針に取り込む</button>}</div>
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
            "AI案を保存しました。内容を確認して、投稿計画に採用できます。",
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
                  <label>投稿曜日（任意）<select value={(plan.cadence?.weekdays||[]).join(",")} disabled={disabled} onChange={e=>change({cadence:{frequency:plan.cadence?.frequency||4,time:plan.cadence?.time||"",weekdays:e.target.value?e.target.value.split(",").map(Number):[]}})}><option value="">おまかせ</option>{["日","月","火","水","木","金","土"].map((label,n)=><option key={n} value={n}>{label}曜日</option>)}<option value="1,4">月・木曜日</option><option value="2,5">火・金曜日</option><option value="1,3,5">月・水・金曜日</option>{plan.cadence?.weekdays.length && !["0","1","2","3","4","5","6","1,4","2,5","1,3,5"].includes(plan.cadence.weekdays.join(","))?<option value={plan.cadence.weekdays.join(",")}>保存した曜日</option>:null}</select></label>
                  <label>投稿時間（任意）<select value={plan.cadence?.time||""} disabled={disabled} onChange={e=>change({cadence:{frequency:plan.cadence?.frequency||4,weekdays:plan.cadence?.weekdays||[],time:e.target.value}})}><option value="">おまかせ</option>{Array.from({length:48},(_,i)=>`${String(Math.floor(i/2)).padStart(2,"0")}:${i%2?"30":"00"}`).map(time=><option key={time}>{time}</option>)}</select></label>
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
              <section className="panel strategy-calendar">
                <div className="section-title">
                  <h2>
                    <span className="strategy-step">02</span> 投稿計画
                  </h2>
                  <span className="muted">{plan.slots.length} / {plan.monthlyPosts} 件の投稿枠</span>
                </div>
                <p className="strategy-help">
                  テーマ・切り口・日付は自由に編集できます。ここで決めた日付は計画用で、公開の予約はStudioで行います。
                </p>
                {!plan.slots.length ? (
                  <div className="strategy-empty">
                    <span aria-hidden="true">◎</span>
                    <h3>データを待たずに、最初の計画を。</h3>
                    <p>
                      目的・相手・強み・発信テーマを選んで
                      <br />
                      「投稿枠をつくる」を押してください。
                    </p>
                    <div className="strategy-example">
                      <small>計画の流れ</small>
                      <p>
                        知ってもらう → 役立つ情報を届ける → 選ぶ理由を伝える →
                        次の行動へ
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="strategy-slots">
                    {plan.slots.map((slot, i) => (
                      <article className="strategy-slot" key={slot.id}>
                        <header>
                          <b>POST {String(i + 1).padStart(2, "0")}</b>{slot.carryFrom && <small className="slot-origin">{slot.carryFrom.month}から持ち越し</small>}{slot.eventId && <small className="slot-origin">イベント投稿</small>}{slot.sourcePostId && <small className="slot-origin">公開済み</small>}
                          <label>
                            予定日
                            <input
                              aria-label={`投稿${i + 1}の予定日`}
                              type="date"
                              min={`${plan.month}-01`}
                              max={lastDate}
                              value={slot.date}
                              onChange={(e) =>
                                slotChange(slot.id, { date: e.target.value })
                              }
                              onBlur={(e) => {
                                if (e.target.value !== slot.date)
                                  slotChange(slot.id, { date: e.target.value });
                              }}
                              disabled={disabled || !!slot.sourcePostId}
                            />
                          </label>
                        </header>
                        <label className="strategy-field">投稿時間<input type="time" step={60} value={slot.time||""} disabled={disabled || !!slot.sourcePostId} onChange={e=>slotChange(slot.id,{time:e.target.value})}/></label>
                        <label className="strategy-field">
                          発信テーマ
                          <input
                            maxLength={120}
                            value={slot.theme}
                            onChange={(e) =>
                              slotChange(slot.id, { theme: e.target.value })
                            }
                            disabled={disabled || !!slot.sourcePostId}
                          />
                        </label>
                        <label className="strategy-field">
                          投稿の切り口・タイトル
                          <input
                            maxLength={200}
                            value={slot.title}
                            onChange={(e) =>
                              slotChange(slot.id, { title: e.target.value })
                            }
                            disabled={disabled || !!slot.sourcePostId}
                          />
                        </label>
                        <div className="strategy-slot-bottom">
                          <label>
                            形式
                            <select
                              aria-label={`投稿${i + 1}の形式`}
                              value={platform === "instagram" && slot.format === "carousel" ? "image" : platform === "tiktok" && slot.format === "image" ? "carousel" : slot.format}
                              onChange={(e) =>
                                slotChange(slot.id, {
                                  format: e.target
                                    .value as StrategySlot["format"],
                                })
                              }
                              disabled={disabled || !!slot.sourcePostId}
                            >
                              {content.formats.filter(format => platform === "instagram" ? format !== "carousel" : platform === "tiktok" ? format !== "image" : true).map((format) => (
                                <option value={format} key={format}>
                                  {formatLabel(platform, format)}
                                </option>
                              ))}
                            </select>
                          </label>
                          {canEdit && connected && !dirty && plan.updatedAt ? (
                            relatedPost(posts,plan.month,slot,plans) ? <Link className="button small" href={relatedPost(posts,plan.month,slot,plans)!.status === "published" ? "/insight" : `/studio/new?edit=${relatedPost(posts,plan.month,slot,plans)!.id}&planMonth=${plan.month}&planSlot=${slot.id}`}>{relatedPost(posts,plan.month,slot,plans)!.status === "published" ? "成績を見る" : "下書きを開く"}</Link> : <Link className="button small" href={`/strategy/briefs?planMonth=${plan.month}&planSlot=${slot.id}`}>制作ラフを確認 →</Link>
                          ) : <small className="muted">{!connected ? "SNS接続後に制作ラフを作れます" : dirty ? "計画を保存すると制作ラフへ進めます" : "計画を閲覧中"}</small>}

                        </div>
                        <label className="strategy-field">
                          制作メモ
                          <textarea
                            rows={2}
                            maxLength={1000}
                            value={slot.note}
                            onChange={(e) =>
                              slotChange(slot.id, { note: e.target.value })
                            }
                            placeholder={
                              platform === "tiktok"
                                ? "冒頭のつかみ・撮影素材・字幕・締めのCTA"
                                : platform === "facebook"
                                  ? "説明する内容・案内先URL・伝えるポイント"
                                  : "表紙・各ページで伝える情報・保存の理由"
                            }
                            disabled={disabled}
                          />
                        </label>
                      </article>
                    ))}
                  </div>
                )}
                <p className="strategy-feedback">
                  計画は仮説から始めてOK。投稿後はInsightの反応を見ながら、次の月の方針を見直せます。
                </p>
              </section>
            </div>
            {aiResults}
            <HypothesisBoard
              month={plan.month}
              platform={platform}
              value={plan.hypotheses || []}
              posts={posts}
              disabled={disabled}
              onChange={(hypotheses) => change({ hypotheses })}
            />
          </>
        )}
      </StrategyAI>
    </form>
  );
}
