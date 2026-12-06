import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { AppError, demo, type Actor, type Media } from "./model";
import { storage, signedMedia } from "./platform";
export async function saveMedia(actor: Actor, bytes: Buffer, story = false): Promise<Media> {
  const image = sharp(bytes, { limitInputPixels: 40_000_000 }).rotate();
  const meta = await image.metadata();
  if (
    !meta.width ||
    !meta.height ||
    meta.width / meta.height < (story ? 9 / 16 - 0.01 : 0.8) ||
    meta.width / meta.height > 1.91
  )
    throw new AppError(400, story ? "ストーリーズの画像は9:16〜1.91:1にしてください。" : "画像の縦横比は4:5〜1.91:1にしてください。");
  const result = await image
    .resize({ width: 1080, withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer({ resolveWithObject: true });
  const id = crypto.randomUUID(),
    storagePath = `workspaces/${actor.workspaceId}/${id}.jpg`;
  if (demo()) {
    await mkdir(path.join(process.cwd(), ".local", "uploads"), {
      recursive: true,
    });
    await writeFile(
      path.join(process.cwd(), ".local", "uploads", `${id}.jpg`),
      result.data,
    );
  } else
    await storage()
      .file(storagePath)
      .save(result.data, { contentType: "image/jpeg", resumable: false });
  return {
    id,
    path: storagePath,
    url: await mediaUrl(storagePath),
    mime: "image/jpeg",
    width: result.info.width,
    height: result.info.height,
  };
}
export async function mediaUrl(storagePath: string) {
  return demo()
    ? `/api/media/${path.basename(storagePath, ".jpg")}`
    : signedMedia(storagePath);
}
export async function mediaBytes(actor: Actor, id: string, video = false) {
  if (!/^[a-f\d-]{36}$/i.test(id))
    throw new AppError(400, "画像IDが正しくありません。");
  return demo()
    ? readFile(
        path.join(
          process.cwd(),
          ".local",
          "uploads",
          `${id}.${video ? "mp4" : "jpg"}`,
        ),
      )
    : (
        await storage()
          .file(
            `workspaces/${actor.workspaceId}/${id}.${video ? "mp4" : "jpg"}`,
          )
          .download()
      )[0];
}

export const maxVideoBytes = 100 * 1024 * 1024;
export function videoInfo(value: {
  width?: unknown;
  height?: unknown;
  duration?: unknown;
}) {
  const width = Number(value.width),
    height = Number(value.height),
    duration = Number(value.duration);
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    width > 7680 ||
    height > 7680 ||
    !Number.isFinite(duration) ||
    duration < 3 ||
    duration > 600
  )
    throw new AppError(
      400,
      "MP4動画は3秒〜10分、最大100MBで選択してください。",
    );
  return { width: Math.round(width), height: Math.round(height), duration };
}
export async function videoUploadStart(actor: Actor, size: number) {
  if (!Number.isSafeInteger(size) || size < 1 || size > maxVideoBytes)
    throw new AppError(400, "動画は100MB以内で選択してください。");
  const id = crypto.randomUUID(),
    storagePath = `workspaces/${actor.workspaceId}/${id}.mp4`;
  if (demo()) return { mode: "local" };
  const [uploadUrl] = await storage()
    .file(storagePath)
    .getSignedUrl({
      version: "v4",
      action: "write",
      expires: Date.now() + 10 * 60000,
      contentType: "video/mp4",
      extensionHeaders: {"content-length":String(size)},
    });
  return { mode: "gcs", id, uploadUrl };
}
export async function completeVideo(
  actor: Actor,
  id: string,
  info: { width?: unknown; height?: unknown; duration?: unknown },
) {
  if (!/^[a-f\d-]{36}$/i.test(id))
    throw new AppError(400, "動画IDが正しくありません。");
  const dimensions = videoInfo(info),
    storagePath = `workspaces/${actor.workspaceId}/${id}.mp4`,
    file = storage().file(storagePath);
  const [metadata] = await file.getMetadata(),
    size = Number(metadata.size);
  if (metadata.contentType !== "video/mp4" || !size || size > maxVideoBytes)
    throw new AppError(400, "動画の形式・サイズを確認してください。");
  const head: Buffer[] = [];
  for await (const chunk of file.createReadStream({ start: 0, end: 31 }))
    head.push(Buffer.from(chunk));
  if (Buffer.concat(head).toString("ascii", 4, 8) !== "ftyp")
    throw new AppError(400, "MP4動画を選択してください。");
  return {
    id,
    path: storagePath,
    url: await signedMedia(storagePath),
    mime: "video/mp4",
    ...dimensions,
    size,
  };
}
export async function saveLocalVideo(
  actor: Actor,
  bytes: Buffer,
  info: { width?: unknown; height?: unknown; duration?: unknown },
): Promise<Media> {
  if (!demo())
    throw new AppError(400, "動画は直接アップロードをご利用ください。");
  const dimensions = videoInfo(info);
  if (bytes.length > maxVideoBytes || bytes.toString("ascii", 4, 8) !== "ftyp")
    throw new AppError(400, "100MB以内のMP4動画を選択してください。");
  const id = crypto.randomUUID();
  await mkdir(path.join(process.cwd(), ".local", "uploads"), {
    recursive: true,
  });
  await writeFile(
    path.join(process.cwd(), ".local", "uploads", `${id}.mp4`),
    bytes,
  );
  return {
    id,
    path: `workspaces/${actor.workspaceId}/${id}.mp4`,
    url: `/api/media/${id}?type=video`,
    mime: "video/mp4",
    ...dimensions,
    size: bytes.length,
  };
}
