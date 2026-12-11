export const adGoalMetrics={reach:'リーチ',link_clicks:'リンククリック',landing_page_views:'ランディングページ閲覧',inquiries:'問い合わせ',applications:'応募',purchases:'購入',bookings:'予約',registrations:'申込・資料請求',follows:'フォロー',video_views:'動画再生'} as const;
export type AdGoal={metric:keyof typeof adGoalMetrics;target:number|null;actual:number|null;actualSpend:number|null;checkedOn:string};
export function adGoalProgress(budget:number,goal?:AdGoal){return {
 achievement:goal&&goal.target!==null&&goal.target>0&&goal.actual!==null?goal.actual/goal.target*100:null,
 budgetUsage:goal&&budget>0&&goal.actualSpend!==null?goal.actualSpend/budget*100:null,
 costPerResult:goal&&goal.actualSpend!==null&&goal.actual!==null&&goal.actual>0?goal.actualSpend/goal.actual:null,
};}

export function adPurpose(plan:{objective:string;goal?:Pick<AdGoal,'metric'>}):keyof typeof adGoalMetrics{
 if(Object.hasOwn(adGoalMetrics,plan.objective))return plan.objective as keyof typeof adGoalMetrics;
 if(plan.goal&&Object.hasOwn(adGoalMetrics,plan.goal.metric))return plan.goal.metric;
 const legacy:Record<string,keyof typeof adGoalMetrics>={awareness:'reach',traffic:'link_clicks',engagement:'follows',leads:'registrations',recruitment:'applications',inquiries:'inquiries',sales:'purchases',bookings:'bookings',events:'registrations',video:'video_views',app_promotion:'link_clicks'};
 return legacy[plan.objective]||'link_clicks';
}
