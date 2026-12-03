import { readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";

// Read only server-side AI settings from the application environment.
export function aiSettings() {
  let shared: Record<string, string | undefined> = {};
  if (process.env.NODE_ENV !== "production") {
    try {
      shared = parseEnv(
        readFileSync(path.resolve(process.cwd(), ".env.local"), "utf8"),
      );
    } catch (error) {
      if ((error as { code?: string }).code !== "ENOENT") throw error;
    }
  }
  const value = (name: string) => shared[name] ?? process.env[name];
  return {
    apiKey: value("OPENAI_API_KEY")?.trim() || "",
    enabled: value("SIGNAL_AI_ENABLED") !== "0",
    budgetUsd: Math.min(
      3,
      Math.max(0.01, Number(value("SIGNAL_AI_MONTHLY_BUDGET_USD")) || 3),
    ),
  };
}
