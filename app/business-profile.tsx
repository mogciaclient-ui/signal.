"use client";
import { useEffect, useState } from "react";
import { SignalLoader } from "../components/SignalLoader";
import { blankProfile, type BusinessProfile, type ProfileData } from "../lib/business-profile";
import { selectionOptions, strategyCandidates } from "../lib/strategy-selections";
import Link from "./social-link";

export default function BusinessProfileForm({profile,canEdit,onSaved,onDirtyChange}:{profile?:BusinessProfile;canEdit:boolean;onSaved:()=>Promise<void>;onDirtyChange:(value:boolean)=>void}) {
 const [draft,setDraft]=useState<ProfileData>(()=>profile||blankProfile());
 const [revision,setRevision]=useState(profile?.revision||0);
 const [dirty,setDirty]=useState(false),[confirmed,setConfirmed]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 const [candidate,setCandidate]=useState<{draft:Partial<ProfileData>;source:string}>();
 const options=strategyCandidates(draft.industry,draft.goal),locked=!canEdit||busy;
 useEffect(()=>{onDirtyChange(dirty)},[dirty,onDirtyChange]);
 useEffect(()=>()=>onDirtyChange(false),[onDirtyChange]);
 function change(patch:Partial<ProfileData>) {
   setDraft(old=>{
     const next={...old,...patch};
     if(patch.industry!==undefined || patch.goal!==undefined) {
       const choices=strategyCandidates(next.industry,next.goal);
       next.strengths=next.strengths.filter(v=>choices.strengths.includes(v));
       next.themes=next.themes.filter(v=>choices.themes.includes(v));
     }
     return next;
   });
   setDirty(true);setConfirmed(false);setMessage("");
 }
 async function request(path:string,body:unknown) {
   const response=await fetch(`/api/profile${path}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
   const result=await response.json();if(!response.ok) throw new Error(result.error||"プロフィールを更新できません");return result;
 }
 async function run(action:()=>Promise<void>) {setBusy(true);setError("");setMessage("");try{await action()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 function multi(key:"strengths"|"themes",label:string,limit:number) {
   return <fieldset disabled={locked} className="profile-choices"><legend>{label} <small>{draft[key].length}/{limit}</small></legend><div className="strategy-choice-chips">{[...new Set([...options[key],...draft[key]])].map(value=><label key={value} className={draft[key].includes(value)?"selected":""}><input type="checkbox" checked={draft[key].includes(value)} disabled={locked||(!draft[key].includes(value)&&draft[key].length>=limit)} onChange={e=>change({[key]:e.target.checked?[...draft[key],value]:draft[key].filter(v=>v!==value)})}/><span>{value}</span></label>)}</div></fieldset>;
 }
 return <section className="panel common-profile">
   <div className="section-title"><h2>会社・サービスの共通プロフィール</h2><span className="muted">3つのSNSで共通 · 接続前から入力できます</span></div>
   <p className="note">ヒアリング内容を保存すると、運用計画・投稿の構成確認・AI提案に引き継がれます</p>
   {error&&<p className="alert error" role="alert">{error}</p>}{message&&<p className="alert success" role="status">{message}</p>}
   <div className="profile-website"><label>HPのURL（任意）<input type="url" placeholder="https://example.com" value={draft.website} maxLength={2000} disabled={locked} onChange={e=>{change({website:e.target.value});setCandidate(undefined)}}/></label><button type="button" className="button" disabled={locked||!draft.website.trim()} onClick={()=>void run(async()=>{const result=await request("/website",{url:draft.website});setCandidate({draft:result.draft,source:draft.website})})}>{busy?<SignalLoader size="inline"/>:"HPから情報を整理"}</button></div>
   <p className="note">公開ページ1枚を読み取り、本文をOpenAIで要約します。HPがない場合は下の項目を入力してください</p>
   {candidate&&<div className="profile-candidate"><h3>HPから整理した候補</h3><dl>{([ ["name","会社・ブランド名"],["industry","業種"],["services","サービス内容"],["strengthsDetail","強み"],["audience","対象となる相手"] ] as const).map(([key,label])=>candidate.draft[key]&&<div key={key}><dt>{label}</dt><dd>{candidate.draft[key]}</dd></div>)}</dl><p className="note">不足や誤りを修正してから保存してください。目的やトーンはヒアリングで決めます</p><button type="button" className="button" disabled={locked||candidate.source!==draft.website} onClick={()=>{const values=Object.fromEntries(Object.entries(candidate.draft).filter(([,v])=>typeof v==="string"&&v.trim()));change(values);setCandidate(undefined)}}>入力欄に反映（まだ保存されません）</button></div>}
   <form onSubmit={e=>{e.preventDefault();void run(async()=>{const result=await request("",{...draft,revision,confirmed});setDraft(result.profile);setRevision(result.profile.revision);setDirty(false);setConfirmed(false);await onSaved();setMessage("共通プロフィールを保存しました。既存の計画には取り込み操作で反映できます")})}}>
     <fieldset disabled={locked} className="profile-fields">
       <div className="profile-grid"><label>会社・ブランド名<input required maxLength={120} value={draft.name} onChange={e=>change({name:e.target.value})}/></label><label>業種<select value={draft.industry} onChange={e=>change({industry:e.target.value,industryOther:""})}><option value="">選んでください</option>{selectionOptions.industry.map(v=><option key={v}>{v}</option>)}</select></label></div>
       {draft.industry==="その他"&&<label>業種の内容<input required maxLength={100} value={draft.industryOther} onChange={e=>change({industryOther:e.target.value})}/></label>}
       <label>サービス・商品と特徴<textarea required rows={4} maxLength={1000} placeholder="何を提供しているか、確認できている特徴や条件" value={draft.services} onChange={e=>change({services:e.target.value})}/></label>
       <label>運用の目的<select value={draft.goal} onChange={e=>change({goal:e.target.value})}><option value="">ヒアリングで決める</option>{selectionOptions.goal.map(v=><option key={v}>{v}</option>)}</select></label>
       <label>届けたい相手<textarea rows={3} maxLength={500} placeholder="例：福岡で働きたい20〜30代の求職者。仕事内容や職場の雰囲気を知りたい人" value={draft.audience} onChange={e=>change({audience:e.target.value})}/></label>
       {multi("strengths","伝えたい強み",3)}
       <label>強みの具体的な内容（任意）<textarea rows={3} maxLength={500} value={draft.strengthsDetail} onChange={e=>change({strengthsDetail:e.target.value})}/></label>
       {multi("themes","発信するテーマ",6)}
       <div className="profile-grid"><label>トーン・見せ方<textarea rows={3} maxLength={500} placeholder="例：親しみやすく、押しつけない。自然な写真と落ち着いた色合い" value={draft.tone} onChange={e=>change({tone:e.target.value})}/></label><label>避けたい表現・注意点<textarea rows={3} maxLength={500} placeholder="例：効果の断言、過度な煽り、未確認の実績を使わない" value={draft.avoid} onChange={e=>change({avoid:e.target.value})}/></label></div>
       <label>見た人にしてほしいこと（任意）<input maxLength={300} placeholder="例：採用ページで募集要項を確認する" value={draft.cta} onChange={e=>change({cta:e.target.value})}/></label>
       <label className="checkbox-row"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>内容を確認しました</label>
       <div className="direction-actions"><button className="button primary" type="submit" disabled={locked||!confirmed||(!dirty&&revision>0)}>{busy?<SignalLoader size="inline"/>:"共通プロフィールを保存"}</button>{revision>0&&<Link href="/strategy" className="button">運用計画へ進む</Link>}</div>
     </fieldset>
   </form>
 </section>;
}
