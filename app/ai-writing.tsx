"use client";
import {AIRobotIcon} from "../components/AIRobotIcon";
import AIRemaining from "./ai-remaining";
import { SignalLoader } from "../components/SignalLoader";

import type { SocialPlatform } from "../lib/accounts";
import { useState } from "react";
import { aiApi, useAIConfig } from "./ai-client";
export default function AIWriting({
  text,
  accountId,
  campaignId,
  month,
  disabled,
  onApply,
}: {
  text: string;
  platform?: SocialPlatform;
  accountId: string;
  campaignId?: string;
  month?: string;
  disabled: boolean;
  onApply: (text: string) => void;
}) {
  const { config, setConfig } = useAIConfig();
  const [instruction, setInstruction] = useState("読みやすく整える");
  const choices = ["読みやすく整える", "短くまとめる", "親しみやすくする", "落ち着いた丁寧な文章にする", "冒頭のつかみを強める", "次の行動を明確にする"];
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [source, setSource] = useState("");
  const [error, setError] = useState("");
  return (
    <section className="ai-writing">
      <label>
        文章の調整方針
        <select value={instruction} onChange={e=>setInstruction(e.target.value)} disabled={busy || disabled}>
          {choices.map(choice=><option key={choice}>{choice}</option>)}
        </select>
      </label>
      <button
        type="button"
        className="button primary"
        disabled={busy || disabled || !text.trim() || !config?.ready}
        onClick={async () => {
          setBusy(true);
          setError("");
          setResult("");
          setSource(text);
          try {
            const r = await aiApi("generate", {
              operation: "rewrite",
              month: month || new Intl.DateTimeFormat("en-CA", {
                timeZone: "Asia/Tokyo",
                year: "numeric",
                month: "2-digit",
              })
                .format(new Date())
                .slice(0, 7),
              accountId,
              campaignId,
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
      ><AIRobotIcon/>
        {busy ? <SignalLoader size="inline" /> : "AIで整える"}
      </button><AIRemaining/>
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
