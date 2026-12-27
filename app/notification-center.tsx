"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {notify} from "./toast";
import type { State } from "../lib/model";

export default function NotificationCenter({ state }: {state:State}) {
  const [remote,setRemote]=useState<{id:string;url:string;label:string;title:string;at?:string;read?:boolean}[]|null>(null);
  useEffect(()=>{let active=true;let timer:ReturnType<typeof setTimeout>;const known=new Set<string>();let initialized=false;
    const refresh=async()=>{clearTimeout(timer);let delay=60000;try{const response=await fetch("/api/notifications",{cache:"no-store"});if(!response.ok)return;const result=await response.json();if(!active)return;const items=result.items as {id:string;url:string;label:string;title:string;at?:string;read?:boolean}[];if(initialized)for(const item of items)if(!known.has(item.id)&&(item.label==="AIの3案ができました"||item.id.startsWith("publish-reminder:")))notify(item.label);items.forEach(item=>known.add(item.id));initialized=true;setRemote(items);delay=result.pending?3000:60000;}catch{/* Existing notifications stay visible during a transient network failure. */}finally{if(active)timer=setTimeout(refresh,delay)}};
    void refresh();const listener=()=>void refresh();window.addEventListener("signal:work-updated",listener);return()=>{active=false;clearTimeout(timer);window.removeEventListener("signal:work-updated",listener)};
  },[state.workspace.id]);
  const items=remote||[],unread=items.filter(item=>!item.read).length;
  void state;
  return <details className="notification-center"><summary aria-label={remote===null?"通知を取得中":`通知 ${unread}件`}><svg className="notification-bell" aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d="M10.5 4.85V4.2a1.5 1.5 0 0 1 3 0v.65"/><path d="M6.75 10a5.25 5.25 0 0 1 10.5 0v3.25c0 1.6.55 2.9 1.55 4.1.42.5.07 1.25-.58 1.25H5.78c-.65 0-1-.75-.58-1.25 1-1.2 1.55-2.5 1.55-4.1V10Z" fill="none"/><path d="M9.9 21a2.45 2.45 0 0 0 4.2 0"/></svg><span className="sr-only">通知</span><span className="notification-count" data-empty={unread===0} aria-hidden="true">{remote===null?"…":unread>99?"99+":unread}</span></summary>
    <div className="notification-items">{items.slice(0,20).map(item=><Link key={item.id} href={item.url} onClick={()=>{void fetch("/api/notifications/read",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:item.id})}).then(r=>{if(r.ok)setRemote(old=>old?.map(i=>i.id===item.id?{...i,read:true}:i)||null)});}}><small>{item.label}</small><b>{item.title}</b>{item.at&&<time dateTime={item.at}>{new Date(item.at).toLocaleString("ja-JP",{timeZone:"Asia/Tokyo"})}</time>}</Link>)}{!items.length&&<p>確認が必要なお知らせはありません</p>}</div>
  </details>;
}
