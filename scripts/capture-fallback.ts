/**
 * Captures the hero's no-WebGL fallback picture from the real render.
 * Needs the dev server running. Usage: npx tsx scripts/capture-fallback.ts [baseUrl]
 */
import { chromium } from "@playwright/test";

async function main() {
  const base = process.argv[2] ?? "http://localhost:3123";
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await page.goto(base + "/");
  await page.waitForSelector('[data-hero][data-ready="true"]', { timeout: 60_000 });
  await page.waitForTimeout(1500);
  await page.locator("[data-hero]").screenshot({ path: "public/landing/seam-fallback.png", type: "png" });
  await browser.close();
  console.log("wrote public/landing/seam-fallback.png");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
