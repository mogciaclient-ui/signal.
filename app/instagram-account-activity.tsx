"use client";
import Link from "./social-link";
import {displayError} from "../lib/display-error";
import {useEffect,useState} from 'react';
import type {AccountInsights} from '../lib/instagram-account-insights';
import {SignalLoader} from '../components/SignalLoader';
import styles from './insight-report.module.css';
const number=(v:number|null)=>v===null?'未取得':v.toLocaleString('ja-JP');
export default function InstagramAccountActivity({accountId,month,compact=false}:{accountId:string;month:string;compact?:boolean}){
 const Heading=compact?"h4":"h2";
 const [result,setResult]=useState<AccountInsights|null>(null),[error,setError]=useState('');
 useEffect(()=>{const controller=new AbortController();fetch(`/api/instagram/account-insights?${new URLSearchParams({accountId,month})}`,{cache:'no-store',signal:controller.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error||'データを取得できませんでした');if(!controller.signal.aborted)setResult(data)}).catch(e=>{if(!controller.signal.aborted)setError(e.message)});return()=>controller.abort()},[accountId,month]);
 const available=result?.metrics.filter(m=>m.value!==null)||[];
 return <section className={compact?"combined-account-activity":`panel ${styles.accountActivity}`} aria-label="Instagramアカウント全体の行動"><Heading>アカウント全体の行動</Heading><p className={styles.note}>選択した期間のプロフィール・投稿全体での反応</p>{error?<p className={styles.note}>{displayError(error)} <Link href="/settings">接続を確認 →</Link></p>:!result?<SignalLoader size="inline"/>:available.length||result.followers?.value!=null?<><div className={styles.activityMetrics}>{result.followers?.value!=null&&<div><span>フォロワー数</span><strong>{number(result.followers.value)}<small>人</small></strong>{result.followers.asOf&&<small className="instagram-follower-asof">{result.followers.asOf.replaceAll('-','/')}時点</small>}</div>}{result.metrics.map(m=><div key={m.key}><span>{m.label}</span><strong>{number(m.value)}<small>{m.unit}</small></strong></div>)}</div>{result.unavailable.length>0&&<p className={styles.note}>取得できない項目は「未取得」と表示しています</p>}</>:<p className={styles.note}>この期間のアカウント全体の指標は取得できませんでした</p>}</section>;
}

