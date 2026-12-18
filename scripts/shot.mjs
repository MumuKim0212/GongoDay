import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const [outDir = "shots", ...paths] = process.argv.slice(2);
const targets = paths.length > 0 ? paths : ["/"];
const base = process.env.BASE_URL ?? "http://localhost:3000";

fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 1400 } });

for (const target of targets) {
  const url = base + target;
  const res = await page.goto(url, { waitUntil: "networkidle" });
  const name = (target.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "") || "home") + ".png";
  const file = path.join(outDir, name);
  await page.screenshot({ path: file, fullPage: true });

  const cards = await page.locator("article").count();
  console.log(`${String(res?.status()).padEnd(4)} ${target.padEnd(26)} 카드 ${String(cards).padStart(2)}  → ${file}`);
}

await browser.close();
