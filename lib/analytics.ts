import { Metric } from "./model";
export function dailyTotal(
  metrics: Metric[],
  accountId: string,
  key: string,
  start: string,
  end: string,
) {
  const values = metrics.filter(
    (m) =>
      m.accountId === accountId &&
      !m.postId &&
      m.period === "day" &&
      m.key === key &&
      m.measuredOn >= start &&
      m.measuredOn <= end,
  );
  return values.length ? values.reduce((s, m) => s + m.value, 0) : null;
}
export function latestPostMetric(
  metrics: Metric[],
  postId: string,
  key: string,
) {
  return (
    metrics
      .filter(
        (m) => m.postId === postId && m.key === key && m.period === "lifetime",
      )
      .sort((a, b) => b.measuredOn.localeCompare(a.measuredOn))[0]?.value ??
    null
  );
}
export function saveRate(metrics: Metric[], postId: string) {
  const saved = latestPostMetric(metrics, postId, "saved");
  const reach = latestPostMetric(metrics, postId, "reach");
  return saved !== null && reach !== null && reach > 0
    ? (saved / reach) * 100
    : null;
}
