"use client";
import { SignalLoader } from "../components/SignalLoader";
import { contentFor } from "../lib/social-content";
import type { SocialPlatform } from "../lib/accounts";
import { useState } from "react";
import { aiApi, useAIConfig } from "./ai-client";
export default function AIWriting({
  text,
  platform = "instagram",
  accountId,
  disabled,
  onApply,
}: {
  text: string;
  platform?: SocialPlatform;
  accountId: string;
  disabled: boolean;
  onApply: (text: string) => void;
}) {
  const { config, setConfig } = useAIConfig();
  const [instruction, setInstruction] = useState(
    platform === "tiktok"
      ? "短く、動画の要点が伝わる説明文に整えて"
      : platform === "facebook"
        ? "冒頭に要点を置き、案内と次の行動が伝わる文章に整えて"
        : "冒頭の一文と保存・プロフィールへの導線を読みやすく整えて",
  );
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [source, setSource] = useState("");
  const [error, setError] = useState("");
  return (
    <section className="ai-writing">
      <label>
        文章の調整方針
        <input
          maxLength={300}
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          disabled={busy || disabled}
        />
      </label>
      <button
        type="button"
        className="button"
        disabled={busy || disabled || !text.trim() || !config?.ready}
        onClick={async () => {
          setBusy(true);
          setError("");
          setResult("");
          setSource(text);
          try {
            const r = await aiApi("generate", {
              operation: "rewrite",
              month: new Intl.DateTimeFormat("en-CA", {
                timeZone: "Asia/Tokyo",
                year: "numeric",
                month: "2-digit",
              })
                .format(new Date())
                .slice(0, 7),
              accountId,
              text,
              instruction,
            });
            setResult(r.result.text);
            setConfig((c) => (c ? { ...c, usage: r.usage } : c));
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <SignalLoader size="inline" /> : "AIで文章を整える"}
      </button>
      <small className="muted">
        {contentFor(platform).name}向け · 元の文章から事実を追加せずに調整
      </small>
      {config && !config.ready && (
        <p className="note">OpenAIの接続設定が必要です。</p>
      )}
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {result && (
        <div className="ai-output">
          <p className="caption-text">{result}</p>
          <button
            type="button"
            className="button"
            disabled={disabled || source !== text}
            onClick={() => {
              onApply(result);
              setResult("");
            }}
          >
            この文章を反映
          </button>
          {source !== text && (
            <p className="note">
              元の文章が変わったため、もう一度生成してください。
            </p>
          )}
        </div>
      )}
    </section>
  );
}
