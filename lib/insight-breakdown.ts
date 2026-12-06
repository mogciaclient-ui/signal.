import type { Post, Metric } from "./model";
import { latestPostMetric } from "./analytics";
export function formatPerformance(posts: Post[], metrics: Metric[], key: string, start: number, end: number, platform?: "instagram" | "facebook" | "tiktok") {
  const groups = new Map<string, { posts: number; measured: number; total: number }>();
  for (const p of posts) {
    const timestamp = Date.parse(p.publishedAt || "");
    if (p.status !== "published" || !Number.isFinite(timestamp) || timestamp < start || timestamp > end) continue;
    const label = p.placement === "story" ? "story" : platform !== "facebook" && p.format === "carousel" ? "image" : p.format;
    const group = groups.get(label) || { posts: 0, measured: 0, total: 0 };
    group.posts++;
    const value = latestPostMetric(metrics, p.id, key);
    if (value !== null) { group.measured++; group.total += value; }
    groups.set(label, group);
  }
  return [...groups].map(([format, g]) => ({ format, ...g, average: g.measured ? g.total / g.measured : null }));
}
