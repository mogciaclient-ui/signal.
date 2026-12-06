"use client";
import { SignalLoader } from "../components/SignalLoader";
import { useState } from "react";
import { aiApi, useAIConfig } from "./ai-client";
import type { StrategySlot } from "../lib/model";
import type { SocialPlatform } from "../lib/accounts";
export default function AIVideoScript({
  platform,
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
        <h3>
          {platform === "tiktok"
            ? "冒頭のつかみ・動画台本"
            : "説明・実演動画の台本"}
        </h3>
        <button
          type="button"
          className="button"
          disabled={disabled || busy || !title.trim() || !config?.ready}
          onClick={generate}
        >
          {busy ? <SignalLoader size="inline" /> : "AIで台本と説明文を提案"}
        </button>
      </div>
      <p className="note">
        撮影・編集用のメモです。台本はSNSに公開されません。動画ファイルは撮影・編集して別途アップロードしてください。
      </p>
      <label>
        制作台本
        <textarea
          rows={7}
          maxLength={6000}
          value={script}
          disabled={disabled || busy}
          onChange={(e) => onScript(e.target.value)}
          placeholder="冒頭のつかみ → 展開 → 締め。映像・字幕・ナレーション・必要な素材を整理。"
        />
      </label>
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
