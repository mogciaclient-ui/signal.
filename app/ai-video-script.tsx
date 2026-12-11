"use client";
import {AIRobotIcon} from "../components/AIRobotIcon";
import { SignalLoader } from "../components/SignalLoader";
import { useState } from "react";
import { aiApi, useAIConfig } from "./ai-client";
import type { StrategySlot } from "../lib/model";
import type { SocialPlatform } from "../lib/accounts";
export default function AIVideoScript({
  accountId,
  title,
  script,
  planMonth,
  plannedSlot,
  disabled,
  onBusy,
  onScript,
  onCaption,
}: {
  platform: SocialPlatform;
  accountId: string;
  title: string;
  script: string;
  planMonth?: string;
  plannedSlot?: StrategySlot;
  disabled: boolean;
  onBusy: (v: boolean) => void;
  onScript: (v: string) => void;
  onCaption: (v: string) => void;
}) {
  const { config } = useAIConfig();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [candidate, setCandidate] = useState<{
      caption: string;
      videoScript: string;
      source: string;
    }>();
  const source = JSON.stringify([accountId, title, plannedSlot?.id]);
  async function generate() {
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      const r = await aiApi("generate", {
        operation: "draft",
        format: "video",
        accountId,
        month:
          planMonth ||
          new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" })
            .format(new Date())
            .slice(0, 7),
        slotId: plannedSlot?.id,
        text: title,
      });
      setCandidate({ ...r.result.draft, source });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  return (
    <section className="ai-video-script">
      <div className="section-title">
        <button
          type="button"
          className="button primary"
          disabled={disabled || busy || !title.trim() || !config?.ready}
          onClick={generate}
        ><AIRobotIcon/>
          {busy ? <SignalLoader size="inline" /> : "撮影前の台本をAIでつくる"}
        </button>
      </div>
      {script && <details className="video-script-result"><summary>保存した撮影台本を見る</summary><p className="caption-text">{script}</p></details>}
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {candidate && (
        <div className="ai-output">
          <h4>台本案</h4>
          <p className="caption-text">{candidate.videoScript}</p>
          <h4>説明文案</h4>
          <p className="caption-text">{candidate.caption}</p>
          <button
            type="button"
            className="button primary"
            disabled={disabled || busy || candidate.source !== source}
            onClick={() => {
              onScript(candidate.videoScript);
              onCaption(candidate.caption);
              setCandidate(undefined);
            }}
          >
            台本と説明文を反映
          </button>
          {candidate.source !== source && (
            <p className="note">
              テーマが変わったため、もう一度生成してください。
            </p>
          )}
        </div>
      )}
    </section>
  );
}
