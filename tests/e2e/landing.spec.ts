import { execFileSync } from "node:child_process";
import { test, expect, type Page } from "@playwright/test";
import { newProject } from "../../src/model/project";

const OPENING = "Build a desk robot with a friendly face and a clock that says good morning at 8\u00a0am";
const landing = (page: Page) => page.locator("main.landing");
const box = (page: Page) => page.getByRole("textbox", { name: "Describe what you want to build" });
const go = (page: Page) => page.locator("#go");
/** Opens the page with its opening over. */
async function ready(page: Page, reduced = true) {
  if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(landing(page)).not.toHaveClass(/typing/);
  await expect(go(page)).toHaveText("Build it for real");
}
/** Scrolls a section to a part (0..1) of its way. */
const scrollIn = (page: Page, id: string, part: number) =>
  page.evaluate(([id, part]) => {
    const e = document.querySelector<HTMLElement>(id as string)!;
    scrollTo({ top: e.getBoundingClientRect().top + scrollY + (e.offsetHeight - innerHeight) * (part as number), behavior: "instant" });
  }, [id, part]);
function errorsOf(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && !/React DevTools/.test(m.text()) && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}
const noWebgl = (page: Page) =>
  page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    // @ts-expect-error test override
    HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
      return String(type).startsWith("webgl") ? null : orig.call(this, type as "2d", ...(rest as []));
    };
  });

// ---------- the first screen ----------

test("the first screen has the headline, one text box and one button", async ({ page }) => {
  await ready(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Idea to alive.");
  await expect(box(page)).toHaveValue(OPENING);
  await expect(page.locator("#make button")).toHaveCount(1);
});

test("what somebody writes before the page has loaded its script stays theirs", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/*.js", async (r) => (await held, r.continue()));
  await page.goto("/", { waitUntil: "commit" });
  await box(page).fill("a pink pod clock");
  release();
  await expect(go(page)).toHaveText("Build it for real", { timeout: 60_000 });
  await expect(box(page)).toHaveValue("a pink pod clock");
});

for (const [width, height] of [[844, 390], [667, 375], [640, 360], [932, 430]]) {
  test(`at ${width}×${height} the headline, the sentence under it and the text box are all on the first screen, apart`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await ready(page);
    const [title, words, dock] = await Promise.all(["h1", ".lp-side p", ".lp-dock"].map(async (s) => (await page.locator(s).first().evaluate((e) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      const r = range.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    }))));
    expect(title.bottom).toBeLessThanOrEqual(words.top + 4);
    expect(words.bottom).toBeLessThanOrEqual(dock.top + 1);
    expect(dock.bottom).toBeLessThanOrEqual(height);
  });
}

test("clicking into the example and typing leaves only their own words, and a second click puts the cursor in them", async ({ page }) => {
  await ready(page);
  await box(page).click();
  await page.keyboard.type("a robot dog");
  await expect(box(page)).toHaveValue("a robot dog");
  await box(page).click({ position: { x: 2, y: 8 } });
  await page.keyboard.type("x");
  expect((await box(page).inputValue()).replace("x", "")).toBe("a robot dog");
});

test("the opening types the sentence, prints the bot and ends by itself, without console errors", async ({ page }) => {
  const errors = errorsOf(page);
  // Everything the button says on the way: a slow computer can be past the printing before a test looks.
  await page.addInitScript(() => {
    const said: string[] = [];
    Object.assign(window, { said });
    new MutationObserver(() => {
      const t = document.querySelector("#go")?.textContent;
      if (t && t !== said.at(-1)) said.push(t);
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  await page.goto("/");
  await expect(landing(page)).not.toHaveClass(/typing/, { timeout: 60_000 });
  await expect(go(page)).toHaveText("Build it for real");
  const said = await page.evaluate(() => (window as unknown as { said: string[] }).said);
  expect(said).toContain("Sketching");
  expect(said.some((x) => /^Printing \d+ mm$/.test(x))).toBe(true);
  await expect(box(page)).toHaveValue(OPENING);
  expect(errors).toEqual([]);
});

test("someone who goes to the box while the opening types gets an empty one, and it stays theirs", async ({ page }) => {
  await page.goto("/");
  await expect(box(page)).toHaveValue(/^Build a/);
  await box(page).focus();
  await page.waitForTimeout(300);
  await expect(box(page)).toHaveValue("");
  await page.keyboard.type("Blue pod with a clock", { delay: 20 });
  await expect(landing(page)).not.toHaveClass(/typing/);
  await expect(box(page)).toHaveValue("Blue pod with a clock");
});

test("nothing on a phone's first screen moves while the opening types its sentence", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const w = Object.assign(window, { shifted: 0 });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) w.shifted += (e as PerformanceEntry & { value: number }).value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/");
  await expect(landing(page)).not.toHaveClass(/typing/, { timeout: 60_000 });
  await expect(box(page)).toHaveValue(OPENING);
  expect(await page.evaluate(() => (window as unknown as { shifted: number }).shifted)).toBeLessThan(0.02);
});

test("Tab never lands on a button with no name", async ({ page }) => {
  await ready(page);
  await expect(page.locator("#day .lp-pill")).toBeHidden();
  expect(await page.getByRole("button", { name: /^$/ }).count()).toBe(0);
});

test("typing during the opening keeps the person's own words", async ({ page }) => {
  await page.goto("/");
  await expect(landing(page)).toHaveClass(/typing/);
  await box(page).fill("Blue pod with a clock");
  await expect(landing(page)).not.toHaveClass(/typing/);
  await expect(box(page)).toHaveValue("Blue pod with a clock");
});

test("a description becomes a real project: its body, colour, schedule and first message", async ({ page }) => {
  await ready(page);
  const say = "Blue retro TV with a happy face that wakes me up at 7 am on weekdays";
  await box(page).fill(say);
  await expect(go(page)).toHaveText("Bring it to life");
  await box(page).press("Enter");
  await expect(go(page)).toHaveText("Build it for real");
  await go(page).click();
  await expect(page).toHaveURL(/\/make$/);
  await expect(page.locator(".msg.user")).toHaveText(say);
  await expect(page.locator(".msgs")).toContainText("7 AM, Monday to Friday");
  await expect(page.locator(".msgs")).toContainText("Retro TV");
  await page.reload();
  await expect(page.locator(".msg.user")).toHaveCount(1);
});

test("says what it can't build, under the box", async ({ page }) => {
  await ready(page);
  await box(page).fill("Green pod that nods");
  await expect(page.locator(".lp-tip")).toHaveText("The Pod doesn't have a neck. Pick the Rounded cube or Retro TV to nod.");
});

test("what a person types is shown as text, never run", async ({ page }) => {
  await ready(page);
  await box(page).fill('<img src=x onerror="window.hit=1"> red clock');
  await scrollIn(page, "#life", 0.1);
  await expect(page.locator(".lp-beat")).toContainText("<img src=x");
  expect(await page.evaluate(() => "hit" in window)).toBe(false);
  await expect(page.locator(".lp-beat img, .lp-mirror img")).toHaveCount(0);
});

test("Resume names the last project and opens it", async ({ page }) => {
  await page.goto("/");
  await page.evaluate((proj) => localStorage.setItem("poiara.project.v1", JSON.stringify({ state: { project: proj }, version: 0 })), newProject("x"));
  await page.reload();
  await page.getByRole("link", { name: "Resume x" }).click();
  await expect(page).toHaveURL(/\/make$/);
  await expect(page.getByTestId("design-name")).toHaveText("x");
});

// ---------- from idea to alive ----------

test("scrolling goes from idea to alive, and a step can be pressed", async ({ page }) => {
  await ready(page);
  const now = page.locator("#life [aria-current=step]");
  for (const [i, name] of ["Idea", "Sketch", "Body", "Brain", "Alive"].entries()) {
    await scrollIn(page, "#life", (i + 0.5) / 5);
    await expect(now).toHaveText(name);
  }
  await page.locator("#life").getByRole("button", { name: "Sketch" }).click();
  await expect(now).toHaveText("Sketch");
  await expect(page.locator(".lp-beat h2")).toHaveText("Poiara designs it.");
});

test("a reminder can be added, and dismissed when its time comes", async ({ page }) => {
  await ready(page);
  // The offer is for a robot with nothing to say yet.
  await box(page).fill("Desk robot with a friendly face and a clock");
  await box(page).press("Enter");
  await expect(go(page)).toHaveText("Build it for real");
  await scrollIn(page, "#day", 0.95);
  await page.getByRole("button", { name: "Remind me to stretch at 3 pm" }).click();
  await expect(box(page)).toHaveValue(/stretch at 3.pm$/);
  await scrollIn(page, "#day", 0.5);
  await expect(page.locator(".lp-clock")).toHaveText("3:00");
  await page.getByRole("button", { name: "Press its button" }).click();
  await expect(page.locator("#day h2")).toContainText("Dismissed");
});

test("the build guide goes from buying to meeting it", async ({ page }) => {
  await ready(page);
  await page.locator("#build").scrollIntoViewIfNeeded();
  const guide = page.locator("#build");
  await guide.getByRole("button", { name: /^Screen/ }).click();
  await expect(guide.getByRole("button", { name: /^Screen/ })).toHaveAttribute("aria-pressed", "true");
  await guide.getByRole("button", { name: "Next: print it" }).click();
  await expect(guide).toContainText("That’s an estimate.");
  await guide.getByRole("button", { name: "Next: wire it" }).click();
  await expect(guide.getByRole("button", { name: "Next: install" })).toBeDisabled();
  await guide.getByRole("button", { name: "Connect them all" }).click();
  await guide.getByRole("button", { name: "Next: install" }).click();
  await guide.getByRole("button", { name: "Try the install" }).click();
  await guide.getByRole("button", { name: "Next: meet it" }).click();
  await guide.getByRole("textbox", { name: "Your robot’s name" }).fill("Pip");
  await guide.getByRole("button", { name: "Build it for real" }).click();
  await expect(page.getByTestId("design-name")).toHaveText("Pip");
});

test("every part and wire can be opened and closed", async ({ page }) => {
  await ready(page);
  await page.locator("#build").getByRole("button", { name: "See every part and wire" }).click();
  const sheet = page.getByRole("dialog", { name: "Every part and wire" });
  await expect(sheet).toContainText("ESP32-S3-DEV-KIT-N8R8-M");
  // there is no power board any more: every wire is drawn to a pin of the brain
  await expect(sheet).not.toContainText("Power board");
  const wires = Number(/(\d+) wires, and/.exec((await sheet.textContent())!)![1]);
  await expect(sheet.locator(".lp-wires path")).toHaveCount(wires);
  await expect(sheet.locator("svg path").first()).toBeAttached();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
});

test("a robot from the gallery goes into the box", async ({ page }) => {
  await ready(page);
  await page.getByRole("button", { name: /^Quiet white pod clock/ }).click();
  await expect(box(page)).toHaveValue("Quiet white pod clock with no face");
});

// ---------- when something is missing ----------

test("no 3D: a picture, every word, and the way into the builder", async ({ page }) => {
  await noWebgl(page);
  await ready(page, false);
  await expect(page.locator(".lp-still")).toBeVisible();
  expect(await page.locator(".lp-still").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(300);
  await scrollIn(page, "#life", 0.5);
  await expect(page.locator(".lp-beat h2")).toHaveText("Your printer makes it.");
  await scrollIn(page, "#make", 0);
  await go(page).click();
  await expect(page.locator(".msg.user")).toHaveText(OPENING);
});

test("the page still works when the 3D files can't load", async ({ page }) => {
  await page.route("**/landing/*.json", (r) => r.fulfill({ status: 404, body: "" }));
  await ready(page);
  await go(page).click();
  await expect(page).toHaveURL(/\/make$/);
});

test("the 3D stops drawing while it is covered, and starts again", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { draws: number };
    w.draws = 0;
    const orig = WebGL2RenderingContext.prototype.drawElements;
    WebGL2RenderingContext.prototype.drawElements = function (...a) {
      if ((this.canvas as HTMLCanvasElement).isConnected) w.draws++;
      return orig.apply(this, a);
    };
  });
  // With motion: a robot that stands still is not drawn again.
  await ready(page, false);
  const draws = () => page.evaluate(() => (window as unknown as { draws: number }).draws);
  const a = await draws();
  await expect.poll(draws).toBeGreaterThan(a);
  await scrollIn(page, "#more", 0.5);
  await page.waitForTimeout(500);
  const b = await draws();
  await page.waitForTimeout(700);
  expect(await draws()).toBe(b);
  await scrollIn(page, "#make", 0);
  await expect.poll(draws).toBeGreaterThan(b);
});

test("on a phone the headline, the box and the button are on the first screen, and nothing sticks out", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  for (const e of [page.getByRole("heading", { level: 1 }), box(page), go(page)]) await expect(e).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

// ---------- copy and accessibility ----------

test("no hype words or unchecked claims on the page", async ({ page }) => {
  await ready(page);
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(/\b(revolutionary|unleash|seamless|magic|ai-powered|smart|empower)\b/i);
  expect(text).not.toMatch(/no supports|no soldering/i);
});

test("the 3D has a name, the menu goes to real sections, and headings are in order", async ({ page }) => {
  await ready(page);
  await expect(page.getByRole("img", { name: "Your robot in 3D" })).toHaveCount(1);
  for (const a of await page.locator("header nav a").all()) await expect(page.locator((await a.getAttribute("href"))!)).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
});

test("the whole page scrolls without console errors", async ({ page }) => {
  const errors = errorsOf(page);
  await ready(page, false);
  for (const id of ["#why", "#life", "#day", "#build", "#more", "#ask", "#kit"])
    for (const part of [0, 0.5, 1]) {
      await scrollIn(page, id, part);
      await page.waitForTimeout(150);
    }
  expect(errors).toEqual([]);
});

// ---------- kits ----------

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
