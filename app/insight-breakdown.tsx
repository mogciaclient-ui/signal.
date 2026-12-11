"use client";
import {useEffect,useState} from "react";
import type { Post, Metric } from "../lib/model";
import type { SocialPlatform } from "../lib/accounts";
import { contentFor, formatLabel, metricNames } from "../lib/social-content";
import { formatPerformance } from "../lib/insight-breakdown";
import { latestPostMetric } from "../lib/analytics";
import Link from "./social-link";

export default function InsightBreakdown({ posts, metrics, platform, range }: {
  posts: Post[];
  metrics: Metric[];
  platform: SocialPlatform;
  range: number;
}) {
  const key = contentFor(platform).rankingMetric;
  const metricLabel = key === "views" && platform === "tiktok" ? "再生数" : metricNames[key];
  const [now,setNow]=useState(0);
  useEffect(()=>{const frame=requestAnimationFrame(()=>setNow(Date.now()));return()=>cancelAnimationFrame(frame)},[posts,metrics,range]);
  const start = now - range * 86400000;
  const groups = formatPerformance(posts, metrics, key, start, now, platform);
  const ranked = posts.filter(p =>
    p.status === "published" && Date.parse(p.publishedAt || "") >= start &&
    Date.parse(p.publishedAt || "") <= now && latestPostMetric(metrics, p.id, key) !== null,
  ).sort((a, b) => latestPostMetric(metrics, b.id, key)! - latestPostMetric(metrics, a.id, key)!);
  const best = ranked[0];
  return <div className="two-column insight-breakdown">
    <section className="panel">
      <div className="section-title"><h2>投稿タイプを比較</h2></div>
      <p className="note">期間内に公開した投稿の最新累計 · 未取得は平均から除外</p>
      <div className="table-scroll"><table>
        <thead><tr><th>タイプ</th><th>投稿数</th><th>平均{metricLabel}</th><th>取得済み</th></tr></thead>
        <tbody>{groups.map(g => <tr key={g.format}>
          <td>{g.format === "story" ? "ストーリーズ" : formatLabel(platform, g.format as Post["format"])}</td>
          <td>{g.posts}</td>
          <td>{g.average === null ? "—" : g.average.toLocaleString("ja-JP", { maximumFractionDigits: 1 })}</td>
          <td>{g.measured}件</td>
        </tr>)}</tbody>
      </table></div>
      {!groups.length && <p className="muted">期間内の公開投稿はありません</p>}
    </section>
    <section className="panel">
      <h2>次の企画に活かす</h2>
      {best ? <>
        <p className="note">取得済み{ranked.length}件のうち、{metricLabel}が最も多い投稿</p>
        <h3>{best.title || "タイトル未設定"}</h3>
        <strong className="insight-best-value">
          {latestPostMetric(metrics, best.id, key)?.toLocaleString("ja-JP")}<small> {metricLabel}</small>
        </strong>
        <p>この投稿のテーマ・見せ方を参考に、次の企画で1つずつ条件を変えて比較しましょう</p>
        <Link href={`/insight?post=${best.id}`} className="button primary">投稿の数値を見る</Link>
        {" · "}<Link href="/review" className="button primary">振り返りに進む</Link>
      </> : <p className="muted">投稿データを同期すると、参考にする投稿を表示します</p>}
    </section>
  </div>;
}
