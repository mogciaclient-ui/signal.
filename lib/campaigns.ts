import {defaultDesign,validateDesign} from "./brand-design";
import {assertMediaAvailable} from "./media-policy";
import { profileSnapshot } from "./business-profile";
import { assertDirectionApproved } from "./creative-direction";
import { assertContentEditor } from "./model";
import { Actor, AppError, Campaign, State } from "./model";
import { accountPlatform, findAccountPlan } from "./accounts";
import { contentFor } from "./social-content";
import { blankStrategy } from "./strategy";
import { saveDraft } from "./workflow";
import { generateAI } from "./ai";
import { withState } from "./store";

export function campaigns(state: State) {
  return (state.workspace.strategies || []).flatMap((p) => p.campaigns || []);
}
function field(value: unknown, max: number, required = false) {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim())
  )
    throw new AppError(400, "企画の入力内容を確認してください。");
  return value.trim();
}
export function saveCampaign(
  state: State,
  actor: Actor,
  input: Record<string, unknown>,
) {
  assertContentEditor(actor);
  const old = campaigns(state).find((c) => c.id === input.id);
  if (input.id && !old) throw new AppError(404, "企画が見つかりません。");
  if (input.revision !== (old?.revision || 0))
    throw new AppError(409, "企画が更新されています。再読み込みしてください。");
  const month = field(input.month, 7, true);
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))
    throw new AppError(400, "企画する月を選択してください。");
  const sourceAccountId = field(input.sourceAccountId, 36, true);
  if (!state.accounts.some((a) => a.id === sourceAccountId))
    throw new AppError(403, "アカウントを確認してください。");
  if (old && (old.month !== month || old.sourceAccountId !== sourceAccountId))
    throw new AppError(400, "企画の保存先は変更できません。");
  if (
    !Array.isArray(input.targets) ||
    !input.targets.length ||
    input.targets.length > 3
  )
    throw new AppError(400, "展開先は1〜3件選択してください。");
  const seen = new Set<string>();
  const targets = input.targets.map((t) => {
    if (!t || typeof t !== "object")
      throw new AppError(400, "展開先を確認してください。");
    const a = state.accounts.find((a) => a.id === t.accountId);
    if (
      !a ||
      a.replacedBy ||
      a.status !== "connected" ||
      seen.has(accountPlatform(a)) ||
      !contentFor(accountPlatform(a)).formats.includes(t.format)
    )
      throw new AppError(
        400,
        "各SNSにつき接続済みのアカウントを1つ選択してください。",
      );
    seen.add(accountPlatform(a));
    return {
      accountId: a.id,
      format: t.format as Campaign["targets"][number]["format"],
    };
  });
  if (old)
    for (const post of state.posts.filter((p) => !p.deletedAt && p.campaignId === old.id)) {
      const target = targets.find((t) => t.accountId === post.accountId);
      if (!target || (target.format !== post.format && (target.format === "video" || post.format === "video")))
        throw new AppError(
          400,
          "下書き作成済みの展開先・投稿形式は変更できません。共通企画の文章は編集できます。",
        );
    }
  let planRef=old?.planRef;
  if(input.planRef){
    const ref=input.planRef as Campaign["planRef"];
    const slot=ref && findAccountPlan(state,ref.month,sourceAccountId)?.slots.find(s=>s.id===ref.slotId);
    if(!slot || ref!.month!==month || (old?.planRef && (old.planRef.month!==ref!.month||old.planRef.slotId!==ref!.slotId)))throw new AppError(400,"引き継ぎ元の投稿計画を確認してください");
    if(campaigns(state).some(c=>c.id!==old?.id&&c.sourceAccountId===sourceAccountId&&c.planRef?.month===ref!.month&&c.planRef.slotId===ref!.slotId))throw new AppError(409,"この投稿枠のラフは作成済みです。保存したラフを開いてください");
    planRef={month:ref!.month,slotId:ref!.slotId};
  }
  const sharedProfile=profileSnapshot(state,(input.profileSnapshot as {revision?:unknown}|undefined)?.revision,old?.profileSnapshot,!old);
  let referenceImage=old?.referenceImage;
  if(input.referenceImage===null)referenceImage=undefined;
  else if(input.referenceImage!==undefined){const m=input.referenceImage as NonNullable<Campaign["referenceImage"]>;if(!m||typeof m.id!=="string"||!/^[a-f\d-]{36}$/i.test(m.id)||m.path!==`workspaces/${actor.workspaceId}/${m.id}.jpg`||!assertMediaAvailable(state,m.path))throw new AppError(400,"このワークスペースの参考画像を選択してください");referenceImage={id:m.id,path:m.path,mime:"image/jpeg",width:Number(m.width)||1080,height:Number(m.height)||1080};}
  const c: Campaign = {
    design:validateDesign(input.design??old?.design??defaultDesign(sharedProfile?.colors)),
    ...(referenceImage?{referenceImage}:{}),
    ...(planRef?{planRef}:{}),
    id: old?.id || crypto.randomUUID(),
    revision: (old?.revision || 0) + 1,
    month,
    sourceAccountId,
    profileSnapshot:sharedProfile,
    title: field(input.title, 100, true),
    objective: field(input.objective, 200, true),
    audience: field(input.audience, 500, true),
    facts: field(input.facts, 1000, true),
    cta: field(input.cta, 200),
    targets,
    tone: field(input.tone ?? old?.tone ?? "", 500),
    outline: field(input.outline ?? old?.outline ?? "", 1500),
    direction: {status:"draft", message:"", actor:actor.subject, at:new Date().toISOString()},
    directionHistory: old?.directionHistory || [],
    updatedAt: new Date().toISOString(),
  };
  let plan = findAccountPlan(state, month, sourceAccountId);
  if (!plan) {
    plan = { ...blankStrategy(month), accountId: sourceAccountId };
    (state.workspace.strategies ||= []).push(plan);
  }
  if (!old && (plan.campaigns?.length || 0) >= 20)
    throw new AppError(400, "企画は月20件までです。");
  plan.campaigns = [...(plan.campaigns || []).filter((x) => x.id !== c.id), c];
  return c;
}
export async function expandCampaign(
  actor: Actor,
  input: Record<string, unknown>,
  services = { store: withState, generate: generateAI },
) {
  const claim = await services.store(actor, false, (s) => {
    assertContentEditor(actor);
    const c = campaigns(s).find((c) => c.id === input.id);
    if (!c) throw new AppError(404, "企画が見つかりません。");
    if (c.revision !== input.revision)
      throw new AppError(409, "企画を再読み込みしてください。");
    const target = c.targets.find((t) => t.accountId === input.accountId);
    const account = s.accounts.find((a) => a.id === target?.accountId);
    if (!target || !account || account.status !== "connected")
      throw new AppError(400, "展開先の接続を確認してください。");
    const existing = s.posts.find(
      (p) => !p.deletedAt && p.campaignId === c.id && p.accountId === target.accountId,
    );
    if (!existing) assertDirectionApproved(c);
    return { c: structuredClone(c), target, existing };
  });
  // A retry never overwrites an edited, approved, or published child.
  if (claim.existing) return { post: claim.existing, existing: true };
  const { c, target } = claim;
  const result = await services.generate(actor, {
    operation: "draft",
    campaignId: c.id,
    month: c.month,
    accountId: target.accountId,
    format: target.format,
    text: JSON.stringify({
      title: c.title,
      objective: c.objective,
      audience: c.audience,
      facts: c.facts,
      cta: c.cta,
    }),
    instruction:
      "共通企画の事実・条件を維持し、このSNS向けに切り口・構成・CTAを変える。未提供の価格・日付・効果は補わない。",
  });
  if (!result.result?.draft)
    throw new AppError(502, "原稿を取得できませんでした。");
  const draft = result.result.draft;
  return services.store(actor, true, (s) => {
    assertContentEditor(actor);
    const current = campaigns(s).find((x) => x.id === c.id);
    if (!current || current.revision !== c.revision)
      throw new AppError(
        409,
        "生成中に企画が変わりました。再読み込みしてください。生成原稿はAI履歴に保存されています。",
      );
    if (
      !s.accounts.some(
        (a) => a.id === target.accountId && a.status === "connected",
      )
    )
      throw new AppError(409, "展開先が切断されました。");
    assertDirectionApproved(current);
    const existing = s.posts.find(
      (p) => !p.deletedAt && p.campaignId === c.id && p.accountId === target.accountId,
    );
    if (existing) return { post: existing, existing: true };
    const post = saveDraft(s, actor, {
      accountId: target.accountId,
      title: c.title,
      caption: draft.caption,
      format: target.format,
      media: [],
      ...(target.accountId===c.sourceAccountId && c.planRef ? {planRef:c.planRef} : {}),
      ...(target.format === "video"
        ? { videoScript: draft.videoScript }
        : { studioDraft: { ...draft, id: crypto.randomUUID(),design:c.design,slides:draft.slides.map(slide=>({...slide,...(c.referenceImage?{background:c.referenceImage}:{})})) } }),
    });
    post.campaignId = c.id;
    return { post, existing: false };
  });
}
