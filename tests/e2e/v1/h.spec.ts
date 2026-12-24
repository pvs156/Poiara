/** Assembly and commissioning in a real browser: the guide on a phone, the handoff to a computer, and the checks. */
import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { newProject, type ProjectDoc } from "../../../src/model/project";
import type { FeatureId, StyleId } from "../../../src/model/ids";
import { deriveFor, restyle } from "../../../src/derive/design";
import { buildGuide } from "../../../src/guide/steps";
import { savePosition } from "../../../src/commission/resume";
import { addAuthenticator, copyCredentials } from "../webauthn";
import { fresh, KEYS, seedDesign, useFakeDevice } from "./kit";
import { more, openGuide, openMore, openShelf } from "../panel";

function design(features: FeatureId[], style: StyleId): ProjectDoc {
  const start = newProject("a desk bot");
  const styled = { ...start, ...restyle(start, style).patch };
  return { ...styled, ...deriveFor(styled, features, style).patch };
}
const cube = design(["clock", "face", "reminders", "alarm-sound", "dismiss-button"], "rounded-cube");
const at = (doc: ProjectDoc, id: string): ProjectDoc => ({ ...doc, ...savePosition(doc, buildGuide(doc).findIndex((s) => s.id === id), 0) });
const savedDoc = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).state.designs[0].doc as ProjectDoc, KEYS.designs);
/** The 3D view as pixels, once the model is there and nothing in it moves any more (the page is asked for less motion). */
async function picture(page: Page): Promise<string> {
  await expect(page.locator(".model-status")).toHaveCount(0, { timeout: 90_000 });
  // The name of the part in hand stands beside the robot once it is cut open, with its wires.
  await expect(page.locator(".gs-names span").first()).toBeVisible({ timeout: 90_000 });
  let last = "";
  await expect(async () => {
    const now = `data:image/png;base64,${(await page.locator(".guide-stage").screenshot()).toString("base64")}`;
    const still = now === last;
    last = now;
    expect(still).toBe(true);
  }).toPass({ intervals: [1500], timeout: 60_000 });
  return last;
}
/** How many pixels of two pictures clearly differ. */
const differing = (page: Page, a: string, b: string) =>
  page.evaluate(async (urls) => {
    const [x, y] = await Promise.all(
      urls.map(async (url) => {
        const img = new Image();
        img.src = url;
        await img.decode();
        const c = document.createElement("canvas");
        [c.width, c.height] = [img.width, img.height];
        const g = c.getContext("2d")!;
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, c.width, c.height).data;
      }),
    );
    if (x.length !== y.length) return Infinity;
    let n = 0;
    for (let i = 0; i < x.length; i += 4) if (Math.max(...[0, 1, 2, 3].map((k) => Math.abs(x[i + k] - y[i + k]))) > 40) n++;
    return n;
  }, [a, b]);
const state = (page: Page, id: string) => page.locator(`[data-check="${id}"] .gd-state`);

for (const [width, height] of [[768, 1024], [683, 400], [640, 400], [844, 390]]) {
  test(`at ${width}×${height} the robot has room beside or above its step, and its buttons are whole`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await seedDesign(page, at(cube, "kit"));
    await openGuide(page);
    const stage = (await page.locator(".guide-stage").boundingBox())!;
    expect(stage.width).toBeGreaterThan(220);
    expect(stage.height).toBeGreaterThan(220);
    for (const name of ["Replay", "Closer", "Back", "Next"]) await expect(page.getByRole("button", { name, exact: true }).last()).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => [document.documentElement, document.querySelector(".guide-panel")!].every((e) => e.scrollWidth <= e.clientWidth))).toBe(true);
  });
}

for (const [name, doc] of [
  ["a cube with a button and a buzzer", cube],
  ["a Pod design", design(["clock", "face", "speech"], "pod")],
] as const) {
  test(`at 412×915, ${name}: every step fits the width, with Back, Next and Done in reach`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 412, height: 915 });
    await seedDesign(page, at(doc, "kit"));
    await openGuide(page);
    const steps = buildGuide(doc);
    const select = page.getByLabel("Guide step");
    await expect(page.getByRole("navigation", { name: "Guide steps" })).toHaveCount(0);
    for (const [i, step] of steps.entries()) {
      await select.selectOption(String(i));
      await expect(page.getByRole("heading", { level: 1, name: step.title })).toBeVisible();
      await expect(select.locator("option:checked")).toContainText(`Step ${i + 1} of ${steps.length}`);
      await expect(page.getByText(`Operation 1 of ${step.instructions.length}`)).toBeVisible();
      const wide = await page.evaluate(() => [document.documentElement, document.querySelector(".guide-panel")!, document.querySelector(".topbar")!].filter((e) => e.scrollWidth > e.clientWidth).map((e) => `${e.className} ${e.scrollWidth}>${e.clientWidth}`));
      expect(wide, step.id).toEqual([]);
      // Back and Next are on the screen before any scrolling; Done is a scroll of the panel away, and not under them.
      for (const b of ["Back", "Next"]) await expect(page.locator(".panel-nav").getByRole("button", { name: b }), `${b} on ${step.id}`).toBeInViewport({ ratio: 1 });
      await page.locator(".gd-scroll").evaluate((e) => e.scrollTo(0, e.scrollHeight));
      const done = page.getByLabel("Done", { exact: true });
      await expect(done).toBeInViewport({ ratio: 1 });
      if (await done.isEnabled()) await done.click({ trial: true });
    }
  });
}

test("on a phone, Next walks the operations of a step and the place survives a reload", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await seedDesign(page, at(cube, "wire-ips-2.4-ili9341"));
  await openGuide(page);
  const n = buildGuide(cube).find((s) => s.id === "wire-ips-2.4-ili9341")!.instructions.length;
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText(`Operation 3 of ${n}`)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Wire the screen" })).toBeVisible();
  await expect(page.getByText(`Operation 3 of ${n}`)).toBeVisible();
  await page.getByRole("button", { name: "Show all" }).click();
  await expect(page.locator("ol.instructions li")).toHaveCount(n);
});

test("on a phone, the wire of the operation is the one that stands out, also when you get there with Next", async ({ page }) => {
  test.setTimeout(300_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 412, height: 915 });
  await seedDesign(page, at(cube, "wire-ips-2.4-ili9341"));
  await openGuide(page);
  const next = page.getByRole("button", { name: "Next", exact: true });
  const all = await picture(page); // the first operation names no wire: all of them are shown
  // three lines on how to hold it and where to look, then the wires
  for (let n = 0; n < 3; n++) await next.click();
  await expect(page.locator(".gd-op-text")).toHaveText(/ wire.* → pin /);
  const first = await picture(page);
  await next.click();
  await expect(page.getByText(/Operation 5 of/)).toBeVisible();
  const second = await picture(page);
  // A fresh load of the same operation draws every wire as it should be. The stage draws with fewer dots while the computer is
  // busy, for as long as the page is open: only pictures with as many dots can be compared.
  const dots = () => page.locator(".guide-stage canvas").first().evaluate((c) => (c as HTMLCanvasElement).width);
  const sharp = await dots();
  let fresh = "";
  await expect(async () => {
    await page.reload();
    await expect(page.getByText(/Operation 5 of/)).toBeVisible();
    fresh = await picture(page);
    expect(await dots()).toBe(sharp);
  }).toPass({ timeout: 200_000 });
  const wires = await differing(page, all, fresh);
  expect(wires).toBeGreaterThan(200);
  expect(await differing(page, second, fresh)).toBeLessThan(wires / 20);
  expect(await differing(page, first, second)).toBeGreaterThan(50);
});

test("on the smallest phones the thing to do is on the screen without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await seedDesign(page, at(cube, "power-check"));
  await openGuide(page);
  for (const id of ["power-check", "wire-ips-2.4-ili9341", "flash", "wifi", "test"]) {
    await page.getByLabel("Guide step").selectOption(String(buildGuide(cube).findIndex((s) => s.id === id)));
    await expect(page.locator(".gd-op-text")).toBeVisible();
    // clear of the panel's own foot (Back and Next), which covers what is under it
    const hidden = await page.evaluate(() => document.querySelector(".gd-op-text")!.getBoundingClientRect().bottom - document.querySelector(".panel-nav")!.getBoundingClientRect().top);
    expect(hidden, id).toBeLessThanOrEqual(0);
  }
});

test("without Web Serial, the install step hands over to a computer in three ways", async ({ page, browser }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "serial", { get: () => undefined, configurable: true }));
  await page.setViewportSize({ width: 412, height: 915 });
  await seedDesign(page, at(cube, "flash"));
  await openGuide(page);
  const box = page.getByRole("region", { name: "Installing needs Chrome or Edge on a computer" });
  await expect(box).toContainText("Sign in to sync");
  await expect(box.locator(".gd-address")).toHaveText(new URL("/make", page.url()).href);
  await expect(box).toContainText("The guide picks up at this step on the computer");
  const download = page.waitForEvent("download");
  await box.getByRole("button", { name: "Download project file" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("my-bot.poiara.json");
  expect((JSON.parse(await readFile(await file.path(), "utf8")) as ProjectDoc).commission!.currentId).toBe("flash");
  // on the computer (another browser): the same file, opened the way the handoff says
  const computer = await browser.newContext({ baseURL: new URL("/", page.url()).href, viewport: { width: 1280, height: 800 } });
  const there = await computer.newPage();
  await fresh(there);
  await openShelf(there);
  const chooser = there.waitForEvent("filechooser");
  await there.getByRole("button", { name: "Open project file" }).click();
  await (await chooser).setFiles(await file.path());
  await openGuide(there);
  await expect(there.getByRole("heading", { name: buildGuide(cube).find((s) => s.id === "flash")!.title })).toBeVisible();
  await computer.close();
});

test("signing in on the install step brings the design, and the place in it, to the computer", async ({ page, browser }) => {
  await page.setExtraHTTPHeaders({ "cf-connecting-ip": "10.77.0.1" });
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "serial", { get: () => undefined, configurable: true }));
  await page.setViewportSize({ width: 412, height: 915 });
  const passkey = await addAuthenticator(page);
  await seedDesign(page, at(cube, "flash"), { name: "My cube" });
  await openGuide(page);
  const box = page.getByRole("region", { name: "Installing needs Chrome or Edge on a computer" });
  await box.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("dialog", { name: "Sign in to Poiara" }).getByRole("button", { name: "Create a passkey" }).click();
  await expect(box).toContainText("You're signed in.");
  await expect.poll(async () => JSON.stringify(await (await page.request.get("/api/designs")).json())).toContain("My cube");

  const computer = await browser.newContext({ baseURL: new URL("/", page.url()).href, viewport: { width: 1280, height: 800 }, extraHTTPHeaders: { "cf-connecting-ip": "10.77.0.2" } });
  const there = await computer.newPage();
  await copyCredentials(passkey, await addAuthenticator(there));
  await fresh(there);
  const bar = there.locator("header.topbar");
  await openMore(there);
  await bar.getByRole("button", { name: "Sign in", exact: true }).click();
  await there.getByRole("dialog", { name: "Sign in to Poiara" }).getByRole("button", { name: "Sign in with a passkey" }).click();
  await openMore(there);
  await expect(bar.getByRole("button", { name: "Account" })).toBeVisible();
  await more(there, "Projects");
  await there.getByRole("dialog", { name: "Projects" }).getByRole("listitem").filter({ hasText: "My cube" }).getByRole("button", { name: "Open" }).click();
  await openGuide(there);
  await expect(there.getByRole("heading", { name: buildGuide(cube).find((s) => s.id === "flash")!.title })).toBeVisible();
  await computer.close();
});

test("a failed person check and a failed device check both read Fail after a reload, and need a recheck once the design changes", async ({ page }) => {
  await useFakeDevice(page, { "check.run": { wifi: false, ip: "", clockSynced: false, time: "", buttonPresses: 0, uptimeMs: 90000 } });
  await seedDesign(page, at(cube, "test"));
  await openGuide(page);
  await page.locator('[data-check="person.beep"]').getByRole("button", { name: "No" }).click();
  await page.getByRole("button", { name: "Run checks" }).click();
  await expect(state(page, "device.wifi")).toHaveText("Fail");
  await page.getByRole("button", { name: "Skip" }).click();
  await page.reload();
  for (const id of ["person.beep", "device.wifi"]) await expect(state(page, id)).toHaveText("Fail");
  await expect(page.getByLabel("Done", { exact: true })).toBeDisabled();
  // replace the board: everything ran on it
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: buildGuide(cube).find((s) => s.id === "board")!.title }).click();
  await page.getByRole("button", { name: "I replaced this part" }).click();
  await page.getByRole("button", { name: "Yes, I replaced it" }).click();
  await page.reload();
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: /Test it/ }).click();
  for (const id of ["person.beep", "device.wifi"]) await expect(state(page, id)).toHaveText("Needs recheck");
});

test("Run checks fills the bot's own checks, and a press of its button is counted", async ({ page }) => {
  await useFakeDevice(page, { "check.run": { wifi: true, ip: "192.168.1.20", clockSynced: true, time: "2026-12-21 14:05:09", buttonPresses: 1, uptimeMs: 90000 } }, { hello: { mac: "AABBCCDDEE01" }, log: ["Poiara is awake"] });
  await seedDesign(page, at(cube, "test"));
  await openGuide(page);
  await page.getByRole("button", { name: "Run checks" }).click();
  await expect(state(page, "device.wifi")).toHaveText("Pass");
  await expect(state(page, "device.clock")).toHaveText("Pass");
  await expect(state(page, "device.board")).toHaveText("Not checked"); // this browser has no record of the install
  await expect(page.getByText("Press the button on your bot now")).toBeVisible();
  await page.evaluate(() => {
    const fake = (window as unknown as { __poiaraFake: { handlers: Record<string, () => unknown> } }).__poiaraFake;
    fake.handlers["check.run"] = () => ({ wifi: true, ip: "192.168.1.20", clockSynced: true, time: "2026-12-21 14:05:12", buttonPresses: 2, uptimeMs: 93000 });
  });
  await expect(state(page, "device.button")).toHaveText("Pass");
  await expect(state(page, "person.time")).toHaveText("Not checked");
  expect(JSON.stringify(await savedDoc(page))).not.toMatch(/AABBCCDDEE01|192\.168\.1\.20/);
  // the log still opens on the same port
  await page.getByRole("button", { name: "See what my bot is saying" }).click();
  await expect(page.getByRole("log", { name: "Your bot says" })).toBeVisible();
});

test("a port that can only be listened to leaves the checks not checked, with the reason", async ({ page }) => {
  await useFakeDevice(page, {}, { readOnly: true });
  await seedDesign(page, at(cube, "test"));
  await openGuide(page);
  await page.getByRole("button", { name: "Run checks" }).click();
  await expect(page.getByText(/This USB connection can only listen to the bot/)).toBeVisible();
  for (const id of ["device.board", "device.firmware", "device.wifi", "device.clock", "device.button"]) await expect(state(page, id)).toHaveText("Not checked");
});

test("adding a part while on Wire the screen resumes there, with the new step listed", async ({ page }) => {
  const left = at(design(["clock", "face"], "rounded-cube"), "wire-ips-2.4-ili9341");
  const now = { ...left, ...deriveFor(left, ["clock", "face", "dismiss-button"], "rounded-cube").patch };
  await seedDesign(page, now);
  await openGuide(page);
  await expect(page.getByRole("heading", { name: "Wire the screen" })).toBeVisible();
  await expect(page.getByText("The design changed since you left. These steps need rechecking:")).toBeVisible();
  const title = buildGuide(now).find((s) => s.id === "button")!.title;
  await expect(page.locator(".gd-revision").getByRole("button", { name: title })).toBeVisible();
  await page.getByRole("button", { name: "Got it" }).click();
  await expect(page.locator(".gd-revision")).toHaveCount(0);
});
