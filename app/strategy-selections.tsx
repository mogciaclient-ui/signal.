"use client";
import {useState} from "react";
import type { StrategyPlan, StrategySelections } from "../lib/model";
import type { SocialPlatform } from "../lib/accounts";
import {
  companyStrengthCandidates,
  normalizeStrengths,
  normalizeThemes,
  emptySelections,
  keywordOptions,
  selectionOptions,
  strategyCandidates,
} from "../lib/strategy-selections";
import { contentFor } from "../lib/social-content";
function Select({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly string[];
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <label className="strategy-choice-field">
      {label}
      <select
        value={value}
        title={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">選んでください</option>
        {value&&!options.includes(value)&&<option value={value}>{value}（保存済み）</option>}
        {options.map((v) => (
          <option key={v} value={v}>
            {v === "after" ? "開催後の報告" : v === "before" ? "事前の案内" : v}
          </option>
        ))}
      </select>
    </label>
  );
}
function Multi({
  label,
  value,
  options,
  limit,
  disabled,
  onChange,
}: {
  label: string;
  value: string[];
  options: readonly string[];
  limit: number;
  disabled: boolean;
  onChange: (v: string[]) => void;
}) {
  const [error,setError]=useState("");
  return (
    <fieldset className="strategy-choice-group" disabled={disabled}>
      <legend>
        {label}{" "}
        <small>
          {label==="年代"||label==="性別"?"":`${value.length}/${limit}`}
        </small>
      </legend>
      <div className="strategy-choice-chips">
        {options.map((v) => (
          <label key={v} className={value.includes(v) ? "selected" : ""}>
            <input
              type="checkbox"
              checked={value.includes(v)}
              disabled={
                disabled
              }
              onChange={(e) => {if(e.target.checked && value.length>=limit){setError(`${limit}つまでです。どれかを外してから選んでください`);return}setError('');onChange(e.target.checked?[...value,v]:value.filter(x=>x!==v))}}
            />
            <span>{v}</span>
          </label>
        ))}
      </div>
      {error&&<p role="alert" className="note">{error}</p>}
    </fieldset>
  );
}
export default function StrategySelectionsForm({
  plan,
  platform,
  industry,
  profileStrengths,
  disabled,
  onChange,
}: {
  plan: StrategyPlan;
  platform: SocialPlatform;
  industry?: string;
  profileStrengths?:string[];
  disabled: boolean;
  onChange: (v: StrategySelections) => void;
}) {
  const saved = plan.selections || {
    ...emptySelections(platform),
    industry: industry || "",
  };
  const s = {...saved,strengths:normalizeStrengths(saved.strengths),themes:normalizeThemes(saved.themes),industry:(industry||saved.industry) === "士業・サービス" ? "サービス" : (industry||saved.industry),audienceDetail:"",stage:""};
  const candidates = strategyCandidates(s.industry,s.goal);
  const content = contentFor(platform);
  const [emptyEvent]=useState(()=>({id:crypto.randomUUID(),date:"",kind:"イベント",title:"",timing:"after" as const}));
  const events=s.events.length?s.events:s.eventsEmpty?[]:[emptyEvent];
  function change(patch: Partial<StrategySelections>) {
    const next = { ...s, ...patch };
    if (patch.goal !== undefined || patch.industry !== undefined) {
      const options = strategyCandidates(next.industry, next.goal);
      next.strengths = next.strengths.filter(v => options.strengths.includes(v));
      next.themes = next.themes.filter(v => options.themes.includes(v));
    }
    onChange(next);
  }
  return (
    <div className="strategy-selection-form">
      <section className="strategy-choice-section event-section">
        <h3><span className="strategy-step">02</span>発信したいイベント・取り組み</h3>
        <p className="note">開催日と投稿予定日は別に組み立てます。月をまたぐ内容も引き継ぎます</p>
        {events.map((event,i)=><div className="strategy-event" key={event.id}>
          <label>開催日<input type="date" aria-label={`イベント${i+1}の開催日`} value={event.date} disabled={disabled} onChange={e=>change({events:events.map(x=>x.id===event.id?{...x,date:e.target.value}:x)})}/></label>
          <label>イベント・取り組みの内容<input maxLength={120} aria-label={`イベント${i+1}の内容`} value={event.title||""} placeholder="例：社員旅行、社内研修、新商品の発売" disabled={disabled} onChange={e=>change({events:events.map(x=>x.id===event.id?{...x,title:e.target.value}:x)})}/></label>
          <div className="strategy-event-row-actions"><button type="button" className="icon-button" title="新規追加" aria-label={`イベント${i+1}の下に新規追加`} disabled={disabled||events.length>=31} onClick={()=>change({eventsEmpty:false,events:[...events.slice(0,i+1),{id:crypto.randomUUID(),date:"",kind:"イベント",title:"",timing:"after"},...events.slice(i+1)]})}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
          <button type="button" className="icon-button" title="削除" aria-label={`イベント${i+1}を削除`} disabled={disabled} onClick={()=>{change({events:s.events.filter(x=>x.id!==event.id),eventsEmpty:events.length<=1})}}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button></div>
        </div>)}
        {!events.length&&<button type="button" className="icon-button event-add-empty" title="新規追加" aria-label="イベントを新規追加" disabled={disabled} onClick={()=>change({eventsEmpty:false,events:[{id:crypto.randomUUID(),date:"",kind:"イベント",title:"",timing:"after"}]})}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>}
      </section>
      <section className="strategy-choice-section"><h3><span className="strategy-step">03</span>届けたい相手</h3>
        <Multi
          label="年代"
          value={s.ages}
          options={selectionOptions.ages}
          limit={7}
          disabled={disabled}
          onChange={(ages) =>
            change({
              ages:
                ages.at(-1) === "年代を限定しない"
                  ? ["年代を限定しない"]
                  : ages.filter((v) => v !== "年代を限定しない"),
            })
          }
        />
        <Multi
          label="性別"
          value={s.genders}
          options={selectionOptions.genders}
          limit={3}
          disabled={disabled}
          onChange={(genders) =>
            change({
              genders:
                genders.at(-1) === "性別を限定しない"
                  ? ["性別を限定しない"]
                  : genders.filter((v) => v !== "性別を限定しない"),
            })
          }
        />

      </section>
      <Multi
        label="04 この月にとくに伝える強み（3つまで）"
        value={s.strengths}
        options={normalizeStrengths([...(profileStrengths?.length?profileStrengths:companyStrengthCandidates(s.industry)),...s.strengths])}
        limit={3}
        disabled={disabled}
        onChange={(strengths) => change({ strengths })}
      />
      <Multi
        label="05 空いている枠で発信するテーマ（任意・6つまで）"
        value={s.themes}
        options={[...new Set([...candidates.themes,...s.themes])]}
        limit={6}
        disabled={disabled}
        onChange={(themes) => change({ themes })}
      />
      <section className="strategy-choice-section"><h3><span className="strategy-step">06</span>{content.name}での発信</h3>
        <label className="strategy-choice-field">使う形式<select disabled={disabled} value={s.formats.includes('video')?(s.formats.some(f=>f!=='video')?'both':'video'):'image'} onChange={e=>change({formats:e.target.value==='both'?[platform==='tiktok'?'carousel':'image','video']:e.target.value==='video'?['video']:[platform==='tiktok'?'carousel':'image']})}><option value="image">{platform==='instagram'?'フィードのみ':'写真のみ'}</option><option value="video">{platform==='instagram'?'リールのみ':'動画のみ'}</option><option value="both">どちらも</option></select></label>
        {platform === "facebook" && (
          <Select
            label="主な使い方"
            value={s.facebookUse}
            options={selectionOptions.facebookUse}
            disabled={disabled}
            onChange={(facebookUse) => change({ facebookUse })}
          />
        )}{" "}
        {platform === "tiktok" && (
          <>
            <div className="strategy-choice-grid">
              <Select
                label="出演"
                value={s.appearance}
                options={selectionOptions.appearance}
                disabled={disabled}
                onChange={(appearance) => change({ appearance })}
              />
              <Select
                label="動画の長さの目安"
                value={s.duration}
                options={selectionOptions.duration}
                disabled={disabled}
                onChange={(duration) => change({ duration })}
              />
            </div>
            <Multi
              label="検索されたい言葉（業種別の候補から3つまで）"
              value={s.keywords}
              options={keywordOptions[s.industry] || []}
              limit={3}
              disabled={disabled}
              onChange={(keywords) => change({ keywords })}
            />
            {!s.industry && (
              <p className="note">
                業種を選ぶと候補が表示されます。検索量に基づく順位ではありません。
              </p>
            )}
          </>
        )}
      </section>
      <label className="strategy-choice-field">
        07 その他（自由記入）
        <textarea
          rows={4}
          maxLength={1000}
          value={s.supplement}
          disabled={disabled}
          placeholder="補足したい条件、発信の希望、まだ決まっていないことなど"
          onChange={(e) => change({ supplement: e.target.value })}
        />
      </label>
    </div>
  );
}
