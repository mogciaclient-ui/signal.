"use client";
import {displayError} from "../lib/display-error";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
export type AIConfig = {
  readOnly?: boolean;
  productionMemoReady?: boolean;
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
    throw new Error(displayError(result.error || "AI処理を完了できませんでした。"));
  if(body&&typeof window!=="undefined")window.dispatchEvent(new Event("signal:ai-used"));
  return result;
}
function useLocalAIConfig(enabled:boolean) {
  const [config, setConfig] = useState<AIConfig | null>(null);
  useEffect(() => {
    if(!enabled)return;
    let active = true;
    const refresh=()=>{aiApi("config").then(c=>{if(active)setConfig(c)}).catch(()=>{});};
    refresh();window.addEventListener("signal:ai-used",refresh);
    return () => {
      active = false;
      window.removeEventListener("signal:ai-used",refresh);
    };
  }, [enabled]);
  return { config, setConfig };
}

const AIConfigContext=createContext<ReturnType<typeof useLocalAIConfig>|null>(null);
/** One request per workspace tree; never share configuration between sessions or companies. */
export function AIConfigProvider({children}:{children:ReactNode}){
 const value=useLocalAIConfig(true);
 return <AIConfigContext.Provider value={value}>{children}</AIConfigContext.Provider>;
}
export function useAIConfig(){
 const shared=useContext(AIConfigContext),local=useLocalAIConfig(!shared);
 return shared||local;
}
