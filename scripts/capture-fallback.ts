/**
 * Saves the picture the landing page shows where a browser has no 3D: the first gallery photo, which the page takes
 * itself from the real pieces. Needs the dev server running. Usage: npx tsx scripts/capture-fallback.ts [baseUrl]
 */
import { writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const OUT = "public/landing/still.webp";

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await page.goto((process.argv[2] ?? "http://localhost:3123") + "/");
  await page.locator("#more").scrollIntoViewIfNeeded();
  const photo = page.locator("#more .lp-tile").first().locator("img").first();
  const src = await photo.getAttribute("src", { timeout: 60_000 });
  await writeFile(OUT, Buffer.from(src!.split(",")[1], "base64"));
  await browser.close();
  console.log(`wrote ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
