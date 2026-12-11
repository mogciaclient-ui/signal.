export function adBudget(plan:{budget:number;budgetType?:'daily'|'lifetime';from:string;to:string}){
 const start=Date.parse(plan.from+'T00:00:00+09:00'),end=Date.parse(plan.to+'T00:00:00+09:00'),days=Math.round((end-start)/86400000)+1;
 const valid=Number.isInteger(days)&&days>0&&days<=366&&Number.isFinite(plan.budget)&&plan.budget>0;
 return {days:valid?days:null,total:valid?(plan.budgetType==='daily'?plan.budget*days:plan.budget):null,daily:valid?(plan.budgetType==='daily'?plan.budget:plan.budget/days):null};
}
