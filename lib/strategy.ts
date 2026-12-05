import { assertContentEditor } from "./model";
import { validateSelections, selectionBrief } from "./strategy-selections";
import { validateHypotheses } from "./strategy-hypotheses";
import { contentFor } from "./social-content";
import {
  findAccountPlan,
  accountPlatform,
  type SocialPlatform,
} from "./accounts";
import { Actor, AppError, State, StrategyPlan, jstDay } from "./model";

export function strategyBrief(
  plan: Pick<
    StrategyPlan,
    | "month"
    | "objective"
    | "audience"
    | "offer"
    | "pillars"
    | "monthlyPosts"
    | "cta"
    | "notes"
    | "selections"
    | "reviewInputs"
  >,
) {
  return JSON.stringify({
    month: plan.month,
    objective: plan.objective,
    audience: plan.audience,
    offer: plan.offer,
    pillars: plan.pillars,
    monthlyPosts: plan.monthlyPosts,
    cta: plan.cta,
    notes: plan.notes,
    ...(plan.reviewInputs?.length ? { reviewInputs: plan.reviewInputs } : {}),
    ...(plan.selections ? { selections: plan.selections } : {}),
  });
}

export function blankStrategy(month = jstDay().slice(0, 7)): StrategyPlan {
  return {
    month,
    revision: 0,
    objective: "",
    audience: "",
    offer: "",
    pillars: [],
    monthlyPosts: 4,
    cta: "",
    notes: "",
    slots: [],
    updatedAt: null,
  };
}
function text(value: unknown, max: number) {
  if (typeof value !== "string" || value.length > max)
    throw new AppError(400, "入力内容が長すぎるか、形式が正しくありません。");
  return value.trim();
}
function month(value: unknown): string {
  if (typeof value !== "string" || !/^(20\d{2})-(0[1-9]|1[0-2])$/.test(value))
    throw new AppError(400, "計画する月を選んでください。");
  return value;
}
export function saveStrategy(
  state: State,
  actor: Actor,
  input: Record<string, unknown>,
) {
  assertContentEditor(actor);
  const key = month(input.month);
  const plans = state.workspace.strategies || [];
  const accountId =
    typeof input.accountId === "string" ? input.accountId : undefined;
  if (accountId && !state.accounts.some((a) => a.id === accountId))
    throw new AppError(403, "このアカウントにはアクセスできません。");
  const old = findAccountPlan(state, key, accountId);
  if (input.revision !== (old?.revision || 0))
    throw new AppError(
      409,
      "この計画は別の画面で更新されています。再読み込みして確認してください。",
    );
  if (
    !Number.isInteger(input.monthlyPosts) ||
    Number(input.monthlyPosts) < 1 ||
    Number(input.monthlyPosts) > 31
  )
    throw new AppError(400, "月の投稿数は1〜31件で設定してください。");
  if (
    !Array.isArray(input.pillars) ||
    input.pillars.length > 6 ||
    !Array.isArray(input.slots) ||
    input.slots.length > 31
  )
    throw new AppError(400, "発信テーマは6件、投稿枠は31件までです。");
  const platform = accountPlatform(
    state.accounts.find((a) => a.id === accountId),
  );
  const selections =
    input.selections === undefined
      ? old?.selections
      : validateSelections(input.selections, platform, key);
  const brief = selections ? selectionBrief(selections) : input;
  const hypotheses =
    input.hypotheses === undefined
      ? old?.hypotheses
      : validateHypotheses(
          input.hypotheses,
          platform,
          key,
          state,
          accountId,
          old?.hypotheses,
        );
  const ids = new Set<string>();
  const plan: StrategyPlan = {
    month: key,
    ...(accountId ? { accountId } : {}),
    revision: (old?.revision || 0) + 1,
    objective: text(brief.objective, 500),
    audience: text(brief.audience, 1000),
    offer: text(brief.offer, 1000),
    cta: text(brief.cta, 500),
    notes: text(brief.notes, 2000),
    pillars: (brief.pillars as unknown[])
      .map((p) => text(p, 120))
      .filter(Boolean),
    ...(selections ? { selections } : {}),
    ...(hypotheses ? { hypotheses } : {}),
    monthlyPosts: Number(input.monthlyPosts),
    slots: input.slots.map((value: unknown) => {
      if (!value || typeof value !== "object")
        throw new AppError(400, "投稿枠の形式が正しくありません。");
      const slot = value as Record<string, unknown>;
      const id = text(slot.id, 36),
        date = text(slot.date, 10);
      if (!/^[a-f\d-]{36}$/i.test(id) || ids.has(id))
        throw new AppError(400, "投稿枠のIDが正しくありません。");
      ids.add(id);
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !date.startsWith(key + "-") ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date
      )
        throw new AppError(400, "投稿日は計画月の有効な日付を選んでください。");
      if (
        !contentFor(
          accountPlatform(state.accounts.find((a) => a.id === accountId)),
        ).formats.includes(slot.format as "image" | "carousel" | "video")
      )
        throw new AppError(400, "投稿形式を選んでください。");
      return {
        id,
        date,
        theme: text(slot.theme, 120),
        title: text(slot.title, 200),
        format: slot.format as "image" | "carousel" | "video",
        note: text(slot.note, 1000),
      };
    }),
    updatedAt: new Date().toISOString(),
  };
  if (old?.legacyBrief) plan.legacyBrief = old.legacyBrief;
  else if (selections && old?.updatedAt && !old.selections)
    plan.legacyBrief = {
      objective: old.objective,
      audience: old.audience,
      offer: old.offer,
      pillars: old.pillars.slice(),
      cta: old.cta,
      notes: old.notes,
    };
  // AI results and usage are server-owned. Clients cannot invent provenance or
  // reset the generation limit through ordinary plan saves.
  if (old?.review) plan.review = old.review;
  if (old?.reviewInputs) plan.reviewInputs = old.reviewInputs;
  if (old?.campaigns) plan.campaigns = old.campaigns;
  if (old?.aiRequests) plan.aiRequests = old.aiRequests;
  if (old?.aiResults) plan.aiResults = old.aiResults;
  if (old?.ai && strategyBrief(old) === strategyBrief(plan)) plan.ai = old.ai;
  state.workspace.strategies = [...plans.filter((p) => p !== old), plan];
  return plan;
}
export function planSlots(
  plan: StrategyPlan,
  today = jstDay(),
  platform: SocialPlatform = "instagram",
): StrategyPlan["slots"] {
  month(plan.month);
  if (
    !plan.objective.trim() ||
    !plan.audience.trim() ||
    !plan.pillars.some((p) => p.trim())
  )
    throw new AppError(
      400,
      "目的・届けたい相手・発信テーマを入力してください。",
    );
  if (
    !Number.isInteger(plan.monthlyPosts) ||
    plan.monthlyPosts < 1 ||
    plan.monthlyPosts > 31
  )
    throw new AppError(400, "月の投稿数は1〜31件です。");
  if (plan.selections && !plan.selections.formats.length)
    throw new AppError(400, "使う形式を1つ以上選んでください。");
  const [year, m] = plan.month.split("-").map(Number);
  const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const first = today.startsWith(plan.month + "-") ? Number(today.slice(8)) : 1;
  const themes = plan.pillars.filter((p) => p.trim());
  const angles = [
    "よくある疑問に答える",
    "選ぶときのポイントを伝える",
    "具体例や使い方を紹介する",
    "サービス・商品の案内をする",
  ];
  return Array.from({ length: plan.monthlyPosts }, (_, i) => ({
    id: crypto.randomUUID(),
    date: `${plan.month}-${String(first + Math.floor((i * (last - first + 1)) / plan.monthlyPosts)).padStart(2, "0")}`,
    theme: themes[i % themes.length],
    title: `${themes[i % themes.length]}｜${angles[i % angles.length]}`,
    format: plan.selections?.formats.length
      ? plan.selections.formats[i % plan.selections.formats.length]
      : platform === "tiktok"
        ? ("video" as const)
        : platform === "facebook"
          ? (["image", "carousel", "video"] as const)[i % 3]
          : i % 2
            ? ("carousel" as const)
            : ("image" as const),
    note: "",
  }));
}
