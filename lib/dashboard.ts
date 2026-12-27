import {strategyPurposes} from "./strategy-purpose";
import {dashboardBoard} from "./dashboard-board";
import {accountPlatform,findAccountPlan,plansForAccount} from "./accounts";
import {relatedPost} from "./editorial-plan";
import {jstDay,type State} from "./model";
import {monthWindow,monthlyPosts,reportSettings,canManageReports} from "./monthly-reports";
import type {Actor} from "./model";
export function dashboardData(state:State,actor:Actor,accountId:string,now=Date.now()){
 const month=jstDay(new Date(now)).slice(0,7),plan=findAccountPlan(state,month,accountId),plans=plansForAccount(state,accountId),posts=state.posts.filter(p=>p.accountId===accountId&&!p.deletedAt),published=monthlyPosts(state,accountId,month,now);
 const platform=accountPlatform(state.accounts.find(a=>a.id===accountId));
 const key=platform==="tiktok"?"views":platform==="facebook"?"reach":/ファン/.test(plan?.selections?.goal||"")?"saved":/問い合わせ|採用|予約|購入/.test(plan?.objective||"")?"profile_views":"reach";
 const labels:Record<string,string>={reach:"リーチ",saved:"保存",profile_views:"プロフィールアクセス",views:"再生数",likes:"いいね",comments:"コメント",shares:"シェア"};
 const monthStart=monthWindow(month).start,today=jstDay(new Date(now));const daily=(metric:string)=>{const map=new Map<string,{value:number;at:string}>();for(const m of state.metrics.filter(m=>m.accountId===accountId&&m.postId===null&&m.period==="day"&&m.key===metric&&m.measuredOn.startsWith(month)&&m.measuredOn<today&&Date.parse(m.capturedAt)<=now&&m.value>=0&&Number.isFinite(m.value))){if(!map.has(m.measuredOn)||map.get(m.measuredOn)!.at<m.capturedAt)map.set(m.measuredOn,{value:m.value,at:m.capturedAt})}return [...map.entries()].map(([date,m])=>({date,value:m.value})).sort((a,b)=>a.date.localeCompare(b.date));};
 const values=daily(key),actual=values.length?values.reduce((n,v)=>n+v.value,0):null;
 // Complete seven-day windows in the preceding three calendar months; each cohort requires four windows.
 const historyStart=new Date(monthStart);historyStart.setUTCMonth(historyStart.getUTCMonth()-3);
 const history=state.metrics.filter(m=>m.accountId===accountId&&m.postId===null&&m.period==="day"&&m.key===key&&Date.parse(m.measuredOn+"T00:00:00+09:00")>=historyStart.getTime()&&Date.parse(m.measuredOn+"T00:00:00+09:00")<monthStart&&Date.parse(m.capturedAt)<=monthStart&&m.value>=0&&Number.isFinite(m.value));
 const byDay=new Map<string,typeof history[number]>();for(const m of history)if(!byDay.has(m.measuredOn)||byDay.get(m.measuredOn)!.capturedAt<m.capturedAt)byDay.set(m.measuredOn,m);
 const cohorts:{count:number;value:number}[]=[];
 for(let at=monthStart-7*86400000;at>=historyStart.getTime();at-=7*86400000){const days=Array.from({length:7},(_,i)=>jstDay(new Date(at+i*86400000))),metrics=days.map(d=>byDay.get(d));if(metrics.some(m=>!m))continue;const count=posts.filter(p=>p.status==="published"&&p.publishedAt&&Date.parse(p.publishedAt)>=at&&Date.parse(p.publishedAt)<at+7*86400000).length;cohorts.push({count,value:metrics.reduce((n,m)=>n+m!.value,0)});}
 const elapsed=Math.floor((Date.parse(today+"T00:00:00+09:00")-monthStart)/86400000),days=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate(),remaining=days-elapsed;
 const visibility=canManageReports(actor)||reportSettings(state).showForecast;
 const baseline=actual??(elapsed===0?0:null);
 const ranges=visibility&&baseline!==null&&values.filter(v=>v.date<today).length===elapsed?[1,2].flatMap(count=>{const sorted=cohorts.filter(c=>c.count===count).map(c=>c.value).sort((a,b)=>a-b);if(sorted.length<4)return [];return [{count,low:Math.round(baseline+sorted[Math.floor((sorted.length-1)*.25)]*remaining/7),high:Math.round(baseline+sorted[Math.floor((sorted.length-1)*.75)]*remaining/7),samples:sorted.length}]}):[];
 const priorPosts=posts.filter(p=>p.status==="published"&&p.publishedAt&&Date.parse(p.publishedAt)>=historyStart.getTime()&&Date.parse(p.publishedAt)<monthStart).length;
 const slots=(plan?.slots||[]).map(slot=>{const post=relatedPost(posts,month,slot,plans);return {id:slot.id,title:slot.title,date:slot.date,format:slot.format,time:slot.time||plan?.cadence?.time||"",status:post?.status==="published"?"published":post?.calendarOnly?"uncreated":post?.status||"uncreated",postId:post?.id,month};});
 const tasks=[...slots.filter(s=>s.status==="uncreated").map(s=>({id:s.id,title:s.title||"未作成の投稿",kind:"未作成",href:`/studio/new?planMonth=${month}&planSlot=${s.id}`})),...posts.filter(p=>["draft","rejected","pending_approval"].includes(p.status)).map(p=>({id:p.id,title:p.title,kind:"下書き",href:`/studio/new?edit=${p.id}`}))];
 return {...dashboardBoard(state,accountId,now),planSummary:plan?.updatedAt?{objective:strategyPurposes(plan).join(" / ")||plan.objective,updatedAt:plan.updatedAt}:null,month,key,label:labels[key],actual,values,metrics:(platform==="tiktok"?["views","likes","shares"]:platform==="facebook"?["reach","comments","shares"]:["reach","saved","profile_views"]).map(k=>({key:k,label:labels[k],value:daily(k).length?daily(k).reduce((n,v)=>n+v.value,0):null})),published:published.length,planned:plan?.updatedAt?plan.monthlyPosts:null,slots,tasks,ranges,showForecast:visibility,basis:`過去3ヶ月の実績（週${(priorPosts/((monthStart-historyStart.getTime())/604800000)).toFixed(1)}投稿）から計算した目安`,forecastNote:"同じ投稿本数だった週の実績による参考幅です。因果や成果を保証するものではありません",coverage:values.filter(v=>v.date<today).length,elapsed,days};
}
