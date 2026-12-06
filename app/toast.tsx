"use client";
import {useEffect,useState} from "react";
export function notify(message:string){if(message&&typeof window!=="undefined")window.dispatchEvent(new CustomEvent("signal:toast",{detail:message}))}
export function useToastMessage(){return ["",notify] as const;}
export default function ToastCenter(){const [toast,setToast]=useState<{message:string}|null>(null);useEffect(()=>{const listener=(e:Event)=>setToast({message:String((e as CustomEvent).detail)});window.addEventListener("signal:toast",listener);return()=>window.removeEventListener("signal:toast",listener)},[]);useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(null),7000);return()=>clearTimeout(timer)},[toast]);return toast?<div className="save-toast" role="status"><span>{toast.message}</span><button type="button" aria-label="通知を閉じる" onClick={()=>setToast(null)}>×</button></div>:null}
