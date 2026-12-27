"use client";
import {useAIConfig,AIStatus} from "./ai-client";
export default function AIRemaining(){const {config}=useAIConfig();return config&&(!config.ready||config.readOnly)?<AIStatus/>:config?<small className="ai-remaining">AI利用：{Number(config.usage.month.slice(5))}月の残り{config.usage.remainingRequests??Math.max(0,20-config.usage.requests)}回（全機能共通）<span className="ai-use-cost">この生成で1回使います</span></small>:null}
