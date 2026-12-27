import type {StrategyPlan} from "./model";
// This projection is shared by reads, ordinary saves and AI responses. Otherwise
// editing a plan could bypass the reports endpoint's review/forecast permissions.
export function publicStrategy(plan:StrategyPlan){const safe=structuredClone(plan);if(safe.productionMemoJob)safe.productionMemoJob={...safe.productionMemoJob,prompt:"",targets:[],actor:{subject:"",role:"viewer"},requestId:""};delete safe.notificationReads;delete safe.monthlyReport;delete safe.reportSettings;if(safe.generation)safe.generation.actor={subject:"",role:"viewer"};return safe;}
export function publicPlanResult<T extends {plan?:StrategyPlan}>(result:T):T{return {...result,...(result.plan?{plan:publicStrategy(result.plan)}:{})};}
