"use client";
import {AIRobotIcon} from "../components/AIRobotIcon";
import {useEffect,useState,type ReactNode} from "react";
import AIRemaining from "./ai-remaining";
import {notify} from "./toast";
import type {StrategyGeneration} from "../lib/strategy-generation";
import {selectionReady} from "../lib/strategy-selections";
import type {SocialPlatform} from "../lib/accounts";
import {metricNames} from "../lib/social-content";
import type {StrategyPlan,StrategyVariant} from "../lib/model";
import {aiApi,useAIConfig} from "./ai-client";
const kinds={awareness:"知ってもらう",trust:"選ぶ理由を伝える",inquiry:"行動につなげる"};
const symbols={awareness:"◉",trust:"◇",inquiry:"↗"};
const short=(value:string,n=105)=>value.length>n?value.slice(0,n)+"…":value;
export default function StrategyAI({plan,platform="instagram",accountId,disabled,onPrepare,onUpdate,onBusy,children}:{children:(controls:ReactNode,results:ReactNode)=>ReactNode;plan:StrategyPlan;platform?:SocialPlatform;accountId?:string;disabled:boolean;onPrepare:()=>Promise<StrategyPlan>;onBusy:(busy:boolean)=>void;onUpdate:(plan:StrategyPlan)=>Promise<void>}){
 const {config}=useAIConfig();
 const [job,setJob]=useState<StrategyGeneration|undefined>(plan.generation);
 const generating=!!job&&["queued","running"].includes(job.status);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[details,setDetails]=useState<string>();
 useEffect(()=>{if(!generating)return;let active=true;let timer:ReturnType<typeof setTimeout>;async function poll(){try{const r=await aiApi(`strategy-job?accountId=${encodeURIComponent(accountId||"")}&month=${plan.month}`);if(!active)return;setJob(r.job);if(r.job?.status==="complete"){await onUpdate(r.plan);notify("AIの3案ができました");window.dispatchEvent(new Event("signal:ai-used"));return;}if(r.job?.status==="failed"){setError(r.job.error||"生成に失敗しました");return;}}catch(e){if(active)setError((e as Error).message)}if(active)timer=setTimeout(poll,3000);}timer=setTimeout(poll,1000);return()=>{active=false;clearTimeout(timer)}},[generating,accountId,plan.month,onUpdate]);
 async function generate(){setBusy(true);onBusy(true);setError("");try{const saved=await onPrepare();const r=await aiApi("strategy-job",{month:saved.month,revision:saved.revision,accountId});setJob(r.job);window.dispatchEvent(new Event("signal:work-updated"));notify("提案の作成を開始しました。別のページへ移動しても続きます")}catch(e){setError((e as Error).message)}finally{setBusy(false);onBusy(false)}}
 async function select(v:StrategyVariant){if(plan.slots.length&&!window.confirm("この方針を採用して、未制作の投稿案を更新しますか？"))return;setBusy(true);onBusy(true);setError("");try{const saved=await onPrepare();if(!saved.ai||saved.ai.id!==plan.ai?.id)throw Error("方針が変わっています。新しい方針で提案してください");const r=await aiApi("select",{month:saved.month,accountId,revision:saved.revision,aiId:saved.ai.id,kind:v.kind});await onUpdate(r.plan)}catch(e){setError((e as Error).message)}finally{setBusy(false);onBusy(false)}}
 const controls=<div className="strategy-ai-controls"><button type="button" className="button primary" disabled={disabled||busy||generating||!config?.ready||!selectionReady(plan)} onClick={()=>void generate()}><AIRobotIcon/>{busy||generating?"提案を作成中…":"AIで今月の方針を3案つくる"}</button><AIRemaining/>{!selectionReady(plan)&&<p className="note">目的・年代・強み・投稿形式を選ぶと提案できます</p>}{error&&<p className="alert error" role="alert">{error}</p>}{generating&&<div className="generation-progress" role="status" aria-live="polite"><div className="generation-top"><b>{job.stage}</b><strong>{job.percent}%</strong></div><progress max={100} value={job.percent} aria-label="AI生成の進捗"/><ol>{["方針を読み込み中","投稿案を作成中","3案を比較・保存中"].map((label,i)=><li key={label} className={job.percent>=[25,50,85][i]?"active":""}>{label}</li>)}</ol><p>別のページへ移動しても続きます。完了すると通知に表示されます</p></div>}</div>;
 const results=plan.ai?<section className="panel strategy-ai-results"><div className="section-title"><h2>今月、力を入れる方向を選ぶ</h2><small>3案</small></div><div className="visual-variants">{plan.ai.variants.map(v=><article key={v.kind} className={plan.ai?.selected===v.kind?"selected":""}><span className="variant-symbol" aria-hidden="true">{symbols[v.kind]}</span><small>{kinds[v.kind]}</small><h3>{v.title}</h3><p>{short(v.thesis)}</p><div className="variant-metrics">{v.checks.slice(0,2).map(c=><span key={c.metric}>{metricNames[c.metric]||c.metric}</span>)}</div><ul className="variant-titles">{v.posts.slice(0,4).map((p,i)=><li key={i}>{p.title}</li>)}</ul>{plan.ai?.evidence.reference?<p className="note">公開7日後の合計目安：{plan.ai.evidence.reference.low.toLocaleString()}〜{plan.ai.evidence.reference.high.toLocaleString()}</p>:null}<button type="button" className="button primary" disabled={disabled||busy||generating} onClick={()=>void select(v)}>{plan.ai?.selected===v.kind?"採用中 · 再反映":"この方向で進める"}</button><button type="button" className="text-button" onClick={()=>setDetails(details===v.kind?undefined:v.kind)}>{details===v.kind?"閉じる":"投稿案を見る"}</button>{details===v.kind&&<div className="variant-detail"><p>{v.expectedChange}</p>{v.posts.map((p,i)=><div key={i}><small>{i+1}</small><b>{p.title}</b><p>{p.purpose}</p></div>)}<details><summary>判断した理由</summary><p>{v.why}</p><p>{v.audienceProblem}</p></details></div>}</article>)}</div><p className="note">提案は方針の候補です。成果は公開後の実績で確認します</p></section>:null;
 void platform;
 return children(controls,results);
}
