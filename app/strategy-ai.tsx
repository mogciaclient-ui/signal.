"use client";
import { SignalLoader } from "../components/SignalLoader";
import { selectionReady } from "../lib/strategy-selections";
import type { SocialPlatform } from "../lib/accounts";
import { metricNames } from "../lib/social-content";
import { useState, type ReactNode } from "react";
import type { StrategyPlan } from "../lib/model";
import { aiApi, useAIConfig } from "./ai-client";
const kinds = {
  awareness: "認知を広げる",
  trust: "信頼を育てる",
  inquiry: "相談につなげる",
};
export default function StrategyAI({
  plan,
  platform = "instagram",
  accountId,
  disabled,
  onPrepare,
  onUpdate,
  onBusy,
  children,
}: {
  children: (controls: ReactNode, results: ReactNode) => ReactNode;
  plan: StrategyPlan;
  platform?: SocialPlatform;
  accountId?: string;
  disabled: boolean;
  onPrepare: () => Promise<StrategyPlan>;
  onBusy: (busy: boolean) => void;
  onUpdate: (plan: StrategyPlan) => Promise<void>;
}) {
  const metrics: Record<string, string> = {
    ...metricNames,
    views: platform === "tiktok" ? "再生数" : "閲覧数",
  };
  const { config, setConfig } = useAIConfig();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [depth, setDepth] = useState("standard");
  const evidence = plan.ai?.evidence;
  const controls = (
    <div className="strategy-ai-controls">
      <p className="strategy-help">
        入力した方針をもとに、投稿の流れ・要点・検証方法を提案します。
      </p>
      <div className="ai-actions">
        <label>
          提案の深さ
          <select
            value={depth}
            onChange={(e) => setDepth(e.target.value)}
            disabled={disabled || busy}
          >
            <option value="standard">通常 · Sol</option>
            <option value="deep">
              深掘り · Astra（通常より高コスト・月3回まで）
            </option>
          </select>
        </label>
        <button
          type="button"
          className="button primary"
          disabled={disabled || busy || !config?.ready || !selectionReady(plan)}
          onClick={async () => {
            setBusy(true);
            onBusy(true);
            setError("");
            try {
              const saved = await onPrepare();
              const r = await aiApi("generate", {
                operation: "strategy",
                month: saved.month,
                revision: saved.revision,
                accountId,
                depth,
              });
              setConfig((c) => (c ? { ...c, usage: r.usage } : c));
              await onUpdate(r.plan);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
              onBusy(false);
            }
          }}
        >
          {busy ? <SignalLoader size="inline" /> : "方針を保存してAIで3案つくる"}
        </button>
      </div>
      {!plan.selections && plan.updatedAt && (
        <p className="note">
          現在は保存済みの旧方針を使用します。選択項目を変更すると、新しい方針に切り替わります。
        </p>
      )}
      {!selectionReady(plan) && (
        <p className="note">
          AIで計画を作るには、目的・相手・強み・テーマを選んでください。選択式では業種・形式・週の時間・担当も必要です。途中の内容は保存できます。
        </p>
      )}
      {config && !config.ready && (
        <p className="note">OpenAIの接続設定が必要です。</p>
      )}
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
    </div>
  );
  const results = (
    <>
      {plan.ai && (
        <section className="panel strategy-ai-results">
          <h2>提案を比較する</h2>
          <p className="note">
            AIによる検証前の仮説です。成果の保証はありません。
            {evidence?.basis === "hypothesis"
              ? "実績データを使わず、入力した方針をもとに作成しています。"
              : `直近90日で実投稿${evidence?.observedPosts}件を確認。比較可能な観測は${evidence?.comparablePosts}件です。`}
          </p>
          {evidence?.reference && (
            <p className="note">
              過去の参考範囲：投稿後7日前後の累計リーチを月の投稿数に換算すると{" "}
              {evidence.reference.low.toLocaleString()}〜
              {evidence.reference.high.toLocaleString()}
              。重複を含む合計で、今回の予測値や各案による改善幅ではありません。
            </p>
          )}
          <div className="ai-variants">
            {plan.ai.variants.map((v) => (
              <article className="ai-variant" key={v.kind}>
                <span className="eyebrow-label">{kinds[v.kind]}</span>
                <h3>{v.title}</h3>
                <p>{v.thesis}</p>
                <h4>相手の悩み</h4>
                <p>{v.audienceProblem}</p>
                <h4>この方針に合う理由</h4>
                <p>{v.why}</p>
                <h4>期待する変化（仮説）</h4>
                <p>{v.expectedChange}</p>
                <details>
                  <summary>投稿の流れと検証方法を見る</summary>
                  {v.posts.map((p, i) => (
                    <div className="ai-post" key={i}>
                      <b>
                        {i + 1}. {p.title}
                      </b>
                      <p>{p.purpose}</p>
                      <ul>
                        {p.points.map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                      <small>CTA：{p.cta}</small>
                    </div>
                  ))}
                  <h4>検証すること</h4>
                  {v.checks.map((c, i) => (
                    <p key={i}>
                      <b>{metrics[c.metric]}</b>：{c.how}（{c.when}）
                    </p>
                  ))}
                  <h4>まだ分からないこと</h4>
                  <ul>
                    {v.uncertainties.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </details>
                <button
                  type="button"
                  className="button"
                  disabled={disabled || busy}
                  onClick={async () => {
                    if (
                      plan.slots.length &&
                      !window.confirm(
                        "この案で保存済みの投稿計画を置き換え、仮説候補を追加しますか？",
                      )
                    )
                      return;
                    setBusy(true);
                    onBusy(true);
                    setError("");
                    try {
                      const saved = await onPrepare();
                      if (!saved.ai || saved.ai.id !== plan.ai?.id)
                        throw new Error(
                          "方針が変わっています。新しい方針でAI案を作成してください。",
                        );
                      const r = await aiApi("select", {
                        month: saved.month,
                        accountId,
                        revision: saved.revision,
                        aiId: saved.ai.id,
                        kind: v.kind,
                      });
                      await onUpdate(r.plan);
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      setBusy(false);
                      onBusy(false);
                    }
                  }}
                >
                  {plan.ai?.selected === v.kind
                    ? "採用済み · もう一度反映"
                    : "この案を投稿計画に反映"}
                </button>
              </article>
            ))}
          </div>
          <small className="muted">
            {plan.ai.model} ·{" "}
            {new Date(plan.ai.generatedAt).toLocaleString("ja-JP", {
              timeZone: "Asia/Tokyo",
            })}
          </small>
        </section>
      )}
    </>
  );
  return children(controls, results);
}
