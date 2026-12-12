import {jstDay,type State} from './model';
import {accountPlatform} from './accounts';
import {platformLimitKeys} from './account-capacity';
import {insightReport,moveReportMonth} from './insight-report';
export function reportPlatforms(state:State){
 const platforms=['instagram','facebook','tiktok'] as const,limits=state.workspace.accountLimits;
 return platforms.filter(p=>limits&&Object.hasOwn(limits,platformLimitKeys[p])?limits[platformLimitKeys[p]]===null||Number(limits[platformLimitKeys[p]])>0:state.accounts.some(a=>!a.replacedBy&&accountPlatform(a)===p));
}
export function combinedReport(state:State,month:string,now=Date.now()){
 const allowed=reportPlatforms(state);
 const accounts=state.accounts.filter(a=>!a.replacedBy&&allowed.includes(accountPlatform(a))).map(account=>({account,platform:accountPlatform(account),report:insightReport(state.posts,state.metrics,account.id,month,now,accountPlatform(account)==='tiktok'?'views':'reach')}));
 const sum=(key:'likes'|'comments'|'shares')=>{const known=accounts.filter(a=>a.report[key].known>0);return known.length?known.reduce((total,a)=>total+(a.report[key].value||0),0):null};
 return {platforms:allowed,accounts,published:accounts.reduce((n,a)=>n+a.report.published,0),likes:sum('likes'),comments:sum('comments'),shares:sum('shares')};
}
export function combinedPostTotals(data:ReturnType<typeof combinedReport>){
 const sum=(key:'views'|'saved')=>{const reports=data.accounts.filter(a=>a.report[key].known>0);return reports.length?reports.reduce((n,a)=>n+(a.report[key].value||0),0):null};
 const byPlatform=data.platforms.map(platform=>{const accounts=data.accounts.filter(a=>a.platform===platform);return {platform,published:accounts.reduce((n,a)=>n+a.report.published,0),views:accounts.some(a=>a.report.views.known>0)?accounts.reduce((n,a)=>n+(a.report.views.value||0),0):null}});
 return {views:sum('views'),saved:sum('saved'),reactions:[data.likes,data.comments,data.shares].some(v=>v!==null)?(data.likes||0)+(data.comments||0)+(data.shares||0):null,byPlatform};
}
export type CombinedActivityEntry={profile:number|null;followers:number|null;failed:boolean};
export function combinedActivityTotals(entries:CombinedActivityEntry[],expected:number){
 const sum=(key:'profile'|'followers')=>{const values=entries.filter(e=>e[key]!==null);return {value:values.length?values.reduce((n,e)=>n+e[key]!,0):null,known:values.length}};
 return {profile:sum('profile'),followers:sum('followers'),partial:entries.some(e=>e.failed)||entries.length<expected};
}
export function combinedDetail(data:ReturnType<typeof combinedReport>){
 const rows=data.accounts.flatMap(a=>a.report.rows.map(r=>({...r,platform:a.platform})));
 const pairedRate=(keys:('likes'|'comments'|'shares'|'saved')[])=>{
  const pairs=rows.filter(r=>r.views!==null&&r.views>0&&keys.every(k=>r[k]!==null));
  const views=pairs.reduce((n,r)=>n+r.views!,0);
  return {value:views?pairs.reduce((n,r)=>n+keys.reduce((v,k)=>v+r[k]!,0),0)/views*100:null,known:pairs.length};
 };
 const summarize=(items:typeof rows)=>{
  const viewed=items.filter(r=>r.views!==null),reacted=items.filter(r=>r.likes!==null&&r.comments!==null&&r.shares!==null);
  const paired=reacted.filter(r=>r.views!==null&&r.views>0),base=paired.reduce((n,r)=>n+r.views!,0);
  const reactions=(r:typeof rows[number])=>r.likes!+r.comments!+r.shares!;
  return {count:items.length,viewed:viewed.length,averageViews:viewed.length?viewed.reduce((n,r)=>n+r.views!,0)/viewed.length:null,averageReactions:reacted.length?reacted.reduce((n,r)=>n+reactions(r),0)/reacted.length:null,reactionRate:base?paired.reduce((n,r)=>n+reactions(r),0)/base*100:null};
 };
 const formats=[{label:'写真',items:rows.filter(r=>r.post.format!=='video'&&r.post.placement!=='story')},{label:'動画',items:rows.filter(r=>r.post.format==='video'&&r.post.placement!=='story')},{label:'ストーリーズ',items:rows.filter(r=>r.post.placement==='story')}].map(f=>({label:f.label,...summarize(f.items)}));
 const groups=new Map<string,typeof rows>();for(const r of rows){const name=r.post.classification?.topic?.trim()||'未分類';groups.set(name,[...(groups.get(name)||[]),r])}
 const themes=[...groups].map(([name,items])=>({name,posts:items.length,views:items.some(r=>r.views!==null)?items.reduce((n,r)=>n+(r.views||0),0):null,...summarize(items)})).sort((a,b)=>(b.views??-1)-(a.views??-1)).slice(0,5);
 const topReactions=rows.filter(r=>r.likes!==null&&r.comments!==null&&r.shares!==null).map(r=>({...r,reactions:r.likes!+r.comments!+r.shares!})).sort((a,b)=>b.reactions-a.reactions).slice(0,3);
 return {reactionRate:pairedRate(['likes','comments','shares']),saveRate:pairedRate(['saved']),shareRate:pairedRate(['shares']),formats,topPosts:rows.filter(r=>r.views!==null).sort((a,b)=>b.views!-a.views!).slice(0,3),themes,averages:summarize(rows),platformPerformance:data.platforms.map(platform=>({platform,...summarize(rows.filter(r=>r.platform===platform))})),topReactions};
}

export function combinedMonthComparison(state:State,month:string,now=Date.now()){
 const current=combinedReport(state,month,now),previousMonth=moveReportMonth(month,-1),today=jstDay(new Date(now));
 const untilDay=month===today.slice(0,7)?Number(today.slice(8)):31;
 const filtered={...state,posts:state.posts.filter(p=>!p.publishedAt||!jstDay(new Date(p.publishedAt)).startsWith(previousMonth)||Number(jstDay(new Date(p.publishedAt)).slice(8))<=untilDay)};
 const previous=combinedReport(filtered,previousMonth,now),a=combinedPostTotals(current),b=combinedPostTotals(previous);
 return {previousMonth,sameDay:month===today.slice(0,7),rows:[{label:'公開数',current:current.published,previous:previous.published,unit:'本'},{label:'閲覧・再生数',current:a.views,previous:b.views,unit:'回'},{label:'いいね・コメント・シェア',current:a.reactions,previous:b.reactions,unit:'件'}]};
}
