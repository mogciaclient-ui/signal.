"use client";
import {AIRobotIcon} from "../components/AIRobotIcon";
import {useState} from "react";
import type {AIResult} from "../lib/model";
import {SignalLoader} from "../components/SignalLoader";
import AIRemaining from "./ai-remaining";
export default function PostReaction({postId,saved,canGenerate}:{postId:string;saved?:AIResult;canGenerate:boolean}){const [result,setResult]=useState(saved),[busy,setBusy]=useState(false),[error,setError]=useState("");return <div className="post-reaction">{result?.text&&<details><summary>{result.text.split(/\n|。/)[0].slice(0,140)}</summary><p className="caption-text">{result.text}</p></details>}{canGenerate&&<><button className="button small primary" type="button" disabled={busy} onClick={async()=>{setBusy(true);setError("");try{const response=await fetch(`/api/posts/${postId}/reaction`,{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});const value=await response.json();if(!response.ok)throw Error(value.error);setResult(value.result);window.dispatchEvent(new Event("signal:ai-used"))}catch(e){setError((e as Error).message)}finally{setBusy(false)}}}><AIRobotIcon/>{busy?<SignalLoader size="inline"/>:result?"AIの所見を更新":"AIで反応を読み解く"}</button><AIRemaining/></>}{error&&<p role="alert">{error}</p>}</div>}
