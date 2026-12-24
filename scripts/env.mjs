import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Same order as Next.js: the shell first, then .env.local, then .env.
for (const name of [".env.local", ".env"]) {
  const file = path.join(repoRoot, name);
  if (fs.existsSync(file)) process.loadEnvFile(file);
}

/** @type {Record<string, string>} */
export const env = process.env;
