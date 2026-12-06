import {generateAI} from "./ai";
import {aiConfiguration} from "./ai-provider";
import {runMonthlyReports,previousMonth} from "./monthly-reports";
import {jstDay,type Actor} from "./model";
import {withState} from "./store";
import {findAccountPlan} from "./accounts";
// Snapshot first: an AI failure never discards the month's actual figures.
export async function prepareMonthlyReports(actor:Actor){
 const reports=await runMonthlyReports(actor,withState),month=previousMonth(jstDay().slice(0,7));
 if(!aiConfiguration().ready)return {reports,analysis:"not_configured"};
 for(const item of reports){
  const needed=await withState(actor,true,s=>{const r=findAccountPlan(s,month,item.accountId)?.monthlyReport;if(r?.status!=="review"||r.nextActions||r.aiResultId||r.analysisState)return false;r.analysisState="pending";return true;});
  if(!needed)continue;
  try{const result=await generateAI(actor,{operation:"review",month,accountId:item.accountId});if(!result.result)continue;await withState(actor,true,s=>{const r=findAccountPlan(s,month,item.accountId)?.monthlyReport;if(r?.status==="review"&&!r.nextActions){r.nextActions=result.result!.reviewActions?.slice(0,3).map(a=>a.title).join("\n")||result.result!.text?.slice(0,1200)||"";r.aiResultId=result.result!.id;r.analysisState="complete";r.revision++;}})}catch{await withState(actor,true,s=>{const r=findAccountPlan(s,month,item.accountId)?.monthlyReport;if(r?.analysisState==="pending")r.analysisState="failed";});}
 }
 return {reports};
}
