"use client";
import {useAIConfig} from "./ai-client";
export default function AIRemaining(){const {config}=useAIConfig();return config?<small className="ai-remaining">今月あと{config.usage.remainingRequests??Math.max(0,20-config.usage.requests)}回</small>:null}
