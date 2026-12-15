"use client";
import {confirmAction} from "./confirm-action";
import {useToastMessage} from "./toast";
import { SignalLoader } from "../components/SignalLoader";
import { useEffect, useState } from "react";
import type {
  AIResult,
  MonthlyReview,
  ReviewAction,
  StrategyPlan,
} from "../lib/model";
import type { SocialPlatform } from "../lib/accounts";
import {
  hypothesisDecisions,
  hypothesisMetrics,
} from "../lib/strategy-hypotheses";
import Link from "./social-link";
// Keep date calculation browser-safe; server validates the same month boundary.
function followingMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
}
export default function ReviewHandoff({
  month,
  accountId,
  platform,
  plan,
  nextPlan,
  savedAI,
  canEdit,
  onRefresh,
  onDirtyChange,
}: {
  month: string;
  accountId?: string;
  platform: SocialPlatform;
  plan?: StrategyPlan;
  nextPlan?: StrategyPlan;
  savedAI?: AIResult;
  canEdit: boolean;
  onRefresh: () => Promise<void>;
  onDirtyChange: (value: boolean) => void;
}) {
  const [review, setReview] = useState<MonthlyReview>(
    () =>
      plan?.review || { revision: 0, summary: "", actions: [], updatedAt: "" },
  );
  const [selected, setSelected] = useState<string[]>(
    () => plan?.review?.actions.map((a) => a.id) || [],
  );
  const [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useToastMessage();
  const [transferred, setTransferred] = useState(false);
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  const metrics = hypothesisMetrics(platform),
    next = followingMonth(month);
  const locked = busy || !canEdit || !accountId;
  function change(patch: Partial<MonthlyReview>) {
    setReview((r) => ({ ...r, ...patch }));
    setDirty(true);
    setTransferred(false);
    setNotice("");
  }
  function actionChange(id: string, patch: Partial<ReviewAction>) {
    change({
      actions: review.actions.map((a) =>
        a.id === id ? { ...a, ...patch } : a,
      ),
    });
  }
  async function run(path: string, body: unknown) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/review/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "振り返りを保存できませんでした。");
      if (path === "save") {
        setReview(result.review);
        setDirty(false);
        setNotice("振り返りを保存しました。引き継ぐ改善案を選んでください。");
      } else {
        setTransferred(true);
        setNotice(
          result.existing
            ? "この内容は翌月へ引き継ぎ済みです。"
            : `${next}のStrategyへ引き継ぎました。`,
        );
      }
      await onRefresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel review-handoff">
      <h2>振り返りを、翌月の計画へ。</h2>
      <p className="muted">
        AIの提案や今月の仮説を確認し、採用する改善案を整理します。手動でも記録できます。
      </p>
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="note">
          {notice}
        </p>
      )}
      {!!plan?.hypotheses?.length && (
        <details>
          <summary>
            今月の仮説と結果を見る（{plan.hypotheses.length}件）
          </summary>
          {plan.hypotheses.map((h) => (
            <article key={h.id} className="review-action">
              <strong>{h.title}</strong>
              <p>{h.result || "結果はまだ記録されていません。"}</p>
              <small>{hypothesisDecisions[h.decision]}</small>
            </article>
          ))}
        </details>
      )}
      <div className="review-source-actions">
        {savedAI && (
          <button
            className="button"
            disabled={locked}
            onClick={async () => {
              if (
                (dirty || review.revision) &&
                !(await confirmAction(
                  "編集中の振り返りをAI提案で置き換えますか？保存済みの内容は保存ボタンを押すまで変わりません。",))
              )
                return;
              const actions = (savedAI.reviewActions || []).map((a) => ({
                ...a,
                id: a.id || crypto.randomUUID(),
              }));
              change({
                summary: savedAI.text || "",
                actions,
                sourceAIId: savedAI.id,
              });
              setSelected(actions.map((a) => a.id));
            }}
          >
            AIの振り返りを取り込む
          </button>
        )}
        {(plan?.hypotheses||[]).some(h=>h.decision!=="pending")&&<>
        <button
          className="button"
          disabled={
            locked ||
            !(plan?.hypotheses || []).some((h) => h.decision !== "pending") ||
            review.actions.length >= 6
          }
          onClick={() => {
            const known = new Set(review.actions.map((a) => a.id));
            const actions = (plan?.hypotheses || [])
              .filter((h) => h.decision !== "pending" && !known.has(h.id))
              .slice(0, 6 - review.actions.length)
              .map((h) => ({
                id: h.id,
                title: h.title,
                decision: h.decision as ReviewAction["decision"],
                metric: h.metric,
                criterion:
                  h.criterion ||
                  "同じ観測期間で確認し、比較できない場合は判断しない。",
              }));
            change({ actions: [...review.actions, ...actions] });
            setSelected((s) => [...s, ...actions.map((a) => a.id)]);
          }}
        >
          以前の検証結果を取り込む
        </button>
        </>}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run("save", { ...review, month, accountId });
        }}
      >
        <fieldset disabled={locked} className="review-fields">
          <label>
            今月の振り返り
            <textarea
              required
              maxLength={6000}
              value={review.summary}
              placeholder="観測できた反応、わかったこと、判断できなかったこと"
              onChange={(e) => change({ summary: e.target.value })}
            />
          </label>
          {review.actions.map((a, i) => (
            <div key={a.id} className="review-action">
              <div className="review-action-heading">
                <strong>改善案 {i + 1}</strong>
                <button
                  type="button"
                  className="button small"
                  onClick={() => {
                    change({
                      actions: review.actions.filter((x) => x.id !== a.id),
                    });
                    setSelected((s) => s.filter((id) => id !== a.id));
                  }}
                >
                  削除
                </button>
              </div>
              <label>
                翌月の判断
                <select
                  value={a.decision}
                  onChange={(e) =>
                    actionChange(a.id, {
                      decision: e.target.value as ReviewAction["decision"],
                    })
                  }
                >
                  {(["continue", "adjust", "stop"] as const).map((d) => (
                    <option key={d} value={d}>
                      {hypothesisDecisions[d]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                取り組むこと・やめること
                <input
                  required
                  maxLength={300}
                  value={a.title}
                  onChange={(e) =>
                    actionChange(a.id, { title: e.target.value })
                  }
                />
              </label>
              <label>
                確認する指標
                <select
                  value={a.metric}
                  onChange={(e) =>
                    actionChange(a.id, { metric: e.target.value })
                  }
                >
                  {metrics.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                判定方法・判断した理由
                <textarea
                  required
                  maxLength={600}
                  value={a.criterion}
                  onChange={(e) =>
                    actionChange(a.id, { criterion: e.target.value })
                  }
                />
              </label>
            </div>
          ))}
          <div className="review-source-actions">
            <button
              type="button"
              className="button"
              disabled={locked || review.actions.length >= 6}
              onClick={() => {
                const a: ReviewAction = {
                  id: crypto.randomUUID(),
                  title: "",
                  decision: "adjust",
                  metric: metrics[0].value,
                  criterion: "",
                };
                change({ actions: [...review.actions, a] });
                setSelected((s) => [...s, a.id]);
              }}
            >
              改善案を追加
            </button>
            <button type="submit" className="button primary" disabled={locked}>
              {busy ? <SignalLoader size="inline" /> : "振り返りを保存"}
            </button>
          </div>
        </fieldset>
      </form>
      <div className="review-transfer">
        <h3>{next}へ引き継ぐ</h3>
        <p className="muted">
          振り返りの本文と、選択した改善案を追加します。「続ける」「調整して試す」は翌月の仮説にも追加。「やめる」は方針の参考に残します。
        </p>
        {review.actions.map((a) => (
          <label className="review-choice" key={a.id}>
            <input
              type="checkbox"
              checked={selected.includes(a.id)}
              disabled={locked || dirty}
              onChange={(e) => {
                setSelected((s) =>
                  e.target.checked
                    ? [...s, a.id]
                    : s.filter((id) => id !== a.id),
                );
                setTransferred(false);
              }}
            />
            {hypothesisDecisions[a.decision]}：{a.title || "未入力の改善案"}
          </label>
        ))}
        <p className="note">
          {nextPlan
            ? "翌月の方針・投稿枠・仮説・企画は残して追加します。"
            : "翌月の計画を新しく作り、今月の方針を初期値にします。今月の投稿枠・予定日・仮説の結果はコピーしません。"}
        </p>
        {dirty && <p className="muted">先に振り返りを保存してください。</p>}
        <button
          className="button primary"
          disabled={
            locked ||
            dirty ||
            !review.revision ||
            transferred ||
            next === "2100-01"
          }
          onClick={() =>
            void run("handoff", {
              month,
              accountId,
              reviewRevision: review.revision,
              targetRevision: nextPlan?.revision || 0,
              actionIds: selected,
            })
          }
        >
          {busy ? <SignalLoader size="inline" /> : "選んだ内容を翌月へ引き継ぐ"}
        </button>
        {(transferred ||
          nextPlan?.reviewInputs?.some((r) => r.sourceMonth === month)) && (
          <Link className="button primary" href={`/strategy?month=${next}`}>
            翌月のStrategyを開く
          </Link>
        )}
      </div>
    </section>
  );
}
