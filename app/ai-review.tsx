"use client";
import {confirmAction} from "./confirm-action";
import {AIRobotIcon} from "../components/AIRobotIcon";
import { SignalLoader } from "../components/SignalLoader";
import ReviewHandoff from "./review-handoff";
import { contentFor } from "../lib/social-content";
import type { SocialPlatform } from "../lib/accounts";
import { useState, useCallback } from "react";
import Link from "./social-link";
import type { StrategyPlan } from "../lib/model";
import {previousMonth} from "../lib/monthly-reports";
import { aiApi, useAIConfig } from "./ai-client";
export default function AIReview({
  plans,
  platform = "instagram",
  accountId,
  canEdit,
  sampleData,
  onRefresh,
  onDirtyChange,
}: {
  onDirtyChange?: (dirty: boolean) => void;
  plans: StrategyPlan[];
  platform?: SocialPlatform;
  accountId?: string;
  canEdit: boolean;
  sampleData: boolean;
  onRefresh: () => Promise<void>;
}) {
  const [month, setMonth] = useState(()=>previousMonth());
  const [dirty, setDirty] = useState(false);
  const dirtyChanged = useCallback(
    (value: boolean) => {
      setDirty(value);
      onDirtyChange?.(value);
    },
    [onDirtyChange],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { config, setConfig } = useAIConfig();
  const saved = plans
    .find((p) => p.month === month)
    ?.aiResults?.find(
      (r) => r.operation === "review" && !r.analysisPostId && r.accountId === accountId && r.text,
    );
  // Reports are scoped to their selected SNS account, including cached results.
  return (
    <>
      <section className="panel ai-review">
        <span className="eyebrow-label">REVIEW & LEARN</span>
        <h2>積み重ねた数字を、次の一手に。</h2>
        <p>
          {contentFor(platform).reviewGuide}{" "}
          選んだ月の実投稿（最新20件まで）と取得済みの指標だけを使います。
        </p>
        <label>
          振り返る月
          <input
            type="month"
            value={month}
            onChange={async (e) => {
              if (
                !e.target.value ||
                (dirty &&
                  !(await confirmAction(
                    "未保存の振り返りを破棄して月を切り替えますか？",)))
              )
                return;
              setMonth(e.target.value);
            }}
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
        ><AIRobotIcon/>
          {busy ? <SignalLoader size="inline" /> : "AIで振り返る"}
        </button>

        {error && (
          <p role="alert" className="alert error">
            {error}
          </p>
        )}
        {saved && (
          <article className="ai-output">
            <p className="caption-text">{saved.text}</p>

          </article>
        )}
        {sampleData&&<p className="note">
          サンプル環境では実績分析は行いません。データが少ない間は、
          <Link href="/strategy">Strategy</Link>
          で計画と検証の準備を進められます。
        </p>}
      </section>
      <ReviewHandoff
        key={month}
        month={month}
        accountId={accountId}
        platform={platform}
        plan={plans.find((p) => p.month === month)}
        nextPlan={plans.find(
          (p) =>
            p.month ===
            new Date(
              Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1),
            )
              .toISOString()
              .slice(0, 7),
        )}
        savedAI={saved}
        canEdit={canEdit}
        onRefresh={onRefresh}
        onDirtyChange={dirtyChanged}
      />
    </>
  );
}
