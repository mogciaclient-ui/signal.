import { assertContentEditor } from "./model";
import { createHash } from "node:crypto";
import { Actor, AppError, ReviewAction, State } from "./model";
import { accountPlatform, findAccountPlan } from "./accounts";
import { blankStrategy } from "./strategy";
import { hypothesisMetrics, newHypothesis } from "./strategy-hypotheses";
export function nextMonth(month: string) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month) || month === "2099-12")
    throw new AppError(400, "振り返る月を確認してください。");
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
}
function text(v: unknown, max: number) {
  if (typeof v !== "string" || !v.trim() || v.length > max)
    throw new AppError(400, "振り返りの入力内容を確認してください。");
  return v.trim();
}
export function reviewActions(
  value: unknown,
  platform: ReturnType<typeof accountPlatform>,
  ai = false,
): ReviewAction[] {
  if (!Array.isArray(value) || value.length > 6)
    throw new AppError(400, "改善案は6件までです。");
  const ids = new Set<string>();
  return value.map((v) => {
    if (!v || typeof v !== "object")
      throw new AppError(400, "改善案の形式を確認してください。");
    const id = ai ? crypto.randomUUID() : text(v.id, 36);
    if (
      !/^[a-f\d-]{36}$/i.test(id) ||
      ids.has(id) ||
      !["continue", "adjust", "stop"].includes(v.decision)
    )
      throw new AppError(400, "改善案のID・判断を確認してください。");
    ids.add(id);
    if (!hypothesisMetrics(platform).some((m) => m.value === v.metric))
      throw new AppError(400, "このSNSで検証できる指標を選択してください。");
    return {
      id,
      title: text(v.title, 300),
      decision: v.decision,
      metric: v.metric,
      criterion: text(v.criterion, 600),
    };
  });
}
function scope(state: State, actor: Actor, input: Record<string, unknown>) {
  assertContentEditor(actor);
  const month = text(input.month, 7);
  nextMonth(month);
  const accountId = text(input.accountId, 36);
  const account = state.accounts.find((a) => a.id === accountId);
  if (!account)
    throw new AppError(403, "このアカウントにはアクセスできません。");
  return { month, accountId, platform: accountPlatform(account) };
}
export function saveMonthlyReview(
  state: State,
  actor: Actor,
  input: Record<string, unknown>,
) {
  const { month, accountId, platform } = scope(state, actor, input);
  let plan = findAccountPlan(state, month, accountId);
  if (input.revision !== (plan?.review?.revision || 0))
    throw new AppError(
      409,
      "振り返りが更新されています。再読み込みしてください。",
    );
  const actions = reviewActions(input.actions, platform);
  const summary = text(input.summary, 6000);
  const sourceAIId =
    typeof input.sourceAIId === "string" ? input.sourceAIId : undefined;
  if (
    sourceAIId &&
    sourceAIId !== plan?.review?.sourceAIId &&
    !plan?.aiResults?.some(
      (r) =>
        r.id === sourceAIId &&
        r.operation === "review" &&
        r.accountId === accountId,
    )
  )
    throw new AppError(400, "元のAI振り返りを確認してください。");
  if (!plan) {
    plan = { ...blankStrategy(month), accountId };
    (state.workspace.strategies ||= []).push(plan);
  }
  plan.review = {
    revision: (plan.review?.revision || 0) + 1,
    summary,
    actions,
    ...(sourceAIId ? { sourceAIId } : {}),
    updatedAt: new Date().toISOString(),
  };
  return plan.review;
}
export function handoffReview(
  state: State,
  actor: Actor,
  input: Record<string, unknown>,
) {
  const { month, accountId, platform } = scope(state, actor, input);
  const source = findAccountPlan(state, month, accountId),
    review = source?.review;
  if (!review || input.reviewRevision !== review.revision)
    throw new AppError(409, "振り返りを保存して再読み込みしてください。");
  const ids = input.actionIds;
  if (
    !Array.isArray(ids) ||
    ids.length > 6 ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !review.actions.some((a) => a.id === id))
  )
    throw new AppError(400, "引き継ぐ改善案を確認してください。");
  const targetMonth = nextMonth(month);
  const target = findAccountPlan(state, targetMonth, accountId);
  const id = createHash("sha256")
    .update(
      JSON.stringify({
        accountId,
        month,
        revision: review.revision,
        ids: [...ids].sort(),
      }),
    )
    .digest("hex");
  if (target?.reviewInputs?.some((r) => r.id === id))
    return { plan: target, existing: true };
  if (input.targetRevision !== (target?.revision || 0))
    throw new AppError(
      409,
      "翌月の計画が更新されています。再読み込みしてください。",
    );
  if ((target?.reviewInputs?.length || 0) >= 24)
    throw new AppError(400, "翌月への引き継ぎは24回までです。");
  // Action IDs survive edits: never re-add an existing test on a retry/revised review.
  const added = new Set(
    target?.reviewInputs?.flatMap((r) => r.actions.map((a) => a.id)) || [],
  );
  const actions = review.actions.filter((a) => ids.includes(a.id));
  const hypotheses = actions
    .filter((a) => a.decision !== "stop" && !added.has(a.id))
    .map((a) => ({
      ...newHypothesis(platform, targetMonth),
      title: a.title,
      metric: a.metric,
      criterion: a.criterion,
    }));
  if ((target?.hypotheses?.length || 0) + hypotheses.length > 12)
    throw new AppError(
      400,
      "翌月の仮説が12件を超えます。引き継ぐ改善案を減らしてください。",
    );
  const plan = target || {
    ...blankStrategy(targetMonth),
    ...(source?.voice?{voice:structuredClone(source.voice)}:{}),
    ...(source?.cadence?{cadence:structuredClone(source.cadence)}:{}),
    accountId,
    objective: source!.objective,
    audience: source!.audience,
    offer: source!.offer,
    cta: source!.cta,
    notes: source!.notes,
    pillars: [...source!.pillars],
    monthlyPosts: source!.monthlyPosts,
    ...(source!.selections
      ? { selections: { ...structuredClone(source!.selections), events: [] } }
      : {}),
  };
  plan.reviewInputs = [
    ...(plan.reviewInputs || []),
    {
      id,
      sourceMonth: month,
      reviewRevision: review.revision,
      summary: review.summary,
      actions: structuredClone(actions),
      ...(review.sourceAIId ? { sourceAIId: review.sourceAIId } : {}),
      at: new Date().toISOString(),
    },
  ];
  plan.hypotheses = [...(plan.hypotheses || []), ...hypotheses];
  plan.revision++;
  plan.updatedAt = new Date().toISOString();
  delete plan.ai;
  if (!target) (state.workspace.strategies ||= []).push(plan);
  return { plan, existing: false };
}
