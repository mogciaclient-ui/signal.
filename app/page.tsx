"use client";
import { useRouter } from "next/navigation";
import {useEffect,useState} from 'react';
import {SignalLoader} from '../components/SignalLoader';
import Login from "./login-form";
export default function Home() {
 const router=useRouter();const [status,setStatus]=useState<'checking'|'login'|'error'>('checking');
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  fetch('/api/access',{cache:'no-store',signal:controller.signal}).then(response=>{
   if(controller.signal.aborted)return;
   if(response.ok){router.replace('/dashboard');return;}
   setStatus(response.status===401||response.status===403?'login':'error');
  }).catch(()=>{if(!controller.signal.aborted)setStatus('error');});
  return ()=>controller.abort();
 },[router,attempt]);
 if(status==='checking')return <SignalLoader message="ログイン状態を確認しています" />;
 if(status==='error')return <main className="login-page"><section className="login-card"><p role="alert">ログイン状態を確認できませんでした</p><button onClick={()=>{setStatus('checking');setAttempt(value=>value+1);}}>もう一度確認する</button></section></main>;
 return <Login onSuccess={async()=>{router.push('/dashboard');router.refresh();}} />;
}
