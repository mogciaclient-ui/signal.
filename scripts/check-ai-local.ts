import { writeFile } from "node:fs/promises";
const base = "http://127.0.0.1:3100";
async function api(path: string, body?: unknown) {
  const r = await fetch(
    `${base}/api/${path}`,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", Origin: base },
          body: JSON.stringify(body),
        }
      : {},
  );
  let d;
  try {
    d = await r.json();
  } catch {
    throw new Error(`HTTP ${r.status}`);
  }
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}: ${d.error}`);
  return d;
}
const month = "2099-12";
try {
  const initial = await api("state");
  if (!initial.demo) throw new Error("Only a demo environment may be tested");
  const existing = initial.workspace.strategies?.find(
    (p: { month: string }) => p.month === month,
  );
  if (existing && existing.notes !== "動作確認用。架空の実績・料金を作らない。")
    throw new Error("Test month is already in use");
  const { blankStrategy } = await import("../lib/strategy");
  const { plan } = existing
    ? { plan: existing }
    : await api("strategy", {
        ...blankStrategy(month),
        objective: "ホームページの見直し相談につなげる",
        audience:
          "サイトが古いと感じるが、全面改修か部分修正か迷っている店舗オーナー",
        offer: "目的と課題を整理し、必要な改善範囲から提案する",
        pillars: ["見直しの判断基準", "部分修正の考え方", "相談前の整理"],
        cta: "プロフィールから相談フォームへ",
        notes: "動作確認用。架空の実績・料金を作らない。",
      });
  console.log("strategy_saved");
  const input = {
    operation: "strategy",
    month,
    revision: plan.revision,
    accountId: initial.accounts[0]?.id,
  };
  const generated = await api("ai/generate", input);
  if (generated.result.variants.length !== 3 || generated.plan.slots.length)
    throw new Error("Invalid generated state");
  console.log("sol_three_variants_generated");
  const cached = await api("ai/generate", {
    ...input,
    revision: generated.plan.revision,
  });
  if (!cached.cached || cached.usage.requests !== generated.usage.requests)
    throw new Error("Cache failed");
  console.log("cache_reused_without_another_request");
  const selected = await api("ai/select", {
    month,
    revision: cached.plan.revision,
    aiId: cached.plan.ai.id,
    kind: "trust",
  });
  if (selected.plan.slots.length !== 4) throw new Error("Adoption failed");
  const reloaded = await api("state");
  const saved = reloaded.workspace.strategies.find(
    (p: { month: string }) => p.month === month,
  );
  if (saved.ai.selected !== "trust" || saved.slots.length !== 4)
    throw new Error("Reload failed");
  const report = {
    checkedAt: new Date().toISOString(),
    generatedModel: generated.result.model,
    variants: 3,
    posts: 4,
    cache: true,
    adoption: true,
    persistence: true,
    estimatedUsd: generated.usage.spentOrReservedUsd,
    example: generated.result.variants[0],
  };
  await writeFile(
    ".local/openai-strategy-check.json",
    JSON.stringify(report, null, 2),
  );
  console.log(
    JSON.stringify({
      success: true,
      model: report.generatedModel,
      variants: 3,
      posts: 4,
      estimatedUsd: report.estimatedUsd,
    }),
  );
} catch (e) {
  console.log((e as Error).message);
  process.exitCode = 1;
}
