import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
export function zernioSettings() {
  let local: Record<string, string | undefined> = {};
  if (process.env.NODE_ENV !== "production") {
    try {
      local = parseEnv(readFileSync(".env.local", "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  const get = (key: string) => local[key] ?? process.env[key];
  return {
    key: get("ZERNIO_API_KEY")?.trim(),
    workspaceId: get("ZERNIO_WORKSPACE_ID"),
    profileId: get("ZERNIO_PROFILE_ID"),
  };
}
