import { readdir, rm } from "node:fs/promises";
const directory = new URL("../.next/standalone/", import.meta.url);
for (const entry of await readdir(directory)) {
  if (entry === ".env" || entry.startsWith(".env."))
    await rm(new URL(entry, directory));
}
