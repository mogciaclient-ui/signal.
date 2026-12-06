"use client";
import {useState} from "react";
import {SignalLoader} from "../components/SignalLoader";
import {selectionOptions} from "../lib/strategy-selections";
import type {Post} from "../lib/model";
export function ClassificationEditor({post,onSaved,canEdit}:{post:Post;onSaved:()=>Promise<void>;canEdit:boolean}){
 const [draft,setDraft]=useState<{topic:string;purpose:string}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const topic=draft?.topic??post.classification?.topic??"",purpose=draft?.purpose??post.classification?.purpose??"";
 return <details className="classification-editor"><summary>{post.classification?.topic||"分類する"}{post.classification?.source==="ai"&&<small> AI案</small>}</summary><label>内容の分類<input maxLength={80} value={topic} placeholder="例：福利厚生、職場紹介" disabled={!canEdit||busy} onChange={e=>{setDraft({topic:e.target.value,purpose})}}/></label><label>投稿の目的<select value={purpose} disabled={!canEdit||busy} onChange={e=>{setDraft({topic,purpose:e.target.value})}}><option value="">未設定</option>{selectionOptions.goal.map(v=><option key={v}>{v}</option>)}</select></label>{canEdit&&<button type="button" className="button small" disabled={busy} onClick={async()=>{setBusy(true);setError("");try{const response=await fetch("/api/posts/classification",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:post.id,revision:post.classification?.revision||0,topic,purpose})});const result=await response.json();if(!response.ok)throw Error(result.error);await onSaved();setDraft(null)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}}>{busy?<SignalLoader size="inline"/>:"分類を保存"}</button>}{error&&<p role="alert">{error}</p>}</details>;
}
export function ClassifyPostsButton({accountId,onSaved,disabled}:{accountId:string;onSaved:()=>Promise<void>;disabled:boolean}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
 return <div className="classify-posts-action"><button type="button" className="button small" disabled={disabled||busy||!accountId} onClick={async()=>{setBusy(true);setMessage("");try{const response=await fetch("/api/posts/classify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({accountId})});const result=await response.json();if(!response.ok)throw Error(result.error);setMessage(`${result.updated}件を分類しました。手動で変更できます`);await onSaved()}catch(e){setMessage((e as Error).message)}finally{setBusy(false)}}}>{busy?<SignalLoader size="inline"/>:"AIで未分類の投稿を整理"}</button>{message&&<p role="status" className="note">{message}</p>}</div>;
}
