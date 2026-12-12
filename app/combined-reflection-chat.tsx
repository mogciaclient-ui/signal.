"use client";
import {AIReportText} from '../components/AIReportText';
import {useEffect,useRef,useState} from 'react';
import type {State} from '../lib/model';
import type {CombinedMessage} from '../lib/combined-review';
import {combinedReport,combinedPostTotals} from '../lib/combined-report';
import {platformNames} from '../lib/accounts';
import {AIRobotIcon} from '../components/AIRobotIcon';
import {SignalLoader} from '../components/SignalLoader';
import styles from './insight-report.module.css';
type Config={ready:boolean;usage:{remainingRequests?:number}};
export default function CombinedReflectionChat({state,month,canEdit}:{state:State;month:string;canEdit:boolean}){
 const [config,setConfig]=useState<Config|null>(null),[messages,setMessages]=useState<CombinedMessage[]>([]),[input,setInput]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const end=useRef<HTMLDivElement>(null);
 useEffect(()=>{const controller=new AbortController();fetch('/api/ai/combined-review-config',{cache:'no-store',signal:controller.signal}).then(async r=>{if(r.ok)setConfig(await r.json())}).catch(()=>{});return()=>controller.abort()},[]);
 useEffect(()=>{if(messages.length||busy)end.current?.scrollIntoView({block:'nearest',behavior:'smooth'})},[messages,busy]);
 const report=combinedReport(state,month),totals=combinedPostTotals(report),disabled=busy||!canEdit||!config?.ready;
 async function send(question=input){const q=question.trim();if(!q||disabled)return;setInput('');setError('');setBusy(true);const history=messages.slice(-6).map(m=>({...m,text:m.text.slice(0,1000)}));setMessages(old=>[...old,{role:'user',text:q}]);try{const r=await fetch('/api/ai/combined-review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({month,question:q,history})});const result=await r.json();if(!r.ok)throw Error(result.error||'総合分析を完了できませんでした');if(typeof result.text!=='string'||!result.text.trim())throw Error('AIの回答を取得できませんでした');setMessages(old=>[...old,{role:'assistant',text:result.text}]);setConfig(c=>c?{...c,usage:result.usage}:c)}catch(e){setError((e as Error).message);setInput(q);setMessages(old=>old.slice(0,-1))}finally{setBusy(false)}}
 return <aside className={styles.chat} aria-label="AIと振り返る・総合レポート"><header><span className={styles.spark}><AIRobotIcon/></span><h2>AIと振り返る</h2><small>{config?.usage.remainingRequests!==undefined?`今月あと${config.usage.remainingRequests}回`:''}</small></header><div className={styles.messages} aria-live="polite"><div className={styles.chatDate}>{month.replace('-','/')}の総合分析</div><div className={styles.assistant}><span className={styles.avatar}><AIRobotIcon/></span><div><small>{report.platforms.map(p=>platformNames[p]).join('・')}</small><p>全SNSで{report.published}本公開。{totals.views===null?'閲覧・再生数は未取得です。':`取得済みの閲覧・再生は${totals.views.toLocaleString('ja-JP')}回です。`}両方の投稿・反応・方針をもとに、役割の分担や次に試すことを一緒に考えましょう</p></div></div>{messages.map((m,i)=>m.role==='user'?<div className={styles.user} key={i}>{m.text}</div>:<div className={styles.assistant} key={i}><span className={styles.avatar}><AIRobotIcon/></span><div><AIReportText text={m.text}/></div></div>)}{busy&&<div className={styles.assistant}><span className={styles.avatar}><AIRobotIcon/></span><div><SignalLoader size="inline"/> 各SNSの数字と方針を照らし合わせています</div></div>}{error&&<p role="alert" className={styles.chatError}>{error}</p>}<div ref={end}/></div><footer>{config&&!config.ready&&<p className={styles.note}>OpenAIの接続設定を確認してください</p>}<div className={styles.prompts}>{['来月はどう組み合わせる？','同じ企画をどう出し分ける？'].map(q=><button type="button" key={q} disabled={disabled} onClick={()=>void send(q)}>{q}</button>)}</div><form onSubmit={e=>{e.preventDefault();void send()}}><textarea aria-label="全SNSについてAIに質問する" placeholder="両方のSNSについて聞く…" value={input} maxLength={500} rows={1} disabled={disabled} onChange={e=>setInput(e.target.value)}/><button type="submit" aria-label="総合分析の質問を送信" disabled={disabled||!input.trim()}>→</button></form></footer></aside>;
}
