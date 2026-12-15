"use client";
import {confirmAction} from "./confirm-action";
import type { Post, StrategyHypothesis } from "../lib/model";
import type { SocialPlatform } from "../lib/accounts";
import {
  hypothesisDecisions,
  hypothesisMetrics,
  hypothesisStatuses,
  newHypothesis,
} from "../lib/strategy-hypotheses";
export default function HypothesisBoard({
  month,
  platform,
  value,
  posts,
  disabled,
  onChange,
}: {
  month: string;
  platform: SocialPlatform;
  value: StrategyHypothesis[];
  posts: Post[];
  disabled: boolean;
  onChange: (v: StrategyHypothesis[]) => void;
}) {
  const metrics = hypothesisMetrics(platform);
  const published = posts.filter((p) => p.status === "published");
  function change(id: string, patch: Partial<StrategyHypothesis>) {
    onChange(value.map((h) => (h.id === id ? { ...h, ...patch } : h)));
  }
  return (
    <section className="panel hypothesis-board">
      <div className="section-title">
        <h2>
          <span className="strategy-step">03</span> 今月の仮説ボード
        </h2>
        <button
          type="button"
          className="button"
          disabled={disabled || value.length >= 12}
          onClick={() =>
            onChange([...value, newHypothesis(platform, month, value.length)])
          }
        >
          仮説を追加
        </button>
      </div>
      <p className="strategy-help">
        試すこと・判定基準・結果・次の判断を月ごとに残します。AI案を投稿計画に採用すると、仮説候補も追加されます。結果は自動判定しません。変更後は「計画を保存」で記録します。
      </p>
      <div className="hypothesis-overview">
        <span>検証前 {value.filter((h) => h.status === "planned").length}</span>
        <span>
          検証中 {value.filter((h) => h.status === "observing").length}
        </span>
        <span>
          結果あり{" "}
          {
            value.filter((h) =>
              ["supported", "rejected", "inconclusive"].includes(h.status),
            ).length
          }
        </span>
      </div>
      {!value.length && (
        <div className="strategy-empty">
          <h3>今月、何を確かめますか？</h3>
          <p>
            まず1つの仮説から。データがなければ「検証前」のまま保存できます。
          </p>
        </div>
      )}
      {value.map((h, i) => (
        <details className="hypothesis-card" key={h.id} open={!h.updatedAt}>
          <summary>
            <span className="hypothesis-number">
              {String(i + 1).padStart(2, "0")}
            </span>
            <span>
              <b>{h.title}</b>
              <small>
                {metrics.find((m) => m.value === h.metric)?.label || h.metric} ·
                確認日 {h.dueDate}
              </small>
            </span>
            <span className={`hypothesis-status ${h.status}`}>
              {hypothesisStatuses[h.status]}
            </span>
          </summary>
          <div className="hypothesis-body">
            <label className="strategy-choice-field">
              試すこと
              <input
                maxLength={300}
                value={h.title}
                disabled={disabled}
                onChange={(e) => change(h.id, { title: e.target.value })}
              />
            </label>
            <div className="strategy-choice-grid">
              <label className="strategy-choice-field">
                見る指標
                <select
                  value={h.metric}
                  disabled={disabled}
                  onChange={(e) => change(h.id, { metric: e.target.value })}
                >
                  {metrics.map((m) => (
                    <option value={m.value} key={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="strategy-choice-field">
                確認する日
                <input
                  type="date"
                  value={h.dueDate}
                  disabled={disabled}
                  min={`${month}-01`}
                  max={`${month}-${new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()}`}
                  onChange={(e) => change(h.id, { dueDate: e.target.value })}
                />
              </label>
            </div>
            <label className="strategy-choice-field">
              どうなったら判断するか
              <textarea
                rows={2}
                maxLength={600}
                value={h.criterion}
                disabled={disabled}
                onChange={(e) => change(h.id, { criterion: e.target.value })}
              />
            </label>
            <p className="note">
              率の比較では分母と分子を同じ観測期間にそろえます。根拠が足りない場合は「判断できず」を選んでください。
            </p>
            <div className="strategy-choice-grid">
              <label className="strategy-choice-field">
                状態
                <select
                  value={h.status}
                  disabled={disabled}
                  onChange={(e) =>
                    change(h.id, {
                      status: e.target.value as StrategyHypothesis["status"],
                      decision: "pending",
                    })
                  }
                >
                  {Object.entries(hypothesisStatuses).map(([v, label]) => (
                    <option value={v} key={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="strategy-choice-field">
                根拠の種類
                <select
                  value={h.basis}
                  disabled={disabled}
                  onChange={(e) =>
                    change(h.id, {
                      basis: e.target.value as StrategyHypothesis["basis"],
                      referencePostIds: [],
                    })
                  }
                >
                  <option value="hypothesis">仮説（データなし）</option>
                  <option value="manual">手動で確認した内容</option>
                  <option value="posts">参照した投稿データ</option>
                </select>
              </label>
            </div>
            {h.basis === "posts" && (
              <fieldset className="hypothesis-references" disabled={disabled}>
                <legend>参照した公開済み投稿（10件まで）</legend>
                {published.map((p) => (
                  <label key={p.id}>
                    <input
                      type="checkbox"
                      checked={h.referencePostIds.includes(p.id)}
                      disabled={
                        disabled ||
                        (!h.referencePostIds.includes(p.id) &&
                          h.referencePostIds.length >= 10)
                      }
                      onChange={(e) =>
                        change(h.id, {
                          referencePostIds: e.target.checked
                            ? [...h.referencePostIds, p.id]
                            : h.referencePostIds.filter((id) => id !== p.id),
                        })
                      }
                    />
                    {p.title || "タイトル未設定"}
                  </label>
                ))}
                {!published.length && (
                  <p className="note">
                    このアカウントの公開済み投稿はまだありません。
                  </p>
                )}
              </fieldset>
            )}
            <label className="strategy-choice-field">
              結果・根拠のメモ
              <textarea
                rows={3}
                maxLength={1500}
                value={h.result}
                disabled={disabled}
                placeholder="確認した期間・数値・比較した投稿、または判断できない理由"
                onChange={(e) => change(h.id, { result: e.target.value })}
              />
            </label>
            <label className="strategy-choice-field">
              次にどうするか
              <select
                value={h.decision}
                disabled={
                  disabled ||
                  !["supported", "rejected", "inconclusive"].includes(h.status)
                }
                onChange={(e) =>
                  change(h.id, {
                    decision: e.target.value as StrategyHypothesis["decision"],
                  })
                }
              >
                {Object.entries(hypothesisDecisions).map(([v, label]) => (
                  <option value={v} key={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="button small"
              disabled={disabled}
              onClick={async () => {
                if (
                  (await confirmAction(
                    "この仮説を計画から外しますか？保存するまで変更は確定しません。",))
                )
                  onChange(value.filter((x) => x.id !== h.id));
              }}
            >
              仮説を削除
            </button>
          </div>
        </details>
      ))}
    </section>
  );
}
