"use client";
import {useEffect,useState} from 'react';
import type {State} from '../lib/model';
import {jstDay} from '../lib/model';
import {insightReport} from '../lib/insight-report';
import {tiktokWatchMetrics,type TikTokAccountInsights} from '../lib/tiktok-account-insights';
import {SignalLoader} from '../components/SignalLoader';
import styles from './insight-report.module.css';
const num=(v:number,digits=0)=>v.toLocaleString('ja-JP',{maximumFractionDigits:digits});
export function TikTokAccountActivity({accountId,month,compact=false}:{accountId:string;month:string;compact?:boolean}){
 const Heading=compact?"h4":"h2",GroupHeading=compact?"h5":"h3";
 const [result,setResult]=useState<TikTokAccountInsights|null>(null),[error,setError]=useState('');
 useEffect(()=>{const controller=new AbortController();fetch(`/api/tiktok/account-insights?${new URLSearchParams({accountId,month})}`,{cache:'no-store',signal:controller.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error||'TikTokの分析を取得できませんでした');if(!controller.signal.aborted)setResult(data)}).catch(e=>{if(!controller.signal.aborted)setError(e.message)});return()=>controller.abort()},[accountId,month]);
 return <section className={compact?"combined-account-activity":`panel ${styles.accountActivity}`} aria-label="TikTokアカウントの動き"><Heading>アカウントの動き</Heading>{error?<p role="alert" className={styles.note}>{error}</p>:!result?<SignalLoader size="section"/>:<>{(['period','current'] as const).map(scope=>{const items=result.metrics.filter(m=>m.scope===scope&&m.value!==null);return items.length?<div className="tiktok-account-group" key={scope}><GroupHeading>{scope==='period'?`${result.fromDate.replaceAll('-','/')}〜${result.toDate.replaceAll('-','/')}の動き`:'現在のアカウント'}</GroupHeading><div className={styles.activityMetrics}>{items.map(m=><div key={m.key}><span>{m.label}</span><strong>{num(m.value!)}<small>{m.unit}</small></strong></div>)}</div></div>:null})}<p className={styles.note}>期間内の動きは反映まで24〜48時間かかる場合があります。フォロワー数・累計いいね・投稿総数は取得時点の値です</p>{result.metrics.every(m=>m.value===null)&&<p className={styles.note}>この接続ではアカウント全体の指標を取得できませんでした</p>}</>}</section>;
}
export function TikTokWatchActivity({state,accountId,month,now}:{state:State;accountId:string;month:string;now:number}){
 const report=insightReport(state.posts,state.metrics,accountId,month,now,'views');
 const rows=report.rows.map(r=>({post:r.post,...tiktokWatchMetrics(state.metrics,accountId,r.post.id,now)})).filter(r=>r.total!==null||r.average!==null||r.completion!==null);
 if(!rows.length)return null;
 const duration=(ms:number)=>{const seconds=Math.round(ms/1000),hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),rest=seconds%60;return `${hours?hours+'時間':''}${minutes?minutes+'分':''}${rest}秒`};
 return <section className={`panel ${styles.accountActivity}`} aria-label="投稿ごとの視聴データ"><h2>投稿ごとの視聴データ</h2><div className="tiktok-watch-list">{rows.map(r=><article key={r.post.id}><h3><small>{jstDay(new Date(r.post.publishedAt!)).slice(5).replace('-','/')}</small>{r.post.title}</h3><dl>{r.total!==null&&<div><dt>総視聴時間</dt><dd>{duration(r.total)}</dd></div>}{r.average!==null&&<div><dt>平均視聴時間</dt><dd>{num(r.average/1000,2)}<small>秒</small></dd></div>}{r.completion!==null&&<div><dt>完視聴率</dt><dd>{num(r.completion*100,2)}<small>%</small></dd><div className="tiktok-watch-bar"><i style={{width:`${r.completion*100}%`}}/></div></div>}</dl></article>)}</div></section>;
}
