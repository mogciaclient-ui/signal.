import type {State,Post} from "./model";
import {accountPlatform} from "./accounts";
export function postPerformance(state:Pick<State,"accounts"|"posts"|"metrics">,post:Post,now:number){
 const key=accountPlatform(state.accounts.find(a=>a.id===post.accountId))==="tiktok"?"views":"reach";
 const observed=(p:Post)=>{if(!p.publishedAt)return null;const at=Date.parse(p.publishedAt);return state.metrics.filter(m=>m.postId===p.id&&m.accountId===p.accountId&&m.key===key&&m.period==="lifetime"&&m.value>=0&&Number.isFinite(m.value)&&Date.parse(m.capturedAt)>=at+7*86400000&&Date.parse(m.capturedAt)<=at+9*86400000&&Date.parse(m.capturedAt)<=now).sort((a,b)=>a.capturedAt.localeCompare(b.capturedAt))[0]?.value??null;};
 const at=Date.parse(post.publishedAt||""),actual=observed(post);
 const history=state.posts.filter(p=>p.accountId===post.accountId&&p.id!==post.id&&!p.deletedAt&&p.status==="published"&&p.publishedAt&&Date.parse(p.publishedAt)<at&&Date.parse(p.publishedAt)>=at-90*86400000&&!/テスト|検証|\btest\b/i.test(p.title));
 const values=history.map(observed).filter((v):v is number=>v!==null).sort((a,b)=>a-b);
 if(actual===null||values.length<12)return {key,actual,assessment:"insufficient" as const,label:"比較データを蓄積中",reference:null};
 const low=values[Math.floor((values.length-1)*.25)],high=values[Math.floor((values.length-1)*.75)],assessment=actual>high?"above":actual<low?"below":"within";
 return {key,actual,assessment,label:assessment==="above"?"参考幅より高い反応":assessment==="below"?"参考幅より控えめな反応":"参考幅の範囲内",reference:{low,high,samples:values.length,ageDays:"7〜9日"}};
}
