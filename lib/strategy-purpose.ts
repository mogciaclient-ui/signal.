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
