/**
 * Captures the story's no-WebGL still (the assembled bot, page top) from the real render.
 * Needs the dev server running. Usage: npx tsx scripts/capture-fallback.ts [baseUrl]
 */
import { chromium } from "@playwright/test";

async function main() {
  const base = process.argv[2] ?? "http://localhost:3123";
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await page.goto(base + "/");
  await page.waitForSelector('[data-hero][data-ready="true"]', { timeout: 60_000 });
  // Only the 3D and the word: the live page draws its own text over the still.
  await page.addStyleTag({ content: ".story-stage > :not(.story-canvas):not(.story-word) { visibility: hidden !important; }" });
  await page.waitForTimeout(1500);
  await page.locator("[data-hero] .story-canvas").screenshot({ path: "public/landing/story-fallback.png", type: "png" });
  await browser.close();
  console.log("wrote public/landing/story-fallback.png");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
