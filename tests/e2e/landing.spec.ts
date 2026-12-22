import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { newProject } from "../../src/model/project";
import { buildGuide } from "../../src/guide/steps";
import { heroProject } from "../../src/landing/meshData";
import { REST } from "../../src/landing/story";

const hero = (page: Page) => page.locator("[data-hero]");
const num = async (page: Page, attr: string) => Number(await hero(page).getAttribute(attr));
async function ready(page: Page, reduced = true) {
  if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(hero(page)).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
}
/** Scroll the story to progress p (0..1). */
async function scrollStory(page: Page, p: number) {
  await page.evaluate((p) => {
    const t = document.querySelector("[data-hero]") as HTMLElement;
    const top = t.getBoundingClientRect().top + scrollY;
    scrollTo(0, top + p * (t.offsetHeight - innerHeight));
  }, p);
}

// ---------- hero ----------

test("landing hero has the headline and one button", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Print something\s*that does something\./);
  await expect(hero(page).locator("[data-cta]")).toHaveCount(1);
  await expect(hero(page).locator("[data-cta]")).toHaveText("Start this Rounded cube");
});

test("Start opens the chat on a new project and keeps the last one, which Resume names and opens", async ({ page }) => {
  await page.goto("/");
  await page.evaluate((proj) => {
    localStorage.setItem("poiara.ui.v1", JSON.stringify({ state: { tab: "code", mode: "design" }, version: 0 }));
    localStorage.setItem("poiara.project.v1", JSON.stringify({ state: { project: proj }, version: 0 }));
  }, newProject("x"));
  await page.reload();
  await hero(page).getByRole("button", { name: "Retro TV" }).click();
  await hero(page).getByRole("link", { name: "Start this Retro TV" }).click();
  await expect(page).toHaveURL(/\/make$/);
  await expect(page.getByText("Describe your bot on the left to start")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Message Poiara" })).toBeVisible();
  await expect(page.getByTestId("design-name")).toHaveText("Untitled bot");
  await expect(page.getByText("This is a new Retro TV project.")).toBeVisible();
  await page.goto("/");
  await hero(page).getByRole("link", { name: "Resume x" }).click();
  await expect(page).toHaveURL(/\/make$/);
  await expect(page.getByTestId("design-name")).toHaveText("x");
});

test("Start opens the chat even if the build guide was open", async ({ page }) => {
  await page.goto("/");
  await page.evaluate((proj) => {
    localStorage.setItem("poiara.ui.v1", JSON.stringify({ state: { step: 6, mode: "guide" }, version: 0 }));
    localStorage.setItem("poiara.project.v1", JSON.stringify({ state: { project: proj }, version: 0 }));
  }, newProject("keep me"));
  await page.reload();
  await hero(page).locator("[data-cta]").click();
  await expect(page.getByText("Describe your bot on the left to start")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Message Poiara" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Resume keep me" })).toBeVisible();
});

// ---------- the story ----------

test("scrolling walks through Shape, Wire, Code and Build", async ({ page }) => {
  await ready(page);
  const titles = ["", "Shape it.", "Wire it.", "Code it.", "Build it."];
  for (let i = 1; i <= 4; i++) {
    await scrollStory(page, REST[i]);
    await expect(hero(page)).toHaveAttribute("data-chapter", String(i));
    await expect(hero(page).locator(".story-caption h2")).toHaveText(titles[i]);
  }
});

test("the chapter rail jumps to a chapter and marks it", async ({ page }) => {
  await ready(page);
  await hero(page).getByRole("button", { name: "02 Wire" }).click();
  await expect(hero(page)).toHaveAttribute("data-chapter", "2");
  await expect(hero(page).getByRole("button", { name: "02 Wire" })).toHaveAttribute("aria-current", "step");
});

test("the hero keeps its one button through the whole story", async ({ page }) => {
  await ready(page);
  for (const p of [0, ...REST.slice(1)]) {
    await scrollStory(page, p);
    await expect(hero(page).locator("[data-cta]:visible")).toHaveCount(p === REST[4] || p === 0 ? 1 : 0);
  }
});

test("the page keeps its h1 while the story plays", async ({ page }) => {
  await ready(page);
  await scrollStory(page, REST[2]);
  await expect(hero(page)).toHaveAttribute("data-chapter", "2");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
});

test("Shape counts every printed piece, hinge pin included", async ({ page }) => {
  await ready(page);
  await scrollStory(page, REST[1]);
  await expect(hero(page).locator(".story-facts")).toContainText("Printed pieces5");
});

test("Shape gives the real height of the Retro TV, antennas included", async ({ page }) => {
  const mesh = JSON.parse(await readFile("public/landing/retro-tv.json", "utf8"));
  let top = -Infinity;
  for (const piece of Object.values(mesh.pieces) as { positions: string }[]) {
    const f = new Float32Array(new Uint8Array(Buffer.from(piece.positions, "base64")).buffer);
    for (let i = 2; i < f.length; i += 3) top = Math.max(top, f[i]);
  }
  await ready(page);
  await hero(page).getByRole("group", { name: "Body" }).getByRole("button", { name: "Retro TV" }).click();
  await expect(hero(page)).toHaveAttribute("data-style", "retro-tv");
  await scrollStory(page, REST[1]);
  await expect(hero(page).locator(".story-facts")).toContainText(`× ${Math.round(top)} mm`);
});

test("the chapter rail is readable", async ({ page }) => {
  await page.goto("/");
  const op = await hero(page).locator(".story-rail button").first().evaluate((el) => Number(getComputedStyle(el).opacity));
  expect(op).toBeGreaterThanOrEqual(0.72);
});

test("the no-3D picture doesn't bake in the word", async ({ page }) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    // @ts-expect-error test override
    HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
      if (String(type).startsWith("webgl")) return null;
      return orig.call(this, type, ...rest);
    };
  });
  await page.goto("/");
  const img = page.getByRole("img", { name: /A Poiara desk bot/ });
  await expect(img).toBeVisible();
  await expect(img).not.toHaveAttribute("alt", /NOD/);
  await expect(page.locator(".story-word")).toHaveCount(1);
});

test("the big word sits above the bot, not on top of it", async ({ page }) => {
  await ready(page);
  const word = (await hero(page).locator(".story-word").boundingBox())!;
  const vh = page.viewportSize()!.height;
  expect(word.y + word.height).toBeLessThanOrEqual(vh * 0.48);
});

test("the word goes quiet while the camera is close", async ({ page }) => {
  await ready(page);
  await scrollStory(page, REST[2]);
  await expect(hero(page)).toHaveAttribute("data-chapter", "2");
  await expect.poll(() => hero(page).locator(".story-word").evaluate((el) => Number(getComputedStyle(el).opacity))).toBeLessThan(0.6);
});

test("Build shows real facts: guide steps, print time apart from hands-on time, and this body's bed", async ({ page }) => {
  await ready(page);
  await scrollStory(page, REST[4]);
  const facts = hero(page).locator(".story-facts");
  await expect(facts).toContainText(`Guide steps${buildGuide(heroProject("rounded-cube")).length}`);
  await expect(facts).toContainText("Printer bedAt least 119 × 119 mm");
  await expect(facts).toContainText("Hands-on timeNot timed yet");
  await expect(facts).not.toContainText(/\bYes\b/);
});

test("Code shows the bot's real firmware", async ({ page }) => {
  await ready(page);
  await scrollStory(page, REST[3]);
  await expect(hero(page).locator(".story-code")).toContainText("void setup");
});

test("reduced motion snaps to each chapter's resting state", async ({ page }) => {
  await ready(page);
  await scrollStory(page, (REST[2] + 0.4) / 2);
  await expect(hero(page)).toHaveAttribute("data-chapter", "2");
  await expect.poll(() => num(page, "data-p")).toBeCloseTo(REST[2], 3);
});

test("body switch keeps the last click", async ({ page }) => {
  await ready(page);
  const bodies = hero(page).getByRole("group", { name: "Body" });
  await bodies.getByRole("button", { name: "Retro TV" }).click();
  await bodies.getByRole("button", { name: "Rounded cube" }).click();
  await bodies.getByRole("button", { name: "Retro TV" }).click();
  await expect(hero(page)).toHaveAttribute("data-style", "retro-tv");
  await expect(bodies.getByRole("button", { name: "Retro TV" })).toHaveAttribute("aria-pressed", "true");
});

test("after the intro nothing moves on its own", async ({ page }) => {
  await ready(page, false);
  await page.waitForTimeout(2600);
  const yaw = await num(page, "data-yaw");
  const p = await num(page, "data-p");
  await page.waitForTimeout(1500);
  expect(await num(page, "data-yaw")).toBeCloseTo(yaw, 3);
  expect(await num(page, "data-p")).toBe(p);
});

test("hovering the button makes the bot nod once", async ({ page }) => {
  await ready(page, false);
  await page.waitForTimeout(2600);
  const before = await num(page, "data-nods");
  await hero(page).locator("[data-cta]").hover();
  await expect.poll(() => num(page, "data-nods")).toBe(before + 1);
});

test("no webgl shows a still picture and the story text", async ({ page }) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    // @ts-expect-error test override
    HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
      if (String(type).startsWith("webgl")) return null;
      return orig.call(this, type, ...rest);
    };
  });
  await page.goto("/");
  await expect(page.getByRole("img", { name: /A Poiara desk bot/ })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("parts and wires still show when the shell file can't load", async ({ page }) => {
  await page.route("**/landing/*.json", (r) => r.fulfill({ status: 404, body: "" }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(hero(page)).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
  await expect(hero(page)).toHaveAttribute("data-parts", "5");
  await expect(hero(page)).toHaveAttribute("data-shell", "missing");
});

test("the 3D stops drawing while the story is scrolled out of view", async ({ page }) => {
  await ready(page);
  const frames = () => num(page, "data-frames");
  const a = await frames();
  await expect.poll(frames).toBeGreaterThan(a);
  await page.locator("#faq").scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const b = await frames();
  await page.waitForTimeout(600);
  expect(await frames()).toBe(b);
  await page.evaluate(() => scrollTo(0, 0));
  await expect.poll(frames).toBeGreaterThan(b);
});

test("phone layout hides the facts, code and tags and keeps the copy on screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
  await expect(hero(page).locator("[data-cta]")).toBeInViewport();
  await scrollStory(page, REST[3]);
  await expect(hero(page).locator(".story-facts")).toBeHidden();
  await expect(hero(page).locator(".story-code")).toBeHidden();
  await expect(hero(page).locator(".story-caption")).toBeInViewport();
});

// ---------- accessibility and copy ----------

test("screen readers get every chapter, and the 3D is labelled", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('[aria-label="3D model of a Poiara desk bot"]')).toHaveCount(1);
  await expect(hero(page).locator(".sr-only h2")).toHaveText(["Shape it.", "Wire it.", "Code it.", "Build it."]);
});

test("labels use sentence case", async ({ page }) => {
  await page.goto("/");
  const tt = (sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).textTransform);
  expect(await tt(".story-nav a")).toBe("none");
  expect(await tt(".story-rail button")).toBe("none");
  expect(await tt(".story-bodies span")).toBe("none");
});

test("no hype words or unchecked claims on the page", async ({ page }) => {
  await page.goto("/");
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(/\b(revolutionary|unleash|seamless|magic|ai-powered|smart|empower)\b/i);
  expect(text).not.toMatch(/no supports/i);
});

test("the landing page runs the whole story without console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await ready(page, false);
  for (const p of [...REST, 0]) {
    await scrollStory(page, p);
    await page.waitForTimeout(300);
  }
  expect(errors.filter((e) => !/Download the React DevTools/.test(e))).toEqual([]);
});

// ---------- sections ----------

test("the story replaces How it works, and the nav points at it", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#how")).toHaveCount(0);
  await expect(hero(page).getByRole("link", { name: "How it works" })).toHaveAttribute("href", "#story");
});

test("the sections use the same light palette as the story", async ({ page }) => {
  await page.goto("/");
  const bg = await page.locator(".landing").evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).toBe("rgb(242, 230, 216)");
});

test("hero still has one call to action with the sections below", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#faq")).toBeVisible();
  await expect(hero(page).locator("[data-cta]")).toHaveCount(1);
});

test("what you need follows the claims flags", async ({ page }) => {
  await page.goto("/");
  const need = page.locator("#need");
  await expect(need).toContainText("Some displays ship with loose pins");
  await expect(need).not.toContainText("No soldering.");
});

import { execFileSync } from "node:child_process";
/** Rows for this email in the local D1 the Worker writes to. */
async function linesFor(email: string): Promise<unknown[]> {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", "poiara", "--local", "-c", "worker/wrangler.jsonc", "--json", "--command", `SELECT email FROM waitlist WHERE email = '${email.toLowerCase().replace(/'/g, "''")}'`], { encoding: "utf8" });
  return (JSON.parse(out) as { results: unknown[] }[])[0].results;
}
/** Removes the test row and resets the local rate counters, so repeated runs don't hit the 5-an-hour limit. */
async function removeEmail(email: string) {
  execFileSync("npx", ["wrangler", "d1", "execute", "poiara", "--local", "-c", "worker/wrangler.jsonc", "--command", `DELETE FROM waitlist WHERE email = '${email.toLowerCase().replace(/'/g, "''")}'; DELETE FROM rate;`], { encoding: "utf8" });
}
async function fillKit(page: Page, email: string) {
  const kit = page.locator("#kit");
  await kit.getByLabel("Email", { exact: true }).fill(email);
  await kit.getByLabel("I have a 3D printer").check();
  await kit.getByLabel("The parts and a printed body").check();
  await kit.getByLabel("Email me when kits are ready.").check();
}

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

test("waitlist names the field that needs fixing", async ({ page }) => {
  await page.route("**/api/waitlist", (r) => r.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "invalid", field: "email" }) }));
  await page.goto("/");
  await fillKit(page, "x@example.com");
  await page.locator("#kit").getByRole("button", { name: "Save me a kit" }).click();
  await expect(page.locator("#kit")).toContainText("Check your email address.");
});

test("the bot's face screen is big enough to read as a face, and fits its head", async ({ page }) => {
  await ready(page);
  const bodies = { "rounded-cube": "Rounded cube", "retro-tv": "Retro TV", pod: "Pod" } as const;
  for (const style of ["rounded-cube", "retro-tv", "pod"] as const) {
    if (style !== "rounded-cube") await hero(page).getByRole("group", { name: "Body" }).getByRole("button", { name: bodies[style] }).click();
    await expect(hero(page)).toHaveAttribute("data-style", style);
    // The 2.4-inch panel shows 48.96 x 36.72 mm.
    await expect.poll(() => num(page, "data-screen-w")).toBeGreaterThanOrEqual(48);
    const w = await num(page, "data-screen-w");
    const h = await num(page, "data-screen-h");
    expect(h).toBeGreaterThanOrEqual(36);
    expect(w).toBeLessThan(84); // the head is 84 mm wide
  }
});

test("the Pod smiles instead of nodding", async ({ page }) => {
  await ready(page, false);
  const bodies = page.getByRole("group", { name: "Body" });
  await bodies.getByRole("button", { name: "Pod" }).click();
  await expect(bodies.getByRole("button", { name: "Pod" })).toHaveAttribute("aria-pressed", "true");
  await expect(hero(page)).toHaveAttribute("data-style", "pod");
  await page.waitForTimeout(600);
  await hero(page).locator("[data-cta]").focus();
  await expect(hero(page)).toHaveAttribute("data-gesture", "smile");
  await bodies.getByRole("button", { name: "Rounded cube" }).click();
  await expect(hero(page)).toHaveAttribute("data-style", "rounded-cube");
  await page.waitForTimeout(600);
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await hero(page).locator("[data-cta]").focus();
  await expect(hero(page)).toHaveAttribute("data-gesture", "nod");
});
