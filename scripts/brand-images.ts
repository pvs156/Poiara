/**
 * Draws the site's icons from the logo's O, and takes the picture that shared links show from the landing page itself.
 * Needs the site running. Usage: npx tsx scripts/brand-images.ts [baseUrl]
 */
import { writeFileSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";
import { MARK } from "../src/landing/mark";
import { TONES } from "../src/landing/tones";

const { wall, ink } = TONES.red;
// The O with its two eyes: paths 1 and 2 of the wordmark, between x 82 and 182.
const face = MARK.slice(1, 3).map(([d, w]) => `<path d="${d}" stroke-width="${w}"/>`).join("");
const icon = (corner: number, room: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${82 - room} ${-room} ${100 + 2 * room} ${100 + 2 * room}"><rect x="${82 - room}" y="${-room}" width="${100 + 2 * room}" height="${100 + 2 * room}" rx="${corner}" fill="${wall}"/><g fill="none" stroke="${ink}" stroke-linecap="round" stroke-linejoin="round">${face}</g></svg>\n`;

async function png(page: Page, svg: string, size: number): Promise<Buffer> {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  return page.screenshot({ omitBackground: true });
}

/** An .ico is a small table of contents in front of ordinary PNGs. */
function ico(images: { size: number; data: Buffer }[]): Buffer {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let at = head.length;
  images.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(size, e);
    head.writeUInt8(size, e + 1);
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8);
    head.writeUInt32LE(at, e + 12);
    at += data.length;
  });
  return Buffer.concat([head, ...images.map((x) => x.data)]);
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const tab = icon(30, 12);
  writeFileSync("src/app/icon.svg", tab);
  writeFileSync("src/app/favicon.ico", ico([{ size: 16, data: await png(page, tab, 16) }, { size: 32, data: await png(page, tab, 32) }, { size: 48, data: await png(page, tab, 48) }]));
  // A phone rounds the corners itself.
  writeFileSync("src/app/apple-icon.png", await png(page, icon(0, 24), 180));

  const site = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: "reduce" });
  await site.goto(process.argv[2] ?? "http://localhost:3123");
  await site.locator("main.landing:not(.typing)").waitFor({ timeout: 60_000 });
  // Only the headline, the robot and the logo.
  await site.addStyleTag({ content: "#make,header nav,header a{visibility:hidden!important}.landing .lp-big{padding-top:11.5svh;font-size:150px}header .lp-logo{width:150px!important}" });
  await site.waitForTimeout(4000);
  await site.screenshot({ path: "src/app/opengraph-image.png" });
  await browser.close();
  console.log("wrote the icons and the shared picture in src/app");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
