/** Stream A end to end: the robot library, opening a template, its label in the header, and its pack. */
import { test, expect, type Page } from "@playwright/test";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { newProject, type ProjectDoc } from "../../../src/model/project";
import { deriveFor, restyle } from "../../../src/derive/design";
import { getTemplate } from "../../../src/catalog/templates";
import { instantiateTemplate } from "../../../src/templates/instantiate";
import { fresh, seedDesign, KEYS } from "./kit";

type SavedDesign = { id: string; doc: ProjectDoc };
const saved = (page: Page): Promise<{ designs: SavedDesign[]; openId: string }> => page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).state, KEYS.designs);
const label = (page: Page, text: string) => page.locator(".topbar").getByRole("button", { name: text, exact: true });
/** The page itself never scrolls sideways (the phone's top bar scrolls inside itself, as before). */
const pageOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

function nodder(): ProjectDoc {
  const start = newProject("a nodding clock");
  const styled = { ...start, ...restyle(start, "rounded-cube").patch };
  return { ...styled, ...deriveFor(styled, ["clock", "face", "nod"], "rounded-cube").patch };
}
const template = (id: string) => instantiateTemplate(getTemplate(id)!);

test("a first visit shows both cards as previews, with their figures as estimates and no claim of a build", async ({ page }) => {
  await fresh(page);
  const cards = page.getByRole("article");
  await expect(cards).toHaveCount(2);
  await expect(cards.getByRole("heading")).toHaveText(["Desk clock", "Reminder bot"]);
  for (const card of await cards.all()) {
    await expect(card.getByText("Preview", { exact: true })).toBeVisible();
    await expect(card).toContainText(/about \$\d+\.\d\d in parts — US catalogue estimate; excludes printer, filament, tools, shipping and tax/);
    await expect(card).toContainText("estimate, not measured");
    await expect(card).toContainText("No physical build recorded yet");
    await expect(card).not.toContainText(/tested|verified|qualified/i);
  }
  // on a laptop (1280 × 720) every button shows without scrolling, and the rest of the card can be scrolled to
  for (const name of ["Customize Desk clock", "Build Desk clock", "Customize Reminder bot", "Build Reminder bot"]) await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
  await cards.nth(1).getByText("No physical build recorded yet").scrollIntoViewIfNeeded();
  await expect(cards.nth(1).getByText("No physical build recorded yet")).toBeInViewport({ ratio: 1 });
  await expect(page.getByText("Describe your bot on the left to start")).toBeInViewport({ ratio: 1 });
});

test("Customize on a first visit opens the clock in the same design, and it is still there after a reload", async ({ page }) => {
  await fresh(page);
  await page.getByRole("button", { name: "Customize Desk clock" }).click();
  await expect(page.getByRole("tab", { name: "Bot", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("design-name")).toHaveText("Desk clock");
  await expect(page.getByTestId("readiness-badge")).toHaveText("Experimental");
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 90_000 });
  await page.reload();
  await expect(label(page, "Desk clock v1")).toBeVisible();
  const s = await saved(page);
  expect(s.designs).toHaveLength(1);
  expect(s.designs[0].doc.template).toEqual({ id: "desk-clock", version: 1 });
});

test("Customize from the Library leaves a design with parts as it was, and opens a second one", async ({ page }) => {
  const id = await seedDesign(page, nodder(), { name: "My nodder" });
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 90_000 });
  // one change makes the app save the design in its own form, so before and after compare like with like
  await page.getByRole("tab", { name: "Parts", exact: true }).click();
  await page.getByLabel("Buying in:").selectOption("GB");
  const before = (await saved(page)).designs.find((d) => d.id === id)!;
  await page.getByRole("button", { name: "Library", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Robot library" });
  await expect(dialog.getByRole("article")).toHaveCount(2);
  await expect(dialog).not.toContainText(/tested|verified|qualified/i);
  await dialog.getByRole("button", { name: "Customize Desk clock" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("design-name")).toHaveText("Desk clock");
  await expect(page.getByRole("tab", { name: "Bot", exact: true })).toHaveAttribute("aria-selected", "true");
  const s = await saved(page);
  expect(s.designs).toHaveLength(2);
  expect(s.designs.find((d) => d.id === id)).toEqual(before);
  expect(s.openId).not.toBe(id);
});

test("Build opens the reminder bot on Export; its pack names the template, the version and that it matches", async ({ page }) => {
  await fresh(page);
  await page.getByRole("button", { name: "Build Reminder bot" }).click();
  await expect(page.getByRole("tab", { name: "Export", exact: true })).toHaveAttribute("aria-selected", "true");
  const button = page.getByRole("button", { name: "Download build pack" });
  await expect(button).toBeEnabled({ timeout: 90_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const zip = await JSZip.loadAsync(await readFile((await download.path())!));
  const manifest = JSON.parse(await zip.file("MANIFEST.json")!.async("string"));
  expect(manifest.template).toEqual({ id: "reminder-bot", version: 1, status: "matches", label: "Reminder bot v1" });
  expect(zip.file("PACK-ERRORS.txt")).toBeNull();
});

test("a changed size reads as modified and is named; Reset asks first, then puts the template back", async ({ page }) => {
  await seedDesign(page, template("desk-clock"));
  await expect(label(page, "Desk clock v1")).toBeVisible();
  await page.getByRole("button", { name: "Adjust", exact: true }).click();
  const width = page.getByLabel("Width", { exact: true });
  await width.fill("130");
  await width.press("Tab");
  await label(page, "Modified from Desk clock v1").click();
  const popover = page.getByRole("group", { name: "Template" });
  await expect(popover.getByRole("listitem")).toHaveText(["Width: 130 mm instead of 124 mm"]);

  page.once("dialog", (d) => d.dismiss());
  await popover.getByRole("button", { name: "Reset to template" }).click();
  await expect(label(page, "Modified from Desk clock v1")).toBeVisible();

  let asked = "";
  page.once("dialog", (d) => {
    asked = d.message();
    void d.accept();
  });
  await popover.getByRole("button", { name: "Reset to template" }).click();
  await expect(label(page, "Desk clock v1")).toBeVisible();
  await expect(popover).toContainText("Matches the template");
  await expect(width).toHaveValue("124");
  expect(asked).toContain("Reset this design to Desk clock v1?");
  await page.keyboard.press("Escape");
  await expect(popover).toHaveCount(0);
});

test("a design made without a template has no template label", async ({ page }) => {
  await seedDesign(page, nodder());
  await expect(page.getByTestId("readiness-badge")).toBeVisible();
  await expect(page.locator(".topbar")).not.toContainText(/ v1/);
});

for (const [width, height] of [[412, 915], [1024, 768]] as const) {
  test(`at ${width} px: cards, dialog, label and popover fit, with no page-wide scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await fresh(page);
    if (width < 640) await page.getByRole("group", { name: "View", exact: true }).getByRole("button", { name: "Bot" }).click();
    const last = page.getByRole("article").last().getByRole("button", { name: "Customize Reminder bot" });
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 1 });
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0);

    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("button", { name: "Library", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Robot library" });
    await expect(dialog.getByRole("article")).toHaveCount(2);
    expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
    await dialog.getByRole("button", { name: "Customize Desk clock" }).click();

    await label(page, "Desk clock v1").click();
    const popover = page.getByRole("group", { name: "Template" });
    await expect(popover).toBeInViewport({ ratio: 1 });
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
  });
}
