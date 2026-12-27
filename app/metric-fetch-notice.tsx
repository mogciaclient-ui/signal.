"use client";
import {useState} from 'react';
import {metricCoverage} from '../lib/metric-coverage';
import {displayError} from '../lib/display-error';
import type {State} from '../lib/model';
import {SignalLoader} from '../components/SignalLoader';
import Link from './social-link';
export default function MetricFetchNotice({state,accountIds,month,canEdit,onRefresh}:{state:State;accountIds:string[];month:string;canEdit:boolean;onRefresh:()=>Promise<void>}){
 const coverage=metricCoverage(state,accountIds,month),missing=coverage.filter(c=>c.missing>0),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 if(!missing.length&&!message)return null;
 const count=coverage.reduce((n,c)=>n+c.published,0),unknown=missing.reduce((n,c)=>n+c.missing,0);
 async function sync(){setBusy(true);setMessage('');const failures:string[]=[];try{for(const account of missing){try{const r=await fetch('/api/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({accountId:account.accountId})}),v=await r.json();if(!r.ok)throw Error(v.error||'更新できませんでした')}catch(e){failures.push(`${account.username}：${displayError((e as Error).message)}`)}}const response=await fetch('/api/state',{cache:'no-store'});const latest=await response.json();if(!response.ok)throw Error(latest.error||'取得結果を確認できませんでした');const after=metricCoverage(latest,accountIds,month),remaining=after.reduce((n,c)=>n+c.missing,0),retrieved=Math.max(0,unknown-remaining);await onRefresh();setMessage(`${unknown}本中${retrieved}本を取得しました。${remaining?`取得できなかった理由：${failures.join(' / ')||'SNSの取得範囲・公開状態・接続権限による制限があります'}`:'取得が完了しました'}`)}catch(e){setMessage(displayError((e as Error).message))}finally{setBusy(false)}}
 return <aside className="alert metric-missing" role="status"><div><b>{count}本中{unknown}本に未取得の数値があります</b><p>取得できる項目・過去の取得範囲はSNSと接続権限によって異なります。{missing.some(c=>!c.connected)&&'再接続が必要なアカウントがあります。'}</p></div><button type="button" className="button primary small" disabled={busy||!canEdit} onClick={()=>void sync()}>{busy?<><SignalLoader size="inline"/>取得中</>:'今すぐ取得'}</button><Link href="/settings">接続・同期状況を確認</Link>{!canEdit&&<p className="note">更新は編集権限のある担当者に依頼してください</p>}{message&&<p>{message}</p>}</aside>;
}
