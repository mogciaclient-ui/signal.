import type { State, StrategyEvidence } from "./model";

export function strategyEvidence(state: State, accountId: string | null, monthlyPosts: number, now = Date.now(), sampleData = false): StrategyEvidence {
  if (!accountId || sampleData) return {basis:"hypothesis",observedPosts:0,comparablePosts:0,spanDays:0,reference:null};
  const posts = state.posts.filter(p => p.accountId===accountId && !p.deletedAt && p.status==="published" && p.publishedAt && Date.parse(p.publishedAt)<=now && Date.parse(p.publishedAt)>=now-90*86400000 && !/テスト|検証|\btest\b/i.test(p.title));
  const comparable = posts.flatMap(p => {
    const published = Date.parse(p.publishedAt!);
    // Only comparable seven-day lifetime observations, not arbitrary-aged totals.
    const values=state.metrics.filter(m=>m.postId===p.id&&m.accountId===accountId&&m.key==="reach"&&m.period==="lifetime"&&Number.isFinite(m.value)&&m.value>=0&&Date.parse(m.capturedAt)>=published+7*86400000&&Date.parse(m.capturedAt)<=published+9*86400000&&Date.parse(m.capturedAt)<=now).sort((a,b)=>a.capturedAt.localeCompare(b.capturedAt));
    return values.length?[{published,value:values[0].value}]:[];
  });
  const spanDays=comparable.length?Math.floor((Math.max(...comparable.map(p=>p.published))-Math.min(...comparable.map(p=>p.published)))/86400000):0;
  const sufficient=comparable.length>=12&&spanDays>=28;
  const sorted=comparable.map(p=>p.value).sort((a,b)=>a-b);
  const quantile=(q:number)=>sorted[Math.floor((sorted.length-1)*q)];
  return {basis:sufficient?"historical_reference":posts.length?"limited_data":"hypothesis",observedPosts:posts.length,comparablePosts:comparable.length,spanDays,reference:sufficient?{metric:"reach",low:Math.round(quantile(.25)*monthlyPosts),high:Math.round(quantile(.75)*monthlyPosts),horizonDays:7}:null};
}
