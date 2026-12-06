"use client";
import AIRemaining from "./ai-remaining";
import {notify} from "./toast";
import {ColorChoices} from "./profile-choices";

import { useEffect, useState } from "react";
import { SignalLoader } from "../components/SignalLoader";
import { blankProfile, type BusinessProfile, type ProfileData } from "../lib/business-profile";
import { selectionOptions, strategyCandidates } from "../lib/strategy-selections";
import Link from "./social-link";

export default function BusinessProfileForm({profile,canEdit,onSaved,onDirtyChange}:{profile?:BusinessProfile;canEdit:boolean;onSaved:()=>Promise<void>;onDirtyChange:(value:boolean)=>void}) {
 const [draft,setDraft]=useState<ProfileData>(()=>profile||blankProfile());
 const [revision,setRevision]=useState(profile?.revision||0);
 const [dirty,setDirty]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 const [candidate,setCandidate]=useState<{draft:Partial<ProfileData>;source:string}>();
 const options=strategyCandidates(draft.industry,""),locked=!canEdit||busy;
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
   setDirty(true);setMessage("");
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
   <div className="section-title"><h2>会社・サービスの共通プロフィール</h2></div>
   <p className="note">会社の事実を共通情報として保存します。発信の目的・相手・トーンはSNSごとの戦略で決めます</p>
   {message&&<span className="sr-only">{message}</span>}
   {error&&<p className="alert error" role="alert">{error}</p>}
   <div className="profile-website"><label>HPのURL（任意）<input type="url" placeholder="https://example.com" value={draft.website} maxLength={2000} disabled={locked} onChange={e=>{change({website:e.target.value});setCandidate(undefined)}}/></label><button type="button" className="button" disabled={locked||!draft.website.trim()} onClick={()=>void run(async()=>{const result=await request("/website",{url:draft.website});setCandidate({draft:result.draft,source:draft.website})})}>{busy?<SignalLoader size="inline"/>:"HPから情報を整理"}</button><AIRemaining/></div>

   {candidate&&<div className="profile-candidate"><h3>HPから整理した候補</h3><dl>{([ ["name","会社・ブランド名"],["industry","業種"],["services","サービス内容"],["strengthsDetail","強み"] ] as const).map(([key,label])=>candidate.draft[key]&&<div key={key}><dt>{label}</dt><dd>{candidate.draft[key]}</dd></div>)}</dl><p className="note">不足や誤りを修正してから保存してください。目的やトーンはヒアリングで決めます</p><button type="button" className="button" disabled={locked||candidate.source!==draft.website} onClick={()=>{const values=Object.fromEntries(Object.entries(candidate.draft).filter(([,v])=>typeof v==="string"&&v.trim()));change(values);setCandidate(undefined)}}>入力欄に反映（まだ保存されません）</button></div>}
   <form onSubmit={e=>{e.preventDefault();void run(async()=>{const result=await request("",{...draft,goal:"",audience:"",tone:"",avoid:"",cta:"",themes:[],revision,confirmed:true});setDraft(result.profile);setRevision(result.profile.revision);setDirty(false);await onSaved();setMessage("共通プロフィールを保存しました");notify("共通プロフィールを保存しました")})}}>
     <fieldset disabled={locked} className="profile-fields">
       <div className="profile-grid"><label>会社・ブランド名<input required maxLength={120} value={draft.name} onChange={e=>change({name:e.target.value})}/></label><label>業種<select value={draft.industry} onChange={e=>change({industry:e.target.value,industryOther:""})}><option value="">選んでください</option>{selectionOptions.industry.map(v=><option key={v}>{v}</option>)}</select></label></div>
       {draft.industry==="その他"&&<label>業種の内容<input required maxLength={100} value={draft.industryOther} onChange={e=>change({industryOther:e.target.value})}/></label>}
       <label>サービス・商品と特徴<textarea required rows={4} maxLength={1000} placeholder="何を提供しているか、確認できている特徴や条件" value={draft.services} onChange={e=>change({services:e.target.value})}/></label>
       {multi("strengths","伝えたい強み",3)}
       <label>強みの具体的な内容（任意）<textarea rows={3} maxLength={500} value={draft.strengthsDetail} onChange={e=>change({strengthsDetail:e.target.value})}/></label>
       <ColorChoices colors={draft.colors||["#ff8a15","#ffffff","#222222"]} disabled={locked} onChange={colors=>change({colors})}/>
       <div className="direction-actions"><button className="button primary" type="submit" disabled={locked||(!dirty&&revision>0)}>{busy?<SignalLoader size="inline"/>:"共通プロフィールを保存"}</button>{revision>0&&<Link href="/strategy" className="button">運用計画へ進む</Link>}</div>
     </fieldset>
   </form>
 </section>;
}
