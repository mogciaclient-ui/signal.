import {accountPlatform} from './accounts';
import {insightReport} from './insight-report';
import type {State} from './model';
export function metricCoverage(state:State,ids:string[],month:string,now=Date.now()){
 return state.accounts.filter(a=>!a.replacedBy&&ids.includes(a.id)).map(account=>{
  const platform=accountPlatform(account),report=insightReport(state.posts,state.metrics,account.id,month,now,platform==='tiktok'?'views':'reach');
  const required=platform==='tiktok'?['views','likes','comments','shares'] as const:platform==='facebook'?['reach','views','comments'] as const:['reach','views','saved'] as const;
  const missing=report.rows.filter(row=>required.some(key=>row[key]===null));
  return {accountId:account.id,username:account.username,published:report.published,missing:missing.length,connected:account.status==='connected'};
 });
}
