"use client";
import {useEffect,useState} from 'react';
import type {State} from '../lib/model';
import {jstDay} from '../lib/model';
import {combinedReport,combinedPostTotals,combinedActivityTotals,combinedDetail,combinedMonthComparison,type CombinedActivityEntry} from '../lib/combined-report';
import {platformNames,accountPlatform} from '../lib/accounts';
import type {AccountInsights} from '../lib/instagram-account-insights';
import PostThumbnail from './post-thumbnail';
import {SignalLoader} from '../components/SignalLoader';
import styles from './insight-report.module.css';
const num=(n:number|null)=>n===null?'—':n.toLocaleString('ja-JP',{maximumFractionDigits:1});
export default function CombinedReport({state,month,now}:{state:State;month:string;now:number}){
 const data=combinedReport(state,month,now),totals=combinedPostTotals(data),detail=combinedDetail(data),comparison=combinedMonthComparison(state,month,now),current=jstDay(new Date(now)).slice(0,7);
 const key=JSON.stringify([state.workspace.id,month,current,data.accounts.map(a=>a.account.id)]);
 const [activity,setActivity]=useState<{key:string;entries:CombinedActivityEntry[]}|null>(null);
 useEffect(()=>{
  const controller=new AbortController(),allowed=combinedReport(state,month).accounts;
  const read=async(platform:string,accountId:string,targetMonth:string)=>{const r=await fetch(`/api/${platform}/account-insights?${new URLSearchParams({accountId,month:targetMonth})}`,{cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('unavailable');return r.json() as Promise<AccountInsights>};
  void Promise.all(allowed.map(async({account})=>{
   const platform=accountPlatform(account);if(!account.zernio||!['instagram','tiktok'].includes(platform))return {profile:null,followers:null,failed:true};
   try{
    const result=await read(platform,account.id,month);
    let snapshot=result;
    let failed=false;
    if(platform==='instagram'&&month!==current){try{snapshot=await read(platform,account.id,current)}catch{failed=true;snapshot={...result,followers:{value:null,asOf:null}}}}
    const follower=platform==='instagram'?snapshot.followers?.value:result.metrics.find(m=>m.key==='follower_count')?.value;
    return {profile:result.metrics.find(m=>m.key==='profile_views')?.value??null,followers:follower??null,failed};
   }catch{return {profile:null,followers:null,failed:true}}
  })).then(entries=>{if(!controller.signal.aborted)setActivity({key,entries})});
  return()=>controller.abort();
 },[state,month,current,key]);
 const ready=activity?.key===key,extra=combinedActivityTotals(ready?activity.entries:[],data.accounts.length);
 const indicators=[{label:'公開数',value:data.published,unit:'本'},{label:'閲覧・再生数',value:totals.views,unit:'回'},{label:'プロフィール閲覧',value:extra.profile.value,unit:'回',loading:!ready,known:extra.profile.known},{label:'フォロワー数',value:extra.followers.value,unit:'人',loading:!ready,known:extra.followers.known}];
 return <section aria-label="総合レポート"><section className={`panel ${styles.summary}`}>{indicators.map(m=><div key={m.label}><span>{m.label}</span><strong>{m.loading?<SignalLoader size="inline"/>:<>{num(m.value)}<small>{m.value===null?'':m.unit}</small></>}</strong>{ready&&m.known!==undefined&&m.known<data.accounts.length&&<em>取得済み{m.known}/{data.accounts.length}接続</em>}</div>)}</section>
 <section className="panel combined-overview"><header><div><span className="combined-eyebrow">ALL SOCIAL</span><h2>発信と反応のまとめ</h2></div><span>{month.replace('-','/')}</span></header><p>今月は全SNSで<strong>{data.published}本</strong>公開。取得できた閲覧・再生は<strong>{num(totals.views)}回</strong>、いいね・コメント・シェアは<strong>{num(totals.reactions)}件</strong>でした</p><div className="combined-reactions">{[{label:'いいね',value:data.likes},{label:'コメント',value:data.comments},{label:'シェア',value:data.shares},{label:'保存',value:totals.saved}].map(m=><div key={m.label}><span>{m.label}</span><strong>{num(m.value)}<small>件</small></strong></div>)}</div></section>
 <div className={styles.cards}><section className={`panel ${styles.card}`}><h2>閲覧・再生からの反応率</h2><div className="combined-rate-grid">{[{label:'いいね・コメント・シェア',rate:detail.reactionRate},{label:'保存率',rate:detail.saveRate},{label:'シェア率',rate:detail.shareRate}].map(m=><div key={m.label} title={`閲覧・再生と反応の両方を取得できた${m.rate.known}本から算出`}><span>{m.label}</span><strong>{m.rate.value===null?'—':m.rate.value.toLocaleString('ja-JP',{maximumFractionDigits:2})}<small>{m.rate.value===null?'':'%'}</small></strong></div>)}</div></section>
 <section className={`panel ${styles.card}`}><h2>閲覧・再生のSNS別割合</h2><div className="combined-share" role="img" aria-label={totals.byPlatform.map(p=>`${platformNames[p.platform]} ${num(p.views)}回`).join('、')}>{totals.byPlatform.map((p,i)=><i key={p.platform} style={{width:`${(p.views||0)/Math.max(1,totals.views||0)*100}%`,background:i===0?'var(--orange)':'#777'}}/>)}</div><div className="combined-platform-legend">{totals.byPlatform.map((p,i)=><div key={p.platform}><i style={{background:i===0?'var(--orange)':'#777'}}/><span>{platformNames[p.platform]}</span><small>{p.published}本公開</small><strong>{num(p.views)}<small>回</small></strong></div>)}</div></section>
 <section className={`panel ${styles.card}`}><h2>よく見られた投稿</h2>{detail.topPosts.map((r,i)=><article className="combined-top-post" key={r.post.id}><b>{i+1}</b><PostThumbnail src={r.post.media.find(m=>!m.removedAt&&m.mime.startsWith('image/'))?.url} label={r.post.format==='video'?'動画':'画像なし'}/><div><small>{platformNames[r.platform]} · {jstDay(new Date(r.post.publishedAt!)).slice(5).replace('-','/')}</small><p>{r.post.title}</p></div><strong>{num(r.views)}<small>回</small></strong></article>)}{!detail.topPosts.length&&<p className={styles.empty}>この月の投稿データはまだありません</p>}</section>
 <section className={`panel ${styles.card}`}><h2>前月との比較</h2><p className={styles.note}>{comparison.previousMonth.replace('-','/')}との比較{comparison.sameDay?' · 同じ日までの公開投稿':''}</p><div className="combined-month-comparison">{comparison.rows.map(r=><div key={r.label} title="各期間に公開した投稿の最新取得値を比較しています"><span>{r.label}</span><small>{num(r.previous)}{r.previous===null?'':r.unit} →</small><strong>{num(r.current)}<small>{r.current===null?'':r.unit}</small></strong></div>)}</div></section>
 <section className={`panel ${styles.card}`}><h2>1投稿あたりの成果</h2><div className="combined-rate-grid">{[{label:'平均閲覧・再生数',value:detail.averages.averageViews,unit:'回'},{label:'平均いいね・コメント・シェア',value:detail.averages.averageReactions,unit:'件'}].map(m=><div key={m.label}><span>{m.label}</span><strong>{num(m.value)}<small>{m.value===null?'':m.unit}</small></strong></div>)}</div><p className={styles.note}>閲覧・再生数を取得できた{detail.averages.viewed}本を集計</p></section>
 <section className={`panel ${styles.card}`}><h2>反応につながった投稿</h2>{detail.topReactions.map((r,i)=><article className="combined-top-post" key={r.post.id}><b>{i+1}</b><PostThumbnail src={r.post.media.find(m=>!m.removedAt&&m.mime.startsWith('image/'))?.url} label={r.post.format==='video'?'動画':'画像なし'}/><div><small>{platformNames[r.platform]} · {jstDay(new Date(r.post.publishedAt!)).slice(5).replace('-','/')}</small><p>{r.post.title}</p><small>いいね{r.likes} · コメント{r.comments} · シェア{r.shares}</small></div><strong>{num(r.reactions)}<small>件</small></strong></article>)}{!detail.topReactions.length&&<p className={styles.empty}>反応のデータはまだありません</p>}</section>
 <section className={`panel ${styles.card}`}><h2>SNSごとの投稿効率</h2><div className="combined-efficiency">{detail.platformPerformance.map(p=><article key={p.platform}><h3>{platformNames[p.platform]}<small>{p.count}本</small></h3><dl><div><dt>1投稿の平均閲覧・再生</dt><dd>{num(p.averageViews)}<small>{p.averageViews===null?'':'回'}</small></dd></div><div><dt>反応率</dt><dd>{num(p.reactionRate)}<small>{p.reactionRate===null?'':'%'}</small></dd></div></dl></article>)}</div></section>
 <section className={`panel ${styles.card}`}><h2>形式ごとの成果</h2><div className="combined-efficiency">{detail.formats.filter(f=>f.count>0).map(f=><article key={f.label}><h3>{f.label}<small>{f.count}本</small></h3><dl><div><dt>平均閲覧・再生</dt><dd>{num(f.averageViews)}<small>{f.averageViews===null?'':'回'}</small></dd></div><div><dt>反応率</dt><dd>{num(f.reactionRate)}<small>{f.reactionRate===null?'':'%'}</small></dd></div></dl></article>)}</div></section>
 <section className={`panel ${styles.card}`}><h2>投稿内容と形式</h2><div className="combined-format-list">{detail.formats.map(f=><div key={f.label}><span>{f.label}</span><i><b style={{width:`${f.count/Math.max(1,data.published)*100}%`}}/></i><strong>{f.count}本</strong></div>)}</div><div className="combined-theme-list">{detail.themes.map(t=><div key={t.name}><span>{t.name}</span><small>{t.posts}本</small><strong>{num(t.views)}{t.views===null?'':'回'}<small>反応率 {num(t.reactionRate)}{t.reactionRate===null?'':'%'}</small></strong></div>)}</div></section></div>
 {ready&&extra.partial&&<p className={styles.note}>一部のアカウント指標を取得できませんでした。取得できた値だけを表示しています</p>}</section>;
}
