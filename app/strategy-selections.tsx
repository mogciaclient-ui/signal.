"use client";
import {useState} from "react";
import type { StrategyPlan, StrategySelections } from "../lib/model";
import type { SocialPlatform } from "../lib/accounts";
import {
  emptySelections,
  keywordOptions,
  selectionOptions,
  strategyCandidates,
} from "../lib/strategy-selections";
import { contentFor, formatLabel } from "../lib/social-content";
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
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">選んでください</option>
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
  return (
    <fieldset className="strategy-choice-group" disabled={disabled}>
      <legend>
        {label}{" "}
        <small>
          {value.length}/{limit}
        </small>
      </legend>
      <div className="strategy-choice-chips">
        {options.map((v) => (
          <label key={v} className={value.includes(v) ? "selected" : ""}>
            <input
              type="checkbox"
              checked={value.includes(v)}
              disabled={
                disabled || (!value.includes(v) && value.length >= limit)
              }
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? [...value, v]
                    : value.filter((x) => x !== v),
                )
              }
            />
            <span>{v}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
export default function StrategySelectionsForm({
  plan,
  platform,
  industry,
  disabled,
  onChange,
}: {
  plan: StrategyPlan;
  platform: SocialPlatform;
  industry?: string;
  disabled: boolean;
  onChange: (v: StrategySelections) => void;
}) {
  const saved = plan.selections || {
    ...emptySelections(platform),
    industry: industry || "",
  };
  const s = {...saved,industry:saved.industry === "士業・サービス" ? "サービス" : saved.industry};
  const candidates = strategyCandidates(s.industry,s.goal);
  const content = contentFor(platform);
  const [emptyEvent]=useState(()=>({id:crypto.randomUUID(),date:"",kind:"イベント",title:"",timing:"after" as const}));
  const events=s.events.length?s.events:[emptyEvent];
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
      <div className="strategy-choice-grid">
        <Select
          label="目的"
          value={s.goal}
          options={selectionOptions.goal}
          disabled={disabled}
          onChange={(goal) => change({ goal })}
        />
        <Select
          label="業種"
          value={s.industry}
          options={selectionOptions.industry}
          disabled={disabled}
          onChange={(industry) => change({ industry, industryOther: "", keywords: [] })}
        />
      </div>
      {s.industry === "その他" && <label className="strategy-choice-field">業種の内容<input value={s.industryOther||""} maxLength={100} placeholder="例：IT・通信、スポーツ教室" disabled={disabled} onChange={e=>change({industryOther:e.target.value})}/></label>}
      <section className="strategy-choice-section">
        <h3>届けたい相手</h3>
        <label className="strategy-choice-field">具体的な相手<textarea rows={3} maxLength={500} value={s.audienceDetail||""} disabled={disabled} onChange={e=>change({audienceDetail:e.target.value})}/></label>
      <section className="strategy-choice-section event-section">
        <h3>発信したいイベント・取り組み</h3>
        <p className="note">開催日と投稿予定日は別に組み立てます。月をまたぐ内容も引き継ぎます</p>
        {events.map((event,i)=><div className="strategy-event" key={event.id}>
          <label>開催日<input type="date" aria-label={`イベント${i+1}の開催日`} value={event.date} disabled={disabled} onChange={e=>change({events:events.map(x=>x.id===event.id?{...x,date:e.target.value}:x)})}/></label>
          <label>イベント・取り組みの内容<input maxLength={120} aria-label={`イベント${i+1}の内容`} value={event.title||""} placeholder="例：社員旅行、社内研修、新商品の発売" disabled={disabled} onChange={e=>change({events:events.map(x=>x.id===event.id?{...x,title:e.target.value}:x)})}/></label>
          <Select label="投稿する内容" value={event.timing||"after"} options={["after","before"]} disabled={disabled} onChange={timing=>change({events:events.map(x=>x.id===event.id?{...x,timing:timing as "before"|"after"}:x)})}/>
          <button type="button" className="icon-button" aria-label={`イベント${i+1}を削除`} disabled={disabled} onClick={()=>change({events:s.events.filter(x=>x.id!==event.id)})}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button>
        </div>)}
        <div className="strategy-event-actions"><button type="button" className="button small" disabled={disabled||s.events.length>=31} onClick={()=>change({events:[...events,{id:crypto.randomUUID(),date:"",kind:"イベント",title:"",timing:"after"}]})}>＋ イベントを追加</button></div>
      </section>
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
        <div className="strategy-choice-grid">
          <Select
            label="届けたい地域"
            value={s.region}
            options={selectionOptions.region}
            disabled={disabled}
            onChange={(region) => change({ region })}
          />
          <Select
            label={s.goal === "採用につなげる" ? "求職者の検討段階" : "届けたい相手の検討段階"}
            value={s.stage}
            options={selectionOptions.stage}
            disabled={disabled}
            onChange={(stage) => change({ stage })}
          />
        </div>
      </section>
      <Multi
        label="伝えたい強み（3つまで）"
        value={s.strengths}
        options={[...new Set([...candidates.strengths,...s.strengths])]}
        limit={3}
        disabled={disabled}
        onChange={(strengths) => change({ strengths })}
      />
      <Multi
        label="空いている枠で発信するテーマ（任意・6つまで）"
        value={s.themes}
        options={[...new Set([...candidates.themes,...s.themes])]}
        limit={6}
        disabled={disabled}
        onChange={(themes) => change({ themes })}
      />
      <section className="strategy-choice-section"><h3>{content.name}での発信</h3>
        <fieldset className="strategy-choice-group" disabled={disabled}>
          <legend>使う形式</legend>
          <div className="strategy-choice-chips">
            {content.formats
              .filter(f => platform === "tiktok" ? f !== "image" : platform === "instagram" ? f !== "carousel" : true)
              .map((f) => (
                <label
                  key={f}
                  className={s.formats.includes(f) || ((platform === "tiktok" && f === "carousel" && s.formats.includes("image")) || (platform === "instagram" && f === "image" && s.formats.includes("carousel"))) ? "selected" : ""}
                >
                  <input
                    type="checkbox"
                    checked={s.formats.includes(f) || ((platform === "tiktok" && f === "carousel" && s.formats.includes("image")) || (platform === "instagram" && f === "image" && s.formats.includes("carousel")))}
                    onChange={(e) =>
                      change({
                        ...(f === "video" && e.target.checked ? {assets:"動画も撮れる"} : {}),
                        formats: e.target.checked
                          ? [...s.formats.filter(x => !((platform === "tiktok" && f === "carousel" && x === "image") || (platform === "instagram" && f === "image" && x === "carousel"))), f]
                          : s.formats.filter((x) => x !== f && !((platform === "tiktok" && f === "carousel" && x === "image") || (platform === "instagram" && f === "image" && x === "carousel"))),
                      })
                    }
                  />
                  <span>{formatLabel(platform, f)}</span>
                </label>
              ))}
          </div>
        </fieldset>
        <div className="strategy-choice-grid">
          <Select
            label={
              platform === "facebook"
                ? "投稿で案内する行き先"
                : "プロフィールで案内する行き先"
            }
            value={s.destination}
            options={selectionOptions.destination}
            disabled={disabled}
            onChange={(destination) => change({ destination })}
          />
          <Select
            label="このSNSの役割"
            value={s.role}
            options={selectionOptions.role}
            disabled={disabled}
            onChange={(role) => change({ role })}
          />
        </div>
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
        その他（自由記入）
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
