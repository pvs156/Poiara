/** Assembly and commissioning in a real browser: the guide on a phone, the handoff to a computer, and the checks. */
import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { newProject, type ProjectDoc } from "../../../src/model/project";
import type { FeatureId, StyleId } from "../../../src/model/ids";
import { deriveFor, restyle } from "../../../src/derive/design";
import { buildGuide } from "../../../src/guide/steps";
import { savePosition } from "../../../src/commission/resume";
import { KEYS, seedDesign, useFakeDevice } from "./kit";

function design(features: FeatureId[], style: StyleId): ProjectDoc {
  const start = newProject("a desk bot");
  const styled = { ...start, ...restyle(start, style).patch };
  return { ...styled, ...deriveFor(styled, features, style).patch };
}
const NOD: FeatureId[] = ["clock", "face", "nod", "reminders", "alarm-sound", "dismiss-button"];
const nodding = design(NOD, "rounded-cube");
const at = (doc: ProjectDoc, id: string): ProjectDoc => ({ ...doc, ...savePosition(doc, buildGuide(doc).findIndex((s) => s.id === id), 0) });
const openGuide = (page: Page) => page.getByRole("button", { name: "Build guide", exact: true }).click();
const savedDoc = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).state.designs[0].doc as ProjectDoc, KEYS.designs);
const state = (page: Page, id: string) => page.locator(`[data-check="${id}"] .gd-state`);

for (const [name, doc] of [
  ["a nodding design", nodding],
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
      await page.locator(".guide-panel").evaluate((e) => e.scrollTo(0, e.scrollHeight));
      const done = page.getByLabel("Done", { exact: true });
      await expect(done).toBeInViewport({ ratio: 1 });
      if (await done.isEnabled()) await done.click({ trial: true });
    }
  });
}

test("on a phone, Next walks the operations of a step and the place survives a reload", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await seedDesign(page, at(nodding, "wire-ips-2.4-st7789"));
  await openGuide(page);
  const n = buildGuide(nodding).find((s) => s.id === "wire-ips-2.4-st7789")!.instructions.length;
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText(`Operation 3 of ${n}`)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Wire the screen" })).toBeVisible();
  await expect(page.getByText(`Operation 3 of ${n}`)).toBeVisible();
  await page.getByRole("button", { name: "Show all" }).click();
  await expect(page.locator("ol.instructions li")).toHaveCount(n);
});

test("without Web Serial, the install step hands over to a computer in three ways", async ({ page, browser }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "serial", { get: () => undefined, configurable: true }));
  await page.setViewportSize({ width: 412, height: 915 });
  await seedDesign(page, at(nodding, "flash"));
  await openGuide(page);
  const box = page.getByRole("region", { name: "Installing needs Chrome or Edge on a computer" });
  await expect(box).toContainText("Sign in to sync");
  await expect(box.locator(".gd-address")).toHaveText(new URL("/make", page.url()).href);
  await expect(box).toContainText("The guide picks up at this step on the computer");
  const download = page.waitForEvent("download");
  await box.getByRole("button", { name: "Download project file" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("my-bot.poiara.json");
  const doc = JSON.parse(await readFile(await file.path(), "utf8")) as ProjectDoc;
  expect(doc.commission!.currentId).toBe("flash");
  // on the computer (another browser): the same file opens on the same step
  const computer = await browser.newContext({ baseURL: new URL("/", page.url()).href, viewport: { width: 1280, height: 800 } });
  const there = await computer.newPage();
  await seedDesign(there, doc);
  await openGuide(there);
  await expect(there.getByRole("heading", { name: buildGuide(doc).find((s) => s.id === "flash")!.title })).toBeVisible();
  await computer.close();
});

test("a failed person check and a failed device check both read Fail after a reload, and need a recheck once the design changes", async ({ page }) => {
  await useFakeDevice(page, { "check.run": { wifi: false, ip: "", clockSynced: false, time: "", buttonPresses: 0, uptimeMs: 90000 } });
  await seedDesign(page, at(nodding, "test"));
  await openGuide(page);
  await page.locator('[data-check="person.nod"]').getByRole("button", { name: "No" }).click();
  await page.getByRole("button", { name: "Run checks" }).click();
  await expect(state(page, "device.wifi")).toHaveText("Fail");
  await page.getByRole("button", { name: "Skip" }).click();
  await page.reload();
  for (const id of ["person.nod", "device.wifi"]) await expect(state(page, id)).toHaveText("Fail");
  await expect(page.getByLabel("Done", { exact: true })).toBeDisabled();
  // replace the board: everything ran on it
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: buildGuide(nodding).find((s) => s.id === "board")!.title }).click();
  await page.getByRole("button", { name: "I replaced this part" }).click();
  await page.getByRole("button", { name: "Yes, I replaced it" }).click();
  await page.reload();
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: /Test it/ }).click();
  for (const id of ["person.nod", "device.wifi"]) await expect(state(page, id)).toHaveText("Needs recheck");
});

test("Run checks fills the bot's own checks, and a press of its button is counted", async ({ page }) => {
  await useFakeDevice(page, { "check.run": { wifi: true, ip: "192.168.1.20", clockSynced: true, time: "2026-12-21 14:05:09", buttonPresses: 1, uptimeMs: 90000 } }, { hello: { mac: "AABBCCDDEE01" }, log: ["Poiara is awake"] });
  await seedDesign(page, at(nodding, "test"));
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
  await seedDesign(page, at(nodding, "test"));
  await openGuide(page);
  await page.getByRole("button", { name: "Run checks" }).click();
  await expect(page.getByText(/This USB connection can only listen to the bot/)).toBeVisible();
  for (const id of ["device.board", "device.firmware", "device.wifi", "device.clock", "device.button"]) await expect(state(page, id)).toHaveText("Not checked");
});

test("adding a part while on Wire the screen resumes there, with the new step listed", async ({ page }) => {
  const left = at(design(["clock", "face"], "rounded-cube"), "wire-ips-2.4-st7789");
  const now = { ...left, ...deriveFor(left, ["clock", "face", "dismiss-button"], "rounded-cube").patch };
  await seedDesign(page, now);
  await openGuide(page);
  await expect(page.getByRole("heading", { name: "Wire the screen" })).toBeVisible();
  await expect(page.getByText("The design changed since you left. These steps need rechecking:")).toBeVisible();
  const title = buildGuide(now).find((s) => s.id === "wire-button-tact-12mm")!.title;
  await expect(page.locator(".gd-revision").getByRole("button", { name: title })).toBeVisible();
  await page.getByRole("button", { name: "Got it" }).click();
  await expect(page.locator(".gd-revision")).toHaveCount(0);
});
