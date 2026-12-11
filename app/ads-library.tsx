"use client";
import Image from "next/image";

import {useState} from 'react';
import type {AdsPlan} from '../lib/ads-plan';
import {adBudget} from '../lib/ad-budget';
import {adGoalMetrics,adPurpose} from '../lib/ad-goals';
import styles from './ads-planner.module.css';
const yen=(n:number|null)=>n===null?'未設定':new Intl.NumberFormat('ja-JP',{style:'currency',currency:'JPY',maximumFractionDigits:0}).format(n);
export default function AdsLibrary({plans,onOpen,onNew,canEdit}:{plans:AdsPlan[];onOpen:(plan:AdsPlan)=>void;onNew:()=>void;canEdit:boolean}){
 const [month,setMonth]=useState(''),[search,setSearch]=useState('');
 const rows=plans.filter(p=>(!month||(p.from<=month+'-31'&&p.to>=month+'-01'))&&(!search||p.title.includes(search)||p.creative?.headline.includes(search))).sort((a,b)=>b.from.localeCompare(a.from)||b.updatedAt.localeCompare(a.updatedAt));
 return <section className="panel"><div className="section-title"><h2>広告一覧</h2></div><div className={styles.libraryFilters}><label>配信時期<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label><label>広告を検索<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="計画名・見出し"/></label>{month&&<button className="text-link" type="button" onClick={()=>setMonth('')}>すべての時期</button>}</div>
 {rows.length?<div className={styles.libraryGrid}>{rows.map(plan=>{const budget=adBudget(plan);return <article className={styles.libraryCard} key={plan.id}><button className={styles.libraryImage} type="button" onClick={()=>onOpen(plan)} aria-label={plan.title+'を開く'}>{plan.cover?.url?<Image src={plan.cover.url} alt={plan.title} loading="lazy" width={480} height={360} sizes="(max-width: 600px) 100vw, 400px" unoptimized/>:<span>画像未設定</span>}</button><div><small>{plan.from.replaceAll('-','/')} — {plan.to.replaceAll('-','/')}</small><h3>{plan.title}</h3><p>{adGoalMetrics[adPurpose(plan)]}</p><dl><div><dt>{plan.budgetType==='daily'?'日予算':'通算予算'}</dt><dd>{yen(plan.budget>0?plan.budget:null)}</dd></div><div><dt>期間の予算合計</dt><dd>{yen(budget.total)}</dd></div>{plan.goal?.actual!==null&&plan.goal?.actual!==undefined&&<div><dt>{adGoalMetrics[plan.goal.metric]}</dt><dd>{plan.goal.actual.toLocaleString()}</dd></div>}{plan.goal?.actualSpend!==null&&plan.goal?.actualSpend!==undefined&&<div><dt>消化金額</dt><dd>{yen(plan.goal.actualSpend)}</dd></div>}</dl><button className="button" type="button" onClick={()=>onOpen(plan)}>詳細・振り返り</button></div></article>})}</div>:<div className={styles.libraryEmpty}><h3>{plans.length?'条件に合う広告はありません':'保存した広告がここに並びます'}</h3><p>時期・画像・予算・原稿をまとめて見返せます</p>{canEdit&&!plans.length&&<button className="button" type="button" onClick={onNew}>広告を計画する</button>}</div>}
 </section>;
}
