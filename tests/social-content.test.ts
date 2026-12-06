import test from "node:test";
import assert from "node:assert/strict";
import { zernioBody } from "../lib/zernio-publish";
import { contentFor } from "../lib/social-content";
import { planSlots, blankStrategy, saveStrategy } from "../lib/strategy";
import {
  strategySchemaFor,
  parseVariants,
  parseVideoDraft,
} from "../lib/ai-schema";
import { generateAI } from "../lib/ai";
import { saveDraft } from "../lib/workflow";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import { jstDay, type Actor, type State } from "../lib/model";
import type { SocialPlatform } from "../lib/accounts";
const actor: Actor = {
  workspaceId: DEMO_WORKSPACE,
  subject: "owner",
  role: "owner",
};
function store(s: State) {
  return (async (_a: Actor, _w: boolean, fn: (s: State) => unknown) =>
    fn(s)) as typeof import("../lib/store").withState;
}
function variant(metric: string, format: string) {
  return {
    variants: ["awareness", "trust", "inquiry"].map((kind) => ({
      kind,
      title: kind,
      thesis: "仮説",
      audienceProblem: "悩み",
      why: "強みと関連",
      expectedChange: "関心が生まれる仮説",
      uncertainties: ["未検証"],
      checks: [{ metric, how: "同じ期間で比較", when: "公開後" }],
      posts: [
        {
          theme: "テーマ",
          title: "タイトル",
          purpose: "理解",
          points: ["要点"],
          cta: "相談",
          format,
        },
      ],
    })),
  };
}
test("planning formats and strategy schema match supported SNS formats and observable metrics", () => {
  const plan = {
    ...blankStrategy("2099-01"),
    objective: "認知",
    audience: "事業者",
    offer: "強み",
    pillars: ["実演"],
    monthlyPosts: 3,
  };
  assert.deepEqual(
    planSlots(plan, "2099-01-01", "tiktok").map((s) => s.format),
    ["video", "video", "video"],
  );
  assert.ok(
    planSlots(plan, "2099-01-01", "facebook").some((s) => s.format === "video"),
  );
  assert.ok(
    planSlots(plan, "2099-01-01", "instagram").every(
      (s) => s.format !== "video",
    ),
  );
  for (const platform of ["instagram", "facebook", "tiktok"] as const) {
    const schema = strategySchemaFor(platform);
    assert.deepEqual(
      schema.properties.variants.items.properties.posts.items.properties.format
        .enum,
      contentFor(platform).formats,
    );
  }
  assert.throws(() => parseVariants(variant("saved", "video"), 1, "tiktok"));
  assert.equal(parseVariants(variant("reach", "video"), 1, "instagram")[0].posts[0].format,"video");
  assert.equal(
    parseVariants(variant("views", "video"), 1, "tiktok")[0].posts[0].format,
    "video",
  );
});
test("server validates planning formats using the selected account, not client assumptions", () => {
  const s = seed(),
    accountId = s.accounts[0].id;
  const plan = {
    ...blankStrategy("2099-01"),
    accountId,
    objective: "認知",
    audience: "事業者",
    offer: "強み",
    pillars: ["実演"],
    monthlyPosts: 1,
  };
  const slots = planSlots(plan, "2099-01-01", "tiktok");
  const saved = saveStrategy(s, actor, { ...plan, slots });
  assert.equal(saved.slots[0].format,"video");
  assert.throws(() => saveStrategy(s, actor, { ...plan, slots: slots.map(slot=>({...slot,format:"unsupported"})) }));
  s.accounts[0].platform = "tiktok";
  assert.equal(
    saveStrategy(s, actor, { ...saved, slots }).slots[0].format,
    "video",
  );
});
test("AI receives specific SNS rules and video drafts separate the private script from the public caption", async () => {
  for (const platform of [
    "instagram",
    "facebook",
    "tiktok",
  ] as SocialPlatform[]) {
    const s = seed();
    s.accounts[0].platform = platform;
    const accountId = s.accounts[0].id;
    let context: Record<string, unknown> = {};
    const format = platform === "instagram" ? "image" : "video";
    const before = s.posts.length;
    const result = await generateAI(
      actor,
      {
        accountId,
        operation: "draft",
        format,
        month: jstDay().slice(0, 7),
        text: "実演で紹介",
      },
      {
        store: store(s),
        ready: () => true,
        complete: async (_o, _d, prompt, _schema, guidance) => {
          assert.ok(guidance?.includes(contentFor(platform).aiRules));
          context = JSON.parse(prompt);
          return {
            value:
              format === "video"
                ? {
                    caption: "公開用の短い説明",
                    script:
                      "冒頭のつかみ\n映像：作業を実演\n字幕：ポイント\n締め：質問",
                  }
                : {
                    caption: "保存して確認",
                    slides: [
                      {
                        headline: "表紙",
                        body: "役立つ情報",
                        imagePrompt: "机",
                      },
                    ],
                  },
            inputTokens: 100,
            outputTokens: 100,
          };
        },
      },
    );
    assert.equal(context.platform, contentFor(platform).name);
    assert.deepEqual(
      (context.platformGuidance as { formats: string[] }).formats,
      contentFor(platform).formats,
    );
    assert.ok(JSON.stringify(context).includes(contentFor(platform).aiRules));
    assert.equal(s.posts.length, before);
    if (format === "video") {
      assert.deepEqual(result.result?.draft?.slides, []);
      assert.ok(result.result?.draft?.videoScript?.includes("字幕"));
      assert.equal(result.result?.draft?.caption, "公開用の短い説明");
    }
  }
});
test("private video scripts persist in drafts and reject oversized input", () => {
  const s = seed();
  s.accounts[0].platform = "tiktok";
  const accountId = s.accounts[0].id;
  const draft = saveDraft(s, actor, {
    accountId,
    format: "video",
    caption: "公開文",
    videoScript: "撮影素材と字幕",
    media: [],
  });
  assert.equal(draft.videoScript, "撮影素材と字幕");
  assert.equal(draft.caption, "公開文");
  s.accounts[0].platform = "facebook";
  s.accounts[0].provider = "zernio";
  s.accounts[0].zernio = {
    accountId: "1".repeat(24),
    profileId: "a".repeat(24),
  };
  draft.media = [{id:crypto.randomUUID(),path:`workspaces/${actor.workspaceId}/video.mp4`,mime:"video/mp4",width:1080,height:1920,duration:10}];
  const body = zernioBody(actor, s.accounts[0], draft, ["https://media.example.com/video.mp4"]);
  assert.equal(body.content, "公開文");
  assert.ok(!JSON.stringify(body).includes("撮影素材と字幕"));
  assert.throws(() =>
    saveDraft(s, actor, {
      accountId,
      format: "video",
      videoScript: "x".repeat(6001),
      media: [],
    }),
  );
  assert.throws(() => parseVideoDraft({ caption: "caption", script: "" }));
});
