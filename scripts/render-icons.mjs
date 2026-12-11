import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const svg = fs.readFileSync(path.join(ROOT, "assets/icons/leocycle.svg"), "utf8");
const TARGETS = [
  ["assets/icons/leocycle.png", 512],
  ["apps/web/public/icon-512.png", 512],
  ["apps/web/public/icon-192.png", 192],
];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const [file, size] of TARGETS) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    const sized = svg.replace("<svg ", `<svg width="${size}" height="${size}" style="display:block" `);
    await page.setContent(`<html><body style="margin:0;background:transparent">${sized}</body></html>`);
    fs.mkdirSync(path.dirname(path.join(ROOT, file)), { recursive: true });
    fs.writeFileSync(path.join(ROOT, file), await page.screenshot({ omitBackground: true }));
    await page.close();
  }
} finally {
  await browser.close();
}
fs.copyFileSync(path.join(ROOT, "assets/icons/leocycle.svg"), path.join(ROOT, "apps/web/public/favicon.svg"));
console.log(`rendered ${TARGETS.length} icons`);
