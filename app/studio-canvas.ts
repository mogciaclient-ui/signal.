import type { StudioDraft } from "../lib/model";
export function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
) {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const char of paragraph) {
      if (line && ctx.measureText(line + char).width > maxWidth) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
    lines.push(line);
  }
  return lines;
}
export async function drawStudioSlide(
  canvas: HTMLCanvasElement,
  slide: StudioDraft["slides"][number],
  brand: string,
  logo?: StudioDraft["logo"],
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("画像プレビューを作成できません。");
  canvas.width = 1080;
  canvas.height = 1080;
  await document.fonts.ready;
  ctx.fillStyle = "#faf8f5";
  ctx.fillRect(0, 0, 1080, 1080);
  if (slide.background) {
    const image = new Image();
    image.src = `/api/media/${slide.background.id}`;
    await image.decode();
    ctx.drawImage(image, 0, 0, 1080, 1080);
  }
  ctx.fillStyle = "rgba(255,255,255,.93)";
  ctx.fillRect(48, 48, 984, 438);
  ctx.fillStyle = "#ff8a15";
  ctx.fillRect(48, 48, 12, 438);
  ctx.fillStyle = "#222";
  ctx.font = "700 58px sans-serif";
  const headlines = wrapLines(ctx, slide.headline, 868);
  ctx.font = "400 30px sans-serif";
  const body = wrapLines(ctx, slide.body, 868);
  if (headlines.length > 3 || body.length > 5)
    throw new Error("文字が枠に収まりません。見出しや本文を短くしてください。");
  ctx.font = "700 58px sans-serif";
  headlines.forEach((line, i) => ctx.fillText(line, 100, 138 + i * 76));
  const bodyY = 154 + headlines.length * 76;
  if (bodyY + (body.length - 1) * 42 > 455)
    throw new Error("文字が枠に収まりません。本文を短くしてください。");
  ctx.font = "400 30px sans-serif";
  body.forEach((line, i) => ctx.fillText(line, 100, bodyY + i * 42));
  if (brand.trim() || logo) {
    ctx.fillStyle = "rgba(255,255,255,.94)";
    ctx.fillRect(48, 946, 984, 86);
    ctx.fillStyle = "#222";
    ctx.font = "600 30px sans-serif";
    ctx.fillText(brand, logo ? 174 : 84, 1001, logo ? 822 : 912);
    if (logo) {
      const image = new Image();
      image.src = `/api/media/${logo.id}`;
      await image.decode();
      ctx.drawImage(image, 68, 957, 64, 64);
    }
  }
}
