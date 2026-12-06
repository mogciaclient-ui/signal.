import {jstDay,type State} from "./model";
import {latestPostMetric} from "./analytics";
import {accountPlatform} from "./accounts";
import {contentFor} from "./social-content";
export function classificationEvidence(state:State,accountId:string|undefined,month?:string){
 const key=contentFor(accountPlatform(state.accounts.find(a=>a.id===accountId))).rankingMetric;
 const posts=state.posts.filter(p=>p.accountId===accountId&&!p.deletedAt&&p.status==="published"&&p.publishedAt&&Date.parse(p.publishedAt)<=Date.now()&&(month?jstDay(new Date(p.publishedAt)).startsWith(month):Date.parse(p.publishedAt)>=Date.now()-90*86400000));
 const groups=new Map<string,{topic:string;count:number;observed:number;total:number}>();
 for(const p of posts){if(!p.classification?.topic)continue;const topic=p.classification.topic,g=groups.get(topic)||{topic,count:0,observed:0,total:0};g.count++;const value=latestPostMetric(state.metrics,p.id,key);if(value!==null){g.observed++;g.total+=value}groups.set(topic,g)}
 return {published:posts.length,classified:posts.filter(p=>p.classification?.topic).length,metric:key,topics:[...groups.values()].sort((a,b)=>b.count-a.count).slice(0,12).map(g=>({topic:g.topic,count:g.count,observed:g.observed,average:g.observed?g.total/g.observed:null})),note:"保存した分類と取得済み累計を参照する。投稿後の経過日数や観測期間が異なるため、分類だけで成果の原因を断定しない。モデル自体の追加学習ではない。"};
}
