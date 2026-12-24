/** Stream D2 in a real browser. Item 11: buying parts, checking what arrives, and what a design change does to them. Item 6: swapping the screen. */
import { test, expect, type Page } from "@playwright/test";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { olderWith } from "../../v1/_kit/docs";
import { newProject, type ProjectDoc } from "../../../src/model/project";
import { deriveFor, restyle } from "../../../src/derive/design";
import { buildRevisionOf } from "../../../src/model/v1/revision";
import type { FeatureId } from "../../../src/model/ids";
import { seedDesign, KEYS } from "./kit";
import { more, openGuide, showPanel } from "../panel";

function bot(features: FeatureId[]): ProjectDoc {
  const start = newProject("a clock that beeps");
  const styled = { ...start, ...restyle(start, "rounded-cube").patch };
  return { ...styled, ...deriveFor(styled, features, "rounded-cube").patch };
}
const today = () => bot(["clock", "face", "alarm-sound"]);
/** One on a desk since before the current parts: it keeps its own, and its screen has another that fits. */
const onTheDesk = (): ProjectDoc => ({ ...olderWith(["clock", "face", "nod"], "rounded-cube", "a nodding clock"), installedAt: "2026-12-01T00:00:00.000Z" });
const BUZZER = "TDK PS1240P02BT buzzer (Adafruit product 160)";
const statusOf = (page: Page, name: string) => page.getByLabel(`Purchase status: ${name}`);
const rowOf = (page: Page, id: string) => page.locator(`[data-purchase="${id}"]`);
const stored = (page: Page): Promise<ProjectDoc> => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).state.designs[0].doc, KEYS.designs);
const SCREEN = "Waveshare 2.4inch LCD Module (ILI9341, 240×320)";

test("before buying, a row's details name the board's USB connector and the screen's driver, size and cable", async ({ page }) => {
  await seedDesign(page, today(), { tab: "parts" });
  const details = (id: string) => page.locator("tr", { has: rowOf(page, id) }).locator("details.row-details");
  const board = details("esp32s3-waveshare");
  await board.getByText("Details", { exact: true }).click();
  await expect(board.getByText(/One USB-C port, in the middle of a short end/)).toBeVisible();
  await expect(board.getByText(/The name ends in -M: its two rows of pins are already soldered/)).toBeVisible();
  await expect(board.getByRole("img", { name: /^Drawing: / })).toBeVisible();
  await expect(board.getByText("Search (not an approved listing):")).toBeVisible();
  const screen = details("ips-2.4-ili9341");
  await screen.getByText("Details", { exact: true }).click();
  await expect(screen.getByText(/Driver chip: ILI9341/)).toBeVisible();
  await expect(screen.getByText(/eight separate female plugs/)).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/\bTested\b|\bVerified\b|\bQualified\b/);
});

test("a screen that does not match: the result survives a reload and leads to a replacement", async ({ page }) => {
  await seedDesign(page, today(), { tab: "parts" });
  await statusOf(page, SCREEN).selectOption("Ordered");
  await expect(page.getByText(/^0 of \d+ checked · 1 ordered$/)).toBeVisible();
  await statusOf(page, SCREEN).selectOption("Received");
  const row = rowOf(page, "ips-2.4-ili9341");
  const checks = row.getByRole("group", { name: /^Check what arrived/ });
  await checks.locator('[data-check="driver"]').getByRole("button", { name: "No" }).click();
  await expect(checks.getByText("This will be saved as “Does not match”.")).toBeVisible();
  await checks.getByRole("button", { name: "Save checks" }).click();
  await expect(statusOf(page, SCREEN)).toHaveValue("mismatch");
  await page.reload();
  await expect(statusOf(page, SCREEN)).toHaveValue("mismatch");
  await expect(row.getByText("The listing or the back of the screen says ILI9341")).toBeVisible();
  expect((await stored(page)).sourcing?.lines["ips-2.4-ili9341"]).toMatchObject({ status: "mismatch", failedChecks: ["driver"] });
  await row.getByRole("button", { name: "Order a replacement" }).click();
  await expect(statusOf(page, SCREEN)).toHaveValue("needed");
  await expect(row.getByText("The last one didn't match. Make sure of this before you buy:")).toBeVisible();
  await expect(row.getByRole("link", { name: "AliExpress" })).toBeVisible();
  await page.reload();
  await expect(row.getByText("The listing or the back of the screen says ILI9341")).toBeVisible();
});

test("every check passed reads Checked by you, there and in the guide's kit step", async ({ page }) => {
  await seedDesign(page, today(), { tab: "parts" });
  await statusOf(page, BUZZER).selectOption("Received");
  const checks = rowOf(page, "buzzer-ps1240").getByRole("group", { name: /^Check what arrived/ });
  for (const yes of await checks.getByRole("button", { name: "Yes" }).all()) await yes.click();
  await checks.getByRole("button", { name: "Save checks" }).click();
  await expect(page.getByText(/^1 of \d+ checked$/)).toBeVisible();
  await statusOf(page, "M2×8 mm self-tapping screws").selectOption("Ordered");
  await openGuide(page);
  const kit = page.getByRole("list", { name: "Where to buy" });
  await expect(kit.getByRole("listitem").filter({ hasText: "PS1240" })).toContainText("Checked by you");
  await expect(kit.getByRole("listitem").filter({ hasText: "screws" })).toContainText("Ordered");
  await expect(kit.getByRole("listitem").filter({ hasText: "Dupont" })).not.toContainText(/Ordered|Received|Checked|match/);
});

test("answers given before a reload are still there after it, and a checked part asks before its result goes", async ({ page }) => {
  await seedDesign(page, today(), { tab: "parts" });
  await statusOf(page, SCREEN).selectOption("Received");
  const row = rowOf(page, "ips-2.4-ili9341");
  const checks = row.getByRole("group", { name: /^Check what arrived/ });
  const yes = (id: string) => checks.locator(`[data-check="${id}"]`).getByRole("button", { name: "Yes" });
  await yes("driver").click();
  await expect(checks.getByText("3 left to answer.")).toBeVisible();
  await page.reload();
  await row.getByRole("button", { name: "Check it" }).click();
  await expect(yes("driver")).toHaveAttribute("aria-pressed", "true");
  for (const id of ["size", "thickness", "cable"]) await yes(id).click();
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

test("order the buzzer, then untick the alarm sound: the banner says it is no longer in the design, until dismissed", async ({ page }) => {
  await seedDesign(page, today(), { tab: "parts" });
  await statusOf(page, BUZZER).selectOption("Ordered");
  await showPanel(page, "Bot");
  await more(page, "Adjust");
  await page.getByRole("checkbox", { name: "Alarm sound" }).uncheck();
  await showPanel(page, "Parts");
  const banner = page.getByRole("region", { name: "Parts you bought" });
  await expect(banner).toContainText(`${BUZZER}: No longer in this design`);
  await page.reload();
  await expect(banner).toBeVisible();
  await banner.getByRole("button", { name: `Dismiss: ${BUZZER}` }).click();
  await expect(banner).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(/^0 of \d+ checked$/)).toBeVisible();
  await expect(banner).toHaveCount(0);
  expect((await stored(page)).sourcing?.lines["buzzer-ps1240"]?.status).toBe("ordered");
});

test("the shopping checklist downloads, and the build pack carries it with the same design version", async ({ page }) => {
  const doc = today();
  await seedDesign(page, doc, { name: "Desk clock", tab: "parts" });
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download shopping checklist" }).click()]);
  expect(file.suggestedFilename()).toBe("desk-clock-shopping-checklist.html");
  const html = await readFile((await file.path())!, "utf8");
  expect(html).toContain(buildRevisionOf(doc));
  expect(html).toContain("One USB-C port");
  expect(html).toContain("ILI9341");
  // The screen brings its own cable: only the buzzer needs loose wires.
  expect(html).toContain("Need 1 pack, at least 2 wires");
  await expect(rowOf(page, "wires-dupont-ff-20")).toContainText("1 pack, at least 2 wires");
  await showPanel(page, "Export");
  const button = page.getByRole("button", { name: "Download build pack" });
  await expect(button).toBeEnabled({ timeout: 90_000 });
  const [pack] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const zip = await JSZip.loadAsync(await readFile((await pack.path())!));
  expect(zip.file("PACK-ERRORS.txt")).toBeNull();
  expect(await zip.file("parts/shopping-checklist.html")!.async("string")).toContain(buildRevisionOf(doc));
  // Nobody has opened a step yet, and the guide in the pack still shows every one.
  const guide = await zip.file("guide.html")!.async("string");
  expect(guide.match(/<img src="data:image\/jpeg/g)).toHaveLength(guide.match(/<section>/g)!.length);
});

test("on a phone the parts list with open checks and details has no page-wide scroll", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 860 });
  await seedDesign(page, today(), { tab: "parts" });
  await showPanel(page, "Parts");
  await statusOf(page, SCREEN).selectOption("Received");
  await page.locator("tr", { has: rowOf(page, "ips-2.4-ili9341") }).getByText("Details", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Save checks" })).toBeVisible();
  for (const width of [412, 390, 360]) {
    await page.setViewportSize({ width, height: 860 });
    const wide = await page.evaluate(() => {
      const panel = document.querySelector(".tabpanel.page")!;
      return { page: document.documentElement.scrollWidth - innerWidth, panel: panel.scrollWidth - panel.clientWidth };
    });
    expect(wide.page, `page at ${width}`).toBeLessThanOrEqual(0);
    expect(wide.panel, `panel at ${width}`).toBeLessThanOrEqual(0);
  }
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
  await seedDesign(page, onTheDesk(), { tab: "parts" });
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
  await expect(swapRow(page)).toContainText("Using the 1.69-inch screen. Reprint: head, screen frame.");
  await expect(swapRow(page)).toBeFocused();
  await expect(rowOf(page, "ips-1.69-st7789")).toBeVisible();
  await expect(rowOf(page, "ips-2.4-st7789")).toHaveCount(0);
  await page.reload();
  await expect(swapRow(page)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("swapped.png") });
  await showPanel(page, "Wiring");
  await expect(page.getByText(/1\.69" IPS colour screen/).first()).toBeAttached();
  await showPanel(page, "Parts");

  await swapRow(page).getByRole("button", { name: "Switch back" }).click();
  await page.getByRole("button", { name: "Switch back anyway" }).click();
  await expect(page.getByText("Switched back to the 2.4-inch screen.")).toBeVisible();
  await expect(swapRow(page)).toHaveCount(0);
  const after = await stored(page);
  expect({ parts: after.parts, pins: after.pins, shell: after.shell }).toEqual({ parts: before.parts, pins: before.pins, shell: before.shell });
  expect(after.substitutes ?? []).toEqual([]);
});

test("a swap outlives a later feature, the pack names the new screen, and switching back keeps the later feature", async ({ page }) => {
  await seedDesign(page, onTheDesk(), { tab: "parts" });
  await (await openPreview(page)).getByRole("button", { name: "Use this screen" }).click();
  await showPanel(page, "Bot");
  await more(page, "Adjust");
  await page.getByRole("checkbox", { name: "Alarm sound" }).check();
  await showPanel(page, "Parts");
  await expect(rowOf(page, "buzzer-passive-12mm")).toBeVisible();
  await expect(rowOf(page, "ips-1.69-st7789")).toBeVisible();
  await showPanel(page, "Export");
  const button = page.getByRole("button", { name: "Download build pack" });
  await expect(button).toBeEnabled({ timeout: 90_000 });
  const [pack] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const zip = await JSZip.loadAsync(await readFile((await pack.path())!));
  expect(zip.file("PACK-ERRORS.txt")).toBeNull();
  const csv = await zip.file("parts/bom.csv")!.async("string");
  expect(csv).toContain("240×280");
  expect(csv).not.toContain("320×240");
  expect(await zip.file("parts/shopping-checklist.html")!.async("string")).toContain("Chosen in place of the 2.4-inch screen.");

  await showPanel(page, "Parts");
  await swapRow(page).getByRole("button", { name: "Switch back" }).click();
  await expect(swapRow(page)).toContainText("You changed the design after this swap.");
  await swapRow(page).getByRole("button", { name: "Switch back and keep my changes" }).click();
  await expect(rowOf(page, "ips-2.4-st7789")).toBeVisible();
  await expect(rowOf(page, "buzzer-passive-12mm")).toBeVisible();
});

test("on a small phone every wire fits across the Wiring tab", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedDesign(page, today(), { tab: "wiring" });
  await showPanel(page, "Wiring");
  await expect(page.locator("table.pins tbody tr").first()).toBeVisible();
  expect(await page.locator(".tabpanel.page").evaluate((p) => p.scrollWidth - p.clientWidth)).toBeLessThanOrEqual(0);
});

test("on a phone the swap preview has no page-wide scroll", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 860 });
  await seedDesign(page, onTheDesk(), { tab: "parts" });
  await showPanel(page, "Parts");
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
