// Keep the single visible purpose in sync with the strategy/AI's existing goal.
export function strategyGoalForPurpose(purpose:string){
 const goals:Record<string,string>={
  'プロフィールを見る':'知ってもらう','ホームページを見る':'知ってもらう',
  '投稿を保存する':'常連・ファンを増やす','フォローする':'常連・ファンを増やす','コメントする':'常連・ファンを増やす','LINEに登録する':'常連・ファンを増やす',
  'DMで相談する':'問い合わせを増やす','予約する':'来店・予約を増やす','購入する':'商品を買ってもらう',
  '採用ページを見る':'採用につなげる','応募する':'採用につなげる','イベントに申し込む':'イベントに集める',
 };
 return goals[purpose]||'';
}

export function strategyPurposes(plan:{purposes?:string[];voice?:{cta:string};cta?:string;objective?:string;selections?:{goal:string}}){
 const aliases:Record<string,string[]>={
  '知ってもらう':['プロフィールを見る','フォローする'],
  '常連・ファンを増やす':['フォローする','投稿を保存する'],
  '問い合わせを増やす':['DMで相談する'],
  '来店・予約を増やす':['予約する'],
  '商品を買ってもらう':['購入する'],
  '採用につなげる':['採用ページを見る','応募する'],
  'イベントに集める':['イベントに申し込む'],
 };
 const raw=plan.purposes??(plan.voice?.cta||plan.cta||plan.selections?.goal||plan.objective||'').split(/\s*[/／]\s*/);
 return [...new Set(raw.filter(Boolean).flatMap(v=>aliases[v]||[v]))];
}

/** Free-form objectives remain objectives; only known legacy goals are migrated. */
export function persistedPurposes(plan:Parameters<typeof strategyPurposes>[0]){
 const known=['知ってもらう','常連・ファンを増やす','問い合わせを増やす','来店・予約を増やす','商品を買ってもらう','採用につなげる','イベントに集める'];
 return strategyPurposes({...plan,objective:known.includes(plan.objective||'')?plan.objective:''});
}
