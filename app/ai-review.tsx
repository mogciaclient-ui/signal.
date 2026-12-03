"use client";
import { useState } from "react";
import Link from "next/link";
import type { StrategyPlan } from "../lib/model";
import { blankStrategy } from "../lib/strategy";
import { aiApi, useAIConfig } from "./ai-client";
export default function AIReview({
  plans,
  accountId,
  canEdit,
  sampleData,
  onRefresh,
}: {
  plans: StrategyPlan[];
  accountId?: string;
  canEdit: boolean;
  sampleData: boolean;
  onRefresh: () => Promise<void>;
}) {
  const [month, setMonth] = useState(blankStrategy().month);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { config, setConfig } = useAIConfig();
  const saved = plans
    .find((p) => p.month === month)
    ?.aiResults?.find(
      (r) => r.operation === "review" && r.accountId === accountId && r.text,
    );
  // Reports are scoped to their Instagram account, including cached results.
  return (
    <section className="panel ai-review">
      <span className="eyebrow-label">REVIEW & LEARN</span>
      <h2>積み重ねた数字を、次の一手に。</h2>
      <p>
        選んだ月の実投稿（最新20件まで）と取得済みの指標から、改善仮説と次に試すことを整理します。
      </p>
      <label>
        振り返る月
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          disabled={busy}
        />
      </label>
      <button
        type="button"
        className="button primary"
        disabled={
          busy || sampleData || !canEdit || !accountId || !config?.ready
        }
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const r = await aiApi("generate", {
              operation: "review",
              month,
              accountId,
            });
            setConfig((c) => (c ? { ...c, usage: r.usage } : c));
            await onRefresh();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "振り返りを作成中…" : "AIで振り返る"}
      </button>
      <small className="muted">
        Sol · 同じデータの分析は保存済みの結果を再利用
      </small>
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {saved && (
        <article className="ai-output">
          <p className="caption-text">{saved.text}</p>
          <small className="muted">
            作成日{" "}
            {new Date(saved.generatedAt).toLocaleString("ja-JP", {
              timeZone: "Asia/Tokyo",
            })}
          </small>
        </article>
      )}
      <p className="note">
        サンプル環境では実績分析は行いません。データが少ない間は、
        <Link href="/strategy">Strategy</Link>で計画と検証の準備を進められます。
      </p>
    </section>
  );
}
