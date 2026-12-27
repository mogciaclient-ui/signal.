import {memoLeaseActive,memoLeaseMs} from "./production-memo";
import {postPerformance} from "./post-performance";
import {assertWorkspaceContract} from './kagimo-contract';
import { classificationEvidence } from "./post-classification";
import { editorialSlots, relatedPost } from "./editorial-plan";
import { profileContext } from "./business-profile";
import { assertContentEditor } from "./model";
import { reviewActions } from "./review-handoff";
import { selectionReady } from "./strategy-selections";
import { hypothesisMetrics, newHypothesis } from "./strategy-hypotheses";
import { contentFor } from "./social-content";
import { findAccountPlan, plansForAccount, platformName, accountPlatform } from "./accounts";
import { createHash } from "node:crypto";
import {
  AppError,
  demo,
  jstDay,
  type Actor,
  type AIResult,
  type AIOperation,
  type State,
} from "./model";
import { blankStrategy, strategyBrief } from "./strategy";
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
  strategySchemaFor,
  videoDraftSchema,
  parseVideoDraft,
  writingSchema,
  reviewSchemaFor,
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
    requests: calls.filter(r=>!(r.operation==="brief"&&r.status==="failed")).length,
    remainingRequests:Math.max(0,20-calls.filter(r=>!(r.operation==="brief"&&r.status==="failed")).length),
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
  assertContentEditor(actor);
  const plans = state.workspace.strategies || [];
  const calls = plans.flatMap((p) => p.aiRequests || []);
  const now=Date.now(),jobs=[...plans,...state.posts].flatMap(p=>p.productionMemoJob?[p.productionMemoJob]:[]);
  const running=(request:typeof calls[number])=>{
    if(request.status!=="running")return false;
    if(request.operation!=="brief")return Date.parse(request.at)>now-180_000;
    const job=jobs.find(j=>j.requestId===request.id);
    return job?memoLeaseActive(job,now):Date.parse(request.at)>now-memoLeaseMs;
  };
  for(const request of calls)if(request.status==="running"&&!running(request)){
    request.status="failed";
    const job=jobs.find(j=>j.requestId===request.id);
    if(job&&["queued","running"].includes(job.status)){job.status="failed";job.error="制作メモの処理が中断されました。もう一度作成してください";job.finishedAt=new Date().toISOString()}
  }
  if(calls.some(running))throw new AppError(409,"AIが生成中です。完了してから再試行してください。");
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
  let plan = operation === "profile" ? plans.find(p=>p.profileLedger && p.month===month) : findAccountPlan(state, month, accountId);
  if (!plan) {
    plan = { ...blankStrategy(month), ...(operation === "profile" ? {profileLedger:true as const} : {}), ...(accountId ? { accountId } : {}) };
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
  analysisPostId?:string;
  operation: Exclude<AIOperation, "image">;
  month: string;
  revision?: number;
  accountId?: string;
  depth?: string;
  text?: string;
  instruction?: string;
  force?: boolean;
  slotId?: string;
  campaignId?: string;
  format?: "image" | "carousel" | "video";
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
      (typeof input.text !== "string" || input.text.length > (input.operation === "draft" ? 6000 : 2200))) ||
    (input.instruction !== undefined &&
      (typeof input.instruction !== "string" || input.instruction.length > 300))
  )
    throw new AppError(400, "文章または修正指示が長すぎます。");
  if (input.operation === "rewrite" && !input.text?.trim())
    throw new AppError(400, "調整したい文章を入力してください。");
  const deep = input.depth === "deep",
    model = deep ? aiModels.deep : aiModels[input.operation];
  const claim = await services.store(actor, true, (s) => {
    assertContentEditor(actor);
    if (input.accountId && !s.accounts.some((a) => a.id === input.accountId))
      throw new AppError(403, "このアカウントにはアクセスできません。");
    const focused=input.analysisPostId?s.posts.find(p=>p.id===input.analysisPostId&&p.accountId===input.accountId&&!p.deletedAt&&p.status==="published"&&p.publishedAt&&jstDay(new Date(p.publishedAt)).startsWith(input.month)):undefined;
    if(input.analysisPostId&&(!focused||input.operation!=="review"))throw new AppError(400,"分析する公開済みの投稿を確認してください");
    const platform = accountPlatform(
      s.accounts.find((a) => a.id === input.accountId),
    );
    const content = contentFor(platform);
    const p =
      findAccountPlan(s, input.month, input.accountId) ||
      blankStrategy(input.month);
    if (input.operation === "strategy") {
      if (!selectionReady(p))
        throw new AppError(
          400,
          "目的・業種・届けたい相手・強み・発信テーマを選んで保存してください。",
        );
      if (p.monthlyPosts > 31)
        throw new AppError(
          400,
          "AI計画は月31件までです。",
        );
      if (p.revision !== input.revision)
        throw new AppError(
          409,
          "計画が更新されています。再読み込みしてください。",
        );
    }
    const allowedFormats = p.selections?.formats.length
      ? p.selections.formats
      : content.formats;
    const campaign = input.campaignId
      ? (s.workspace.strategies || [])
          .flatMap((p) => p.campaigns || [])
          .find((c) => c.id === input.campaignId)
      : undefined;
    if (
      input.campaignId &&
      (!["draft","rewrite"].includes(input.operation) ||
        !campaign ||
        campaign.month !== input.month ||
        !campaign.targets.some(
          (t) => t.accountId === input.accountId && (input.operation === "rewrite" || t.format === input.format || (t.format !== "video" && input.format !== "video" && ["image","carousel"].includes(input.format || ""))),
        ))
    )
      throw new AppError(400, "共通企画と展開先を確認してください。");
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
      !content.formats.includes(input.format as "image" | "carousel" | "video")
    )
      throw new AppError(400, "投稿形式を選択してください。");
    let evidence = strategyEvidence(
      s,
      input.accountId || null,
      p.monthlyPosts,
      Date.now(),
      demo(),
    );
    if (platform === "tiktok")
      evidence = {
        ...evidence,
        comparablePosts: 0,
        reference: null,
        basis: evidence.observedPosts ? "limited_data" : "hypothesis",
      };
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
    // Keep historical handoff snapshots in storage, but send a bounded latest
    // summary and deduplicated actions so repeated transfers do not grow prompts.
    if (brief?.reviewInputs?.length) {
      const inputs = p.reviewInputs || [];
      const latest = inputs[inputs.length - 1];
      const actions = new Map<string, (typeof latest.actions)[number]>();
      for (const entry of inputs)
        for (const action of entry.actions) {
          actions.delete(action.id);
          actions.set(action.id, action);
        }
      brief.reviewInputs = [
        {
          sourceMonth: latest.sourceMonth,
          reviewRevision: latest.reviewRevision,
          summary: latest.summary.slice(0, 1000),
          summaryTruncated: latest.summary.length > 1000,
          actionsTruncated: actions.size > 12,
          actions: [...actions.values()].slice(-12).map((a) => ({
            decision: a.decision,
            metric: a.metric,
            title: a.title.slice(0, 120),
            criterion: a.criterion.slice(0, 160),
            truncated: a.title.length > 120 || a.criterion.length > 160,
          })),
        },
      ];
    }
    const editorial=input.operation === "strategy" ? editorialSlots({...p,slots:p.slots.filter(slot=>slot.eventId||slot.carryFrom||slot.sourcePostId||slot.basis==="manual")},undefined,platform,plansForAccount(s,input.accountId),s.posts.filter(post=>post.accountId===input.accountId)) : [];
    const openCount=editorial.filter(slot=>!slot.eventId&&!slot.carryFrom&&!slot.sourcePostId&&slot.basis!=="manual").length;
    const ideaCount=Math.min(12,input.operation === "strategy" ? openCount : p.monthlyPosts);
    if(input.operation === "strategy" && !ideaCount) throw new AppError(409,"イベント・持ち越し・公開済みの投稿で枠が埋まっています。投稿計画を確認してください");
    const context = {
      focusedPost:focused?{comparison:postPerformance(s,focused,Date.now()),id:focused.id,title:focused.title,caption:focused.caption.slice(0,1600),publishedAt:focused.publishedAt,metrics:s.metrics.filter(m=>m.postId===focused.id&&m.accountId===input.accountId&&m.period==="lifetime"&&Date.parse(m.capturedAt)<=Date.now()&&Number.isFinite(m.value)&&m.value>=0).slice(-50).map(m=>({key:m.key,value:m.value,capturedAt:m.capturedAt}))}:undefined,
      postLearning: classificationEvidence(s,input.accountId),
      editorialPlan: input.operation === "strategy" ? {openSlots:openCount,slots:editorial.map(slot=>({date:slot.date,time:slot.time,title:slot.title,locked:!!(slot.eventId||slot.carryFrom||slot.sourcePostId||slot.basis==="manual")}))} : undefined,
      voice:p.voice,
      commonProfile: profileContext(campaign ? campaign.profileSnapshot : p.profileSnapshot || (!p.updatedAt ? s.workspace.profile : undefined)),
      operation: input.operation,
      platform: platformName(s.accounts.find((a) => a.id === input.accountId)),
      platformGuidance: {
        rules: content.aiRules,
        formats: allowedFormats,
        metrics: content.checkMetrics,
        review: content.reviewGuide,
      },
      campaign: campaign
        ? {
            title: campaign.title,
            objective: campaign.objective,
            audience: campaign.audience,
            facts: campaign.facts,
            tone: campaign.tone,
            outline: campaign.outline,
            cta: campaign.cta,
          }
        : undefined,
      slot: input.operation === "draft" ? slot : undefined,
      format: input.operation === "draft" ? input.format : undefined,
      brief,
      evidence: input.operation === "review" ? undefined : evidence,
      review,
      text: campaign && input.operation === "draft" ? "" : input.text || "",
      instruction: input.instruction || "",
      task:
        input.operation === "strategy"
          ? `認知・信頼・相談の3案を作成。各案に${ideaCount}件の投稿候補を用意し、各投稿の役割・要点・CTAを具体化。案ごとに異なる狙いと流れにし、同じタイトルを使い回さない。期待する変化は数字を含めず仮説として表現。brief.reviewInputsは前月から人が採用した振り返り。stopの内容は繰り返さず、continueとadjustは検証する計画へ反映。前月の所見を今月の実績として扱わない。実績が不足する場合は検証前と明記。根拠は入力された商材・相手・強みのどれと関係するかを説明。`
          : input.operation === "draft"
            ? input.format === "video"
              ? "動画の説明文captionと、公開されない制作台本scriptを分けて作成。台本は冒頭のつかみ、展開、締め、各場面の映像・字幕・ナレーションと尺の目安を含める。用意が必要な撮影素材を明記し、素材や出演者が存在すると断定しない。説明文に台本を混ぜない。入力にない実績・料金・商品仕様を追加しない。動画そのものや音源は生成しない。"
              : `投稿案のタイトル・狙い・要点・CTAと月の方針から、投稿キャプションと各ページの見出し・本文・画像制作指示を作成。${input.format === "carousel" ? "2〜5ページの" + content.formatLabels.carousel : "1ページの" + content.formatLabels.image}。見出しは短く読みやすく。画像指示は文字・ロゴを含まない背景やイラストを具体的に記述。入力にない商品仕様・料金・実績は追加しない。`
            : input.operation === "rewrite"
              ? "元の事実・条件を変えず、指定に沿って自然な投稿文へ整える。実績・料金・事例を追加しない。"
              : "観測できる件数・期間・参考範囲だけを使い、断定せず改善仮説と次の検証を日本語で説明する。briefがnullなら保存済みの計画・目標は未設定。投稿数の初期値を目標として比較しない。提案する投稿数は今後の仮案と明記。actionsには翌月に向けた「continue（続ける）・adjust（調整して試す）・stop（やめる）」を最大6件、titleと検証指標metric・判定方法criterion付きで整理。確定した成果ではなく改善仮説とする。captionTruncatedがtrueの投稿は末尾やCTAの有無を判断しない。",
    };
    if(focused)context.task="focusedPostの反応だけを短く振り返る。観測できた事実1行、考えられる要因を仮説として1行、次に試すこと1行。未取得を0と扱わず、比較条件が違う投稿との優劣や因果を断定しない。データ不足なら判断できないと明記。改善案のactionsもこの投稿に限定。";
    context.task = "commonProfileは会社の事実です。目的・相手・トーン・避けたい表現はSNS別の方針voiceと計画・投稿ラフを優先してください。そこにない実績や価格は補わないでください。" + context.task;
    if (campaign)
      context.task =
        "campaignは保存済みの共通企画であり、今回の原稿の主題・対象・目的・確定事実・CTAの一次資料です。campaign.title・factsの内容を中心に、指定SNSへ表現を変えて展開してください。briefは月間方針の参考に限り、別のテーマ・商材・対象・CTAに置き換えないでください。campaign.ctaが対応不要なら、プロフィールへの誘導や相談CTAを追加しないでください。企画にない価格・機能・実績・行き先を追加しないでください。" +
        context.task;
    const prompt = JSON.stringify(context),
      schema =
        input.operation === "strategy"
          ? strategySchemaFor(platform, allowedFormats)
          : input.operation === "draft"
            ? input.format === "video"
              ? videoDraftSchema
              : draftSchema
            : input.operation === "review"
              ? reviewSchemaFor(platform)
              : writingSchema;
    const key = createHash("sha256")
      .update(
        JSON.stringify({
          version: input.operation === "review" ? 3 : 2,
          model,
          prompt,
          accountId: input.accountId || null,
        }),
      )
      .digest("hex");
    const cached = p.aiResults?.find((r) => r.key === key);
    if (cached && !input.force) {
      if(input.operation==="strategy")p.aiStale=false;
      if (input.operation === "strategy" && p.ai?.id !== cached.id) {
        p.aiStale=false;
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
      guidance: JSON.stringify({
        rules: content.aiRules,
        task: context.task,
        formats: allowedFormats,
        metrics: content.checkMetrics,
      }),
      platform,
      formats: allowedFormats,
      evidence,
      revision: p.revision,
      campaignRevision: campaign?.revision,
      count: ideaCount,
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
    await assertWorkspaceContract(actor.workspaceId);
    completion = await services.complete(
      input.operation,
      deep,
      claim.prompt,
      claim.schema,
      claim.guidance,
    );
    const actual = costUsd(
      model,
      completion.inputTokens,
      completion.outputTokens,
    );
    const result: AIResult = {
      accountId: input.accountId || null,
      ...(input.analysisPostId?{analysisPostId:input.analysisPostId}:{}),
      id: claim.request.id,
      key: claim.request.key,
      operation: input.operation,
      model,
      generatedAt: new Date().toISOString(),
      evidence: claim.evidence,
      ...(input.operation === "strategy"
        ? {
            variants: parseVariants(
              completion.value,
              claim.count,
              claim.platform,
              claim.formats,
            ),
          }
        : input.operation === "draft"
          ? {
              draft:
                input.format === "video"
                  ? parseVideoDraft(completion.value)
                  : parseDraft(completion.value, input.format === "carousel"),
            }
          : {
              ...(input.operation === "review" &&
              completion.value &&
              typeof completion.value === "object" &&
              "actions" in completion.value
                ? {
                    reviewActions: reviewActions(
                      (completion.value as { actions: unknown }).actions,
                      claim.platform,
                      true,
                    ),
                  }
                : {}),
              text: parseWriting(
                completion.value,
                input.operation === "review" ? 6000 : 2200,
              ),
            }),
    };
    return await services.store(actor, true, (s) => {
      assertContentEditor(actor);
      const p = findAccountPlan(s, input.month, input.accountId)!;
      const request = p.aiRequests!.find((r) => r.id === claim.request.id)!;
      if (input.campaignId) {
        const current = (s.workspace.strategies || []).flatMap(p=>p.campaigns || []).find(c=>c.id===input.campaignId);
        if (!current || current.revision !== claim.campaignRevision) throw new AppError(409,"生成中に制作ラフが更新されました。方向性を確認して、もう一度生成してください。");
          }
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
        p.aiStale=false;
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
  assertContentEditor(a);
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
  const protectedSlots=p.slots.filter(slot=>slot.eventId||slot.carryFrom||slot.sourcePostId||slot.basis==="manual"||relatedPost(s.posts,p.month,slot,plansForAccount(s,input.accountId))||(s.workspace.strategies||[]).some(plan=>plan.slots.some(s=>s.carryFrom?.month===p.month&&s.carryFrom.slotId===slot.id)));
  let ideaIndex=0;
  p.slots = editorialSlots({...p,slots:protectedSlots},undefined,accountPlatform(s.accounts.find(account=>account.id===input.accountId)),(s.workspace.strategies||[]).filter(plan=>plan.accountId===p.accountId),s.posts.filter(post=>post.accountId===input.accountId)).map(slot=>{
    if(slot.eventId||slot.carryFrom||slot.sourcePostId||slot.basis==="manual")return slot;
    const idea=variant.posts[ideaIndex++%variant.posts.length];
    return {...slot,basis:"ai",theme:idea.theme,title:idea.title,format:idea.format,note:`狙い：${idea.purpose}\n要点：\n${idea.points.map(x=>`・${x}`).join("\n")}\nCTA：${idea.cta}`};
  });
  const platform = accountPlatform(
    s.accounts.find((account) => account.id === input.accountId),
  );
  const allowed = hypothesisMetrics(platform).map((m) => m.value);
  const existing = p.hypotheses || [];
  const proposed = variant.checks
    .filter(
      (check) =>
        allowed.includes(check.metric) &&
        !existing.some(
          (h) =>
            h.title === variant.thesis.slice(0, 300) &&
            h.metric === check.metric &&
            h.criterion === check.how.slice(0, 600),
        ),
    )
    .slice(0, Math.max(0, Math.min(3, 12 - existing.length)))
    .map((check, index) => ({
      ...newHypothesis(platform, p.month, index),
      title: variant.thesis.slice(0, 300),
      metric: check.metric,
      criterion: check.how.slice(0, 600),
    }));
  p.hypotheses = [...existing, ...proposed];
  p.ai.selected = variant.kind;
  p.revision++;
  p.updatedAt = new Date().toISOString();
  return p;
}
