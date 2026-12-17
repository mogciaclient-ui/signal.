"use client";
import {AIRobotIcon} from "../components/AIRobotIcon";
import {useToastMessage} from "./toast";
import DesignPicker from "./design-picker";
import {defaultDesign} from "../lib/brand-design";
import { SignalLoader } from "../components/SignalLoader";
import { useEffect, useRef, useState } from "react";
import type { Media, StrategySlot, StudioDraft } from "../lib/model";
import { aiApi, useAIConfig } from "./ai-client";
import { drawStudioSlide } from "./studio-canvas";
const monthNow = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date())
    .slice(0, 7);
type Props = {
  hideProposal?:boolean;
  colors?:string[];
  accountId: string;
  campaignId?: string;
  accountName: string;
  title: string;
  format: "image" | "carousel";
  planMonth?: string;
  plannedSlot?: StrategySlot;
  draft?: StudioDraft;
  onDraft: (d: StudioDraft) => void;
  disabled: boolean;
  onBusy: (busy: boolean) => void;
  onCaption: (s: string) => void;
  onMedia: (m: Media) => void;
};
export default function AIStudio(p: Props) {
  const { config } = useAIConfig();
  const [candidate, setCandidate] = useState<StudioDraft>();
  const [candidateSource, setCandidateSource] = useState("");
  const source = JSON.stringify({
    title: p.title,
    format: p.format,
    slot: p.plannedSlot?.id,
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useToastMessage();
  const [page, setPage] = useState(0),
    [brand, setBrand] = useState(p.draft?.signature ?? p.accountName);
  const canvas = useRef<HTMLCanvasElement>(null);
  const slide = p.draft?.slides[page];
  const [renderError, setRenderError] = useState("");
  useEffect(() => {
    let active = true;
    // Draw into an offscreen canvas so an old async image load cannot overwrite a newer preview.
    const target = document.createElement("canvas");
    if (slide)
      drawStudioSlide(target, slide, brand, p.draft?.logo,p.draft?.design)
        .then(() => {
          if (active && canvas.current) {
            canvas.current.width = 1080;
            canvas.current.height = 1080;
            canvas.current.getContext("2d")?.drawImage(target, 0, 0);
            setRenderError("");
          }
        })
        .catch((e) => {
          if (active) setRenderError((e as Error).message);
        });
    return () => {
      active = false;
    };
  }, [slide, brand, p.draft?.logo,p.draft?.design]);
  const locked = p.disabled || busy;
  async function run(action: () => Promise<void>) {
    setBusy(true);
    p.onBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      p.onBusy(false);
    }
  }
  function update(values: Partial<StudioDraft["slides"][number]>) {
    if (p.draft)
      p.onDraft({
        ...p.draft,
        slides: p.draft.slides.map((s, i) =>
          i === page ? { ...s, ...values } : s,
        ),
      });
  }
  return (
    <section id="studio-ai" className="ai-studio">
      {!p.hideProposal&&<><div className="ai-studio-heading">
        <button
          type="button"
          className="button primary"
          disabled={locked || !config?.ready || !p.accountId || !p.title.trim()}
          onClick={() =>
            void run(async () => {
              const r = await aiApi("generate", {
                operation: "draft",
                month: p.planMonth || p.draft?.sourceMonth || monthNow(),
                slotId: p.plannedSlot?.id || p.draft?.sourceSlotId,
                accountId: p.accountId,
                campaignId: p.campaignId,
                text: p.title,
                format: p.format,
              });
              setCandidate(r.result.draft);
              setCandidateSource(source);
            })
          }
        ><AIRobotIcon/>
          {busy ? <SignalLoader size="inline" /> : "AIで原稿・構成を提案"}
        </button>
      </div>
      {!p.title.trim()&&<p className="note">管理用タイトルを入力するとAIで原稿・構成を提案できます</p>}
      {!config?.ready&&<p className="note">AIを利用できません。<a href="mailto:mogcia.client@gmail.com">運営に問い合わせる</a></p>}
      </>}{error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="note">
          {notice}
        </p>
      )}
      {candidate && (
        <div className="ai-output">
          <strong>原稿の提案</strong>
          <p className="caption-text">{candidate.caption}</p>
          {candidateSource !== source && (
            <p className="note">
              タイトルや投稿形式が変わりました。もう一度生成してください。
            </p>
          )}
          <ol>
            {candidate.slides.map((s, i) => (
              <li key={i}>
                <strong>{s.headline}</strong>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="button"
            disabled={locked || candidateSource !== source}
            onClick={() => {
              p.onDraft({
                ...candidate,
                id: crypto.randomUUID(),
                signature: brand,
                design:p.draft?.design||defaultDesign(p.colors),
                slides:candidate.slides.map((slide,i)=>({...slide,background:p.draft?.slides[i]?.background||p.draft?.slides[0]?.background})),
                logo: p.draft?.logo,
                sourceMonth: p.plannedSlot ? p.planMonth : p.draft?.sourceMonth,
                sourceSlotId: p.plannedSlot?.id || p.draft?.sourceSlotId,
              });
              p.onCaption(candidate.caption);
              setPage(0);
              setCandidate(undefined);
            }}
          >
            この原稿を採用
          </button>
          <button
            type="button"
            className="button"
            disabled={locked}
            onClick={() => setCandidate(undefined)}
          >
            閉じる
          </button>
        </div>
      )}
      {p.draft && slide && (
        <div className="studio-creative-grid">
          <div>
            <div className="format-tabs" aria-label="制作するページ">
              {p.draft.slides.map((_, i) => (
                <button
                  type="button"
                  key={i}
                  className={page === i ? "on" : ""}
                  disabled={locked}
                  onClick={() => setPage(i)}
                >
                  {i + 1}枚目
                </button>
              ))}
            </div>
            <DesignPicker value={p.draft.design||defaultDesign(p.colors)} disabled={locked} onChange={design=>p.onDraft({...p.draft!,design})}/>
            <label>
              見出し
              <input
                value={slide.headline}
                maxLength={60}
                disabled={locked}
                onChange={(e) => update({ headline: e.target.value })}
              />
            </label>
            <label>
              ページ本文
              <textarea
                value={slide.body}
                maxLength={240}
                disabled={locked}
                onChange={(e) => update({ body: e.target.value })}
              />
            </label>
            <label>
              画像の制作指示
              <textarea
                value={slide.imagePrompt}
                maxLength={800}
                disabled={locked}
                onChange={(e) => update({ imagePrompt: e.target.value })}
              />
            </label>
            <button
              type="button"
              className="button"
              disabled={locked || !config?.ready || !slide.imagePrompt.trim()}
              onClick={() =>
                void run(async () => {
                  const r = await aiApi("image", {
                    accountId: p.accountId,
                    prompt: slide.imagePrompt,
                  });
                  update({ background: r.media });
                  if (r.cached)
                    setNotice(
                      "保存済みの背景を使いました。別の画像を作るには制作指示を変えてください。",
                    );
                })
              }
            >
              {busy
                ? <SignalLoader size="inline" />
                : slide.background
                  ? "背景を生成・更新"
                  : "このページの背景を生成"}
            </button>
            <label>
              署名
              <input
                value={brand}
                maxLength={80}
                disabled={locked}
                onChange={(e) => {
                  setBrand(e.target.value);
                  if (p.draft)
                    p.onDraft({ ...p.draft, signature: e.target.value });
                }}
              />
            </label>
            <label>
              ロゴ（任意）
              <input
                type="file"
                accept="image/png,image/jpeg"
                disabled={locked}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  void run(async () => {
                    if (
                      file.size > 8 * 1024 * 1024 ||
                      !["image/png", "image/jpeg"].includes(file.type)
                    )
                      throw new Error("8MB以内のPNG・JPEGを選択してください。");
                    const image = await createImageBitmap(file);
                    const target = document.createElement("canvas");
                    target.width = 1024;
                    target.height = 1024;
                    const ctx = target.getContext("2d");
                    if (!ctx) throw new Error("ロゴを読み込めません。");
                    ctx.fillStyle = "#fff";
                    ctx.fillRect(0, 0, 1024, 1024);
                    const scale = 960 / Math.max(image.width, image.height),
                      w = image.width * scale,
                      h = image.height * scale;
                    ctx.drawImage(image, (1024 - w) / 2, (1024 - h) / 2, w, h);
                    image.close();
                    const blob = await new Promise<Blob>((resolve, reject) =>
                      target.toBlob(
                        (b) =>
                          b
                            ? resolve(b)
                            : reject(new Error("ロゴを変換できません。")),
                        "image/jpeg",
                        0.95,
                      ),
                    );
                    const form = new FormData();
                    form.set("file", blob, "logo.jpg");
                    const response = await fetch("/api/upload", {
                        method: "POST",
                        body: form,
                      }),
                      logo = await response.json();
                    if (!response.ok)
                      throw new Error(logo.error || "ロゴを保存できません。");
                    if (p.draft) p.onDraft({ ...p.draft, logo });
                  });
                }}
              />
            </label>
            {p.draft.logo && (
              <button
                type="button"
                className="button"
                disabled={locked}
                onClick={() => p.onDraft({ ...p.draft!, logo: undefined })}
              >
                ロゴを外す
              </button>
            )}
            <p className="muted">
              背景は1枚ずつ生成。文字は画像を再生成せずに編集できます。
            </p>
          </div>
          <div>
            <canvas
              ref={canvas}
              className="studio-canvas"
              aria-label={`${page + 1}枚目の画像プレビュー`}
            />
            {renderError && (
              <p role="alert" className="alert error">
                {renderError}
              </p>
            )}
            <button
              type="button"
              className="button primary"
              disabled={locked || !!renderError}
              onClick={() =>
                void run(async () => {
                  const target = document.createElement("canvas");
                  await drawStudioSlide(target, slide, brand, p.draft?.logo,p.draft?.design);
                  const blob = await new Promise<Blob>((resolve, reject) =>
                    target.toBlob(
                      (b) =>
                        b
                          ? resolve(b)
                          : reject(new Error("画像を作成できません。")),
                      "image/jpeg",
                      0.92,
                    ),
                  );
                  const form = new FormData();
                  form.set("file", blob, "studio.jpg");
                  const response = await fetch("/api/upload", {
                      method: "POST",
                      body: form,
                    }),
                    media = await response.json();
                  if (!response.ok)
                    throw new Error(media.error || "画像を保存できません。");
                  p.onMedia({
                    ...media,
                    studioPage: `${p.draft?.id || "legacy"}:${page}`,
                  });
                  setNotice(`${page + 1}枚目を投稿画像に追加しました。`);
                })
              }
            >
              この画像を投稿に使う
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
