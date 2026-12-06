import { AppError, type StrategyHypothesis, type State } from "./model";
import { contentFor, metricNames } from "./social-content";
import type { SocialPlatform } from "./accounts";
export const hypothesisStatuses = {
  planned: "検証前",
  observing: "検証中",
  supported: "支持された",
  rejected: "支持されなかった",
  inconclusive: "判断できず",
};
export const hypothesisDecisions = {
  pending: "未決定",
  continue: "続ける",
  adjust: "調整して試す",
  stop: "やめる",
};
export function hypothesisMetrics(platform: SocialPlatform) {
  const keys = contentFor(platform).checkMetrics.filter(
    (k) =>
      ![
        "manual_watch_time",
        "manual_completion",
        ...(platform === "facebook" ? ["reach"] : []),
      ].includes(k),
  );
  const extra =
    platform === "instagram"
      ? ["saved_rate", "share_rate"]
      : platform === "tiktok"
        ? ["share_rate", "comment_rate"]
        : [];
  return [...keys, ...extra].map((value) => ({
    value,
    label:
      value === "saved_rate"
        ? "保存率（保存 ÷ リーチ）"
        : value === "share_rate"
          ? platform === "tiktok"
            ? "シェア率（シェア ÷ 再生）"
            : "シェア率（シェア ÷ リーチ）"
          : value === "comment_rate"
            ? "コメント率（コメント ÷ 再生）"
            : value === "views" && platform === "tiktok"
              ? "再生数"
              : metricNames[value] || value,
  }));
}
export function newHypothesis(
  platform: SocialPlatform,
  month: string,
  index = 0,
): StrategyHypothesis {
  const templates =
    platform === "instagram"
      ? [
          "表紙で読むメリットを伝えると、保存につながるか",
          "最後のページで共有を促すと、シェアにつながるか",
        ]
      : platform === "facebook"
        ? [
            "具体的な問いかけを添えると、コメントにつながるか",
            "利用場面を説明すると、シェアにつながるか",
          ]
        : [
            "冒頭で結論を見せると、再生につながるか",
            "実演を加えると、シェアにつながるか",
          ];
  return {
    id: crypto.randomUUID(),
    title: templates[index % templates.length],
    metric:
      platform === "instagram"
        ? "saved_rate"
        : platform === "facebook"
          ? "comments"
          : "views",
    criterion:
      "同じ観測期間・近いテーマの投稿と比べる。比較できない場合は「判断できず」とする。",
    dueDate: `${month}-${new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()}`,
    status: "planned",
    result: "",
    decision: "pending",
    basis: "hypothesis",
    referencePostIds: [],
    updatedAt: null,
  };
}
function text(v: unknown, max: number) {
  if (typeof v !== "string" || v.length > max)
    throw new AppError(400, "仮説の入力内容を確認してください。");
  return v.trim();
}
export function validateHypotheses(
  value: unknown,
  platform: SocialPlatform,
  month: string,
  state: State,
  accountId?: string,
  old: StrategyHypothesis[] = [],
): StrategyHypothesis[] {
  if (!Array.isArray(value) || value.length > 12)
    throw new AppError(400, "仮説は月12件までです。");
  const ids = new Set<string>(),
    metrics = hypothesisMetrics(platform).map((m) => m.value);
  return value.map((v) => {
    if (!v || typeof v !== "object")
      throw new AppError(400, "仮説の形式を確認してください。");
    const id = text(v.id, 36);
    if (!/^[a-f\d-]{36}$/i.test(id) || ids.has(id))
      throw new AppError(400, "仮説IDを確認してください。");
    ids.add(id);
    const metric = text(v.metric, 80);
    if (!metrics.includes(metric))
      throw new AppError(400, "このSNSで検証できる指標を選んでください。");
    const title = text(v.title, 300),
      criterion = text(v.criterion, 600),
      result = text(v.result, 1500),
      dueDate = text(v.dueDate, 10);
    if (
      !title ||
      !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) ||
      !dueDate.startsWith(month + "-") ||
      !Number.isFinite(Date.parse(dueDate)) ||
      new Date(dueDate).toISOString().slice(0, 10) !== dueDate
    )
      throw new AppError(400, "仮説の内容・確認日を入力してください。");
    if (
      !Object.hasOwn(hypothesisStatuses, v.status) ||
      !Object.hasOwn(hypothesisDecisions, v.decision) ||
      !["hypothesis", "manual", "posts"].includes(v.basis)
    )
      throw new AppError(400, "仮説の状態・判断・根拠を選んでください。");
    if (
      !Array.isArray(v.referencePostIds) ||
      v.referencePostIds.length > 10 ||
      new Set(v.referencePostIds).size !== v.referencePostIds.length ||
      v.referencePostIds.some(
        (id: unknown) =>
          !state.posts.some(
            (p) =>
              p.id === id &&
              p.accountId === accountId &&
              !p.deletedAt && p.status === "published",
          ),
      )
    )
      throw new AppError(
        400,
        "同じアカウントの公開済み投稿を参照してください。",
      );
    if (v.basis === "posts" && !v.referencePostIds.length)
      throw new AppError(400, "根拠にする投稿を選んでください。");
    if (v.basis !== "posts" && v.referencePostIds.length)
      throw new AppError(
        400,
        "参照投稿を使う場合は根拠を「投稿データ」にしてください。",
      );
    const final = ["supported", "rejected", "inconclusive"].includes(v.status);
    if (final && !result)
      throw new AppError(
        400,
        "結果の根拠、または判断できない理由を記入してください。",
      );
    if (
      ["supported", "rejected"].includes(v.status) &&
      (v.basis === "hypothesis" || !criterion)
    )
      throw new AppError(
        400,
        "判定基準と、投稿データまたは手動確認の根拠が必要です。",
      );
    if (!final && v.decision !== "pending")
      throw new AppError(400, "結果を記録してから次の判断を選んでください。");
    const item = {
      id,
      title,
      metric,
      criterion,
      dueDate,
      status: v.status,
      result,
      decision: v.decision,
      basis: v.basis,
      referencePostIds: [...v.referencePostIds],
      updatedAt: null,
    } as StrategyHypothesis;
    const previous = old.find((h) => h.id === id);
    const comparable = (h: StrategyHypothesis) =>
      JSON.stringify({ ...h, updatedAt: null });
    item.updatedAt =
      previous &&
      previous.updatedAt &&
      comparable(previous) === comparable(item)
        ? previous.updatedAt
        : new Date().toISOString();
    return item;
  });
}
