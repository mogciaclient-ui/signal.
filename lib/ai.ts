import { findAccountPlan, platformName } from "./accounts";
import { createHash } from "node:crypto";
import {
  AppError,
  assertRole,
  demo,
  jstDay,
  type Actor,
  type AIResult,
  type AIOperation,
  type State,
} from "./model";
import { blankStrategy, planSlots, strategyBrief } from "./strategy";
import { withState } from "./store";
import {
  aiConfiguration,
  aiModels,
  completeAI,
  costUsd,
  type AICompletion,
} from "./ai-provider";
import { reviewEvidence } from "./review-evidence";
import { strategyEvidence } from "./strategy-evidence";
import {
  parseVariants,
  parseWriting,
  strategySchema,
  writingSchema,
  reviewSchema,
  draftSchema,
  parseDraft,
} from "./ai-schema";
const billingMonth = () => jstDay().slice(0, 7);
export function aiUsage(state: State) {
  const calls = (state.workspace.strategies || [])
    .flatMap((p) => p.aiRequests || [])
    .filter((r) => r.at.startsWith(billingMonth()));
  return {
    month: billingMonth(),
    requests: calls.length,
    spentOrReservedUsd: calls.reduce(
      (n, r) => n + (r.actualUsd ?? r.reservedUsd),
      0,
    ),
    budgetUsd: aiConfiguration().budgetUsd,
  };
}
export function reserveAI(
  state: State,
  actor: Actor,
  month: string,
  key: string,
  operation: AIOperation,
  deep: boolean,
  reservedUsd: number,
  accountId?: string,
) {
  assertRole(actor, ["owner", "editor"]);
  const plans = state.workspace.strategies || [];
  const calls = plans.flatMap((p) => p.aiRequests || []);
  for (const request of calls) {
    if (
      request.status === "running" &&
      Date.parse(request.at) <= Date.now() - 180_000
    )
      request.status = "failed";
  }
  if (
    calls.some(
      (r) => r.status === "running" && Date.parse(r.at) > Date.now() - 180_000,
    )
  )
    throw new AppError(409, "AIが生成中です。完了してから再試行してください。");
  const usage = aiUsage(state);
  if (
    usage.requests >= 20 ||
    usage.spentOrReservedUsd + reservedUsd > usage.budgetUsd
  )
    throw new AppError(
      429,
      "今月のAI利用上限に達しました。保存済みの案は引き続き使えます。",
    );
  if (
    deep &&
    calls.filter(
      (r) => r.at.startsWith(billingMonth()) && r.model === aiModels.deep,
    ).length >= 3
  )
    throw new AppError(429, "今月の深掘りは3回までです。");
  let plan = findAccountPlan(state, month, accountId);
  if (!plan) {
    plan = { ...blankStrategy(month), ...(accountId ? { accountId } : {}) };
    plans.push(plan);
    state.workspace.strategies = plans;
  }
  const request = {
    id: crypto.randomUUID(),
    key,
    at: new Date().toISOString(),
    status: "running" as const,
    operation,
    model: deep ? aiModels.deep : aiModels[operation],
    reservedUsd,
  };
  (plan.aiRequests ||= []).push(request);
  return request;
}
type Input = {
  operation: Exclude<AIOperation, "image">;
  month: string;
  revision?: number;
  accountId?: string;
  depth?: string;
  text?: string;
  instruction?: string;
  force?: boolean;
  slotId?: string;
  format?: "image" | "carousel";
};
type Services = {
  store: typeof withState;
  complete: typeof completeAI;
  ready: () => boolean;
};
export async function generateAI(
  actor: Actor,
  input: Input,
  services: Services = {
    store: withState,
    complete: completeAI,
    ready: () => aiConfiguration().ready,
  },
) {
  if (
    !["strategy", "rewrite", "review", "draft"].includes(input.operation) ||
    !/^20\d{2}-(0[1-9]|1[0-2])$/.test(input.month) ||
    ![undefined, "standard", "deep"].includes(input.depth)
  )
    throw new AppError(400, "AIリクエストの形式が正しくありません。");
  if (input.depth === "deep" && input.operation !== "strategy")
    throw new AppError(400, "深掘りはStrategyで選択してください。");
  if (
    (input.text !== undefined &&
      (typeof input.text !== "string" || input.text.length > 2200)) ||
    (input.instruction !== undefined &&
      (typeof input.instruction !== "string" || input.instruction.length > 300))
  )
    throw new AppError(400, "文章または修正指示が長すぎます。");
  if (input.operation === "rewrite" && !input.text?.trim())
    throw new AppError(400, "調整したい文章を入力してください。");
  const deep = input.depth === "deep",
    model = deep ? aiModels.deep : aiModels[input.operation];
  const claim = await services.store(actor, true, (s) => {
    assertRole(actor, ["owner", "editor"]);
    if (input.accountId && !s.accounts.some((a) => a.id === input.accountId))
      throw new AppError(403, "このアカウントにはアクセスできません。");
    const p =
      findAccountPlan(s, input.month, input.accountId) ||
      blankStrategy(input.month);
    if (input.operation === "strategy") {
      if (!p.objective || !p.audience || !p.offer || !p.pillars.length)
        throw new AppError(
          400,
          "目的・相手・価値や強み・発信テーマを入力して保存してください。",
        );
      if (p.monthlyPosts > 12)
        throw new AppError(
          400,
          "AI計画は月12件までです。手動の投稿枠は31件まで作れます。",
        );
      if (p.revision !== input.revision)
        throw new AppError(
          409,
          "計画が更新されています。再読み込みしてください。",
        );
    }
    const slot = input.slotId
      ? p.slots.find((s) => s.id === input.slotId)
      : undefined;
    if (input.operation === "draft" && input.slotId && !slot)
      throw new AppError(
        409,
        "投稿案が更新されています。Strategyから開き直してください。",
      );
    if (input.operation === "draft" && !slot && !input.text?.trim())
      throw new AppError(400, "投稿のテーマを入力してください。");
    if (
      input.operation === "draft" &&
      !["image", "carousel"].includes(input.format || "")
    )
      throw new AppError(400, "投稿形式を選択してください。");
    let evidence = strategyEvidence(
      s,
      input.accountId || null,
      p.monthlyPosts,
      Date.now(),
      demo(),
    );
    const review =
      input.operation === "review"
        ? reviewEvidence(s, input.accountId || null, input.month, demo())
        : undefined;
    if (review && !review.publishedCount)
      throw new AppError(
        400,
        "この月の実投稿データはまだありません。サンプルデータでは実績分析を行いません。",
      );
    if (review)
      evidence = {
        basis: "limited_data",
        observedPosts: review.publishedCount,
        comparablePosts: 0,
        spanDays: 0,
        reference: null,
      };
    const brief =
      input.operation === "review" && !p.updatedAt
        ? null
        : JSON.parse(strategyBrief(p));
    const context = {
      operation: input.operation,
      platform: platformName(s.accounts.find((a) => a.id === input.accountId)),
      slot: input.operation === "draft" ? slot : undefined,
      format: input.operation === "draft" ? input.format : undefined,
      brief,
      evidence: input.operation === "review" ? undefined : evidence,
      review,
      text: input.text || "",
      instruction: input.instruction || "",
      task:
        input.operation === "strategy"
          ? `認知・信頼・相談の3案を作成。各案に${p.monthlyPosts}件の投稿を用意し、各投稿の役割・要点・CTAを具体化。案ごとに異なる狙いと流れにし、同じタイトルを使い回さない。期待する変化は数字を含めず仮説として表現。実績が不足する場合は検証前と明記。根拠は入力された商材・相手・強みのどれと関係するかを説明。`
          : input.operation === "draft"
            ? `投稿案のタイトル・狙い・要点・CTAと月の方針から、投稿キャプションと各ページの見出し・本文・画像制作指示を作成。${input.format === "carousel" ? "2〜5ページのカルーセル" : "1ページのフィード"}。見出しは短く読みやすく。画像指示は文字・ロゴを含まない背景やイラストを具体的に記述。入力にない商品仕様・料金・実績は追加しない。`
            : input.operation === "rewrite"
              ? "元の事実・条件を変えず、指定に沿って自然な投稿文へ整える。実績・料金・事例を追加しない。"
              : "観測できる件数・期間・参考範囲だけを使い、断定せず改善仮説と次の検証を日本語で説明する。briefがnullなら保存済みの計画・目標は未設定。投稿数の初期値を目標として比較しない。提案する投稿数は今後の仮案と明記。captionTruncatedがtrueの投稿は末尾やCTAの有無を判断しない。",
    };
    const prompt = JSON.stringify(context),
      schema =
        input.operation === "strategy"
          ? strategySchema
          : input.operation === "draft"
            ? draftSchema
            : input.operation === "review"
              ? reviewSchema
              : writingSchema;
    const key = createHash("sha256")
      .update(
        JSON.stringify({
          version: 2,
          model,
          prompt,
          accountId: input.accountId || null,
        }),
      )
      .digest("hex");
    const cached = p.aiResults?.find((r) => r.key === key);
    if (cached && !input.force) {
      if (input.operation === "strategy" && p.ai?.id !== cached.id) {
        p.ai = {
          id: cached.id,
          generatedAt: cached.generatedAt,
          provider: "openai",
          model,
          fingerprint: createHash("sha256")
            .update(strategyBrief(p))
            .digest("hex"),
          accountId: input.accountId || null,
          evidence: cached.evidence,
          variants: cached.variants!,
        };
        p.revision++;
        p.updatedAt = new Date().toISOString();
      }
      return { cached, usage: aiUsage(s), plan: p };
    }
    if (!services.ready())
      throw new AppError(
        503,
        "OpenAI APIキーが未設定です。安全な登録先に設定してください。",
      );
    const inputUpper =
      Buffer.byteLength(prompt + JSON.stringify(schema), "utf8") + 8192;
    if (inputUpper > 42000)
      throw new AppError(
        400,
        "AIへ送る情報が多すぎます。入力を短くしてください。",
      );
    const request = reserveAI(
      s,
      actor,
      input.month,
      key,
      input.operation,
      deep,
      costUsd(model, inputUpper, input.operation === "rewrite" ? 3000 : 12000),
      input.accountId,
    );
    return {
      request,
      prompt,
      schema,
      evidence,
      revision: p.revision,
      count: p.monthlyPosts,
      fingerprint: createHash("sha256").update(strategyBrief(p)).digest("hex"),
    };
  });
  if ("cached" in claim)
    return {
      result: claim.cached,
      usage: claim.usage,
      plan: claim.plan,
      cached: true,
    };
  let completion: AICompletion | undefined;
  try {
    completion = await services.complete(
      input.operation,
      deep,
      claim.prompt,
      claim.schema,
    );
    const actual = costUsd(
      model,
      completion.inputTokens,
      completion.outputTokens,
    );
    const result: AIResult = {
      accountId: input.accountId || null,
      id: claim.request.id,
      key: claim.request.key,
      operation: input.operation,
      model,
      generatedAt: new Date().toISOString(),
      evidence: claim.evidence,
      ...(input.operation === "strategy"
        ? { variants: parseVariants(completion.value, claim.count) }
        : input.operation === "draft"
          ? { draft: parseDraft(completion.value, input.format === "carousel") }
          : {
              text: parseWriting(
                completion.value,
                input.operation === "review" ? 6000 : 2200,
              ),
            }),
    };
    return await services.store(actor, true, (s) => {
      assertRole(actor, ["owner", "editor"]);
      const p = findAccountPlan(s, input.month, input.accountId)!;
      const request = p.aiRequests!.find((r) => r.id === claim.request.id)!;
      Object.assign(request, {
        status: "success",
        actualUsd: actual,
        inputTokens: completion!.inputTokens,
        outputTokens: completion!.outputTokens,
      });
      if (input.operation === "strategy" && p.revision !== claim.revision) {
        request.status = "failed";
        return {
          stale: true,
          result: null,
          usage: aiUsage(s),
          plan: p,
          cached: false,
        };
      }
      p.aiResults = [result, ...(p.aiResults || [])].slice(0, 30);
      if (input.operation === "strategy") {
        p.ai = {
          id: result.id,
          generatedAt: result.generatedAt,
          provider: "openai",
          model,
          fingerprint: claim.fingerprint,
          accountId: input.accountId || null,
          evidence: claim.evidence,
          variants: result.variants!,
        };
        p.revision++;
        p.updatedAt = result.generatedAt;
      }
      return { result, usage: aiUsage(s), plan: p, cached: false };
    });
  } catch (error) {
    await services.store(actor, true, (s) => {
      const r = findAccountPlan(
        s,
        input.month,
        input.accountId,
      )?.aiRequests?.find((r) => r.id === claim.request.id);
      if (r) {
        r.status = "failed";
        if (
          completion &&
          Number.isFinite(completion.inputTokens) &&
          Number.isFinite(completion.outputTokens) &&
          completion.inputTokens >= 0 &&
          completion.outputTokens >= 0
        ) {
          r.actualUsd = costUsd(
            model,
            completion.inputTokens,
            completion.outputTokens,
          );
          r.inputTokens = completion.inputTokens;
          r.outputTokens = completion.outputTokens;
        }
      }
    });
    if (error instanceof AppError) throw error;
    throw new AppError(
      502,
      "AI生成が完了しませんでした。保存した計画は維持されています。",
    );
  }
}
export function selectAI(
  s: State,
  a: Actor,
  input: {
    month: string;
    revision: number;
    aiId: string;
    kind: string;
    accountId?: string;
  },
) {
  assertRole(a, ["owner", "editor"]);
  if (input.accountId && !s.accounts.some((a) => a.id === input.accountId))
    throw new AppError(403, "このアカウントにはアクセスできません。");
  const p = findAccountPlan(s, input.month, input.accountId);
  if (!p?.ai || p.ai.id !== input.aiId || p.revision !== input.revision)
    throw new AppError(
      409,
      "AI案または計画が更新されています。再読み込みしてください。",
    );
  const variant = p.ai.variants.find((v) => v.kind === input.kind);
  if (!variant) throw new AppError(400, "採用する案を選んでください。");
  p.slots = planSlots(p).map((slot, i) => ({
    ...slot,
    theme: variant.posts[i].theme,
    title: variant.posts[i].title,
    format: variant.posts[i].format,
    note: `狙い：${variant.posts[i].purpose}\n要点：\n${variant.posts[i].points.map((x) => `・${x}`).join("\n")}\nCTA：${variant.posts[i].cta}`,
  }));
  p.ai.selected = variant.kind;
  p.revision++;
  p.updatedAt = new Date().toISOString();
  return p;
}
