"use client";
import MediaUploadButton from "./media-upload-button";
import {AIRobotIcon} from "../components/AIRobotIcon";
import Image from "next/image";

import {useState} from 'react';
import {regions,ageBands,interests} from '../lib/audience-options';
import {adBudget} from '../lib/ad-budget';
import {adCtas,type AdCopy} from '../lib/ad-creative';
import {jstDay} from '../lib/model';
import type {Media} from '../lib/model';
import {prepareImage} from './image-upload';
import type {AdsPlan} from '../lib/ads-plan';
import {adGoalMetrics,adGoalProgress,adPurpose,type AdGoal} from '../lib/ad-goals';
import {notify} from './toast';
import {useAIConfig,AIStatus} from "./ai-client";
import AIRemaining from './ai-remaining';
import {SignalLoader} from '../components/SignalLoader';
import styles from './ads-planner.module.css';
const objectives=adGoalMetrics;
function TargetSelect({label,options,value,onChange,disabled}:{label:string;options:string[];value:string[];onChange:(v:string[])=>void;disabled:boolean}){return <div><label>{label}<select aria-label={label} disabled={disabled||value.length>=7} value="" onChange={e=>{if(e.target.value)onChange([...value,e.target.value])}}><option value="">選択してください</option>{options.filter(x=>!value.includes(x)).map(x=><option key={x}>{x}</option>)}</select></label><div className="ads-target-chips">{value.map(x=><button type="button" key={x} disabled={disabled} onClick={()=>onChange(value.filter(v=>v!==x))} aria-label={`${label}の${x}を外す`}>{x} ×</button>)}</div></div>}
type Draft=Omit<AdsPlan,'id'|'updatedAt'|'cover'> & {id?:string;cover?:Media|null};
const blankCopy=():AdCopy=>({primaryText:'',headline:'',description:'',cta:'詳しくはこちら',visualBrief:''});
const fresh=():Draft=>{return {targeting:{regions:[],ages:[],interests:[]},revision:0,title:'',objective:'link_clicks',budgetType:'daily',budget:0,from:jstDay(new Date(Date.now()+86400000)),to:jstDay(new Date(Date.now()+8*86400000)),cpcLow:100,cpcHigh:200,cvrLow:1,cvrHigh:3,audience:'',destination:'',notes:'',goal:{metric:'link_clicks',target:null,actual:null,actualSpend:null,checkedOn:''}}};
export function metaAgeBands(values:string[]){const ranges:Record<string,number[]>={'10代':[18,19],'20代':[20,29],'30代':[30,39],'40代':[40,49],'50代':[50,59],'60代':[60,69],'60代以上':[60,100],'70代以上':[70,100]};return values.includes('年代を限定しない')?['年代を限定しない']:ageBands.filter((_,i)=>i<6&&values.some(v=>{const r=ranges[v];if(!r)return false;const min=[18,25,35,45,55,65][i],max=[24,34,44,54,64,100][i];return r[0]<=max&&r[1]>=min}));}
const yen=(v:number)=>`¥${v.toLocaleString('ja-JP')}`;
export default function AdsPlanner({accountId,initial,canEdit,onSaved,accountName,strategy,platform='instagram'}:{accountId:string;platform?:'instagram'|'facebook';initial?:AdsPlan;strategy?:import("../lib/model").StrategyPlan;canEdit:boolean;onSaved:(plan:AdsPlan)=>void;accountName:string}){
 const {config}=useAIConfig();
 const [draft,setDraft]=useState<Draft>(()=>initial||{...fresh(),targeting:{regions:[strategy?.selections?.region||''].filter(v=>regions.includes(v)),ages:metaAgeBands(strategy?.selections?.ages||[]),interests:[]}}),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [aiBusy,setAiBusy]=useState(false),[uploading,setUploading]=useState(false);
 const budgetSummary=adBudget(draft),copy=draft.creative||blankCopy();
 const copyPatch=(change:Partial<AdCopy>)=>patch('creative',{...copy,...change});
 const goal:AdGoal=draft.goal||{metric:adPurpose(draft),target:null,actual:null,actualSpend:null,checkedOn:''};
 const goalPatch=(change:Partial<AdGoal>)=>patch('goal',{...goal,...change,...('actual' in change||'actualSpend' in change?{checkedOn:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo'}).format(new Date())}:{})});
 const progress=adGoalProgress(budgetSummary.total||0,goal);
 const metricLabel=adGoalMetrics[goal.metric];
 const optionalNumber=(value:string)=>value===''?null:Number(value);
 const patch=<K extends keyof Draft>(key:K,value:Draft[K])=>setDraft(d=>({...d,[key]:value}));
 const valid=(draft.budget===0||draft.budget>=100)&&draft.budget<=10000000&&draft.from<=draft.to&&[goal.target,goal.actual,goal.actualSpend].every(v=>v===null||Number.isFinite(v)&&v>=0)&&(goal.target===null||goal.target>0);
 async function save(){setBusy(true);setError('');try{const r=await fetch('/api/instagram/ads-plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...draft,accountId})});const data=await r.json();if(!r.ok)throw Error(data.error||'保存できませんでした');setDraft(data.plan);onSaved(data.plan);notify('広告計画を保存しました');return data.plan as AdsPlan;}catch(e){setError((e as Error).message)}finally{setBusy(false)}}

 async function createAd(){
  const plan=await save();if(!plan)return;
  setAiBusy(true);setError('');
  try{const r=await fetch('/api/instagram/ads-ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({accountId,planId:plan.id})});const data=await r.json();if(!r.ok)throw Error(data.error);setDraft(data.plan);onSaved(data.plan);window.dispatchEvent(new Event('signal:ai-used'));notify('広告案を作成しました')}
  catch(e){setError((e as Error).message)}finally{setAiBusy(false)}
 }
 async function upload(file:File|undefined){
  if(!file)return;setUploading(true);setError('');
  try{const form=new FormData();form.set('file',await prepareImage(file));form.set('accountId',accountId);const r=await fetch('/api/ads/upload',{method:'POST',body:form});const media=await r.json();if(!r.ok)throw Error(media.error);patch('cover',media)}
  catch(e){setError((e as Error).message)}finally{setUploading(false)}
 }
 return <section className="panel">

  <div className="section-title"><h2>{draft.id?'広告を編集':'広告を計画する'}</h2></div>
  <form onSubmit={e=>{e.preventDefault();void save()}}>
   <fieldset disabled={!canEdit||busy||aiBusy||uploading} className={styles.coreFields}>
    <label>計画名<input required maxLength={100} value={draft.title} onChange={e=>patch('title',e.target.value)} placeholder="例：春の採用広告"/></label>
    <div className={styles.budgetField}><span className={styles.fieldTitle}>予算</span><div><select aria-label="予算の種類" value={draft.budgetType||'lifetime'} onChange={e=>patch('budgetType',e.target.value as 'daily'|'lifetime')}><option value="daily">1日あたり</option><option value="lifetime">通算</option></select><input aria-label="予算（円）" type="text" inputMode="numeric" value={draft.budget?draft.budget.toLocaleString('ja-JP'):''} placeholder="未定でも作成できます" onChange={e=>patch('budget',Number(e.target.value.replace(/[^0-9]/g,'')))}/><span>円</span></div></div>
    <div className={styles.pair}><label>目的<select value={adPurpose(draft)} onChange={e=>{const metric=e.target.value as AdGoal['metric'];setDraft(d=>({...d,objective:metric,goal:{...goal,metric,target:null,actual:metric===goal.metric?goal.actual:null}}))}}>{Object.entries(objectives).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>案内先URL<input type="url" maxLength={1000} value={draft.destination} onChange={e=>patch('destination',e.target.value)} placeholder="https://"/></label></div>
    <div className={styles.pair}><label>開始日<input type="date" required min={draft.id?undefined:jstDay()} value={draft.from} onChange={e=>patch('from',e.target.value)}/></label><label>終了日<input type="date" required min={draft.from} value={draft.to} onChange={e=>patch('to',e.target.value)}/></label></div>
   </fieldset>
   <div className={styles.budgetSummary}><span>{budgetSummary.days?budgetSummary.days+'日間の予算合計':'期間の予算合計'}</span><strong className={budgetSummary.total===null?styles.unset:undefined}>{budgetSummary.total===null?'未設定':yen(budgetSummary.total)}</strong>{draft.budgetType!=='daily'&&budgetSummary.daily!==null&&<small>1日平均 {yen(Math.round(budgetSummary.daily))}</small>}</div>
   <details className={styles.optional}><summary>届けたい相手<span>地域・年代・興味</span></summary><div className={styles.optionalContent}>

   <h3>届けたい相手</h3><fieldset className={styles.targets} disabled={!canEdit||busy||aiBusy}>{[['地域',regions,'regions'],['年代',ageBands,'ages'],['興味・関心',interests,'interests']].map(([label,options,key])=><TargetSelect key={key as string} label={label as string} options={options as string[]} value={draft.targeting?.[key as 'regions'|'ages'|'interests']||[]} disabled={!canEdit||busy||aiBusy} onChange={value=>{const targeting={regions:[],ages:[],interests:[],...draft.targeting,[key as string]:value};setDraft(d=>({...d,targeting,audience:[...targeting.regions,...targeting.ages,...targeting.interests].join('・')}))}}/>)}</fieldset>
   </div></details>
   {draft.id&&<details className={styles.optional}><summary>実績を記録する<span>配信後に入力</span></summary><div className={styles.optionalContent}>
    <section><h3>実績</h3><p className={styles.note}>同じ配信・期間の数値をMetaで確認して入力</p><fieldset disabled={!canEdit||busy||aiBusy} className={styles.fields}>
      <label>{metricLabel}の実績<input type="number" min={0} max={1000000000} step="any" value={goal.actual??''} placeholder="未入力" onChange={e=>goalPatch({actual:optionalNumber(e.target.value)})}/></label>
      <label>消化金額（円）<input type="number" min={0} max={1000000000} step="any" value={goal.actualSpend??''} placeholder="未入力" onChange={e=>goalPatch({actualSpend:optionalNumber(e.target.value)})}/></label>
      {goal.checkedOn&&<p className={styles.note}>確認日 {goal.checkedOn.replaceAll('-','/')}</p>}
    </fieldset></section>
   </div></details>}
   {(goal.actual!==null||goal.actualSpend!==null)&&<div className={styles.goalProgress} aria-label="目標と実績の比較">
    <article><span>{metricLabel}</span><strong>{goal.actual===null?'—':goal.actual.toLocaleString()}</strong><p>Metaで確認した実績</p></article>
    <article><span>予算の消化</span><strong>{goal.actualSpend===null?'—':yen(goal.actualSpend)}<small> / {budgetSummary.total!==null?yen(budgetSummary.total):'未設定'}</small></strong><div className={styles.bar}><i style={{width:progress.budgetUsage===null?'0':Math.min(100,progress.budgetUsage)+'%'}}/></div><p>{progress.budgetUsage===null?'消化金額を入力すると表示':`消化率 ${progress.budgetUsage.toFixed(1)}%`}</p></article>
    <article><span>1成果あたりの費用</span><strong>{progress.costPerResult===null?'—':yen(Math.round(progress.costPerResult))}</strong><p>{metricLabel}の実績と消化金額から算出</p></article>
   </div>}

   <section className={styles.creativeSection}><div className="section-title"><h3 className={styles.creativeHeading}>広告の画像・原稿</h3><button type="button" className="button primary" disabled={!canEdit||busy||aiBusy||uploading||!valid||!draft.title.trim()||!config?.ready||config.readOnly} onClick={()=>void createAd()}><AIRobotIcon/>{aiBusy?<><SignalLoader size="inline"/>広告案を作成中</>:'AIで広告案を作る'}</button><AIRemaining/></div>{!config&&<p className="note">AIの利用状況を確認中です</p>}{config&&(!config.ready||config.readOnly)&&<AIStatus/>}{(!valid||!draft.title.trim())&&<p className="note">計画名と有効な期間を入力してください。予算は未定（0円）、または100〜10,000,000円で指定できます</p>}<div className={styles.creativeEditor}>
    <MediaUploadButton label="画像・サムネイルを追加" accept="image/jpeg,image/png" disabled={!canEdit||busy||aiBusy} busy={uploading} onFiles={files=>void upload(files[0])}/>
    {uploading&&<SignalLoader size="inline"/>}
    {draft.cover&&<button type="button" className="text-link" disabled={busy||aiBusy||uploading||!canEdit} onClick={()=>patch('cover',null)}>画像を外す</button>}
    <div className={styles.copyEditor}><fieldset className={styles.copyFields} disabled={!canEdit||busy||aiBusy}>
     <label>見出し<input maxLength={150} value={copy.headline} onChange={e=>copyPatch({headline:e.target.value})}/></label>
     <label>メインテキスト<textarea rows={4} maxLength={3000} value={copy.primaryText} onChange={e=>copyPatch({primaryText:e.target.value})}/></label>
     <label>CTA<select value={copy.cta} onChange={e=>copyPatch({cta:e.target.value as AdCopy['cta']})}>{adCtas.map(c=><option key={c}>{c}</option>)}</select></label>
    </fieldset></div>
   </div><div className={styles.adPreview} aria-label="広告プレビュー"><div className={styles.previewIdentity}><Image src={`/social/${platform}.png`} alt={platform} width={32} height={32} sizes="32px"/><div><b>{accountName}</b><small>広告</small></div></div><div className={styles.previewMedia} style={{aspectRatio:draft.cover?.width&&draft.cover?.height?`${draft.cover.width} / ${draft.cover.height}`:'4 / 5'}}>{draft.cover?.url?<Image className={styles.previewImage} src={draft.cover.url} alt="広告の画像" width={draft.cover.width||600} height={draft.cover.height||600} sizes="(max-width: 800px) 100vw, 600px" unoptimized/>:<div className={styles.emptyCreative}>{copy.headline||'画像を追加すると、ここに表示されます'}</div>}</div><div className={styles.previewCopy}><strong>{copy.headline||draft.title||'広告の見出し'}</strong><p>{copy.primaryText||'AIで広告案を作るか、原稿を入力してください'}</p>{copy.cta!=='なし'&&<span>{copy.cta}</span>}</div></div></section>
   {error&&<p role="alert" className="alert error">{error}</p>}
   {!valid&&<p className="field-error" role="alert">期間・予算・実績の入力を確認してください。終了日は開始日以降、目標は0より大きい数値、実績は0以上で指定してください</p>}{!canEdit&&<p className="note">閲覧権限のため、広告案の生成・保存は担当者に依頼してください</p>}<div className={styles.save}>{canEdit?<><button className="button primary" disabled={busy||aiBusy||uploading||!valid}>{busy?<SignalLoader size="inline"/>:'計画を保存'}</button></>:<p className={styles.note}>計画の保存は運営・担当者が行えます</p>}</div>
  </form>
  {draft.aiAdvice&&<details className={styles.optional}><summary>別の切り口・確認ポイント</summary><div className={styles.comparison}>{draft.aiAdvice.ideas.map((idea,i)=><article key={i}><h3>{idea.title}</h3><p>{idea.approach}</p><p><b>見る指標</b> {idea.metric}</p><p><b>確認すること</b> {idea.watch}</p></article>)}</div></details>}

 </section>;
}
