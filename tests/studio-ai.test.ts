import test from "node:test";
import assert from "node:assert/strict";
import { generateAI } from "../lib/ai";
import { generateImage } from "../lib/ai-image";
import { parseDraft } from "../lib/ai-schema";
import { blankStrategy } from "../lib/strategy";
import { saveDraft } from "../lib/workflow";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import { jstDay, type Actor, type State, type Media } from "../lib/model";
const actor: Actor = {
    subject: "owner",
    workspaceId: DEMO_WORKSPACE,
    role: "owner",
  },
  month = jstDay().slice(0, 7);
const draft = {
  caption: "サイトの目的から見直しませんか？",
  slides: [
    {
      headline: "まず目的から",
      body: "誰に何を届けたいかを整理",
      imagePrompt: "白い机の上にノートと鉛筆。自然光",
    },
  ],
};
function fixture() {
  const s = seed();
  s.workspace.strategies = [
    {
      ...blankStrategy(month),
      objective: "相談",
      audience: "店舗オーナー",
      offer: "目的から整理",
      pillars: ["サイト見直し"],
      slots: [
        {
          id: crypto.randomUUID(),
          date: `${month}-10`,
          theme: "サイト",
          title: "目的の見直し",
          format: "image",
          note: "狙い：悩みを言語化\nCTA：相談",
        },
      ],
    },
  ];
  return s;
}
function store(s: State) {
  return (async (_a: Actor, _w: boolean, fn: (s: State) => unknown) =>
    fn(s)) as typeof import("../lib/store").withState;
}
test("Studio drafts use saved slot context, cache, and do not create or publish posts", async () => {
  const s = fixture(),
    before = s.posts.length;
  let calls = 0;
  const svc = {
    store: store(s),
    ready: () => true,
    complete: async (_op: unknown, _deep: unknown, prompt: string) => {
      calls++;
      assert.match(prompt, /悩みを言語化/);
      return { value: draft, inputTokens: 100, outputTokens: 300 };
    },
  };
  const input = {
    operation: "draft" as const,
    month,
    slotId: s.workspace.strategies![0].slots[0].id,
    accountId: s.accounts[0].id,
    text: "目的",
    format: "image" as const,
  };
  const r = await generateAI(actor, input, svc);
  assert.deepEqual(r.result?.draft, draft);
  await generateAI(actor, input, svc);
  assert.equal(calls, 1);
  assert.equal(s.posts.length, before);
  await assert.rejects(
    generateAI(actor, { ...input, slotId: crypto.randomUUID() }, svc),
    /更新/,
  );
  await assert.rejects(generateAI({ ...actor, role: "viewer" }, input, svc));
});
test("Studio rejects incompatible page counts and invalid captions", () => {
  assert.throws(() => parseDraft(draft, true));
  assert.throws(() =>
    parseDraft({ ...draft, slides: [...draft.slides, ...draft.slides] }, false),
  );
  assert.throws(() =>
    parseDraft({ ...draft, caption: "x".repeat(2201) }, false),
  );
});
test("Image generation reserves usage once, refreshes cached URL, and checks account ownership", async () => {
  const s = fixture();
  let calls = 0,
    saves = 0;
  const media: Media = {
    id: crypto.randomUUID(),
    path: `workspaces/${actor.workspaceId}/image.jpg`,
    mime: "image/jpeg",
    width: 1024,
    height: 1024,
  };
  const svc = {
    store: store(s),
    ready: () => true,
    complete: async () => {
      calls++;
      return {
        bytes: Buffer.from("test"),
        inputTokens: 100,
        outputTokens: 1000,
        actualUsd: 0.0305,
      };
    },
    save: async () => {
      saves++;
      return media;
    },
    url: async () => "fresh-url",
  };
  const input = { prompt: "白い机とノート", accountId: s.accounts[0].id };
  const r = await generateImage(actor, input, svc);
  assert.equal(r.cached, false);
  const cached = await generateImage(actor, input, svc);
  assert.equal(cached.media.url, "fresh-url");
  assert.equal(calls, 1);
  assert.equal(saves, 1);
  const request = s.workspace.strategies![0].aiRequests![0];
  assert.equal(request.status, "success");
  assert.equal(request.actualUsd, 0.0305);
  await assert.rejects(
    generateImage(actor, { ...input, accountId: "foreign" }, svc),
    /アカウント/,
  );
  await assert.rejects(generateImage({ ...actor, role: "viewer" }, input, svc));
});
test("Uncertain image failure retains budget reservation and permits no implicit retry", async () => {
  const s = fixture();
  let calls = 0;
  const svc = {
    store: store(s),
    ready: () => true,
    complete: async () => {
      calls++;
      throw new Error("network");
    },
    save: async () => {
      throw new Error("must not save");
    },
    url: async () => "url",
  };
  await assert.rejects(
    generateImage(actor, { prompt: "机", accountId: s.accounts[0].id }, svc),
    /完了/,
  );
  const request = s.workspace.strategies![0].aiRequests![0];
  assert.equal(request.status, "failed");
  assert.equal(request.actualUsd, undefined);
  assert.equal(request.reservedUsd, 0.5);
  assert.equal(calls, 1);
});
test("Saved drafts retain editable design and reject another workspace's backgrounds", () => {
  const s = fixture(),
    id = crypto.randomUUID();
  const studioDraft = {
    ...draft,
    signature: "MOGCIA",
    sourceMonth: month,
    sourceSlotId: crypto.randomUUID(),
    logo: {
      id,
      path: `workspaces/${actor.workspaceId}/${id}.jpg`,
      mime: "image/jpeg",
      width: 1024,
      height: 1024,
    },
    slides: [
      {
        ...draft.slides[0],
        background: {
          id,
          path: `workspaces/${actor.workspaceId}/${id}.jpg`,
          mime: "image/jpeg",
          width: 1024,
          height: 1024,
        },
      },
    ],
  };
  const post = saveDraft(s, actor, {
    accountId: s.accounts[0].id,
    title: "制作",
    caption: draft.caption,
    format: "image",
    studioDraft,
  });
  assert.equal(post.status, "draft");
  assert.equal(post.studioDraft?.signature, "MOGCIA");
  assert.equal(post.studioDraft?.sourceSlotId, studioDraft.sourceSlotId);
  assert.equal(post.studioDraft?.logo?.id, id);
  assert.equal(post.studioDraft?.slides[0].background?.id, id);
  studioDraft.slides[0].background.path = `workspaces/foreign/${id}.jpg`;
  assert.throws(
    () => saveDraft(s, actor, { accountId: s.accounts[0].id, studioDraft }),
    /ワークスペース/,
  );
});
