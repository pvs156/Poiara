/** Stream D1 in a real browser. Item 5: parts the builder already has. */
import { test, expect, type Page } from "@playwright/test";
import { newProject, type ProjectDoc } from "../../../src/model/project";
import { deriveFor, restyle } from "../../../src/derive/design";
import { KEYS, seedDesign, seedStore } from "./kit";

function clock(): ProjectDoc {
  const start = newProject("a clock for my desk");
  const styled = { ...start, ...restyle(start, "pod").patch };
  return { ...styled, ...deriveFor(styled, ["clock", "face"], "pod").patch };
}
const BOARD = "ESP32-S3 DevKitC-1 board";
const row = (page: Page, name: string) => page.locator("table.bom tbody tr").filter({ hasText: name });
const workshop = (page: Page) => page.getByRole("dialog", { name: "My Workshop" });
const boardItem = (over: Record<string, unknown> = {}) => ({ id: "b-1", partId: "esp32s3-devkitc1", variant: { memory: "N8R8", usb: "usb-c-two" }, qty: 1, checked: true, addedAt: "2026-12-21T10:00:00.000Z", updatedAt: "2026-12-21T10:00:00.000Z", ...over });
const noPageScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test("add a board in My Workshop: the Parts tab shows You have this and nothing to buy, and a reload keeps it", async ({ page }) => {
  await seedDesign(page, clock(), { tab: "parts" });
  await expect(row(page, BOARD)).toContainText("Need 1 · Have 0 · To buy 1");

  await page.getByRole("button", { name: "My Workshop" }).click();
  await expect(workshop(page)).toContainText("Nothing here yet");
  await expect(workshop(page)).toContainText("Saved in this browser only");
  await workshop(page).getByRole("button", { name: "Add a part" }).click();
  await expect(workshop(page).getByLabel("Part", { exact: true })).toBeFocused();
  await workshop(page).getByLabel("Part", { exact: true }).selectOption({ label: BOARD });
  await workshop(page).getByLabel("Memory variant").selectOption("N8R8");
  await workshop(page).getByLabel("USB connector").selectOption({ label: "Two USB-C ports" });
  await workshop(page).getByLabel("I checked this against the part in my hand").check();
  await workshop(page).getByRole("button", { name: "Save" }).click();
  await expect(workshop(page).getByRole("status")).toContainText(`Saved: ${BOARD}`);
  await expect(workshop(page).getByRole("listitem")).toContainText("Checked by you");
  await workshop(page).getByRole("button", { name: "Close" }).click();

  await expect(row(page, BOARD)).toContainText("Need 1 · Have 1 · To buy 0");
  await expect(row(page, BOARD)).toContainText("You have this");
  await expect(page.locator("table.bom").getByText("You have this")).toHaveCount(1);

  await page.reload();
  await expect(row(page, BOARD)).toContainText("Need 1 · Have 1 · To buy 0");
  await expect(row(page, BOARD)).toContainText("You have this");
  // the board is still in the guide, with the same word beside it
  await page.getByRole("button", { name: "Build guide" }).click();
  await expect(page.getByRole("heading", { name: "Check your kit" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Where to buy" }).getByRole("listitem").filter({ hasText: BOARD })).toContainText("You have this");
  await expect(page.getByRole("button", { name: /Mount the ESP32 board/ })).toBeVisible();
});

test("I have this, from the row: the part starts not checked, so it might be yours until you check it", async ({ page }) => {
  await seedDesign(page, clock(), { tab: "parts" });
  await row(page, BOARD).getByText("Details").click();
  await row(page, BOARD).getByRole("button", { name: /^I have this/ }).click();
  await expect(workshop(page).getByLabel("Part", { exact: true })).toHaveValue("esp32s3-devkitc1");
  await expect(workshop(page).getByLabel("I checked this against the part in my hand")).not.toBeChecked();
  await workshop(page).getByRole("button", { name: "Save" }).click();
  await workshop(page).getByRole("button", { name: "Close" }).click();
  await expect(row(page, BOARD)).toContainText("Might be yours — check it");
  await expect(row(page, BOARD)).toContainText("To buy 1");

  // the wrong memory, checked: it says so
  await row(page, BOARD).locator(".inv-badge").getByRole("button", { name: /^Edit your/ }).click();
  await workshop(page).getByLabel("Memory variant").selectOption("N8R2");
  await expect(workshop(page)).toContainText("Does not fit.");
  await workshop(page).getByLabel("I checked this against the part in my hand").check();
  await workshop(page).getByRole("button", { name: "Save" }).click();
  await page.keyboard.press("Escape");
  await expect(workshop(page)).toHaveCount(0);
  await expect(row(page, BOARD)).toContainText("Yours does not fit");
  await expect(row(page, BOARD)).toContainText("To buy 1");
});

test("a corrupt entry is dropped, the good ones stay, and deleting the last one empties the list", async ({ page }) => {
  await seedDesign(page, clock(), { tab: "parts" });
  await seedStore(page, KEYS.inventory, { items: ["junk", boardItem({ id: "bad", qty: -3 }), boardItem()] });
  await expect(row(page, BOARD)).toContainText("You have this");
  await page.getByRole("button", { name: "My Workshop" }).click();
  await expect(workshop(page).getByRole("listitem")).toHaveCount(1);
  page.once("dialog", (d) => void d.accept());
  await workshop(page).getByRole("button", { name: `Delete your ${BOARD}` }).click();
  await expect(workshop(page)).toContainText("Nothing here yet");
  await workshop(page).getByRole("button", { name: "Close" }).click();
  await expect(row(page, BOARD)).toContainText("Need 1 · Have 0 · To buy 1");
});

test("on a phone the rows and the form fit the screen", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 860 });
  await seedStore(page, KEYS.inventory, { items: [boardItem({ checked: false, variant: { memory: "N8R2", usb: "micro-usb" }, note: "x".repeat(200) })] });
  await seedDesign(page, clock(), { tab: "parts" });
  await page.getByRole("button", { name: "Bot", exact: true }).first().click();
  await expect(row(page, BOARD)).toContainText("Might be yours — check it");
  expect(await noPageScroll(page)).toBe(true);
  const panel = page.getByRole("tabpanel", { name: "Parts" });
  expect(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await row(page, BOARD).locator(".inv-badge").getByRole("button", { name: /^Edit your/ }).click();
  await expect(workshop(page).getByLabel("Memory variant")).toHaveValue("N8R2");
  expect(await workshop(page).evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await workshop(page).getByRole("button", { name: "Cancel" }).click();
  expect(await workshop(page).evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
});
