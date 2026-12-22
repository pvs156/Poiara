/** Stream E in a real browser: picking a printer, the bed check, the print files of a real build and the fit-test pieces. */
import { test, expect, type Download, type Page } from "@playwright/test";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { newProject, type ProjectDoc } from "../../../src/model/project";
import { deriveFor, restyle } from "../../../src/derive/design";
import type { FeatureId, StyleId } from "../../../src/model/ids";
import { readStl } from "../../../src/print/stl";
import { boundsOf, meshFaults } from "../../v1/e/measure";
import { fresh, seedDesign, seedStore, KEYS } from "./kit";
import { showPanel } from "../panel";

function design(styleId: StyleId, features: FeatureId[]): ProjectDoc {
  const start = newProject("a bot for my desk");
  const styled = { ...start, ...restyle(start, styleId).patch };
  return { ...styled, ...deriveFor(styled, features, styleId).patch };
}
const cube = () => design("rounded-cube", ["clock", "face", "nod"]);
const card = (page: Page) => page.getByRole("region", { name: "Your printer" });
const unzip = async (d: Download) => JSZip.loadAsync(await readFile((await d.path())!));
const savedPrinter = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).state.designs[0].doc.printer, KEYS.designs);
const packButton = (page: Page) => page.getByRole("button", { name: "Download build pack" });

test("picking a printer is saved with this project; made the default, new ones start with it", async ({ page }) => {
  await seedDesign(page, cube(), { tab: "export" });
  await expect(card(page)).toContainText("Until you pick one, we assume a generic 220 × 220 × 220 mm printer");
  await expect(card(page)).toContainText("Every piece fits");
  await card(page).getByLabel("Printer").selectOption("prusa-mk4s");
  await card(page).getByLabel("Material").selectOption("PETG");
  await expect(card(page)).toContainText("from the maker's published specs, not test-printed by us");
  await page.reload();
  await expect(card(page).getByLabel("Printer")).toHaveValue("prusa-mk4s");
  await expect(card(page).getByLabel("Material")).toHaveValue("PETG");
  await expect(page.locator(".pack-list")).toContainText(/\d print plates?, laid out for Prusa MK4S/);
  // It is this project's alone until it is made the default; then Workshop shows it and a new project takes it with its first parts.
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "{}").printer ?? null, KEYS.workshop)).toBeNull();
  await card(page).getByRole("button", { name: "Make this my default" }).click();
  await page.getByRole("button", { name: "Workshop", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("region", { name: "My printer" }).getByLabel("Printer")).toHaveValue("prusa-mk4s");
  // A project that already has parts is only offered it. Written from a page without the app: the open one would save its own copy over it.
  await page.goto("/file.svg");
  await page.evaluate(
    ([k, doc]) => localStorage.setItem(k, JSON.stringify({ state: { designs: [{ id: "older", name: null, doc, updatedAt: new Date().toISOString(), baseUpdatedAt: null, dirty: false }], openId: "older" }, version: 0 })),
    [KEYS.designs, cube()] as const,
  );
  await page.goto("/make");
  await expect(card(page)).toContainText("Your printer in Workshop: Prusa MK4S.");
  expect(await savedPrinter(page)).toBeUndefined();
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.getByRole("textbox", { name: "Message Poiara" }).fill("a desk clock");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.getByRole("tab", { name: "Export", exact: true }).click();
  await expect(card(page).getByLabel("Printer")).toHaveValue("prusa-mk4s");
  await expect(card(page).getByLabel("Material")).toHaveValue("PETG");
});

test("a 120 × 100 mm bed names the pieces that are too big and blocks the pack; a bigger one lets it through", async ({ page }) => {
  await seedDesign(page, cube(), { tab: "export" });
  await expect(packButton(page)).toBeEnabled({ timeout: 60_000 });
  await card(page).getByLabel("Printer").selectOption("custom");
  await card(page).getByLabel("Bed width").fill("120");
  await card(page).getByLabel("Bed depth").fill("100");
  await expect(card(page)).toContainText(/Too big for this printer: body \([\d.]+ × [\d.]+ × [\d.]+ mm\), head \(/);
  const blockers = page.getByRole("region", { name: "Before you export" });
  await expect(blockers).toContainText(/Print bed: The body \(.*and the head \(/);
  await expect(packButton(page)).toBeDisabled();
  await blockers.getByRole("button", { name: "Fix on Bot" }).click();
  await expect(page.getByRole("tab", { name: "Bot", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Export", exact: true }).click();
  await card(page).getByLabel("Printer").selectOption("bambu-a1");
  await expect(blockers).toHaveCount(0);
  await expect(packButton(page)).toBeEnabled();
});

test("the build pack's print folder: turned, closed STLs, plates, settings for this printer and the fit-test pieces", async ({ page }) => {
  await seedDesign(page, cube(), { tab: "export" });
  await card(page).getByLabel("Printer").selectOption("bambu-a1");
  await expect(packButton(page)).toBeEnabled({ timeout: 60_000 });
  const plates = Number((await page.locator(".pack-list").innerText()).match(/(\d+) print plate/)![1]);
  const [download] = await Promise.all([page.waitForEvent("download"), packButton(page).click()]);
  const zip = await unzip(download);
  const names = Object.keys(zip.files);
  expect(names).not.toContain("PACK-ERRORS.txt");
  for (const n of ["body", "head", "neck", "back", "pin"]) {
    const p = readStl(await zip.file(`print/${n}.stl`)!.async("uint8array"));
    expect(boundsOf(p).min, n).toEqual([0, 0, 0]);
    expect(meshFaults(p), n).toEqual({ openEdges: 0, collapsed: 0 });
  }
  for (const n of ["screen-mount", "board-corner", "servo-cradle", "hinge-pin"]) expect(readStl(await zip.file(`print/coupons/${n}.stl`)!.async("uint8array")).length, n).toBeGreaterThan(0);
  expect(names.filter((n) => /^print\/plate-\d+\.3mf$/.test(n))).toHaveLength(plates > 1 ? plates : 0);
  const text = await zip.file("print/PRINT-SETTINGS.txt")!.async("string");
  expect(text).toContain("Bambu Lab A1 (256 × 256 × 256 mm)");
  expect(text).toContain("estimate, not sliced; your slicer's numbers are the real ones");
  expect(text).toContain("coupons/servo-cradle.stl");
  expect(JSON.parse(await zip.file("project.poiara.json")!.async("string")).printer.presetId).toBe("bambu-a1");
});

test("fit-test pieces download on their own, for a Pod too, without the pack", async ({ page }) => {
  test.setTimeout(240_000);
  await seedDesign(page, design("pod", ["clock", "face"]), { tab: "export" });
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 200_000 }), page.getByRole("button", { name: "Download fit-test pieces" }).click()]);
  expect(download.suggestedFilename()).toBe("poiara-pod-fit-test.zip");
  const zip = await unzip(download);
  expect(Object.keys(zip.files).sort()).toEqual(["FIT-TEST.txt", "board-corner.stl", "screen-mount.stl"]);
  for (const n of ["board-corner.stl", "screen-mount.stl"]) expect(meshFaults(readStl(await zip.file(n)!.async("uint8array"))), n).toEqual({ openEdges: 0, collapsed: 0 });
  await expect(page.getByText("Saved poiara-pod-fit-test.zip")).toBeVisible();
});

test("a broken saved printer is ignored: the design still opens", async ({ page }) => {
  await fresh(page);
  await seedDesign(page, { ...cube(), printer: { presetId: 7 } } as unknown as ProjectDoc, { tab: "export" });
  await seedStore(page, KEYS.workshop, { printer: "garbage" });
  await expect(card(page)).toContainText("Until you pick one");
  await expect(page.getByRole("tab", { name: "Parts" })).toBeVisible();
});

test("a design saved to an account and not edited here isn't touched by the default printer, which is offered instead", async ({ page }) => {
  const entry = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).state.designs[0], KEYS.designs);
  await seedDesign(page, cube(), { tab: "export" });
  // The Export tab records whether the firmware loaded, which counts as an edit: let it do so first.
  await expect.poll(async () => (await entry()).doc.firmware.status, { timeout: 60_000 }).not.toBe("none");
  const at = "2026-12-20T10:00:00.000Z";
  const design = { ...(await entry()), updatedAt: at, baseUpdatedAt: at, dirty: false, owner: "me" };
  // Written from a page without the app, so nothing running can save over it.
  await page.goto("/file.svg");
  await page.evaluate(
    ([keys, d]) => {
      localStorage.setItem(keys.designs, JSON.stringify({ state: { designs: [d], openId: d.id }, version: 0 }));
      localStorage.setItem(keys.workshop, JSON.stringify({ printer: { presetId: "prusa-mk4s", name: "Prusa MK4S", bed: { x: 250, y: 210, z: 220 }, nozzleMm: 0.4, material: "PLA", slicer: "PrusaSlicer" } }));
    },
    [KEYS, design] as const,
  );
  await page.goto("/make");
  await expect(card(page)).toContainText("Your printer in Workshop: Prusa MK4S.");
  await expect(packButton(page)).toBeEnabled({ timeout: 60_000 });
  expect(await entry()).toMatchObject({ updatedAt: at, dirty: false });
  if (process.env.SHOTS) await card(page).screenshot({ path: `${process.env.SHOTS}/card-usual.png` });
  await card(page).getByRole("button", { name: "Use it for this bot" }).click();
  await expect(card(page).getByLabel("Printer")).toHaveValue("prusa-mk4s");
  await expect.poll(() => savedPrinter(page)).toMatchObject({ presetId: "prusa-mk4s" });
});

for (const width of [412, 1024])
  test(`the card and Workshop fit a ${width} px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await seedDesign(page, { ...cube(), printer: { presetId: "custom", name: "A printer with quite a long name of its own", bed: { x: 220, y: 220, z: 220 }, nozzleMm: 0.4, material: "PLA", slicer: "Cura" } }, { tab: "export" });
    if (width < 640) await showPanel(page, "Export");
    await expect(card(page)).toContainText("Every piece fits", { timeout: 60_000 });
    await card(page).getByText("Piece by piece").click();
    if (process.env.SHOTS) await card(page).screenshot({ path: `${process.env.SHOTS}/card-${width}.png` });
    const inside = async (selector: string) => expect(await page.locator(selector).evaluate((el) => el.scrollWidth - el.clientWidth), selector).toBeLessThanOrEqual(1);
    await inside(".print-card");
    await inside("[role=tabpanel]");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    if (process.env.SHOTS) await page.locator(".print-coupons").screenshot({ path: `${process.env.SHOTS}/coupons-${width}.png` });
    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("button", { name: "Workshop", exact: true }).click();
    await inside("dialog.sheet");
    if (process.env.SHOTS) await page.getByRole("dialog").screenshot({ path: `${process.env.SHOTS}/workshop-${width}.png` });
  });
