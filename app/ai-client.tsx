"use client";
import { useEffect, useState } from "react";
export type AIConfig = {
  readOnly?: boolean;
  ready: boolean;
  models: { strategy: string; rewrite: string; review: string; deep: string };
  usage: {
    remainingRequests?:number;
    month: string;
    requests: number;
    spentOrReservedUsd: number;
    budgetUsd: number;
  };
};
export async function aiApi(path: string, body?: unknown) {
  const response = await fetch(
    `/api/ai/${path}`,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.error || "AI処理を完了できませんでした。");
  if(body&&typeof window!=="undefined")window.dispatchEvent(new Event("signal:ai-used"));
  return result;
}
export function useAIConfig() {
  const [config, setConfig] = useState<AIConfig | null>(null);
  useEffect(() => {
    let active = true;
    const refresh=()=>{aiApi("config").then(c=>{if(active)setConfig(c)}).catch(()=>{});};
    refresh();window.addEventListener("signal:ai-used",refresh);
    return () => {
      active = false;
      window.removeEventListener("signal:ai-used",refresh);
    };
  }, []);
  return { config, setConfig };
}
