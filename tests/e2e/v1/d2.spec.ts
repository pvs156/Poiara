/** Stream D2 in a real browser. Item 11: buying parts, checking what arrives, and what a design change does to them. Item 6: swapping the screen. */
import { test, expect, type Page } from "@playwright/test";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { newProject, type ProjectDoc } from "../../../src/model/project";
import { deriveFor, restyle } from "../../../src/derive/design";
import { buildRevisionOf } from "../../../src/model/v1/revision";
import type { FeatureId } from "../../../src/model/ids";
import { seedDesign, KEYS } from "./kit";

function bot(features: FeatureId[]): ProjectDoc {
  const start = newProject("a nodding clock");
  const styled = { ...start, ...restyle(start, "rounded-cube").patch };
  return { ...styled, ...deriveFor(styled, features, "rounded-cube").patch };
}
const nodding = () => bot(["clock", "face", "nod"]);
const statusOf = (page: Page, name: string) => page.getByLabel(`Purchase status: ${name}`);
const rowOf = (page: Page, id: string) => page.locator(`[data-purchase="${id}"]`);
const stored = (page: Page): Promise<ProjectDoc> => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).state.designs[0].doc, KEYS.designs);
const SCREEN = '2.4" IPS colour screen (ST7789, 320×240)';

test("before buying, a row's details name the board's USB connector and the screen's driver, size and pins", async ({ page }) => {
  await seedDesign(page, nodding(), { tab: "parts" });
  const details = (id: string) => page.locator("tr", { has: rowOf(page, id) }).locator("details.row-details");
  const board = details("esp32s3-devkitc1");
  await board.getByText("Details", { exact: true }).click();
  await expect(board.getByText(/USB connector: USB-C, two ports/)).toBeVisible();
  await expect(board.getByText(/Memory variant: N8R8/)).toBeVisible();
  await expect(board.getByRole("img", { name: /^Drawing: / })).toBeVisible();
  await expect(board.getByText("May need soldering", { exact: true })).toBeVisible();
  await expect(board.getByText("Search (not an approved listing):")).toBeVisible();
  const screen = details("ips-2.4-st7789");
  await screen.getByText("Details", { exact: true }).click();
  await expect(screen.getByText(/Driver chip: ST7789/)).toBeVisible();
  await expect(screen.getByText(/VCC, GND, SCL, SDA, RES, DC, CS, BLK/)).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/\bTested\b|\bVerified\b|\bQualified\b/);
});

test("a screen that does not match: the result survives a reload and leads to a replacement", async ({ page }) => {
  await seedDesign(page, nodding(), { tab: "parts" });
  await statusOf(page, SCREEN).selectOption("Ordered");
  await expect(page.getByText(/^0 of \d+ checked · 1 ordered$/)).toBeVisible();
  await statusOf(page, SCREEN).selectOption("Received");
  const row = rowOf(page, "ips-2.4-st7789");
  const checks = row.getByRole("group", { name: /^Check what arrived/ });
  await checks.locator('[data-check="driver"]').getByRole("button", { name: "No" }).click();
  await expect(checks.getByText("This will be saved as “Does not match”.")).toBeVisible();
  await checks.getByRole("button", { name: "Save checks" }).click();
  await expect(statusOf(page, SCREEN)).toHaveValue("mismatch");
  await page.reload();
  await expect(statusOf(page, SCREEN)).toHaveValue("mismatch");
  await expect(row.getByText("The listing or the back of the screen says ST7789")).toBeVisible();
  expect((await stored(page)).sourcing?.lines["ips-2.4-st7789"]).toMatchObject({ status: "mismatch", failedChecks: ["driver"] });
  await row.getByRole("button", { name: "Order a replacement" }).click();
  await expect(statusOf(page, SCREEN)).toHaveValue("needed");
  await expect(row.getByText("The last one didn't match. Make sure of this before you buy:")).toBeVisible();
  await expect(row.getByRole("link", { name: "AliExpress" })).toBeVisible();
  await page.reload();
  await expect(row.getByText("The listing or the back of the screen says ST7789")).toBeVisible();
});

test("every check passed reads Checked by you, there and in the guide's kit step", async ({ page }) => {
  await seedDesign(page, nodding(), { tab: "parts" });
  await statusOf(page, "SG90 micro servo").selectOption("Received");
  const checks = rowOf(page, "servo-sg90").getByRole("group", { name: /^Check what arrived/ });
  for (const yes of await checks.getByRole("button", { name: "Yes" }).all()) await yes.click();
  await checks.getByRole("button", { name: "Save checks" }).click();
  await expect(page.getByText(/^1 of \d+ checked$/)).toBeVisible();
  await statusOf(page, "M2×8 mm self-tapping screws").selectOption("Ordered");
  await page.getByRole("button", { name: "Build guide" }).click();
  const kit = page.getByRole("list", { name: "Where to buy" });
  await expect(kit.getByRole("listitem").filter({ hasText: "SG90" })).toContainText("Checked by you");
  await expect(kit.getByRole("listitem").filter({ hasText: "screws" })).toContainText("Ordered");
  await expect(kit.getByRole("listitem").filter({ hasText: "Dupont" })).not.toContainText(/Ordered|Received|Checked|match/);
});

test("answers given before a reload are still there after it, and a checked part asks before its result goes", async ({ page }) => {
  await seedDesign(page, nodding(), { tab: "parts" });
  await statusOf(page, SCREEN).selectOption("Received");
  const row = rowOf(page, "ips-2.4-st7789");
  const checks = row.getByRole("group", { name: /^Check what arrived/ });
  const yes = (id: string) => checks.locator(`[data-check="${id}"]`).getByRole("button", { name: "Yes" });
  await yes("driver").click();
  await expect(checks.getByText("3 left to answer.")).toBeVisible();
  await page.reload();
  await row.getByRole("button", { name: "Check it" }).click();
  await expect(yes("driver")).toHaveAttribute("aria-pressed", "true");
  for (const id of ["size", "pins", "header"]) await yes(id).click();
  await checks.getByRole("button", { name: "Save checks" }).click();
  await expect(statusOf(page, SCREEN)).toHaveValue("verified");

  await statusOf(page, SCREEN).selectOption("Ordered");
  const ask = row.getByRole("group", { name: /^Change the status of/ });
  await expect(ask).toContainText("Change it to “Ordered”?");
  await expect(statusOf(page, SCREEN)).toHaveValue("verified");
  await ask.screenshot({ path: test.info().outputPath("ask.png") });
  await ask.getByRole("button", { name: "Keep the result" }).click();
  await expect(ask).toHaveCount(0);
  await expect(statusOf(page, SCREEN)).toHaveValue("verified");
  await statusOf(page, SCREEN).selectOption("Ordered");
  await ask.getByRole("button", { name: "Change to Ordered" }).click();
  await expect(statusOf(page, SCREEN)).toHaveValue("ordered");
});

test("order the servo, then untick nodding: the banner says it is no longer in the design, until dismissed", async ({ page }) => {
  await seedDesign(page, nodding(), { tab: "parts" });
  await statusOf(page, "SG90 micro servo").selectOption("Ordered");
  await page.getByRole("tab", { name: "Bot", exact: true }).click();
  await page.getByRole("button", { name: "Adjust", exact: true }).click();
  await page.getByRole("checkbox", { name: "Nodding head" }).uncheck();
  await page.getByRole("tab", { name: "Parts", exact: true }).click();
  const banner = page.getByRole("region", { name: "Parts you bought" });
  await expect(banner).toContainText("SG90 micro servo: No longer in this design");
  await page.reload();
  await expect(banner).toBeVisible();
  await banner.getByRole("button", { name: "Dismiss: SG90 micro servo" }).click();
  await expect(banner).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(/^0 of \d+ checked$/)).toBeVisible();
  await expect(banner).toHaveCount(0);
  expect((await stored(page)).sourcing?.lines["servo-sg90"]?.status).toBe("ordered");
});

test("the shopping checklist downloads, and the build pack carries it with the same design version", async ({ page }) => {
  const doc = nodding();
  await seedDesign(page, doc, { name: "Desk clock", tab: "parts" });
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download shopping checklist" }).click()]);
  expect(file.suggestedFilename()).toBe("desk-clock-shopping-checklist.html");
  const html = await readFile((await file.path())!, "utf8");
  expect(html).toContain(buildRevisionOf(doc));
  expect(html).toContain("USB-C, two ports");
  expect(html).toContain("ST7789");
  expect(html).toContain(`Need 1 pack, at least ${doc.pins.length} wires`);
  await expect(rowOf(page, "wires-dupont-ff-20")).toContainText(`1 pack, at least ${doc.pins.length} wires`);
  await page.getByRole("tab", { name: "Export", exact: true }).click();
  const button = page.getByRole("button", { name: "Download build pack" });
  await expect(button).toBeEnabled({ timeout: 90_000 });
  const [pack] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const zip = await JSZip.loadAsync(await readFile((await pack.path())!));
  expect(zip.file("PACK-ERRORS.txt")).toBeNull();
  expect(await zip.file("parts/shopping-checklist.html")!.async("string")).toContain(buildRevisionOf(doc));
});

test("on a phone the parts list with open checks and details has no page-wide scroll", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 860 });
  await seedDesign(page, nodding(), { tab: "parts" });
  await page.getByRole("button", { name: "Bot", exact: true }).click();
  await statusOf(page, SCREEN).selectOption("Received");
  await page.locator("tr", { has: rowOf(page, "ips-2.4-st7789") }).getByText("Details", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Save checks" })).toBeVisible();
  const wide = await page.evaluate(() => {
    const panel = document.querySelector(".tabpanel.page")!;
    return { page: document.documentElement.scrollWidth - innerWidth, panel: panel.scrollWidth - panel.clientWidth };
  });
  expect(wide.page).toBeLessThanOrEqual(0);
  expect(wide.panel).toBeLessThanOrEqual(0);
  await page.screenshot({ path: test.info().outputPath("phone.png") });
});

const screenDetails = (page: Page, id: string) => page.locator("tr", { has: rowOf(page, id) }).locator("details.row-details");
async function openPreview(page: Page) {
  const d = screenDetails(page, "ips-2.4-st7789");
  await d.getByText("Details", { exact: true }).click();
  await d.getByRole("button", { name: "See what changes" }).click();
  return d.getByRole("group", { name: /^Swap preview/ });
}
const swapRow = (page: Page) => page.getByRole("region", { name: "Swapped part: 1.69-inch screen" });

test("swap the screen: the preview changes nothing, Cancel leaves the design alone, the swap survives a reload, and Switch back undoes it", async ({ page }) => {
  await seedDesign(page, nodding(), { tab: "parts" });
  const before = await stored(page);
  const preview = await openPreview(page);
  await expect(preview).toContainText("Alternative screen. Not built and tested.");
  await expect(preview).toContainText("31.5 × 39 × 4.5 mm");
  await expect(preview).toContainText("No wire moves to another board pin.");
  await preview.screenshot({ path: test.info().outputPath("preview.png") });
  await preview.getByRole("button", { name: "Cancel" }).click();
  await expect(preview).toHaveCount(0);
  expect(await stored(page)).toEqual(before);

  await screenDetails(page, "ips-2.4-st7789").getByRole("button", { name: "See what changes" }).click();
  await preview.getByRole("button", { name: "Use this screen" }).click();
  await expect(swapRow(page)).toContainText("Using the 1.69-inch screen. Reprint: head.");
  await expect(swapRow(page)).toBeFocused();
  await expect(rowOf(page, "ips-1.69-st7789")).toBeVisible();
  await expect(rowOf(page, "ips-2.4-st7789")).toHaveCount(0);
  await page.reload();
  await expect(swapRow(page)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("swapped.png") });
  await page.getByRole("tab", { name: "Wiring", exact: true }).click();
  await expect(page.getByText(/1\.69" IPS colour screen/).first()).toBeAttached();
  await page.getByRole("tab", { name: "Parts", exact: true }).click();

  await swapRow(page).getByRole("button", { name: "Switch back" }).click();
  await expect(page.getByText("Switched back to the 2.4-inch screen.")).toBeVisible();
  await expect(swapRow(page)).toHaveCount(0);
  const after = await stored(page);
  expect({ parts: after.parts, pins: after.pins, shell: after.shell }).toEqual({ parts: before.parts, pins: before.pins, shell: before.shell });
  expect(after.substitutes ?? []).toEqual([]);
});

test("a swap outlives a later feature, the pack names the new screen, and switching back keeps the later feature", async ({ page }) => {
  await seedDesign(page, nodding(), { tab: "parts" });
  await (await openPreview(page)).getByRole("button", { name: "Use this screen" }).click();
  await page.getByRole("tab", { name: "Bot", exact: true }).click();
  await page.getByRole("button", { name: "Adjust", exact: true }).click();
  await page.getByRole("checkbox", { name: "Alarm sound" }).check();
  await page.getByRole("tab", { name: "Parts", exact: true }).click();
  await expect(rowOf(page, "buzzer-passive-12mm")).toBeVisible();
  await expect(rowOf(page, "ips-1.69-st7789")).toBeVisible();
  await page.getByRole("tab", { name: "Export", exact: true }).click();
  const button = page.getByRole("button", { name: "Download build pack" });
  await expect(button).toBeEnabled({ timeout: 90_000 });
  const [pack] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const zip = await JSZip.loadAsync(await readFile((await pack.path())!));
  expect(zip.file("PACK-ERRORS.txt")).toBeNull();
  const csv = await zip.file("parts/bom.csv")!.async("string");
  expect(csv).toContain("240×280");
  expect(csv).not.toContain("320×240");
  expect(await zip.file("parts/shopping-checklist.html")!.async("string")).toContain("Chosen in place of the 2.4-inch screen.");

  await page.getByRole("tab", { name: "Parts", exact: true }).click();
  await swapRow(page).getByRole("button", { name: "Switch back" }).click();
  await expect(swapRow(page)).toContainText("You changed the design after this swap.");
  await swapRow(page).getByRole("button", { name: "Switch back and keep my changes" }).click();
  await expect(rowOf(page, "ips-2.4-st7789")).toBeVisible();
  await expect(rowOf(page, "buzzer-passive-12mm")).toBeVisible();
});

test("on a phone the swap preview has no page-wide scroll", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 860 });
  await seedDesign(page, nodding(), { tab: "parts" });
  await page.getByRole("button", { name: "Bot", exact: true }).click();
  const preview = await openPreview(page);
  await preview.scrollIntoViewIfNeeded();
  const wide = await page.evaluate(() => {
    const panel = document.querySelector(".tabpanel.page")!;
    return { page: document.documentElement.scrollWidth - innerWidth, panel: panel.scrollWidth - panel.clientWidth };
  });
  expect(wide.page).toBeLessThanOrEqual(0);
  expect(wide.panel).toBeLessThanOrEqual(0);
  await page.screenshot({ path: test.info().outputPath("phone-swap.png") });
});
