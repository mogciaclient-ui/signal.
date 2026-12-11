import {storyMetricLabels} from "./instagram-stories";
import {jstDay,type Metric,type Post} from './model';
export function insightReport(posts:Post[],metrics:Metric[],accountId:string,month:string,now=Date.now(),primaryMetric:'reach'|'views'='reach'){
 const selected=posts.filter(p=>p.accountId===accountId&&!p.deletedAt&&p.status==='published'&&p.publishedAt&&Date.parse(p.publishedAt)<=now&&jstDay(new Date(p.publishedAt)).startsWith(month)).sort((a,b)=>a.publishedAt!.localeCompare(b.publishedAt!));
 const latest=(id:string,key:string):number|null=>metrics.filter(m=>m.accountId===accountId&&m.postId===id&&m.period==='lifetime'&&m.key===key&&Number.isFinite(m.value)&&m.value>=0&&Date.parse(m.capturedAt)<=now).sort((a,b)=>b.capturedAt.localeCompare(a.capturedAt))[0]?.value??null;
 const rows=selected.map(p=>({post:p,reach:latest(p.id,'reach'),views:latest(p.id,'views'),saved:latest(p.id,'saved'),likes:latest(p.id,'likes'),comments:latest(p.id,'comments'),shares:latest(p.id,'shares'),story:p.placement==='story'?Object.fromEntries(Object.keys(storyMetricLabels).map(key=>[key,latest(p.id,key)])):null}));
 const total=(key:'reach'|'views'|'saved'|'likes'|'comments'|'shares')=>{const known=rows.filter(r=>r[key]!==null);return {value:known.length?known.reduce((n,r)=>n+r[key]!,0):null,known:known.length};};
 const ranked=rows.filter(r=>r.reach!==null).sort((a,b)=>b.reach!-a.reach!);
 const reach=total('reach'),views=total('views'),saved=total('saved');
 const primaryTotal=primaryMetric==='views'?views.value:reach.value;const topicMap=new Map<string,number>();for(const r of rows.filter(r=>r[primaryMetric]!==null)){const topic=r.post.classification?.topic||'未分類';topicMap.set(topic,(topicMap.get(topic)||0)+r[primaryMetric]!);}
 const topics=[...topicMap].map(([topic,value])=>({topic,value,share:primaryTotal?value/primaryTotal*100:0})).sort((a,b)=>b.value-a.value);
 const pairs=rows.filter(r=>r.saved!==null&&r.reach!==null&&r.reach>0),denominator=pairs.reduce((n,r)=>n+r.reach!,0);
 return {rows,ranked,topics,reach,views,saved,likes:total('likes'),comments:total('comments'),shares:total('shares'),published:rows.length,saveRate:denominator?pairs.reduce((n,r)=>n+r.saved!,0)/denominator*100:null,saveRatePosts:pairs.length,topTwoShare:reach.value&&ranked.length>=2?(ranked[0].reach!+ranked[1].reach!)/reach.value*100:null,frequency:rows.filter(r=>r.views!==null&&r.reach!==null&&r.reach>0).map(r=>({id:r.post.id,title:r.post.title,value:r.views!/r.reach!})).sort((a,b)=>b.value-a.value)};
}
export function moveReportMonth(month:string,offset:number){const [y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m-1+offset,1)).toISOString().slice(0,7);}
export function postReactions(row:ReturnType<typeof insightReport>['rows'][number],denominator:'reach'|'views'='reach'){
 const components=[{key:'likes',label:'いいね',value:row.likes},{key:'comments',label:'コメント',value:row.comments},{key:'saved',label:'保存',value:row.saved},{key:'shares',label:'シェア',value:row.shares}];
 const known=components.filter(c=>c.value!==null),base=row[denominator];
 return {components,total:known.length?known.reduce((n,c)=>n+c.value!,0):null,known:known.length,
 saveRate:base!==null&&base>0&&row.saved!==null?row.saved/base*100:null,
 shareRate:base!==null&&base>0&&row.shares!==null?row.shares/base*100:null};
}
export function themeComparison(rows:ReturnType<typeof insightReport>['rows'],denominator:'reach'|'views'='reach'){
 const groups=new Map<string,typeof rows>();
 for(const row of rows){const theme=row.post.classification?.topic.trim()||'';const group=groups.get(theme)||[];group.push(row);groups.set(theme,group)}
 return [...groups].map(([theme,posts])=>{
  const known=posts.filter(r=>r[denominator]!==null);
  const rate=(key:'saved'|'shares')=>{const paired=posts.filter(r=>r[key]!==null&&r[denominator]!==null&&r[denominator]!>0);const base=paired.reduce((n,r)=>n+r[denominator]!,0);return {value:base?paired.reduce((n,r)=>n+r[key]!,0)/base*100:null,known:paired.length}};
  return {theme,count:posts.length,posts,reach:{value:known.length?known.reduce((n,r)=>n+r[denominator]!,0):null,known:known.length},saveRate:rate('saved'),shareRate:rate('shares')};
 });
}
