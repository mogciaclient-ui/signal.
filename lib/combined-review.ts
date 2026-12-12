import {combinedReport,combinedPostTotals,combinedDetail,combinedMonthComparison} from './combined-report';
import {reviewEvidence} from './review-evidence';
import {findAccountPlan} from './accounts';
import {profileContext} from './business-profile';
import {strategyBrief} from './strategy';
import {tiktokWatchMetrics} from './tiktok-account-insights';
import {insightWindow} from './instagram-account-insights';
import {AppError,type State} from './model';
export type CombinedMessage={role:'user'|'assistant';text:string};
export function combinedReviewContext(state:State,month:string,question:string,history:CombinedMessage[],activity:unknown[]=[]){
 insightWindow(month);
 const data=combinedReport(state,month),totals=combinedPostTotals(data),detail=combinedDetail(data),comparison=combinedMonthComparison(state,month);
 if(data.platforms.length<2)throw new AppError(409,'総合分析には2つ以上のSNS契約が必要です');
 const channels=data.accounts.map(({account,platform,report})=>{
  const plan=findAccountPlan(state,month,account.id);
  const evidence=reviewEvidence(state,account.id,month);
  return {platform,username:account.username,published:report.published,metrics:{reach:report.reach,views:report.views,likes:report.likes,comments:report.comments,shares:report.shares,saved:report.saved},themes:report.topics.slice(0,6),strategy:plan?JSON.parse(strategyBrief(plan)):null,posts:evidence.posts.slice(-6).map(item=>{const source=report.rows.find(r=>r.post.publishedAt===item.publishedAt&&r.post.title.slice(0,200)===item.title)?.post;return {...item,format:source?.format,placement:source?.placement||"feed"}}),...(platform==='tiktok'?{watchMetrics:report.rows.slice(-6).map(r=>({title:r.post.title.slice(0,100),format:r.post.format,publishedAt:r.post.publishedAt,...tiktokWatchMetrics(state.metrics,account.id,r.post.id,Date.now())}))}:{})};
 });
 if(!channels.some(c=>c.posts.length))throw new AppError(400,'選択した月の公開済み投稿がありません');
 const integratedAnalysis={
  rates:{reaction:detail.reactionRate,save:detail.saveRate,share:detail.shareRate,unit:'percent',denominator:'閲覧・再生数。反応の各項目も取得できた投稿だけで算出'},
  previousPeriod:{...comparison,note:'選択した期間に公開した投稿の最新累計を比較。今月なら前月も同じ日までに公開した投稿に限定。観測日数やSNS・形式の構成は異なるため、単純な成長率・悪化・原因を断定しない'},
  mostViewedPosts:detail.topPosts.map(r=>({platform:r.platform,title:r.post.title.slice(0,200),format:r.post.format,placement:r.post.placement||'feed',publishedAt:r.post.publishedAt,views:r.views,likes:r.likes,comments:r.comments,shares:r.shares,saved:r.saved})),
  formats:detail.formats,themes:detail.themes,platformContribution:totals.byPlatform,averages:detail.averages,platformPerformance:detail.platformPerformance,mostReactedPosts:detail.topReactions.map(r=>({platform:r.platform,title:r.post.title.slice(0,200),format:r.post.format,views:r.views,reactions:r.reactions,likes:r.likes,comments:r.comments,shares:r.shares})),
 };
 return {scope:'combined',month,integratedAnalysis,platform:data.platforms.join('・'),question,history,company:profileContext(state.workspace.profile),totals:{published:data.published,views:totals.views,likes:data.likes,comments:data.comments,shares:data.shares},channels,accountActivity:activity,
 task:'全SNSを横断して振り返り、日本語で短く回答する。formatがimage/carouselの投稿は写真投稿であり、視聴時間や完視聴率があっても動画と呼ばない。videoだけが動画。historyの過去回答が今回の投稿形式・観測データと違えば訂正する。accountActivityに実測のプロフィール閲覧・リンクタップがある場合はその数字を使い、一律に手動確認が必要と案内しない。問い合わせや応募など未取得の成果だけ確認を案内する。integratedAnalysisは総合レポート画面と同じ計算結果。反応率・保存率・シェア率はpercent単位で、再度100倍しない。previousPeriodで前月比較、mostViewedPostsでよく見られた投稿、formatsとthemesで内容の偏りを確認し、質問に関係する根拠を選んで次の改善案につなげる。取得対象本数knownが少ない指標を全投稿の実績と扱わない。再生の多さを応募・問い合わせへの効果と同一視しない。SNSごとの役割と組み合わせ、目的に沿った改善案を提案する。リーチと再生数を同じ指標として比較しない。延べ値をユニーク人数と扱わない。投稿別累計とアカウント全体の期間集計を混同しない。各SNSの目的が違う場合は分けて評価する。未取得・異なる観測日・投稿後日数の差を明示し、因果や成果を断定しない。保存、投稿、下書き作成、予定追加を実行したと言わない。提案は最大3つ、実行先のSNSを明示し、投稿や計画への反映はユーザーが行う。'};
}
