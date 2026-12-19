import { test, expect } from "@playwright/test";
import { newProject } from "../../src/model/project";

test("landing hero has the headline and one button", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Print something\s*that does something\./);
  const hero = page.locator("[data-hero]");
  // one call to action: the switcher pills and nav links are not CTAs
  await expect(hero.locator("[data-cta]")).toHaveCount(1);
  await expect(hero.locator("[data-cta]")).toHaveText("Start with a sentence");
});

test("start with a sentence opens the Describe step and keeps the project", async ({ page }) => {
  await page.goto("/");
  await page.evaluate((proj) => {
    localStorage.setItem("poiara.ui.v1", JSON.stringify({ state: { step: 4, mode: "design" }, version: 0 }));
    localStorage.setItem("poiara.project.v1", JSON.stringify({ state: { project: proj }, version: 0 }));
  }, newProject("x"));
  await page.reload();
  await page.locator("[data-hero]").getByRole("link", { name: "Start with a sentence" }).click();
  await expect(page).toHaveURL(/\/make$/);
  await expect(page.getByRole("heading", { name: "What do you want to build?" })).toBeVisible();
  await expect(page.getByLabel("Describe your gadget")).toHaveValue("x");
});

import type { Page } from "@playwright/test";
const hero = (page: Page) => page.locator("[data-hero]");
const num = async (page: Page, attr: string) => Number(await hero(page).getAttribute(attr));
async function ready(page: Page, reduced = true) {
  if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(hero(page)).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
}

test("seam drags with the mouse", async ({ page }) => {
  await ready(page);
  const s = page.getByRole("slider", { name: "Look inside" });
  const b = (await s.boundingBox())!;
  const W = page.viewportSize()!.width;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(W * 0.8, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => num(page, "data-seam")).toBeGreaterThan(W * 0.77);
  expect(await num(page, "data-seam")).toBeLessThan(W * 0.83);
});

test("seam moves with the keyboard", async ({ page }) => {
  await ready(page);
  const before = await num(page, "data-seam");
  await page.getByRole("slider", { name: "Look inside" }).focus();
  await page.keyboard.press("ArrowLeft");
  const W = page.viewportSize()!.width;
  await expect.poll(() => num(page, "data-seam")).toBeLessThan(before - W * 0.03);
});

test("bot rotates on drag but not when dragging the seam", async ({ page }) => {
  await ready(page);
  const y0 = await num(page, "data-yaw");
  const s = (await page.getByRole("slider", { name: "Look inside" }).boundingBox())!;
  await page.mouse.move(s.x + s.width / 2, s.y + 100);
  await page.mouse.down();
  await page.mouse.move(s.x - 200, s.y + 100, { steps: 6 });
  await page.mouse.up();
  expect(await num(page, "data-yaw")).toBeCloseTo(y0, 2);
  const canvas = (await page.locator("[data-hero] canvas").boundingBox())!;
  const seamNow = await num(page, "data-seam");
  const x = Math.min(seamNow - 60, canvas.x + canvas.width * 0.5);
  await page.mouse.move(x, canvas.y + canvas.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(x - 120, canvas.y + canvas.height * 0.5, { steps: 6 });
  await page.mouse.up();
  expect(Math.abs((await num(page, "data-yaw")) - y0)).toBeGreaterThan(0.3);
});

test("body switch keeps the last click", async ({ page }) => {
  await ready(page);
  const h = hero(page);
  await h.getByRole("button", { name: "Retro TV" }).click();
  await h.getByRole("button", { name: "Rounded cube" }).click();
  await h.getByRole("button", { name: "Retro TV" }).click();
  await page.waitForTimeout(1000);
  await expect(h).toHaveAttribute("data-style", "retro-tv");
});

test("resize keeps the seam in bounds", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page);
  await page.getByRole("slider", { name: "Look inside" }).focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowRight");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => { const x = await num(page, "data-seam"); return x >= 30 && x <= 360; }).toBe(true);
});

test("reduced motion starts at rest", async ({ page }) => {
  await ready(page);
  const a = await num(page, "data-seam");
  await page.waitForTimeout(1000);
  expect(await num(page, "data-seam")).toBeCloseTo(a, 0);
});

test("no webgl shows the fallback picture", async ({ page }) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    // @ts-expect-error test override
    HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
      if (String(type).startsWith("webgl")) return null;
      return orig.call(this, type, ...rest);
    };
  });
  await page.goto("/");
  await expect(page.getByRole("img", { name: /A Poiara desk bot split in two/ })).toBeVisible();
});

import { readFile, writeFile } from "node:fs/promises";
const WL = "data/waitlist.jsonl";
async function linesFor(email: string) {
  const all = (await readFile(WL, "utf8").catch(() => "")).split("\n").filter(Boolean);
  return all.filter((l) => l.includes(email));
}
async function removeEmail(email: string) {
  const all = (await readFile(WL, "utf8").catch(() => "")).split("\n").filter(Boolean);
  await writeFile(WL, all.filter((l) => !l.includes(email)).map((l) => l + "\n").join("")).catch(() => {});
}
async function fillKit(page: Page, email: string) {
  const kit = page.locator("#kit");
  await kit.getByLabel("Email", { exact: true }).fill(email);
  await kit.getByLabel("I have a 3D printer").check();
  await kit.getByLabel("The parts and a printed body").check();
  await kit.getByLabel("Email me when kits are ready.").check();
}

test("what you need follows the claims flags", async ({ page }) => {
  await page.goto("/");
  const need = page.locator("#need");
  await expect(need).toContainText("Some displays ship with loose pins");
  await expect(need).not.toContainText("No soldering.");
});

test("waitlist submits once", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;
  await page.goto("/");
  await fillKit(page, email);
  await page.locator("#kit").getByRole("button", { name: "Save me a kit" }).dblclick();
  await expect(page.locator("#kit")).toContainText("You're on the list. We'll email you when kits are ready, and nothing else.");
  expect(await linesFor(email)).toHaveLength(1);
  await removeEmail(email);
});

test("waitlist shows a retry message on failure", async ({ page }) => {
  await page.route("**/api/waitlist", (r) => r.fulfill({ status: 500, body: "{}" }));
  await page.goto("/");
  await fillKit(page, "fail@example.com");
  const btn = page.locator("#kit").getByRole("button", { name: "Save me a kit" });
  await btn.click();
  await expect(page.locator("#kit")).toContainText("That didn't go through. Try again in a moment.");
  await expect(btn).toBeEnabled();
});

test("hero still has one call to action with the sections below", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#faq")).toBeVisible();
  await expect(page.locator("[data-hero] [data-cta]")).toHaveCount(1);
});

test("phone layout stacks the copy above the 3D", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  const h1 = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
  const canvas = (await page.locator("[data-hero] canvas").boundingBox())!;
  expect(h1.y + h1.height).toBeLessThanOrEqual(canvas.y + 1);
  const cta = (await page.locator("[data-hero] [data-cta]").boundingBox())!;
  expect(cta.y + cta.height).toBeLessThanOrEqual(canvas.y + 1);
});

test("no hype words on the page", async ({ page }) => {
  await page.goto("/");
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(/\b(revolutionary|unleash|seamless|magic|ai-powered|smart|empower)\b/i);
});

test("the 3D model is labelled for screen readers", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('[aria-label="3D model of a Poiara desk bot"]')).toHaveCount(1);
  await expect(page.locator("[data-hero] .sr-only li")).toHaveCount(5);
});

test("the landing page loads without console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await ready(page);
  await page.waitForTimeout(500);
  expect(errors.filter((e) => !/Download the React DevTools/.test(e))).toEqual([]);
});

test("start with a sentence opens Describe even if the build guide was open", async ({ page }) => {
  await page.goto("/");
  await page.evaluate((proj) => {
    localStorage.setItem("poiara.ui.v1", JSON.stringify({ state: { step: 6, mode: "guide" }, version: 0 }));
    localStorage.setItem("poiara.project.v1", JSON.stringify({ state: { project: proj }, version: 0 }));
  }, newProject("keep me"));
  await page.reload();
  await page.locator("[data-hero] [data-cta]").click();
  await expect(page.getByRole("heading", { name: "What do you want to build?" })).toBeVisible();
  await expect(page.getByLabel("Describe your gadget")).toHaveValue("keep me");
});

test("parts and wires still show when the shell file can't load", async ({ page }) => {
  await page.route("**/landing/*.json", (r) => r.fulfill({ status: 404, body: "" }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(hero(page)).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
  await expect(hero(page)).toHaveAttribute("data-parts", "5");
  await expect(hero(page)).toHaveAttribute("data-shell", "missing");
});

test("the seam shows where it cuts, in millimetres of the real bot", async ({ page }) => {
  await ready(page);
  const mm = page.locator("[data-hero] .hero-seam .mm");
  await expect(mm).toHaveText(/^cut at \d+ mm$/);
  const value = Number((await mm.textContent())!.match(/\d+/)![0]);
  expect(value).toBeGreaterThanOrEqual(0);
  expect(value).toBeLessThanOrEqual(80);
  // Moving the seam left cuts nearer the bot's left side.
  await page.getByRole("slider", { name: "Look inside" }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(async () => Number((await mm.textContent())!.match(/\d+/)![0])).toBeLessThan(value);
});

test("the 3D stops drawing while the hero is scrolled out of view", async ({ page }) => {
  await ready(page);
  const frames = () => num(page, "data-frames");
  const a = await frames();
  await expect.poll(frames).toBeGreaterThan(a);
  await page.locator("#faq").scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const b = await frames();
  await page.waitForTimeout(600);
  expect(await frames()).toBe(b);
  await page.locator("[data-hero]").scrollIntoViewIfNeeded();
  await expect.poll(frames).toBeGreaterThan(b);
});

// ---- one moving moment (addendum §9) ----
test("after the intro nothing moves on its own", async ({ page }) => {
  await ready(page, false);
  await page.waitForTimeout(2600);
  const seam = await num(page, "data-seam");
  const yaw = await num(page, "data-yaw");
  await page.waitForTimeout(1500);
  expect(await num(page, "data-seam")).toBeCloseTo(seam, 0);
  expect(await num(page, "data-yaw")).toBeCloseTo(yaw, 2);
  const anim = await page.locator(".hero-code").evaluate((el) => getComputedStyle(el).animationName);
  expect(anim).toBe("none");
});

test("hovering the button makes the bot nod once", async ({ page }) => {
  await ready(page, false);
  await page.waitForTimeout(2600);
  const before = await num(page, "data-nods");
  await page.locator("[data-hero] [data-cta]").hover();
  await expect.poll(() => num(page, "data-nods")).toBe(before + 1);
});

test("labels use sentence case except the two side labels", async ({ page }) => {
  await page.goto("/");
  const tt = (sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).textTransform);
  expect(await tt(".hero-links a")).toBe("none");
  expect(await tt(".hero-hint")).toBe("none");
  expect(await tt(".hero-bodies span")).toBe("none");
  expect(await tt(".hero-side.l")).toBe("uppercase");
});

test("waitlist names the field that needs fixing", async ({ page }) => {
  await page.route("**/api/waitlist", (r) => r.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "invalid", field: "email" }) }));
  await page.goto("/");
  await fillKit(page, "x@example.com");
  await page.locator("#kit").getByRole("button", { name: "Save me a kit" }).click();
  await expect(page.locator("#kit")).toContainText("Check your email address.");
});

test("How it works is one continuous strip, not three cards", async ({ page }) => {
  await page.goto("/");
  const strip = page.locator("#how .steps");
  expect(await strip.evaluate((el) => getComputedStyle(el).columnGap)).toBe("0px");
  expect(await page.locator("#how .step-visual").first().evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe("0px");
  await expect(page.locator("#how")).toContainText("Step 5 of 13");
});
