/** Stream D1 in a real browser. Item 5: parts the builder already has. Item 8: what the build costs. */
import { test, expect, type Page } from "@playwright/test";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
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
  const edit = row(page, BOARD).locator(".inv-badge").getByRole("button", { name: /^Edit your/ });
  const target = (await edit.boundingBox())!;
  expect(target.width).toBeGreaterThanOrEqual(44);
  expect(target.height).toBeGreaterThanOrEqual(32);
  await edit.click();
  await expect(workshop(page).getByLabel("Memory variant")).toHaveValue("N8R2");
  expect(await workshop(page).evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await workshop(page).getByRole("button", { name: "Cancel" }).click();
  expect(await workshop(page).evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
});

const costs = (page: Page) => page.getByRole("region", { name: "What it costs" });
const headline = (page: Page) => costs(page).getByText(/^US estimate \$/);
const total = (page: Page, name: string) => page.locator("table.bom tfoot tr").filter({ hasText: name }).locator("td").last();
const cents = async (page: Page, name: string) => Math.round(Number((await total(page, name).innerText()).replace("$", "")) * 100);

test("what it costs: an owned part, a store, a price and shipping each move the totals, and a reload keeps them", async ({ page }) => {
  await seedStore(page, KEYS.inventory, { items: [boardItem()] });
  await seedDesign(page, clock(), { tab: "parts" });
  await expect(headline(page)).toContainText("+ unknown: shipping, tax, printing, tools");
  // the owned board is still in the full replacement, and not in what remains
  const full = await cents(page, "Full replacement");
  expect(full - (await cents(page, "Remaining"))).toBe(1500);

  await costs(page).getByLabel("Shipping", { exact: true }).fill("4.99");
  await expect(headline(page)).toContainText("+ unknown: tax, printing, tools");
  expect(await cents(page, "Full replacement")).toBe(full + 499);
  await costs(page).getByLabel("Tax", { exact: true }).fill("0");
  await expect(headline(page)).toContainText("+ unknown: printing, tools");
  expect(await cents(page, "Full replacement")).toBe(full + 499);

  await costs(page).getByRole("heading", { name: "Electronics" }).click();
  await costs(page).getByLabel(`Your price for ${BOARD}`).fill("11.5");
  expect(await cents(page, "Full replacement")).toBe(full + 499 - 350);
  await costs(page).getByLabel("Prices from:").selectOption("AliExpress");
  await expect(costs(page).getByLabel(`Your price for ${BOARD}`)).toHaveValue("");
  expect(await cents(page, "Full replacement")).toBe(full + 499);
  await costs(page).getByLabel("Prices from:").selectOption("Amazon.com");

  await costs(page).getByLabel("I have this: USB-C data cable").check();
  await page.reload();
  await expect(costs(page).getByLabel("Shipping", { exact: true })).toHaveValue("4.99");
  await expect(costs(page).getByLabel("Tax", { exact: true })).toHaveValue("0.00");
  await expect(costs(page).getByLabel("I have this: USB-C data cable")).toBeChecked();
  expect(await cents(page, "Full replacement")).toBe(full + 499 - 350);

  // shopping in India: still a US estimate, and it says what that leaves out
  await page.getByLabel("Buying in:").selectOption("IN");
  await expect(costs(page)).toContainText("US catalogue estimate");
  await expect(costs(page)).toContainText("local price, shipping and import charges not included");
  expect(await cents(page, "Full replacement")).toBe(full + 499 - 350);
});

test("typing one key at a time: a refused amount saves nothing, 1,299 is 1299, and a bag of screws is one bag", async ({ page }) => {
  await seedDesign(page, clock(), { tab: "parts" });
  const before = await headline(page).innerText();
  const full = await cents(page, "Full replacement");
  const shipping = costs(page).getByLabel("Shipping", { exact: true });
  await shipping.pressSequentially("12abc");
  await expect(costs(page).getByRole("alert")).toContainText("It was not saved");
  await expect(headline(page)).toHaveText(before);
  await page.reload();
  await expect(shipping).toHaveValue("");
  await expect(headline(page)).toHaveText(before);
  await shipping.pressSequentially("1,299");
  await shipping.press("Tab");
  await expect(shipping).toHaveValue("1299.00");
  await expect(costs(page).getByRole("alert")).toHaveCount(0);
  expect(await cents(page, "Full replacement")).toBe(full + 129_900);

  // the wires have no known price, and the footer says why the column above adds up to more
  await expect(headline(page)).toContainText("jumper wires");
  await expect(page.locator("table.bom tfoot")).toContainText("Leaves out the $0.10 above for jumper wires");
  // ten screws, one bag
  await costs(page).getByRole("heading", { name: "Wires and screws" }).click();
  await costs(page).getByLabel(/^Your price for a full bag of/).pressSequentially("6.99");
  await expect(costs(page)).toContainText("Bags to buy 1");
  expect(await cents(page, "Full replacement")).toBe(full + 129_900 - 50 + 699);
  await costs(page).getByLabel(/^Your price for a full pack of/).pressSequentially("5.49");
  await expect(headline(page)).not.toContainText("jumper wires");

  // a refused price, then Reset: the text goes with the price
  await costs(page).getByRole("heading", { name: "Electronics" }).click();
  const board = costs(page).getByLabel(`Your price for ${BOARD}`);
  await board.pressSequentially("11.5");
  await board.press("Tab");
  await board.fill("");
  await board.pressSequentially("9,5");
  await costs(page).getByRole("button", { name: `Reset ${BOARD} to catalogue` }).click();
  await expect(board).toHaveValue("");
  await expect(costs(page).getByRole("alert")).toHaveCount(0);
});

test("a board already ordered: the row and the cost panel both say there is nothing to buy", async ({ page }) => {
  const at = "2026-12-21T10:00:00.000Z";
  await seedDesign(page, { ...clock(), sourcing: { lines: { "esp32s3-devkitc1": { status: "ordered", qty: 1, specRev: 1, updatedAt: at } } } }, { tab: "parts" });
  await expect(row(page, BOARD)).toContainText("Need 1 · Have 0 · To buy 0 (1 ordered)");
  await costs(page).getByRole("heading", { name: "Electronics" }).click();
  await expect(costs(page).getByRole("listitem").filter({ hasText: BOARD })).toContainText("Need 1 · Have or ordered 1 · To buy 0");
});

test("the Export line and the build pack carry the same two totals as the Parts tab", async ({ page }) => {
  test.setTimeout(240_000);
  await seedStore(page, KEYS.inventory, { items: [boardItem()] });
  await seedDesign(page, { ...clock(), costs: { printing: "own", spoolUsd: 21.37, shippingUsd: 4.99 } }, { tab: "parts" });
  // the filament is unknown until the 3D model is built
  await expect(headline(page)).not.toContainText("filament", { timeout: 90_000 });
  await expect(costs(page)).toContainText(/About \d+ g of PLA, from solid volume, not sliced/);
  const full = await total(page, "Full replacement").innerText();
  const remaining = await total(page, "Remaining").innerText();
  expect(full).not.toBe(remaining);

  await page.getByRole("tab", { name: "Export", exact: true }).click();
  const line = page.getByRole("listitem").filter({ hasText: "Parts list with buy links" });
  await expect(line).toContainText(`Remaining: US estimate ${remaining}`);
  await expect(line).toContainText(`Full replacement: ${full}`);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download build pack" }).click()]);
  const zip = await JSZip.loadAsync(await readFile((await download.path())!));
  expect(zip.file("PACK-ERRORS.txt")).toBeNull();
  const last = (await zip.file("parts/bom.csv")!.async("string")).trimEnd().split("\n").at(-1)!;
  expect(last.startsWith(`Total,,,,,,,${full.slice(1)},${remaining.slice(1)},`)).toBe(true);
  const txt = await zip.file("parts/COSTS.txt")!.async("string");
  expect(txt).toContain(`Full replacement: ${full}`);
  expect(txt).toContain(`Remaining: ${remaining}`);
});

test("on a phone the cost panel fits the screen, and a wrong amount says why", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 860 });
  await seedDesign(page, { ...clock(), region: "IN" }, { tab: "parts" });
  await page.getByRole("button", { name: "Bot", exact: true }).first().click();
  for (const g of ["Electronics", "Wires and screws"]) await costs(page).getByRole("heading", { name: g }).click();
  await costs(page).getByLabel("Tax", { exact: true }).fill("abc");
  await expect(costs(page).getByRole("alert")).toContainText("like 4.99");
  await expect(headline(page)).toContainText("tax");
  expect(await noPageScroll(page)).toBe(true);
  const panel = page.getByRole("tabpanel", { name: "Parts" });
  expect(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
});
