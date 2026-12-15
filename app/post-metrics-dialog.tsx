"use client";
import Image from 'next/image';
import {useEffect,useRef} from 'react';
import type {Post,Metric} from '../lib/model';
import type {SocialPlatform} from '../lib/accounts';
import {latestPostMetric} from '../lib/analytics';
export default function PostMetricsDialog({post,metrics,platform,onClose}:{post:Post;metrics:Metric[];platform:SocialPlatform;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const node=dialog.current,previous=document.activeElement,overflow=document.body.style.overflow;node?.showModal();document.body.style.overflow='hidden';return()=>{node?.close();document.body.style.overflow=overflow;if(previous instanceof HTMLElement)previous.focus()}},[]);
 const keys=platform==='tiktok'?[['views','再生数'],['likes','いいね'],['comments','コメント'],['shares','シェア']]:[['reach','リーチ'],['views','閲覧数'],['likes','いいね'],['comments','コメント'],['saved','保存'],['shares','シェア']];
 const value=(key:string)=>latestPostMetric(metrics.filter(m=>m.accountId===post.accountId),post.id,key);
 const reach=value('reach'),saved=value('saved'),image=post.media.find(m=>m.mime.startsWith('image/')&&m.url);
 return <dialog className="post-metrics-dialog" ref={dialog} aria-labelledby="post-metrics-title" onCancel={e=>{e.preventDefault();onClose()}}>
  <header><div><small>投稿の分析</small><h2 id="post-metrics-title">{post.title||'タイトル未設定'}</h2></div><button type="button" className="icon-button" aria-label="閉じる" onClick={onClose}>×</button></header>
  {image?.url&&<Image className="post-metrics-image" src={image.url} width={image.width||600} height={image.height||600} alt="投稿画像" unoptimized sizes="240px"/>}
  <p className="note">{post.publishedAt?new Date(post.publishedAt).toLocaleString("ja-JP",{timeZone:"Asia/Tokyo"}):"公開日時未設定"} {post.permalink&&/^https:\/\//.test(post.permalink)&&<a href={post.permalink} target="_blank" rel="noreferrer">{platform==='instagram'?'Instagram':platform==='facebook'?'Facebook':'TikTok'}で見る ↗</a>}</p>
  <div className="post-metrics-grid">{keys.map(([key,label])=><div key={key}><span>{label}</span><strong>{value(key)?.toLocaleString('ja-JP')??'—'}</strong></div>)}{platform==='instagram'&&<div><span>保存率</span><strong>{reach!==null&&reach>0&&saved!==null?(saved/reach*100).toLocaleString('ja-JP',{maximumFractionDigits:2})+'%':'—'}</strong></div>}</div>
  <details><summary>キャプション</summary><p className="caption-text">{post.caption||'キャプションはありません'}</p></details>
 </dialog>;
}
