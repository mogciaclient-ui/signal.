"use client";
import type { StrategyPlan, StrategySelections } from "../lib/model";
import type { SocialPlatform } from "../lib/accounts";
import {
  emptySelections,
  keywordOptions,
  selectionOptions,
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
            {v}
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
  const s = plan.selections || {
    ...emptySelections(platform),
    industry: industry || "",
  };
  const content = contentFor(platform);
  function change(patch: Partial<StrategySelections>) {
    onChange({ ...s, ...patch });
  }
  return (
    <div className="strategy-selection-form">
      <div className="strategy-choice-grid">
        <Select
          label="何のために"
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
          onChange={(industry) => change({ industry, keywords: [] })}
        />
      </div>
      <details className="strategy-choice-section" open>
        <summary>届けたい相手</summary>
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
            label="範囲"
            value={s.region}
            options={selectionOptions.region}
            disabled={disabled}
            onChange={(region) => change({ region })}
          />
          <Select
            label="相手の状況"
            value={s.stage}
            options={selectionOptions.stage}
            disabled={disabled}
            onChange={(stage) => change({ stage })}
          />
        </div>
      </details>
      <Multi
        label="伝えたい強み（3つまで）"
        value={s.strengths}
        options={selectionOptions.strengths}
        limit={3}
        disabled={disabled}
        onChange={(strengths) => change({ strengths })}
      />
      <Multi
        label="発信するテーマ（6つまで）"
        value={s.themes}
        options={selectionOptions.themes}
        limit={6}
        disabled={disabled}
        onChange={(themes) => change({ themes })}
      />
      <details className="strategy-choice-section" open>
        <summary>運用の体制・ペース</summary>
        <div className="strategy-choice-grid">
          <Select
            label="週に使える時間"
            value={s.weeklyHours}
            options={selectionOptions.weeklyHours}
            disabled={disabled}
            onChange={(weeklyHours) => change({ weeklyHours })}
          />
          <Select
            label="担当"
            value={s.team}
            options={selectionOptions.team}
            disabled={disabled}
            onChange={(team) => change({ team })}
          />
          <Select
            label="方針を考える期間"
            value={s.horizon}
            options={selectionOptions.horizon}
            disabled={disabled}
            onChange={(horizon) => change({ horizon })}
          />
          <Select
            label="取り組むペース"
            value={s.pace}
            options={selectionOptions.pace}
            disabled={disabled}
            onChange={(pace) => change({ pace })}
          />
        </div>
        <p className="note">
          3か月を選んだ場合も、今回つくる投稿枠は選択中の月の分です。本数と日付は計画欄で調整できます。
        </p>
      </details>
      <details className="strategy-choice-section" open>
        <summary>{content.name}での発信</summary>
        {platform !== "tiktok" && (
          <Select
            label="用意できる素材"
            value={s.assets}
            options={selectionOptions.assets}
            disabled={disabled}
            onChange={(assets) =>
              change({
                assets,
                formats:
                  assets === "写真のみ"
                    ? s.formats.filter((f) => f !== "video")
                    : s.formats,
              })
            }
          />
        )}
        <fieldset className="strategy-choice-group" disabled={disabled}>
          <legend>使う形式</legend>
          <div className="strategy-choice-chips">
            {content.formats
              .filter(
                (f) =>
                  platform === "tiktok" ||
                  s.assets === "動画も撮れる" ||
                  f !== "video",
              )
              .map((f) => (
                <label
                  key={f}
                  className={s.formats.includes(f) ? "selected" : ""}
                >
                  <input
                    type="checkbox"
                    checked={s.formats.includes(f)}
                    onChange={(e) =>
                      change({
                        formats: e.target.checked
                          ? [...s.formats, f]
                          : s.formats.filter((x) => x !== f),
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
      </details>
      <details className="strategy-choice-section">
        <summary>
          今月の予定 <small>{s.events.length}件</small>
        </summary>
        {s.events.map((event, i) => (
          <div className="strategy-event" key={event.id}>
            <label>
              予定{i + 1}の日付
              <input
                type="date"
                value={event.date}
                disabled={disabled}
                min={`${plan.month}-01`}
                max={`${plan.month}-${new Date(Date.UTC(Number(plan.month.slice(0, 4)), Number(plan.month.slice(5)), 0)).getUTCDate()}`}
                onChange={(e) =>
                  change({
                    events: s.events.map((x) =>
                      x.id === event.id ? { ...x, date: e.target.value } : x,
                    ),
                  })
                }
              />
            </label>
            <Select
              label={`予定${i + 1}の種類`}
              value={event.kind}
              options={selectionOptions.events}
              disabled={disabled}
              onChange={(kind) =>
                change({
                  events: s.events.map((x) =>
                    x.id === event.id ? { ...x, kind } : x,
                  ),
                })
              }
            />
            <button
              className="button small"
              type="button"
              disabled={disabled}
              onClick={() =>
                change({ events: s.events.filter((x) => x.id !== event.id) })
              }
            >
              予定を削除
            </button>
          </div>
        ))}
        <button
          className="button"
          type="button"
          disabled={disabled || s.events.length >= 12}
          onClick={() =>
            change({
              events: [
                ...s.events,
                {
                  id: crypto.randomUUID(),
                  date: `${plan.month}-01`,
                  kind: selectionOptions.events[0],
                },
              ],
            })
          }
        >
          予定を追加
        </button>
      </details>
      <label className="strategy-choice-field">
        補足（任意・1行）
        <input
          maxLength={200}
          value={s.supplement}
          disabled={disabled}
          placeholder="例：今月は忘年会の予約を取りたい"
          onChange={(e) => change({ supplement: e.target.value })}
        />
      </label>
    </div>
  );
}
