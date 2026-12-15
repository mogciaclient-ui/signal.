"use client";
import Image from 'next/image';
import {useEffect,useState} from 'react';
import type {AdsPlan} from '../lib/ads-plan';
import type {AdDelivery,AdGeo} from '../lib/ads-delivery';
import {adBudget} from '../lib/ad-budget';
import {SignalLoader} from '../components/SignalLoader';
import {notify} from './toast';
import styles from './ads-delivery.module.css';
type Context={connected:boolean;canLaunch:boolean;local:boolean;accounts:{id:string;name:string;currency:string;timezoneName?:string}[]};
async function request(path:string,body:unknown){const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await r.json();if(!r.ok)throw Error(data.error||'広告を確認できませんでした');return data;}
const yen=(n:number)=>'¥'+n.toLocaleString('ja-JP');
const schedule=(value:unknown)=>String(value).includes('T')?new Date(String(value)).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):String(value).replaceAll('-','/');
const labels:Record<AdDelivery['status'],string>={prepared:'内容確認済み',creating:'広告を作成中',paused:'停止中',activating:'配信を開始中',active:'配信を有効にしました',pausing:'停止を反映中',unknown:'操作結果の確認が必要'};
export default function AdsDelivery({accountId,accountName,plans,canEdit,onSaved,onEdit,onReport}:{accountId:string;accountName:string;plans:AdsPlan[];canEdit:boolean;onSaved:(p:AdsPlan)=>void;onEdit:(p?:AdsPlan)=>void;onReport:()=>void}){
 const [selected,setSelected]=useState(''),[context,setContext]=useState<Context>(),[adAccount,setAdAccount]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [query,setQuery]=useState(''),[results,setResults]=useState<AdGeo[]>([]),[geo,setGeo]=useState<AdGeo|null>(null),[min,setMin]=useState(18),[max,setMax]=useState(65),[category,setCategory]=useState(''),[consent,setConsent]=useState(false);
 const plan=plans.find(p=>p.id===selected),delivery=plan?.delivery,budget=plan?adBudget(plan):null;
 useEffect(()=>{let live=true;request('ads/delivery',{accountId,action:'context'}).then((c:Context)=>{if(live){setContext(c);setAdAccount(c.accounts[0]?.id||'')}}).catch(e=>{if(live)setError(e.message)}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[accountId]);
 async function connect(){setBusy(true);setError('');try{const r=await request('ads/connect-manage',{accountId});window.location.assign(r.authUrl)}catch(e){setError((e as Error).message);setBusy(false)}}
 async function search(){setBusy(true);setError('');try{const r=await request('ads/delivery',{accountId,action:'search',query});setResults(r.results);if(!r.results.length)notify('地域が見つかりませんでした。市区町村名・都道府県名で検索してください')}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 async function action(kind:'prepare'|'create'|'activate'|'pause'|'refresh'){
  if(!plan)return;setBusy(true);setError('');
  try{const r=await request('ads/delivery',{accountId,planId:plan.id,action:kind,revision:plan.revision,adAccountId:adAccount,geo,ageMin:min,ageMax:max,category,deliveryId:delivery?.id,version:delivery?.version,confirm:consent,confirmBudget:delivery?.payload.budgetAmount,confirmTotal:delivery?.budgetTotal});onSaved({...plan,delivery:r.delivery});setConsent(false);notify(kind==='prepare'?'配信内容を確認しました':kind==='create'?'広告を停止状態で作成しました':kind==='activate'?'配信開始を反映しました':kind==='pause'?'広告を停止しました':'広告の状態を更新しました')}
  catch(e){setError((e as Error).message);try{const latest=await request('ads/delivery',{accountId,planId:plan.id,action:'inspect'});onSaved({...plan,delivery:latest.delivery||undefined})}catch{/* Keep the error visible if the connection is unavailable. */}}finally{setBusy(false)}
 }
 const locked=!!delivery&&['creating','activating','pausing'].includes(delivery.status);
 return <section className={`panel ${styles.root}`}>
  <div className="section-title"><h2>広告を配信する</h2>{delivery&&<span className={styles.status}>{delivery.remoteStatus==='pending_review'?'Metaの審査中':labels[delivery.status]}</span>}</div>
  <ol className="delivery-progress" aria-label="配信までの手順">{["広告を選ぶ","相手と予算","内容確認","配信開始"].map((label,index)=>{const current=!plan?0:!delivery?1:delivery.status==="prepared"?2:3;return <li key={label} data-state={index<current?"done":index===current?"current":"pending"} aria-current={index===current?"step":undefined}><span>{index+1}</span>{label}</li>})}</ol>
  <p className={styles.intro}>画像と原稿を選んで、届ける相手・予算を確認して配信</p>
  {loading?<SignalLoader size="section"/>:<>
   <section className={styles.step}><h3><span>1</span>配信する広告</h3><div className={styles.row}><label>保存した広告<select aria-label="配信する広告" value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);setConsent(false);setError('')}}><option value="">選択してください</option>{plans.map(p=><option key={p.id} value={p.id}>{p.title}{p.delivery?' · '+labels[p.delivery.status]:''}</option>)}</select></label>{canEdit&&<button className="button primary" type="button" onClick={()=>onEdit()}>画像・原稿を作る</button>}</div>
   {plan&&<div className={styles.preview}>{plan.cover?.url?<Image src={plan.cover.url} alt={plan.title} width={360} height={450} sizes="180px" unoptimized/>:<div className={styles.noImage}>画像未設定</div>}<div><small>{accountName}</small><h4>{plan.creative?.headline||plan.title}</h4><p>{plan.creative?.primaryText||'メインテキストを入力してください'}</p><a href={plan.destination.startsWith('https://')?plan.destination:undefined} target="_blank" rel="noreferrer">{plan.destination}</a>{canEdit&&(!delivery||delivery.status==='prepared')&&<button className="button primary small" onClick={()=>onEdit(plan)}>内容を編集</button>}</div></div>}
   </section>
   {plan&&<>
    {!delivery&&<section className={styles.step}><h3><span>2</span>広告アカウントと届ける相手</h3>
     <div className={styles.row}><label>広告アカウント<select value={adAccount} onChange={e=>setAdAccount(e.target.value)} disabled={busy||!canEdit}><option value="">選択してください</option>{context?.accounts.map(a=><option value={a.id} key={a.id}>{a.name} · {a.currency}</option>)}</select></label>{canEdit&&<button type="button" className="button primary" disabled={busy||context?.local} onClick={()=>void connect()}>{context?.connected?'配信権限で再接続':'広告アカウントを接続'}</button>}</div>
     <label>広告の内容<select value={category} disabled={busy||!canEdit} onChange={e=>{setCategory(e.target.value);setMin(18);setMax(65)}}><option value="">選択してください</option><option value="NONE">一般の商品・サービスの紹介</option><option value="EMPLOYMENT">採用・雇用の案内</option><option value="HOUSING">住宅の案内</option><option value="CREDIT">金融商品・サービスの案内</option></select></label>
     <div className={styles.row}><label>届けたい地域<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="例：福岡市" maxLength={80} disabled={busy||!canEdit}/></label><button className="button primary" type="button" disabled={busy||!query.trim()||!canEdit} onClick={()=>void search()}>地域を検索</button></div>
     {!!results.length&&<label>検索結果<select value="" onChange={e=>{setGeo(results.find(g=>g.id===e.target.value)||null);setResults([])}}><option value="">地域を選択してください</option>{results.map(g=><option key={g.id} value={g.id}>{g.name} · {g.type==='city'?'市区町村':'都道府県'}</option>)}</select></label>}
     <p className={styles.note}>対象：{geo?.name||'日本全国'}{geo&&<button type="button" className="text-button" disabled={busy} onClick={()=>setGeo(null)}>全国に戻す</button>}</p>
     {category==='NONE'?<div className={styles.row}><label>年代（下限）<select value={min} disabled={busy||!canEdit} onChange={e=>setMin(Number(e.target.value))}>{[18,20,25,30,35,40,45,50,55,60,65].map(n=><option key={n} value={n}>{n}歳</option>)}</select></label><label>年代（上限）<select value={max} disabled={busy||!canEdit} onChange={e=>setMax(Number(e.target.value))}>{[20,25,30,35,40,45,50,55,60,65].map(n=><option key={n} value={n}>{n}歳{n===65?'以上':''}</option>)}</select></label></div>:category&&<p className={styles.note}>この広告は年齢を限定せずに配信します</p>}
    </section>}
    <section className={styles.step}><h3><span>3</span>期間・予算を確認</h3><dl className={styles.summary}><div><dt>配信先</dt><dd>{delivery?.platform==='facebook'?'Facebook':delivery?.platform==='instagram'?'Instagram':accountName}</dd></div><div><dt>目的</dt><dd>ウェブサイトへのアクセス</dd></div><div><dt>期間</dt><dd>{schedule(delivery?.payload.startDate||plan.from)} 〜 {schedule(delivery?.payload.endDate||plan.to)}</dd></div><div><dt>{(delivery?.payload.budgetType||plan.budgetType)==='daily'?'日予算':'通算予算'}</dt><dd>{yen(Number(delivery?.payload.budgetAmount??plan.budget))}</dd></div><div><dt>期間の{plan.budgetType==='daily'?'予算目安':'予算'}</dt><dd>{yen(delivery?.budgetTotal||budget?.total||0)}</dd></div><div><dt>地域・年代</dt><dd>{delivery?.geo?.name||geo?.name||'日本全国'} · {delivery?.ageMin||min}〜{delivery?.ageMax||max}歳{(delivery?.ageMax||max)===65?'以上を含む':''}</dd></div></dl>
    {plan.budgetType==='daily'&&<p className={styles.note}>日予算はMetaが日ごとに調整します。期間合計は目安です</p>}
    {error&&<p role="alert" className="invalid">{error}</p>}
    {context?.local&&<p className={styles.local}>ローカルでの確認中です。Metaへの作成・配信は行いません</p>}
    {!canEdit&&<p className={styles.note}>閲覧権限のため、配信の変更は担当者に依頼してください</p>}{!delivery&&(!adAccount||!category)&&<p className={styles.note}>広告アカウントと広告の内容を選択すると、配信内容を確認できます</p>}<div className={styles.actions}>
     {!delivery&&<button type="button" className="button primary" disabled={busy||!canEdit||!adAccount||!category} onClick={()=>void action('prepare')}>配信内容を確認</button>}
     {delivery?.status==='prepared'&&<button className="button primary" type="button" disabled={busy||!canEdit||context?.local} onClick={()=>void action('create')}>停止状態で広告を作成</button>}
     {delivery&&['paused','active','unknown','creating','activating','pausing'].includes(delivery.status)&&<button type="button" className="button primary" disabled={busy} onClick={()=>void action('refresh')}>状態・成果を更新</button>}
     {delivery?.status==='active'&&context?.canLaunch&&<button type="button" className="button primary" disabled={busy||context.local} onClick={()=>void action('pause')}>配信を停止する</button>}
     <button type="button" className="button primary" onClick={onReport}>成果レポート</button>
     {(busy||locked)&&<SignalLoader size="inline"/>}
    </div>
    {delivery?.status==='paused'&&context?.canLaunch&&<div className={styles.launch}><label><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/>この画像・原稿・案内先・期間・予算で配信することを確認しました</label><button type="button" className="button primary" disabled={busy||!consent||context.local} onClick={()=>void action('activate')}>この内容で配信を開始</button>{!consent&&<p className={styles.note}>内容の確認にチェックすると、配信を開始できます</p>}</div>}
    {delivery?.lastError&&<p role="status" className={styles.note}>{delivery.lastError}</p>}
    {!!delivery?.metrics&&<dl className={styles.summary}>{Object.entries({spend:'消化金額',impressions:'表示回数',reach:'リーチ',clicks:'クリック',ctr:'CTR',cpc:'CPC'}).map(([key,label])=>delivery.metrics?.[key]!==undefined&&<div key={key}><dt>{label}</dt><dd>{key==='spend'||key==='cpc'?yen(delivery.metrics![key]):delivery.metrics![key].toLocaleString('ja-JP')}{key==='ctr'?'%':''}</dd></div>)}</dl>}
    </section>
   </>}
   {!plan&&error&&<p role="alert" className="invalid">{error}</p>}
  </>}
 </section>;
}
