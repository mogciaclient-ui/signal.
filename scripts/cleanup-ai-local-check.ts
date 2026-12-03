import { readFile, writeFile, rename } from "node:fs/promises";
import { blankStrategy } from "../lib/strategy";
import type { State } from "../lib/model";
const file = ".local/demo.json";
const state: State = JSON.parse(await readFile(file, "utf8"));
const test = state.workspace.strategies?.find((p) => p.month === "2099-12");
if (test) {
  if (
    test.notes !== "動作確認用。架空の実績・料金を作らない。" ||
    test.aiRequests?.some((r) => r.status === "running")
  )
    throw new Error("Test plan is not safe to remove");
  await writeFile(
    ".local/openai-test-plan.json",
    JSON.stringify(test, null, 2),
  );
  state.workspace.strategies = state.workspace.strategies!.filter(
    (p) => p !== test,
  );
  let current = state.workspace.strategies.find(
    (p) => p.month === blankStrategy().month,
  );
  if (!current) {
    current = blankStrategy();
    state.workspace.strategies.push(current);
  }
  const ids = new Set(current.aiRequests?.map((r) => r.id));
  current.aiRequests = [
    ...(current.aiRequests || []),
    ...(test.aiRequests || []).filter((r) => !ids.has(r.id)),
  ];
  await writeFile(file + ".tmp", JSON.stringify(state));
  await rename(file + ".tmp", file);
  console.log(
    "Removed only the test plan; preserved usage records and existing workspace data.",
  );
}
