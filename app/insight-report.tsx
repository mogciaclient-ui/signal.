"use client";
import {displayError} from "../lib/display-error";
import PageHeading from "./page-heading";
import MetricFetchNotice from "./metric-fetch-notice";
import {combinedReport} from "../lib/combined-report";
import {AIReportText} from '../components/AIReportText';
import {TikTokAccountActivity,TikTokWatchActivity} from "./tiktok-insights";
import CombinedReflectionChat from "./combined-reflection-chat";
import CombinedReport from "./combined-report";
import {reportPlatforms} from "../lib/combined-report";
import PostThumbnail from "./post-thumbnail";

import InstagramAccountActivity from "./instagram-account-activity";
import {useEffect,useRef,useState} from 'react';
import {useSearchParams} from 'next/navigation';
import Link from './social-link';
import {insightReport,moveReportMonth,postReactions,themeComparison} from '../lib/insight-report';
import {jstDay,type AIResult,type State} from '../lib/model';
import {accountPlatform,plansForAccount} from '../lib/accounts';
import {aiApi,useAIConfig} from './ai-client';
import {storyMetricLabels} from '../lib/instagram-stories';
import {SignalLoader} from '../components/SignalLoader';
import {PostThemeField} from './post-theme-field';
import {notify} from './toast';
import NotificationCenter from './notification-center';
import styles from './insight-report.module.css';
const number=(v:number|null,digits=0)=>v===null?'—':v.toLocaleString('ja-JP',{maximumFractionDigits:digits});
const thumbnailLabel=(post:State["posts"][number],platform:string)=>post.placement==='story'?'ストーリーズ':post.format==='video'?platform==='instagram'?'リール':'動画':'画像なし';
const thumbnailSrc=(post:State["posts"][number])=>post.media.find(m=>!m.removedAt&&m.mime.startsWith('image/'))?.url;
const colors=['var(--orange)','#191919','#d9d9d9','#b7b7b7','#8d8d8d'];
function Spark(){return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="6" width="16" height="14" rx="5"/><path d="M12 6V3m-2 0h4M1.5 11v5m21-5v5M9 16h6"/><circle cx="8.5" cy="11.5" r="1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="11.5" r="1" fill="currentColor" stroke="none"/></svg>}

export default function InsightReport({state,accountId,canEdit,onRefresh}:{state:State;accountId:string;canEdit:boolean;onRefresh:()=>Promise<void>}){
 const query=useSearchParams(),[now,setNow]=useState(()=>Date.now()),current=jstDay(new Date(now)).slice(0,7);
 useEffect(()=>{const frame=requestAnimationFrame(()=>setNow(Date.now()));return()=>cancelAnimationFrame(frame)},[state]);
 const requested=query.get('month'),focusedPost=state.posts.find(p=>p.id===query.get('post')&&p.accountId===accountId&&!p.deletedAt);
 const month=requested&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(requested)?requested:focusedPost?.publishedAt?jstDay(new Date(focusedPost.publishedAt)).slice(0,7):current;
 const setMonth=(value:string)=>{const url=new URL(window.location.href);url.searchParams.set('month',value);window.history.replaceState(null,'',url)};
 const account=state.accounts.find(a=>a.id===accountId),platform=accountPlatform(account),report=insightReport(state.posts,state.metrics,accountId,month,now,platform==='tiktok'?'views':'reach');
 const rankingKey=platform==='tiktok'?'views':'reach',rankingLabel=platform==='tiktok'?'再生数':'リーチ';
 const ranking=[...report.rows].sort((a,b)=>(b[rankingKey]??-1)-(a[rankingKey]??-1));

 const overall=query.get('view')==='combined';
 const setOverall=(value:boolean)=>{const url=new URL(window.location.href);url.searchParams.set('view',value?'combined':'account');window.history.replaceState(null,'',url)};
 const hasCombined=reportPlatforms(state).length>=2;
 const [showThemes,setShowThemes]=useState<"unclassified"|"all"|null>(null);
 const max=Math.max(1,...ranking.map(r=>r[rankingKey]||0));

 return <div className={`insight-report-layout ${styles.layout}${overall&&hasCombined?" combined-report-layout":""}${hasCombined?" has-report-tabs":""}`}>
 <PageHeading className={styles.heading} label={`${state.workspace.name} · ${platform.toUpperCase()}`} title="Insight" subtitle="数字と月次レポート" extra={<p className={styles.printPeriod}>{month.replace('-','/')}</p>} actions={<div className={styles.tools}><NotificationCenter state={state}/><div className={styles.month}><button type="button" aria-label="前の月" onClick={()=>setMonth(moveReportMonth(month,-1))}>‹</button><span>{month.slice(0,4)}年{Number(month.slice(5))}月</span><button type="button" aria-label="次の月" disabled={month>=current} onClick={()=>setMonth(moveReportMonth(month,1))}>›</button></div><button type="button" className="button primary" onClick={()=>window.print()}>PDFで出力</button></div>}/>
 {hasCombined&&<div className="tabs report-tabs insight-report-tabs" aria-label="レポートの種類"><button type="button" className={!overall?"on":""} onClick={()=>setOverall(false)}>{platformNamesForReport(platform)}</button><button type="button" className={overall?"on":""} onClick={()=>setOverall(true)}>総合レポート</button></div>}<div className={styles.content}><MetricFetchNotice state={state} accountIds={overall&&hasCombined?combinedReport(state,month).accounts.map(a=>a.account.id):[accountId]} month={month} canEdit={canEdit} onRefresh={onRefresh}/>
 {overall&&hasCombined?<CombinedReport state={state} month={month} now={now}/>:<>

 <section className={`panel ${styles.summary}`} aria-label="選択月の投稿実績">{[{label:'公開数',value:report.published,unit:'本'},...(platform==='tiktok'?[{label:'再生数',value:report.views.value,unit:'回',known:report.views.known},{label:'いいね',value:report.likes.value,unit:'件',known:report.likes.known},{label:'シェア',value:report.shares.value,unit:'件',known:report.shares.known}]:[{label:'リーチ',value:report.reach.value,unit:'回',known:report.reach.known},{label:'閲覧数',value:report.views.value,unit:'回',known:report.views.known},{label:platform==='facebook'?'コメント':'保存',value:platform==='facebook'?report.comments.value:report.saved.value,unit:'件',known:platform==='facebook'?report.comments.known:report.saved.known}]),...(platform==='instagram'?[{label:'保存率',value:report.saveRate,unit:'%',known:report.saveRatePosts},...[{label:'いいね',metric:report.likes},{label:'コメント',metric:report.comments},{label:'シェア',metric:report.shares}].filter(s=>s.metric.known>0).map(s=>({label:s.label,value:s.metric.value,unit:'件',known:s.metric.known}))]:[])].map(s=><div key={s.label}><span>{s.label}</span><strong>{number(s.value,s.label==='保存率'?2:0)}<small>{s.value===null?'':s.unit}</small></strong>{s.known!==undefined&&s.known<report.published&&<em>取得済み{s.known}/{report.published}本</em>}</div>)}</section>
 {platform==='instagram'&&account?.zernio&&<InstagramAccountActivity key={`${accountId}-${month}`} accountId={accountId} month={month}/>}
 {platform==='tiktok'&&account?.zernio&&<TikTokAccountActivity key={`${accountId}-${month}`} accountId={accountId} month={month}/>}
 {platform==='tiktok'&&<TikTokWatchActivity state={state} accountId={accountId} month={month} now={now}/>}
 <div className={styles.cards}>
 <section className={`panel ${styles.card}`}><Eyebrow text={`投稿ごとの${rankingLabel}`}/>{ranking.length?<div className={styles.reachList} role="region" aria-label="投稿ごとのリーチ一覧">{ranking.map((r,i)=><Link key={r.post.id} href={`/insight?post=${r.post.id}&month=${month}`} className={styles.rank}><div className={styles.rankThumb}><PostThumbnail src={thumbnailSrc(r.post)} label={thumbnailLabel(r.post,platform)}/></div><span>{r.post.publishedAt&&jstDay(new Date(r.post.publishedAt)).slice(5).replace('-','/')} {r.post.title}</span><b>{number(r[rankingKey])}<small>{platform==='tiktok'?'再生':'リーチ'}</small></b><i><span style={{width:`${(r[rankingKey]||0)/max*100}%`,background:i<2?'var(--orange)':'#191919'}}/></i></Link>)}</div>:<Empty text="この月の投稿別データはまだありません"/>}</section>
 <ThemeComparison key={`${accountId}-${month}`} report={report} platform={platform} onSetup={setShowThemes}/>

 <FrequencyComparison report={report} month={month} platform={platform}/>

 <section className={`panel ${styles.card}`}><Eyebrow text={platform==='tiktok'?'再生から反応まで':platform==='facebook'?'届いてからコメントまで':'届いてから保存まで'}/><div className={styles.funnel}>{(platform==='tiktok'?[{label:'再生数',value:report.views.value},{label:'いいね',value:report.likes.value},{label:'シェア',value:report.shares.value}]:[{label:'閲覧数',value:report.views.value},{label:'リーチ',value:report.reach.value},{label:platform==='facebook'?'コメント':'保存',value:platform==='facebook'?report.comments.value:report.saved.value}]).map((r,i,all)=><div key={r.label}><span>{r.label}</span><i><b style={{width:r.value===null?'0':`${Math.max(r.value>0?1:0,r.value/Math.max(1,...all.map(a=>a.value||0))*100)}%`,background:i===2?'var(--orange)':'#191919'}}/></i><strong>{number(r.value)}</strong></div>)}</div><p className={styles.note}>数値だけで理由を断定せず、内容とあわせて次の一手を考えましょう</p></section>
 <ReactionComparison report={report} month={month} platform={platform}/>
 </div>
 {showThemes&&<ThemeManager key={showThemes} mode={showThemes} onClose={()=>setShowThemes(null)} state={state} accountId={accountId} canEdit={canEdit} onRefresh={onRefresh}/>}
  {platform==='instagram'&&report.rows.some(r=>r.story)&&<details className={styles.details}><summary>ストーリーズの詳細</summary><div className="table-scroll"><table><thead><tr><th>公開日</th>{Object.values(storyMetricLabels).map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{report.rows.filter(r=>r.story).map(r=><tr key={r.post.id}><td>{jstDay(new Date(r.post.publishedAt!))}</td>{Object.keys(storyMetricLabels).map(key=><td key={key}>{number(r.story?.[key]??null)}</td>)}</tr>)}</tbody></table></div></details>}
</>}
</div>{overall&&hasCombined?<CombinedReflectionChat key={`combined-${state.workspace.id}-${month}`} state={state} month={month} canEdit={canEdit}/>:<ReflectionChat key={`${accountId}-${month}`} state={state} accountId={accountId} month={month} canEdit={canEdit} report={report}/>}</div>;
}
function platformNamesForReport(platform:string){return platform==='instagram'?'Instagram':platform==='facebook'?'Facebook':'TikTok'}
function Eyebrow({text}:{text:string}){return <h2 className={styles.eyebrow}>{text}</h2>}
function Empty({text}:{text:string}){return <p className={styles.empty}>{text}</p>}
type Message={id:string;role:'user'|'assistant';text:string;actions?:AIResult['reviewActions']};
function ReflectionChat({state,accountId,month,canEdit,report}:{state:State;accountId:string;month:string;canEdit:boolean;report:ReturnType<typeof insightReport>}){
 const {config,setConfig}=useAIConfig(),[messages,setMessages]=useState<Message[]>(()=>plansForAccount(state,accountId).find(p=>p.month===month)?.aiResults?.filter(r=>r.operation==='review'&&!r.analysisPostId&&r.accountId===accountId&&r.text).slice(-3).map(r=>({id:r.id,role:'assistant',text:r.text!,actions:r.reviewActions}))||[]),[input,setInput]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),end=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(messages.length||busy)end.current?.scrollIntoView({block:'nearest',behavior:'smooth'})},[messages,busy]);
 const platform=accountPlatform(state.accounts.find(a=>a.id===accountId));
 const summary=report.published===0?'この月の公開済み投稿はまだありません。月を切り替えるか、投稿データを同期すると振り返りに使えます。':`${Number(month.slice(5))}月は${report.published}本公開しました。${platform==='tiktok'?(report.views.value===null?'再生数は未取得です。':`取得済みの再生数は${number(report.views.value)}回です。`):`${report.reach.value===null?'リーチは未取得です。':`取得済みのリーチは${number(report.reach.value)}です。`}${platform==='facebook'?(report.comments.value===null?'コメントは未取得です。':`コメントは${number(report.comments.value)}件です。`):(report.saved.value===null?'保存は未取得です。':`保存は${number(report.saved.value)}件です。`)}`}次に試す内容を一緒に考えましょう。`;

 const disabled=busy||!canEdit||!!(state as State&{demo?:boolean}).demo||!config?.ready;
 async function send(question=input){const q=question.trim();if(!q||disabled)return;setInput('');setError('');setBusy(true);setMessages(old=>[...old,{id:crypto.randomUUID(),role:'user',text:q}]);try{const history=messages.slice(-4).map(m=>`${m.role}: ${m.text}`).join('\n').slice(-1800);const r=await aiApi('generate',{operation:'review',month,accountId,text:history,instruction:`月次分析の対話です。次の質問に短く具体的に回答してください。実行していない保存・下書き作成を完了したと言わないでください。質問：${q}`.slice(0,300)});if(!r.result?.text)throw Error('AIの回答を取得できませんでした');setMessages(old=>[...old,{id:r.result.id||crypto.randomUUID(),role:'assistant',text:r.result.text,actions:r.result.reviewActions}]);setConfig(c=>c?{...c,usage:r.usage}:c)}catch(e){setError((e as Error).message);setInput(q)}finally{setBusy(false)}}
 return <aside className={styles.chat} aria-label="AIと振り返る"><header><span className={styles.spark}><Spark/></span><h2>AIと振り返る</h2><small>{config?.usage.remainingRequests!==undefined?`AI利用：${Number(config.usage.month.slice(5))}月の残り${config.usage.remainingRequests}回（全機能共通）`:''}</small></header><div className={styles.messages} aria-live="polite"><div className={styles.chatDate}>{month.replace('-','/')}の振り返り</div><div className={styles.assistant}><span className={styles.avatar}><Spark/></span><div><small>データのまとめ</small><p>{summary}</p></div></div>{report.published>0&&<div className={styles.assistant}><span className={styles.avatar}><Spark/></span><div><small>確認するポイント</small><p>{report.topics[0]?.topic==='未分類'?'投稿にテーマを付けると、どの話題が届いているかを比較できます。':report.topics[0]?`取得した${platform==='tiktok'?'再生数':'リーチ'}の${Math.round(report.topics[0].share)}%は「${report.topics[0].topic}」の投稿からです。`:'未取得の数字は、接続・同期の状況も確認してみましょう。'}</p><div className={styles.chatMetrics}><p><span>{platform==='tiktok'?'再生数':'リーチ'}</span><b>{number(platform==='tiktok'?report.views.value:report.reach.value)}</b></p><p><span>{platform==='tiktok'?'シェア':platform==='facebook'?'コメント':'保存'}</span><b>{number(platform==='tiktok'?report.shares.value:platform==='facebook'?report.comments.value:report.saved.value)}</b></p></div><p>反応の差が出た理由は仮説です。投稿の内容や目的もあわせて振り返りましょう。</p></div></div>}{messages.map(m=>m.role==='user'?<div className={styles.user} key={m.id}>{m.text}</div>:<div className={styles.assistant} key={m.id}><span className={styles.avatar}><Spark/></span><div><AIReportText text={m.text}/>{m.actions?.filter(a=>a.decision!=='stop').slice(0,3).map((a,i)=><article className={styles.action} key={a.id}><b>{i+1} {a.title}</b><p>{a.criterion}</p><Link href={`/studio/new?ideaTitle=${encodeURIComponent(a.title)}`}>投稿をつくる →</Link><Link href={`/strategy?month=${moveReportMonth(month,1)}`}>来月の計画を確認 →</Link></article>)}</div></div>)}{busy&&<div className={styles.assistant}><span className={styles.avatar}><Spark/></span><div><SignalLoader size="inline"/> 数字と方針を確認しています</div></div>}{error&&<p role="alert" className={styles.chatError}>{displayError(error)}</p>}<div ref={end}/></div><footer>{!config?.ready&&!(state as State&{demo?:boolean}).demo&&<p className={styles.note}>{config?.readOnly ? "ローカルでは閲覧のみ利用できます" : "AIを利用できません。運営にお問い合わせください"} <a href="mailto:mogcia.client@gmail.com">運営に問い合わせる</a></p>}<div className={styles.prompts}>{['来月は何をすればいい？','次の投稿をどう改善する？'].map(q=><button type="button" key={q} disabled={disabled} onClick={()=>void send(q)}>{q}</button>)}</div><form onSubmit={e=>{e.preventDefault();void send()}}><textarea aria-label="AIに質問する" placeholder="AIに聞く…" maxLength={220} value={input} disabled={disabled} onChange={e=>setInput(e.target.value)} rows={1}/><button type="submit" aria-label="質問を送信" disabled={disabled||!input.trim()}>→</button></form></footer></aside>;
}


function ThemeManager({state,accountId,canEdit,onRefresh,mode,onClose}:{state:State;accountId:string;canEdit:boolean;onRefresh:()=>Promise<void>;mode:"unclassified"|"all";onClose:()=>void}){
 const [now]=useState(()=>Date.now());
 const region=useRef<HTMLElement>(null);useEffect(()=>{region.current?.focus()},[]);
 const posts=state.posts.filter(p=>p.accountId===accountId&&p.status==='published'&&!p.deletedAt&&p.publishedAt&&Date.parse(p.publishedAt)<=now&&(mode==='all'||!p.classification?.topic.trim())).sort((a,b)=>(b.publishedAt||'').localeCompare(a.publishedAt||''));
 const options=[...new Set(state.posts.filter(p=>p.accountId===accountId&&!p.deletedAt).map(p=>p.classification?.topic).filter((t):t is string=>!!t))];
 return <section ref={region} tabIndex={-1} className={`panel ${styles.themeManager}`} aria-label="投稿のテーマ設定"><div className={styles.themeManagerHeader}><h2>{mode==='unclassified'?'未分類の投稿にテーマを設定':'投稿のテーマを設定'}</h2><button type="button" className="button small" onClick={onClose}>閉じる</button></div><p className={styles.note}>取得済み投稿の全期間が対象です。設定したテーマは、次の投稿をつくるときにも選べます</p>{posts.length===0&&<p className={styles.note}>未分類の投稿はありません</p>}{posts.map(post=><ThemeRow platform={accountPlatform(state.accounts.find(a=>a.id===accountId))} key={`${post.id}-${post.classification?.revision||0}`} post={post} options={options} canEdit={canEdit} onRefresh={onRefresh}/>)}</section>;
}
function ThemeRow({post,options,canEdit,onRefresh,platform}:{platform:string;post:State['posts'][number];options:string[];canEdit:boolean;onRefresh:()=>Promise<void>}){
 const [topic,setTopic]=useState(post.classification?.topic||''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 return <article className={styles.themeRow}><PostThumbnail src={thumbnailSrc(post)} label={thumbnailLabel(post,platform)}/><div><small>{post.publishedAt?jstDay(new Date(post.publishedAt)):''}</small><h3>{post.title}</h3><PostThemeField value={topic} options={options} disabled={busy||!canEdit} onChange={setTopic}/>{error&&<p role="alert" className={styles.note}>{displayError(error)}</p>}</div><button type="button" className="button small" disabled={busy||!canEdit||topic.trim()===(post.classification?.topic||'')} onClick={async()=>{setBusy(true);setError('');try{const r=await fetch('/api/posts/classification',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:post.id,topic:topic.trim(),purpose:post.classification?.purpose||'',revision:post.classification?.revision||0})});const result=await r.json();if(!r.ok)throw Error(result.error);notify('テーマを保存しました');await onRefresh()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}}>{busy?'保存中':'保存'}</button></article>;
}

const reactionColors=['#222','#aaa','var(--orange)','#ffc18a'];
function ReactionComparison({report,month,platform}:{report:ReturnType<typeof insightReport>;month:string;platform:string}){
 const rows=report.rows.map(row=>({row,...postReactions(row,platform==='tiktok'?'views':'reach')}));
 const reactions=[...rows].sort((a,b)=>(b.total??-1)-(a.total??-1)),max=Math.max(1,...reactions.map(r=>r.total||0));
 const rates=[...rows].sort((a,b)=>Math.max(b.saveRate??-1,b.shareRate??-1)-Math.max(a.saveRate??-1,a.shareRate??-1)),rateMax=Math.max(.01,...rates.flatMap(r=>[r.saveRate||0,r.shareRate||0]));
 return <><section className={`panel ${styles.card}`}><Eyebrow text="投稿ごとの反応"/><div className={styles.reactionLegend}>{['いいね','コメント','保存','シェア'].map((label,i)=><span key={label}><i style={{background:reactionColors[i]}}/>{label}</span>)}</div>{reactions.length?<div className={styles.comparisonList}>{reactions.map(r=><Link className={styles.reactionRow} key={r.row.post.id} href={`/insight?post=${r.row.post.id}&month=${month}`}><div className={styles.reactionTitle}><span>{r.row.post.title}</span><b>{number(r.total)}<small>件</small></b></div><div className={styles.stackedReaction} aria-label={r.components.map(c=>`${c.label}${number(c.value)}`).join('、')}>{r.components.map((c,i)=><i key={c.key} style={{width:`${(c.value||0)/max*100}%`,background:reactionColors[i]}}/>)}</div><small>{r.components.map(c=>`${c.label} ${number(c.value)}`).join(' · ')}{r.known<4?'（取得済み項目の合計）':''}</small></Link>)}</div>:<Empty text="投稿別のいいね・コメント・保存・シェアを取得すると表示します"/>}</section>
 <section className={`panel ${styles.card}`}><Eyebrow text="保存・シェアされた割合"/><div className={styles.reactionLegend}><span><i style={{background:'var(--orange)'}}/>保存率</span><span><i style={{background:'#222'}}/>シェア率</span><small>{platform==='tiktok'?'再生数':'リーチ'}に対する割合</small></div>{rates.length?<div className={styles.comparisonList}>{rates.map(r=><div className={styles.rateRow} key={r.row.post.id}><Link href={`/insight?post=${r.row.post.id}&month=${month}`}>{r.row.post.title}</Link>{[{label:'保存',value:r.saveRate,color:'var(--orange)'},{label:'シェア',value:r.shareRate,color:'#222'}].map(m=><div key={m.label}><span>{m.label}</span><i><b style={{width:`${m.value===null?0:m.value/rateMax*100}%`,background:m.color}}/></i><strong>{number(m.value,2)}{m.value!==null?'%':''}</strong></div>)}</div>)}</div>:<Empty text="保存・シェアとリーチの両方が取得できると表示します"/>}</section></>;
}

function ThemeComparison({report,platform,onSetup}:{report:ReturnType<typeof insightReport>;platform:string;onSetup:(mode:'unclassified'|'all')=>void}){
 const [metric,setMetric]=useState<'reach'|'saveRate'|'shareRate'>('reach'),[selected,setSelected]=useState<string|null>(null);
 const groups=themeComparison(report.rows,platform==='tiktok'?'views':'reach'),unclassified=groups.find(g=>!g.theme),classified=groups.filter(g=>g.theme);
 const ranking=[...classified].sort((a,b)=>(b[metric].value??-1)-(a[metric].value??-1)),max=Math.max(.01,...ranking.map(g=>g[metric].value||0));
 const label=metric==='reach'?(platform==='tiktok'?'再生数':'リーチ'):metric==='saveRate'?'保存率':'シェア率';
 const chosen=classified.find(g=>g.theme===selected),palette=classified.map(g=>g.theme).sort();
 return <section className={`panel ${styles.card}`}><Eyebrow text="テーマ別の比較"/><div className={styles.themeTabs} role="group" aria-label="テーマ別に比較する指標">{[{key:'reach',label:platform==='tiktok'?'再生数':'リーチ'},{key:'saveRate',label:'保存率'},{key:'shareRate',label:'シェア率'}].map(m=><button key={m.key} type="button" aria-pressed={metric===m.key} onClick={()=>setMetric(m.key as typeof metric)}>{m.label}</button>)}</div>
 {!classified.length?<div className={styles.themeEmpty}><span>テーマを設定すると比較できます</span><p>社員紹介・福利厚生・地域活動など、投稿の内容に合わせて分類しましょう</p></div>:<div className={styles.themeBars}>{ranking.map(g=><button type="button" className={styles.themeBar} key={g.theme} aria-expanded={selected===g.theme} onClick={()=>setSelected(v=>v===g.theme?null:g.theme)}><span><i style={{background:colors[palette.indexOf(g.theme)%colors.length]}}/><b>{g.theme}</b><small>{g.count}本</small><strong>{number(g[metric].value,metric==='reach'?0:2)}{g[metric].value!==null?(metric==='reach'?'回':'%'):''}</strong></span><i><b style={{width:`${g[metric].value===null?0:g[metric].value!/max*100}%`,background:colors[palette.indexOf(g.theme)%colors.length]}}/></i>{g[metric].known<g.count&&<small>取得済み {g[metric].known}/{g.count}本</small>}</button>)}</div>}
 {metric!=='reach'&&classified.length>0&&<p className={styles.note}>{platform==='tiktok'?'再生数':'リーチ'}と{metric==='saveRate'?'保存':'シェア'}を両方取得した投稿から算出</p>}
 {unclassified&&<button type="button" className={`button small ${styles.themeSetup}`} onClick={()=>onSetup('unclassified')}>未分類の投稿にテーマを設定 · {unclassified.count}本</button>}
 {!!classified.length&&<button type="button" className="text-link" onClick={()=>onSetup('all')}>投稿のテーマを編集 →</button>}
 {chosen&&<div className={styles.themePostList}><h3>{chosen.theme} · {chosen.count}本</h3>{chosen.posts.map(row=>{const r=postReactions(row,platform==='tiktok'?'views':'reach'),value=metric==='reach'?row[platform==='tiktok'?'views':'reach']:r[metric];return <article key={row.post.id}><div><PostThumbnail src={thumbnailSrc(row.post)} label={thumbnailLabel(row.post,platform)}/></div><span><small>{row.post.publishedAt?jstDay(new Date(row.post.publishedAt)).slice(5).replace('-','/'):''}</small><b>{row.post.title}</b></span><strong>{number(value,metric==='reach'?0:2)}<small>{value!==null?(metric==='reach'?'回':'%'):''}</small></strong></article>})}<p className={styles.note}>{label}で比較しています</p></div>}
 </section>;
}

function FrequencyComparison({report,month,platform}:{report:ReturnType<typeof insightReport>;month:string;platform:string}){
 const rows=report.rows.map(row=>({row,value:platform==='tiktok'?row.views:row.reach!==null&&row.reach>0&&row.views!==null?row.views/row.reach:null})).sort((a,b)=>(b.value??-1)-(a.value??-1)),max=Math.max(1,...rows.map(r=>r.value||0));
 return <section className={`panel ${styles.card}`}><Eyebrow text={platform==='tiktok'?'投稿別の再生数':'届いた後、何回見られたか'}/>{platform!=='tiktok'&&<p className={styles.note}>閲覧数 ÷ リーチ</p>}{rows.length?<div className={styles.comparisonList}>{rows.map(({row,value})=><Link className={styles.frequencyRow} key={row.post.id} href={`/insight?post=${row.post.id}&month=${month}`}><div className={styles.rankThumb}><PostThumbnail src={thumbnailSrc(row.post)} label={thumbnailLabel(row.post,platform)}/></div><div><span>{row.post.publishedAt?jstDay(new Date(row.post.publishedAt)).slice(5).replace('-','/')+' ':''}{row.post.title}</span><small>{platform==='tiktok'?`再生数 ${number(row.views)}`:`閲覧数 ${number(row.views)} · リーチ ${number(row.reach)}`}</small><i><b style={{width:`${value===null?0:value/max*100}%`}}/></i></div><strong>{number(value,platform==='tiktok'?0:1)}<small>{value===null?'未取得':platform==='tiktok'?'回':'倍'}</small></strong></Link>)}</div>:<Empty text="この月の公開済み投稿はありません"/>}</section>;
}
