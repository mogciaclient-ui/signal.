import { hypothesisMetrics } from "./strategy-hypotheses";
import { contentFor, type ContentFormat } from "./social-content";
import type { SocialPlatform } from "./accounts";
import { AppError, type StudioDraft, type StrategyVariant } from "./model";
const str = (maxLength: number) => ({
  type: "string",
  minLength: 1,
  maxLength,
});
const list = (items: unknown, minItems = 1, maxItems = 4) => ({
  type: "array",
  items,
  minItems,
  maxItems,
});
const object = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
export const strategySchema = object({
  variants: list(
    object({
      kind: { type: "string", enum: ["awareness", "trust", "inquiry"] },
      recommended: {type:"boolean",description:"目的と取得済みの根拠から最も適する1案だけtrue。成果の保証ではない"},
      title: str(100),
      thesis: str(600),
      audienceProblem: str(400),
      why: str(600),
      expectedChange: str(500),
      uncertainties: list(str(300)),
      checks: list(
        object({
          metric: {
            type: "string",
            enum: [
              "reach",
              "views",
              "saved",
              "shares",
              "manual_profile_views",
              "manual_inquiries",
            ],
          },
          how: str(300),
          when: str(100),
        }),
      ),
      posts: list(
        object({
          theme: str(120),
          title: str(200),
          purpose: str(140),
          points: list(str(120), 1, 3),
          cta: str(120),
          format: { type: "string", enum: ["image", "carousel"] },
        }),
        1,
        12,
      ),
    }),
    3,
    3,
  ),
});
export const writingSchema = object({ text: str(2200) });
export const reviewSchema = object({ text: str(6000) });
function text(v: unknown, max: number) {
  if (typeof v !== "string" || !v.trim() || v.length > max)
    throw new AppError(
      502,
      "AI出力の形式が正しくありません。再生成してください。",
    );
  return v.trim();
}
function strings(v: unknown, min: number, max: number, len: number) {
  if (!Array.isArray(v) || v.length < min || v.length > max)
    throw new AppError(502, "AI案の項目数を確認できませんでした。");
  return v.map((x) => text(x, len));
}
export function parseVariants(
  value: unknown,
  count: number,
  platform: SocialPlatform = "instagram",
  selectedFormats?: ContentFormat[],
): StrategyVariant[] {
  const variants = (value as { variants?: unknown })?.variants;
  if (!Array.isArray(variants) || variants.length !== 3)
    throw new AppError(502, "AIから3案を取得できませんでした。");
  const kinds = new Set<string>();
  return variants.map((v) => {
    if (
      !v ||
      !["awareness", "trust", "inquiry"].includes(v.kind) ||
      kinds.has(v.kind)
    )
      throw new AppError(502, "AI案の種類が正しくありません。");
    kinds.add(v.kind);
    const expectedChange = text(v.expectedChange, 500);
    if (/[\d０-９%％]/u.test(expectedChange))
      throw new AppError(
        502,
        "根拠のない数値予測を含むため、AI案を採用しませんでした。",
      );
    if (
      !Array.isArray(v.posts) ||
      v.posts.length !== count ||
      !Array.isArray(v.checks) ||
      v.checks.length < 1 ||
      v.checks.length > 4
    )
      throw new AppError(502, "投稿計画の件数を確認できませんでした。");
    return {
      kind: v.kind,
      ...(typeof v.recommended==="boolean"?{recommended:v.recommended}:{}),
      title: text(v.title, 100),
      thesis: text(v.thesis, 600),
      audienceProblem: text(v.audienceProblem, 400),
      why: text(v.why, 600),
      expectedChange,
      uncertainties: strings(v.uncertainties, 1, 4, 300),
      checks: v.checks.map((c: Record<string, unknown>) => {
        if (!contentFor(platform).checkMetrics.includes(String(c.metric)))
          throw new AppError(502, "検証指標を確認できませんでした。");
        return {
          metric: c.metric as StrategyVariant["checks"][number]["metric"],
          how: text(c.how, 300),
          when: text(c.when, 100),
        };
      }),
      posts: v.posts.map((p: Record<string, unknown>) => {
        if (
          !(selectedFormats || contentFor(platform).formats).includes(
            p.format as "image" | "carousel" | "video",
          )
        )
          throw new AppError(502, "投稿形式を確認できませんでした。");
        return {
          theme: text(p.theme, 120),
          title: text(p.title, 200),
          purpose: text(p.purpose, 140),
          points: strings(p.points, 1, 3, 120),
          cta: text(p.cta, 120),
          format: p.format as "image" | "carousel" | "video",
        };
      }),
    };
  });
}
export function parseWriting(value: unknown, max = 2200) {
  return text((value as { text?: unknown })?.text, max);
}

export const draftSchema = object({
  caption: str(2200),
  slides: list(
    object({ headline: str(60), body: str(240), imagePrompt: str(800) }),
    1,
    5,
  ),
});
export function parseDraft(value: unknown, carousel: boolean): StudioDraft {
  const v = value as StudioDraft;
  if (
    !Array.isArray(v?.slides) ||
    v.slides.length < (carousel ? 2 : 1) ||
    v.slides.length > (carousel ? 5 : 1)
  )
    throw new AppError(502, "ページ構成を確認できませんでした。");
  const caption = text(v.caption, 2200);
  if ((caption.match(/#[^\s#]+/gu) || []).length > 5)
    throw new AppError(502, "ハッシュタグが多すぎます。");
  return {
    caption,
    slides: v.slides.map((p) => ({
      headline: text(p.headline, 60),
      body: text(p.body, 240),
      imagePrompt: text(p.imagePrompt, 800),
    })),
  };
}

export function strategySchemaFor(
  platform: SocialPlatform,
  selectedFormats?: ContentFormat[],
) {
  const schema = JSON.parse(JSON.stringify(strategySchema));
  schema.properties.variants.items.properties.checks.items.properties.metric.enum =
    contentFor(platform).checkMetrics;
  schema.properties.variants.items.properties.posts.items.properties.format.enum =
    selectedFormats || contentFor(platform).formats;
  return schema;
}
export const videoDraftSchema = object({
  caption: str(2200),
  script: str(6000),
});
export function parseVideoDraft(value: unknown): StudioDraft {
  const v = value as { caption: unknown; script: unknown };
  const caption = text(v?.caption, 2200);
  if ((caption.match(/#[^\s#]+/gu) || []).length > 5)
    throw new AppError(502, "ハッシュタグが多すぎます。");
  return { caption, videoScript: text(v?.script, 6000), slides: [] };
}

export function reviewSchemaFor(platform: SocialPlatform) {
  return object({
    text: str(6000),
    actions: list(
      object({
        title: str(300),
        decision: { type: "string", enum: ["continue", "adjust", "stop"] },
        metric: {
          type: "string",
          enum: hypothesisMetrics(platform).map((m) => m.value),
        },
        criterion: str(600),
      }),
      0,
      6,
    ),
  });
}
