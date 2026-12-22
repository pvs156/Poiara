/** The V1 foundation in a real browser: the shared kit works, and designs with the new fields load and save. */
import { test, expect } from "@playwright/test";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { newProject, type ProjectDoc } from "../../../src/model/project";
import { deriveFor, restyle } from "../../../src/derive/design";
import { buildRevisionOf, revisionOf } from "../../../src/model/v1/revision";
import { fresh, seedDesign, seedStore, useFakeDevice, KEYS } from "./kit";

function clock(): ProjectDoc {
  const start = newProject("a clock for my desk");
  const styled = { ...start, ...restyle(start, "pod").patch };
  return { ...styled, ...deriveFor(styled, ["clock", "face"], "pod").patch };
}

test("fresh() gives a first visit: the empty state and nothing saved", async ({ page }) => {
  await fresh(page);
  await expect(page.getByText("Describe your bot on the left to start")).toBeVisible();
  await expect(page.getByRole("tablist")).toHaveCount(0);
});

test("the API answers through this run's own Worker", async ({ page }) => {
  // In a stream's run Next proxies /api to that stream's Worker port (POIARA_WORKER_PORT); a wrong port would be a 500.
  const me = await page.request.get("/api/me");
  expect(me.status()).toBeLessThan(500);
  expect(me.headers()["content-type"]).toContain("application/json");
});

// These two say nothing about which stream tabs, top-bar items or slots are showing: that changes as streams land,
// and this file is frozen. What a stream adds is checked in its own spec (tests/e2e/v1/<id>.spec.ts).
test("seedDesign() opens a saved design, with the app's own tabs and top bar around whatever the streams add", async ({ page }) => {
  const id = await seedDesign(page, clock(), { name: "Desk clock" });
  expect(id).toBe("seeded-design");
  await expect(page.getByTestId("design-name")).toHaveText("Desk clock");
  const tabs = await page.getByRole("tab").allTextContents();
  expect(tabs.filter((t) => ["Bot", "Parts", "Wiring", "Code", "Export"].includes(t))).toEqual(["Bot", "Parts", "Wiring", "Code", "Export"]);
  expect(tabs.filter((t) => !["Bot", "Parts", "Wiring", "Check", "Behavior", "Simulate", "Code", "Export"].includes(t))).toEqual([]);
  await expect(page.getByRole("tab", { name: "Bot", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".tabbar").getByRole("button", { name: "Build guide", exact: true })).toBeVisible();
  for (const name of ["Projects", "New project"]) await expect(page.locator(".topbar-right").getByRole("button", { name, exact: true })).toBeVisible();
  await expect(page.getByTestId("readiness-badge")).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/\bVerified\b|\bQualified\b|\bSynced\b/);
});

test("seedDesign() can open on a tab", async ({ page }) => {
  await seedDesign(page, clock(), { tab: "parts" });
  await expect(page.getByRole("tab", { name: "Parts", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("table.bom tbody tr").first()).toBeVisible();
  // a tab id the app does not know cannot break it: it opens on Bot
  await seedDesign(page, clock(), { tab: "no-such-tab" });
  await expect(page.getByRole("tab", { name: "Bot", exact: true })).toHaveAttribute("aria-selected", "true");
});

test("a design carrying every V1 field loads, and one with garbage in them loads with those fields dropped", async ({ page }) => {
  const doc = clock();
  const full = { ...doc, template: { id: "desk-clock", version: 1 }, intake: { wifi: "yes" }, measured: ["esp32s3-devkitc1"], behavior: { rules: [] }, printer: "garbage", costs: 7, sourcing: [], sim: "x", commission: null, substitutes: {} };
  await seedDesign(page, full as unknown as ProjectDoc, { name: "Full" });
  await expect(page.getByTestId("design-name")).toHaveText("Full");
  await expect(page.getByRole("tab", { name: "Parts" })).toBeVisible();
  // an edit makes the app save: what it writes back keeps the good fields and has dropped the bad ones
  await page.getByRole("tab", { name: "Parts" }).click();
  await page.getByLabel("Buying in:").selectOption("GB");
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).state.designs[0].doc, KEYS.designs);
  expect(saved.region).toBe("GB");
  expect(saved.template).toEqual({ id: "desk-clock", version: 1 });
  expect(saved.intake).toEqual({ wifi: "yes" });
  expect(saved.measured).toEqual(["esp32s3-devkitc1"]);
  expect(saved.behavior).toEqual({ rules: [] });
  for (const dropped of ["printer", "costs", "sourcing", "sim", "commission", "substitutes"]) expect(saved[dropped], dropped).toBeUndefined();
  expect(saved.parts).toEqual(JSON.parse(JSON.stringify(doc.parts)));
});

test("seedStore() puts a store's data in place, and the app leaves it alone", async ({ page }) => {
  await seedDesign(page, clock());
  const items = [{ id: "i-1", partId: "esp32s3-devkitc1", variant: { memory: "N8R8" }, qty: 1, checked: true, addedAt: "2026-12-21T10:00:00.000Z", updatedAt: "2026-12-21T10:00:00.000Z" }];
  await seedStore(page, KEYS.inventory, { items });
  await expect(page.getByRole("tab", { name: "Bot" })).toBeVisible();
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), KEYS.inventory)).toEqual({ items });
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).state.designs.length, KEYS.designs)).toBe(1);
});

test("useFakeDevice() plugs in a bot: its log shows in the guide, and it answers poi/1 with the handlers given", async ({ page }) => {
  await useFakeDevice(page, { "check.run": { wifi: true, buttonPresses: 2 }, "beh.sum": (args: unknown) => ({ sum: (args as { a: number; b: number }).a + (args as { a: number; b: number }).b }) }, { hello: { mac: "AABBCCDDEEFF", fw: "abc1234" }, log: ["Poiara abc1234 · body pod · features: clock, face"] });
  await seedDesign(page, clock());
  // the fake answers the protocol in the page, before anything else holds the port
  const replies = await page.evaluate(async () => {
    const port = (window as unknown as { __poiaraFake: SerialPort }).__poiaraFake;
    await port.open({ baudRate: 115200 });
    const writer = port.writable!.getWriter();
    await writer.write(new TextEncoder().encode('@poi 1 hello\n@poi 2 check.run\n@poi 3 beh.sum {"a":2,"b":40}\n@poi 4 nope\n'));
    writer.releaseLock();
    const reader = port.readable!.getReader();
    let text = "";
    while (text.split("\n").filter((l) => l.startsWith("@poi")).length < 4) text += new TextDecoder().decode((await reader.read()).value);
    reader.releaseLock();
    await port.close();
    return text.split("\n").filter((l) => l.startsWith("@poi")).sort();
  });
  expect(replies[0]).toContain('@poi 1 ok {"proto":1,"fw":"abc1234","chip":"ESP32-S3","mac":"AABBCCDDEEFF"');
  expect(replies.slice(1)).toEqual(['@poi 2 ok {"wifi":true,"buttonPresses":2}', '@poi 3 ok {"sum":42}', "@poi 4 err unknown-command nope"]);
  // and the app reads it as the bot's log
  await page.getByRole("button", { name: "Build guide" }).click();
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: /Install the software/ }).click();
  await page.getByRole("button", { name: "See what my bot is saying" }).click();
  const log = page.getByRole("log", { name: "Your bot says" });
  await expect(log).toContainText("Poiara abc1234 · body pod · features: clock, face");
  await page.evaluate(() => {
    const fake = (window as unknown as { __poiaraFake: { print(l: string): void; emit(n: string, d: object): void } }).__poiaraFake;
    fake.emit("button", {});
    fake.print("Reminder: stand up");
  });
  await expect(log).toContainText("Reminder: stand up");
  await expect(log).not.toContainText("@evt");
});

test("useFakeDevice() can plug in several bots: the app uses the one the browser allows, without the picker", async ({ page }) => {
  await useFakeDevice(page, {}, { hello: { mac: "AABBCCDDEE01" }, log: ["I am the first bot"], others: [{ hello: { mac: "AABBCCDDEE02" }, log: ["I am the second bot"] }], allowed: [0], picks: 1 });
  await seedDesign(page, clock());
  const serial = await page.evaluate(() => {
    const w = window as unknown as { __poiaraFakes: unknown[]; __poiaraFake: unknown; __poiaraTestSerial: { allowed: unknown[]; picked: unknown } };
    return { bots: w.__poiaraFakes.length, firstIsFake: w.__poiaraFakes[0] === w.__poiaraFake, allowed: w.__poiaraTestSerial.allowed.map((p) => w.__poiaraFakes.indexOf(p)), picked: w.__poiaraFakes.indexOf(w.__poiaraTestSerial.picked) };
  });
  expect(serial).toEqual({ bots: 2, firstIsFake: true, allowed: [0], picked: 1 });
  await page.getByRole("button", { name: "Build guide" }).click();
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: /Install the software/ }).click();
  await page.getByRole("button", { name: "See what my bot is saying" }).click();
  const log = page.getByRole("log", { name: "Your bot says" });
  await expect(log).toContainText("I am the first bot");
  await expect(log).not.toContainText("I am the second bot");
});

test("the build pack carries MANIFEST.json with the design's revisions and a hash for every file, and no PACK-ERRORS.txt", async ({ page }) => {
  const doc = clock();
  await seedDesign(page, doc, { name: "Desk clock", tab: "export" });
  const button = page.getByRole("button", { name: "Download build pack" });
  await expect(button).toBeEnabled({ timeout: 90_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const zip = await JSZip.loadAsync(await readFile((await download.path())!));
  const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
  expect(names).not.toContain("PACK-ERRORS.txt");
  const manifest = JSON.parse(await zip.file("MANIFEST.json")!.async("string"));
  expect(manifest.designName).toBe("Desk clock");
  expect(manifest.buildRevision).toMatch(/^b[0-9a-f]{8}$/);
  expect(manifest.revision).toMatch(/^r[0-9a-f]{8}$/);
  expect(manifest.template).toBeNull();
  expect(manifest.files.map((f: { path: string }) => f.path).sort()).toEqual(names.filter((n) => n !== "MANIFEST.json").sort());
  // the same labels the app computes for the design as it was saved (the app adds a region, which is not part of either)
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).state.designs[0].doc, KEYS.designs);
  expect(manifest.buildRevision).toBe(buildRevisionOf(saved));
  expect(manifest.revision).toBe(revisionOf(saved));
  expect(manifest.buildRevision).toBe(buildRevisionOf(doc));
});
