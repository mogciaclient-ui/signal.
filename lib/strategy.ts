import {memoDirection,memoSlotInput} from "./production-memo";
import {persistedPurposes} from "./strategy-purpose";
import {brandColors} from "./brand-design";
import { editorialSlots, validateCadence, monthDays, eventPool, relatedPost } from "./editorial-plan";
import { profileSnapshot, profileContext } from "./business-profile";
import { assertContentEditor } from "./model";
import { validateSelections, selectionBrief } from "./strategy-selections";
import { validateHypotheses } from "./strategy-hypotheses";
import { contentFor } from "./social-content";
import {
  findAccountPlan,
  plansForAccount,
  accountPlatform,
  type SocialPlatform,
} from "./accounts";
import { Actor, AppError, State, StrategyPlan, StrategySlot, jstDay } from "./model";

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
    | "profileSnapshot"
    | "cadence"
    | "conversion"
    | "voice"
    | "purposes"
  >,
) {
  return JSON.stringify({
    month: plan.month,
    ...(persistedPurposes(plan).length?{purposes:persistedPurposes(plan)}:{}),
    ...(plan.voice?{voice:plan.voice}:{}),
    ...(plan.conversion?{conversion:plan.conversion}:{}),
    objective: plan.objective,
    audience: plan.audience,
    offer: plan.offer,
    pillars: plan.pillars,
    monthlyPosts: plan.monthlyPosts,
    ...(plan.cadence ? {cadence:plan.cadence} : {}),
    cta: plan.cta,
    notes: plan.notes,
    ...(plan.reviewInputs?.length ? { reviewInputs: plan.reviewInputs } : {}),
    ...(plan.selections ? { selections: plan.selections } : {}),
    ...(plan.profileSnapshot ? {profileSnapshot:profileContext(plan.profileSnapshot)} : {}),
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
  const old = findAccountPlan(state,key,accountId)||plansForAccount(state,accountId,true).find(p=>p.month===key);
  if (input.revision !== (old?.deletedAt ? 0 : old?.revision || 0))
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
      : validateSelections(input.selections, platform, old?.selections);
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
  const purposes=persistedPurposes({purposes:Array.isArray(input.purposes)?input.purposes.map(v=>text(v,100)):old?.purposes,voice:input.voice as StrategyPlan["voice"],cta:typeof input.cta==="string"?input.cta:old?.cta,objective:typeof input.objective==="string"?input.objective:old?.objective,selections});
  if(purposes.length>3)throw new AppError(400,`目的が${purposes.length}つ選ばれています。3つまでに減らしてください`);
  const rawCadence=input.cadence ?? old?.cadence;
  const cadence=validateCadence(rawCadence&&typeof rawCadence==="object"?{...rawCadence,frequency:(rawCadence as NonNullable<StrategyPlan["cadence"]>).frequency==="daily"?"daily":Number(input.monthlyPosts)}:rawCadence);
  const conversion=(input.conversion ?? old?.conversion) as StrategyPlan["conversion"];
  if(conversion&&(!["問い合わせ","予約","購入","応募","来店","申込","プロフィール閲覧","保存"].includes(conversion.action)||!Number.isSafeInteger(conversion.target)||conversion.target<0||conversion.target>1000000||conversion.actual!==null&&(!Number.isSafeInteger(conversion.actual)||conversion.actual<0||conversion.actual>1000000)))throw new AppError(400,"成果の目標・実績を確認してください");
  const rawVoice=(input.voice??old?.voice) as StrategyPlan["voice"];
  const voice=rawVoice?{tone:text(rawVoice.tone,500),avoid:text(rawVoice.avoid,500),cta:text(rawVoice.cta,300),colors:brandColors(rawVoice.colors)}:undefined;
  const ids = new Set<string>();
  const sourceRefs=new Set<string>();
  for(const value of input.slots as Record<string,unknown>[]) {if(!value || typeof value!=="object")throw new AppError(400,"投稿枠を確認してください");
 if(value.eventId && !(value.carryFrom || !plansForAccount(state,accountId).filter(p=>p.month!==key).some(p=>p.slots.some(slot=>slot.eventId===value.eventId))))throw new AppError(409,"このイベントは別の月の投稿枠に割り当て済みです");
 if(value.sourcePostId && !state.posts.some(p=>p.id===value.sourcePostId&&p.accountId===accountId&&p.status==="published"&&!p.deletedAt&&p.publishedAt&&jstDay(new Date(p.publishedAt)).startsWith(key)))throw new AppError(400,"公開済みの投稿を確認してください");
 const ref=value.carryFrom as {month?:string;slotId?:string}|undefined;const source=ref?`carry:${ref.month}:${ref.slotId}`:value.eventId?`event:${value.eventId}`:value.sourcePostId?`post:${value.sourcePostId}`:null;if(source&&sourceRefs.has(source))throw new AppError(400,"同じ企画が投稿枠に重複しています");if(source)sourceRefs.add(source)}
  const plan: StrategyPlan = {
    month: key,
    ...(purposes?{purposes}:{}),
    ...(voice?{voice}:{}),
    ...(conversion?{conversion:{action:conversion.action,target:conversion.target,actual:conversion.actual}}:{}),
    profileSnapshot: profileSnapshot(state,(input.profileSnapshot as {revision?:unknown}|undefined)?.revision,old?.profileSnapshot,!old),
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
    monthlyPosts: cadence?.frequency === "daily" ? monthDays(key) : cadence?.frequency || Number(input.monthlyPosts),
    ...(cadence ? {cadence} : {}),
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
        ...(old?.slots.find(s=>s.id===id)?.brief?{brief:structuredClone(old.slots.find(s=>s.id===id)!.brief)}:{}),
        id,
        date,
        ...(typeof slot.sourcePostId === "string" && state.posts.some(p=>p.id===slot.sourcePostId&&p.accountId===accountId&&p.status==="published"&&!p.deletedAt) ? {sourcePostId:slot.sourcePostId} : {}),
        ...(typeof slot.time === "string" && (slot.time === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(slot.time)) ? {time:slot.time} : {}),
        ...(typeof slot.eventId === "string" && eventPool({...old,month:key,selections} as StrategyPlan,plansForAccount(state,accountId)).some(e=>e.id===slot.eventId) ? {eventId:slot.eventId} : {}),
        ...(["placeholder","manual","event","carry","ai","published"].includes(String(slot.basis)) ? {basis:slot.basis as StrategySlot["basis"]} : {}),
        ...(validCarry(state,accountId,key,slot.carryFrom) ? {carryFrom:slot.carryFrom as StrategySlot["carryFrom"]} : {}),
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

  if(old?.productionMemoJob)plan.productionMemoJob=old.productionMemoJob;
  if (old?.generation) plan.generation = old.generation;
  if (old?.monthlyReport) plan.monthlyReport = old.monthlyReport;
  if (old?.review) plan.review = old.review;
  if (old?.reviewInputs) plan.reviewInputs = old.reviewInputs;
  else if(!old){const previous=plansForAccount(state,accountId).filter(p=>p.month<key&&p.review?.summary).sort((a,b)=>b.month.localeCompare(a.month))[0];if(previous?.review)plan.reviewInputs=[{id:crypto.randomUUID(),sourceMonth:previous.month,reviewRevision:previous.review.revision,summary:previous.review.summary,actions:structuredClone(previous.review.actions),at:new Date().toISOString()}]}

  if (old?.campaigns) plan.campaigns = old.campaigns;
  if (old?.aiRequests) plan.aiRequests = old.aiRequests;
  if (old?.aiResults) plan.aiResults = old.aiResults;
  if(old?.ai){plan.ai=old.ai;plan.aiStale=old.aiStale||strategyBrief(old)!==strategyBrief(plan);}
  for(const slot of plan.slots){const previous=old?.slots.find(s=>s.id===slot.id);if(slot.brief&&previous&&!relatedPost(state.posts,key,slot,plansForAccount(state,accountId))&&(JSON.stringify(memoDirection(old!))!==JSON.stringify(memoDirection(plan))||JSON.stringify(memoSlotInput(previous))!==JSON.stringify(memoSlotInput(slot))))slot.brief.stale=true;}
  state.workspace.strategies = [...plans.filter((p) => p !== old), plan];
  return plan;
}
export function planSlots(
  plan: StrategyPlan,
  today = jstDay(),
  platform: SocialPlatform = "instagram",
): StrategyPlan["slots"] {
  return editorialSlots(plan,today,platform);
}

function validCarry(state:State,accountId:string|undefined,target:string,value:unknown){
 if(value===undefined)return false;
 const v=value as {month:string;slotId:string};
 const sourcePlan=plansForAccount(state,accountId,true).find(p=>p.month===v.month&&p.month<target);
 const source=sourcePlan?.slots.find(s=>s.id===v.slotId);
 if(sourcePlan?.deletedAt){const kept=plansForAccount(state,accountId).find(p=>p.month===target)?.slots.some(s=>s.carryFrom?.month===v.month&&s.carryFrom.slotId===v.slotId);if(kept)return true;throw new AppError(400,"削除した計画の投稿枠は新しく引き継げません");}
 if(!source)throw new AppError(400,"持ち越す投稿枠を確認してください");
 if(relatedPost(state.posts,v.month,source,plansForAccount(state,accountId))?.status?.match(/^(published|scheduled|publishing|pending_approval)$/))throw new AppError(409,"この投稿枠は公開・予約済みです");
 if(plansForAccount(state,accountId).filter(p=>p.month!==target).some(p=>p.slots.some(s=>s.carryFrom?.month===v.month&&s.carryFrom?.slotId===v.slotId)))throw new AppError(409,"この投稿枠は別の月へ引き継ぎ済みです");
 return true;
}

/** Keep history, reports, AI usage and all posts; retire only this monthly plan. */
export function deleteStrategy(state:State,actor:Actor,input:Record<string,unknown>){
 assertContentEditor(actor);
 const key=month(input.month);
 if(typeof input.accountId!=="string"||!state.accounts.some(a=>a.id===input.accountId))throw new AppError(403,"このアカウントにはアクセスできません。");
 const plan=findAccountPlan(state,key,input.accountId);
 if(!plan||plan.deletedAt)throw new AppError(404,"保存した計画が見つかりません。");
 if(input.revision!==plan.revision)throw new AppError(409,"この計画は更新されています。読み込み直してください。");
 if(plan.generation&&["queued","running"].includes(plan.generation.status))throw new AppError(409,"AIの生成が完了してから計画を削除してください。");
 plan.deletedAt=new Date().toISOString();plan.revision++;
 return plan;
}
