"use client";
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
import { blankStrategy, planSlots } from "../lib/strategy";

export default function StrategyPlanner({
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
  const [plan, setPlan] = useState(
    () =>
      plans.find((p) => p.month === initialMonth) ||
      (/^20\d{2}-(0[1-9]|1[0-2])$/.test(initialMonth || "")
        ? blankStrategy(initialMonth)
        : plans.find((p) => p.month === blankStrategy().month) ||
          blankStrategy()),
  );
  const [dirty, setDirty] = useState(false);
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
      slots: plan.slots.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  }
  function chooseMonth(value: string) {
    if (
      !value ||
      value === plan.month ||
      (dirty &&
        !window.confirm(
          "未保存の変更があります。変更を破棄して月を切り替えますか？",
        ))
    )
      return;
    setPlan(plans.find((p) => p.month === value) || blankStrategy(value));
    setDirty(false);
    setMessage("");
    setError("");
  }
  function assemble() {
    if (
      plan.slots.length &&
      !window.confirm(
        "今の投稿枠を、新しい内容で作り直しますか？ 編集した投稿枠も置き換わります。",
      )
    )
      return;
    try {
      change({ slots: planSlots(plan, undefined, platform) });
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
        <div>
          <span className="eyebrow-label">PLAN FIRST</span>
          <h2>これからの発信を、ここから。</h2>
          <p>
            投稿や分析データがなくても大丈夫。誰に、何を届けるかを決めて、今月の計画をつくりましょう。
          </p>
          <small className="muted">
            選択したSNSアカウントごとに計画を保存します。
            {platform === "instagram"
              ? "未接続でも計画を立てられます。"
              : "接続したSNSアカウントごとに計画を立てます。"}
          </small>
        </div>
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
                  <span className="muted">途中でも保存できます</span>
                </div>
                <p className="strategy-help">{content.focus}</p>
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
                    ? "方針から投稿枠を作り直す"
                    : "方針から投稿枠をつくる"}{" "}
                  <span aria-hidden="true">→</span>
                </button>
              </section>
              <section className="panel strategy-calendar">
                <div className="section-title">
                  <h2>
                    <span className="strategy-step">02</span> 投稿計画
                  </h2>
                  <span className="muted">{plan.slots.length} 件の投稿枠</span>
                </div>
                <label className="strategy-choice-field">
                  今月の投稿本数{" "}
                  <select
                    value={plan.monthlyPosts}
                    disabled={disabled}
                    onChange={(e) =>
                      change({ monthlyPosts: Number(e.target.value) })
                    }
                  >
                    {[...new Set([2, 4, 8, 12, plan.monthlyPosts])]
                      .sort((a, b) => a - b)
                      .map((n) => (
                        <option value={n} key={n}>
                          月{n}件
                        </option>
                      ))}
                  </select>
                </label>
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
                          <b>POST {String(i + 1).padStart(2, "0")}</b>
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
                              disabled={disabled}
                            />
                          </label>
                        </header>
                        <label className="strategy-field">
                          発信テーマ
                          <input
                            maxLength={120}
                            value={slot.theme}
                            onChange={(e) =>
                              slotChange(slot.id, { theme: e.target.value })
                            }
                            disabled={disabled}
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
                            disabled={disabled}
                          />
                        </label>
                        <div className="strategy-slot-bottom">
                          <label>
                            形式
                            <select
                              aria-label={`投稿${i + 1}の形式`}
                              value={slot.format}
                              onChange={(e) =>
                                slotChange(slot.id, {
                                  format: e.target
                                    .value as StrategySlot["format"],
                                })
                              }
                              disabled={disabled}
                            >
                              {content.formats.map((format) => (
                                <option value={format} key={format}>
                                  {formatLabel(platform, format)}
                                </option>
                              ))}
                            </select>
                          </label>
                          {canEdit && connected && !dirty && plan.updatedAt ? (
                            <Link
                              className="button small"
                              href={`/studio/new?planMonth=${plan.month}&planSlot=${slot.id}`}
                            >
                              Studioで作成 →
                            </Link>
                          ) : (
                            <small className="muted">
                              {!connected
                                ? "SNS接続後に投稿を作成できます"
                                : dirty
                                  ? "保存するとStudioに引き継げます"
                                  : "計画を閲覧中"}
                            </small>
                          )}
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
