'use client';
import {nativePollDelay} from "../lib/native-polling";
import Image from "next/image";
import {SignalLoader} from "../components/SignalLoader";
import {LoginQRMark} from "../components/LoginQRMark";
import {useCallback,useEffect,useRef,useState} from 'react';
type QR={id:string;qr:string;number:number;expiresAt:string};
export function NativeKagimoLogin({endpoint,onSuccess,successPath='/',buttonClass='button primary',showIntro=false,autoStart=true}:{endpoint:string;onSuccess?:()=>void|Promise<void>;successPath?:string;buttonClass?:string;showIntro?:boolean;autoStart?:boolean}){
 const [qr,setQR]=useState<QR|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[remaining,setRemaining]=useState(60);
 const [companies,setCompanies]=useState<{id:string;name:string}[]>([]),[selected,setSelected]=useState('');
 const mounted=useRef(true),generation=useRef(0),starting=useRef<Promise<QR>|null>(null),popup=useRef<Window|null>(null),popupState=useRef(''),complete=useRef(false),success=useRef(onSuccess);
 useEffect(()=>{success.current=onSuccess},[onSuccess]);
 const call=useCallback(async(body:unknown)=>{const response=await fetch(endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});const data=await response.json();if(!response.ok)throw Error(data.error||'本人確認を完了できませんでした');return data;},[endpoint]);
 const done=useCallback(async()=>{if(complete.current)return;complete.current=true;setStatus('本人確認できました。ログインしています…');try{if(success.current)await success.current();else window.location.assign(successPath);}catch{complete.current=false;setError('ログイン後の画面を開けませんでした。もう一度お試しください。');}},[successPath]);
 const startQR=useCallback(async()=>{
  const current=++generation.current;setCompanies([]);setSelected('');setError('');setStatus('QRを準備しています…');setBusy(true);setQR(null);complete.current=false;
  starting.current??=call({action:'qr'}) as Promise<QR>;
  try{const result=await starting.current;if(mounted.current&&current===generation.current){setQR(result);setStatus('スマホでQRを読み取り、PCの2桁の番号を入力してください');}}
  catch(e){if(mounted.current&&current===generation.current){setError(e instanceof Error?e.message:'QRを表示できませんでした');setStatus('');}}
  finally{starting.current=null;if(mounted.current&&current===generation.current)setBusy(false);}
 },[call]);
 useEffect(()=>{mounted.current=true;const generationRef=generation;const timer=autoStart?setTimeout(()=>void startQR(),0):undefined;return()=>{clearTimeout(timer);mounted.current=false;generationRef.current++;popup.current?.close();};},[startQR,autoStart]);
 useEffect(()=>{
  if(!qr)return;let stopped=false;let timer:ReturnType<typeof setTimeout>;
  const poll=async()=>{const startedAt=Date.now();try{
   const result=await call({action:'poll',id:qr.id});if(stopped||!mounted.current)return;
   if(result.status==='complete'){await done();return;}
   if(result.status==='selection_required'){setCompanies(result.organizations);setStatus('本人確認できました。今回開く会社を選んでください');return;}
   if(result.status==='expired'||result.status==='denied'){setQR(null);setStatus('');setError(result.status==='denied'?'このログインは取り消されました。':'QRの有効期限が切れました。表示し直してください。');return;}
   if(result.status==='scanned')setStatus('スマホで本人確認してください');timer=setTimeout(()=>void poll(),nativePollDelay(startedAt,result.status==='scanned'));
  }catch(e){if(!stopped&&mounted.current){setQR(null);setStatus('');setError(e instanceof Error?e.message:'本人確認を確認できませんでした');}}};
  timer=setTimeout(()=>void poll(),500);return()=>{stopped=true;clearTimeout(timer);};
 },[qr,call,done]);
 useEffect(()=>{if(!qr)return;const tick=()=>setRemaining(Math.max(0,Math.ceil((Date.parse(qr.expiresAt)-Date.now())/1000)));const initial=setTimeout(tick,0),timer=setInterval(tick,1000);return()=>{clearTimeout(initial);clearInterval(timer)};},[qr]);
 useEffect(()=>{
  const receive=(event:MessageEvent)=>{if(event.origin!==window.location.origin||event.source!==popup.current||event.data?.type!=='kagimo:login'||!popupState.current||event.data.state!==popupState.current)return;popupState.current='';popup.current=null;setBusy(false);if(event.data.ok)void done();else{setStatus('');setError('本人確認を完了できませんでした。PCの認証をやり直してください。');}};
  window.addEventListener('message',receive);return()=>window.removeEventListener('message',receive);
 },[done]);
 async function pc(){
  if(busy)return;const child=window.open('about:blank',`kagimo-${Date.now()}`,'popup,width=500,height=740');
  if(!child){setError('認証ウィンドウを開けませんでした。ポップアップを許可するか、スマホのQRで認証してください。');return;}
  generation.current++;setQR(null);setError('');setBusy(true);setStatus('小さな認証ウィンドウでパスキーを使ってください');popup.current=child;complete.current=false;
  try{const result=await call({action:'popup'});if(!mounted.current){child.close();return;}popupState.current=result.state;child.location.replace(result.url);
   const started=Date.now();const timer=setInterval(()=>{if(popup.current!==child||!mounted.current){clearInterval(timer);return;}if(child.closed||Date.now()-started>180000){clearInterval(timer);child.close();popup.current=null;popupState.current='';setBusy(false);setStatus('');setError('認証が完了する前にウィンドウを閉じたか、有効期限が切れました。もう一度お試しください。');}},500);
  }catch(e){child.close();popup.current=null;setBusy(false);setStatus('');setError(e instanceof Error?e.message:'認証ウィンドウを開けませんでした');}
 }
 async function chooseCompany(){
  if(!qr||!selected||busy)return;setBusy(true);setError('');
  try{const result=await call({action:'select',id:qr.id,organizationId:selected});if(result.status!=='complete')throw Error('ログイン先を確定できませんでした');await done();}
  catch(e){setError(e instanceof Error?e.message:'本人確認をやり直してください');}finally{setBusy(false);}
 }
 if(companies.length)return <section aria-label="Signalのログイン先"><h2>どの会社のSignalを開きますか？</h2><fieldset disabled={busy}><legend>ログイン先の会社</legend>{companies.map(o=><label key={o.id} style={{display:'block',padding:12}}><input type="radio" name="signal-company" value={o.id} checked={selected===o.id} onChange={()=>setSelected(o.id)}/>{o.name}</label>)}</fieldset><p role="status">{selected?`${companies.find(o=>o.id===selected)?.name} のSignalを開きます`:'会社はまだ選択されていません'}</p><button className={buttonClass} disabled={!selected||busy} onClick={()=>void chooseCompany()}>この会社のSignalを開く</button>{error?<p role="alert">{error}</p>:null}<button onClick={()=>void startQR()} disabled={busy}>本人確認からやり直す</button></section>;
 return <section aria-label="スマホまたはPCで本人確認" className={`native-kagimo-login${showIntro?' native-login-designed':''}`}>
  {showIntro&&!qr&&<><div className="native-qr-mark"><LoginQRMark/></div><h2>スマホでログイン</h2><p className="native-login-description">QRコードを読み取って本人確認<br/>完了すると、このPCでSignal.が開きます</p></>}
  {qr?<div className="native-qr-active"><Image unoptimized src={qr.qr} alt="スマホで本人確認するログイン用QRコード" width={220} height={220}/><p className="native-confirm-number">PCの確認番号<strong aria-label={`確認番号 ${qr.number}`}>{qr.number}</strong></p><small>残り{remaining}秒</small><button type="button" className="native-refresh" onClick={()=>void startQR()} disabled={busy}>QRを表示し直す</button></div>:<button type="button" className={buttonClass} onClick={()=>void startQR()} disabled={busy}>{busy?<SignalLoader size="inline"/>:'QRコードを表示'}</button>}
  {status&&<p role="status" className="native-login-status">{status}</p>}
  {error&&<p role="alert" className="native-login-error">{error}</p>}
  <button type="button" className="native-pc-login" disabled={busy} onClick={()=>void pc()}>このPCのパスキーでログイン</button>
 </section>;
}
