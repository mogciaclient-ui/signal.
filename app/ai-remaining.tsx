"use client";
import {useAIConfig} from "./ai-client";
export default function AIRemaining(){const {config}=useAIConfig();return config?<small className="ai-remaining">AI利用：{Number(config.usage.month.slice(5))}月の残り{config.usage.remainingRequests??Math.max(0,20-config.usage.requests)}回（全機能共通）<span className="ai-use-cost">この生成で1回使います</span></small>:null}
