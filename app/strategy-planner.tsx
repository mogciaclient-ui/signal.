"use client";
import { useEffect, useState } from "react";
import StrategyAI from "./strategy-ai";
import Link from "next/link";
import type { StrategyPlan, StrategySlot } from "../lib/model";
import { blankStrategy, planSlots } from "../lib/strategy";

export default function StrategyPlanner({
  plans,
  accountId,
  onRefresh,
  canEdit,
  connected,
  onSave,
  onDirtyChange,
}: {
  onDirtyChange?: (dirty: boolean) => void;
  plans: StrategyPlan[];
  accountId?: string;
  onRefresh: () => Promise<void>;
  canEdit: boolean;
  connected: boolean;
  onSave: (plan: StrategyPlan) => Promise<StrategyPlan>;
}) {
  const [plan, setPlan] = useState(
    () =>
      plans.find((p) => p.month === blankStrategy().month) || blankStrategy(),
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
      change({ slots: planSlots(plan) });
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
            選択したSNSアカウントごとに計画を保存します。未接続でも計画を立てられます。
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
            {busy ? "保存中…" : "計画を保存"}
          </button>
        </div>
      </section>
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
                <label className="strategy-field">
                  実現したいこと
                  <textarea
                    rows={2}
                    maxLength={500}
                    placeholder="例：ホームページ制作の相談につなげる"
                    value={plan.objective}
                    onChange={(e) => change({ objective: e.target.value })}
                    disabled={disabled}
                  />
                </label>
                <label className="strategy-field">
                  届けたい相手
                  <textarea
                    rows={2}
                    maxLength={1000}
                    placeholder="例：サイトの古さが気になり、どこから直すか悩んでいる店舗オーナー"
                    value={plan.audience}
                    onChange={(e) => change({ audience: e.target.value })}
                    disabled={disabled}
                  />
                </label>
                <label className="strategy-field">
                  伝えたい価値・強み
                  <textarea
                    rows={2}
                    maxLength={1000}
                    placeholder="商品やサービスの強み、知ってほしいこと"
                    value={plan.offer}
                    onChange={(e) => change({ offer: e.target.value })}
                    disabled={disabled}
                  />
                </label>
                <label className="strategy-field">
                  発信テーマ <small className="muted">1行に1つ・6つまで</small>
                  <textarea
                    rows={3}
                    maxLength={725}
                    placeholder={
                      "よくあるお悩み\n見直しのヒント\nサービスの紹介"
                    }
                    value={plan.pillars.join("\n")}
                    onChange={(e) =>
                      change({ pillars: e.target.value.split("\n") })
                    }
                    disabled={disabled}
                  />
                </label>
                <div className="strategy-field-row">
                  <label className="strategy-field">
                    月の投稿数
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={plan.monthlyPosts || ""}
                      onChange={(e) =>
                        change({ monthlyPosts: Number(e.target.value) })
                      }
                      disabled={disabled}
                    />
                  </label>
                  <p className="muted">
                    週1回なら、まずは月4件から。
                    <br />
                    無理なく続けられる数に。
                  </p>
                </div>
                <label className="strategy-field">
                  見た人にしてほしい行動
                  <input
                    maxLength={500}
                    placeholder="例：プロフィールから相談フォームを開く"
                    value={plan.cta}
                    onChange={(e) => change({ cta: e.target.value })}
                    disabled={disabled}
                  />
                </label>
                <label className="strategy-field">
                  運用メモ
                  <textarea
                    rows={2}
                    maxLength={2000}
                    placeholder="避けたい表現、トーン、キャンペーンなど"
                    value={plan.notes}
                    onChange={(e) => change({ notes: e.target.value })}
                    disabled={disabled}
                  />
                </label>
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
                <p className="strategy-help">
                  テーマ・切り口・日付は自由に編集できます。ここで決めた日付は計画用で、公開の予約はStudioで行います。
                </p>
                {!plan.slots.length ? (
                  <div className="strategy-empty">
                    <span aria-hidden="true">◎</span>
                    <h3>データを待たずに、最初の計画を。</h3>
                    <p>
                      目的・届けたい相手・発信テーマを入力して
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
                              <option value="image">画像1枚</option>
                              <option value="carousel">カルーセル</option>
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
                            placeholder="使いたい画像や伝えるポイント"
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
          </>
        )}
      </StrategyAI>
    </form>
  );
}
