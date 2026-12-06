export async function uploadVideo(file: File, accountId: string, maxDuration = 600) {
  if (file.size > 100 * 1024 * 1024)
    throw new Error("動画は100MB以内で選択してください。");
  const info = await new Promise<{
    width: number;
    height: number;
    duration: number;
  }>((resolve, reject) => {
    const video = document.createElement("video"),
      url = URL.createObjectURL(file);
    const cleanup = () => {
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
    };
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      const result = {
        width: video.videoWidth,
        height: video.videoHeight,
        duration: video.duration,
      };
      cleanup();
      resolve(result);
    };
    video.onerror = () => {
      cleanup();
      reject(new Error("MP4動画を読み込めませんでした。"));
    };
    video.src = url;
  });
  if (
    !Number.isFinite(info.duration) ||
    info.duration < 3 ||
    info.duration > maxDuration
  )
    throw new Error(maxDuration === 60 ? "ストーリーズの動画は3〜60秒で選択してください。" : "動画は3秒〜10分で選択してください。");
  const start = await fetch("/api/upload/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountId, size: file.size }),
    }),
    data = await start.json();
  if (!start.ok)
    throw new Error(data.error || "動画のアップロードを開始できません。");
  if (data.mode === "local") {
    const form = new FormData();
    form.set("file", file);
    form.set("accountId", accountId);
    for (const [k, v] of Object.entries(info)) form.set(k, String(v));
    const response = await fetch("/api/upload", { method: "POST", body: form }),
      result = await response.json();
    if (!response.ok) throw new Error(result.error || "動画を保存できません。");
    return result;
  }
  const upload = await fetch(data.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "video/mp4", "x-goog-if-generation-match":"0" },
    body: file,
  });
  if (!upload.ok)
    throw new Error("動画をアップロードできませんでした。再度お試しください。");
  const finish = await fetch("/api/upload/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountId, id: data.id, ...info }),
    }),
    result = await finish.json();
  if (!finish.ok) throw new Error(result.error || "動画を保存できません。");
  return result;
}
