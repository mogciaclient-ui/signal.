"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {notify} from "./toast";
import type { State } from "../lib/model";
import {reviewNotifications} from "../lib/review-flow";
export default function NotificationCenter({ state }: {state:State}) {
  const [remote,setRemote]=useState<{id:string;url:string;label:string;title:string}[]|null>(null);
  useEffect(()=>{let active=true;let timer:ReturnType<typeof setTimeout>;const known=new Set<string>();let initialized=false;
    const refresh=async()=>{clearTimeout(timer);try{const response=await fetch("/api/notifications",{cache:"no-store"});if(!response.ok)return;const result=await response.json();if(!active)return;const items=result.items as {id:string;url:string;label:string;title:string}[];if(initialized)for(const item of items)if(!known.has(item.id)&&item.label==="AIの3案ができました")notify(item.label);items.forEach(item=>known.add(item.id));initialized=true;setRemote(items);if(result.pending)timer=setTimeout(refresh,3000);}catch{/* Existing notifications stay visible during a transient network failure. */}};
    void refresh();const listener=()=>void refresh();window.addEventListener("signal:work-updated",listener);return()=>{active=false;clearTimeout(timer);window.removeEventListener("signal:work-updated",listener)};
  },[state]);
  const items=remote||reviewNotifications(state);
  return <details className="notification-center"><summary aria-label={`通知 ${items.length}件`}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span className="sr-only">通知</span><span className="notification-count">{items.length}</span></summary>
    <div className="notification-items">{items.slice(0,20).map(item=><Link key={item.id} href={item.url}><small>{item.label}</small><b>{item.title}</b></Link>)}{!items.length&&<p>確認が必要なお知らせはありません</p>}</div>
  </details>;
}
