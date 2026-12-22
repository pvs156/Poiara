import { test, expect, type Page } from "@playwright/test";
import { designWith } from "../../v1/_kit/docs";
import { fresh, KEYS, seedDesign } from "./kit";

const clock = () => ({ ...designWith(["clock", "face"], "rounded-cube", "a clock"), region: "US" as const });
const sheet = (page: Page) => page.getByRole("dialog", { name: "History" });
const row = (page: Page, label: string) => sheet(page).getByRole("listitem").filter({ has: page.getByText(label, { exact: true }) });
const servo = (page: Page) => page.getByRole("table").getByRole("link", { name: /SG90/ });

/** Clicks a top-bar item, through the "More" menu where the bar is narrow. */
async function topbar(page: Page, name: string) {
  const more = page.getByRole("button", { name: "More", exact: true });
  const item = page.getByRole("button", { name, exact: true });
  if ((await more.isVisible()) && !(await item.isVisible())) await more.click();
  await item.click();
}
async function openHistory(page: Page) {
  await topbar(page, "History");
  await expect(sheet(page)).toBeVisible();
}
async function saveVersion(page: Page, name: string) {
  await sheet(page).getByRole("textbox", { name: "Version name" }).fill(name);
  await sheet(page).getByRole("button", { name: "Save version" }).click();
  await expect(sheet(page).getByRole("status")).toHaveText(`Saved "${name}".`);
}
const closeSheet = (page: Page) => sheet(page).getByRole("button", { name: "Close" }).click();
async function tickNod(page: Page) {
  await page.getByRole("tab", { name: "Bot" }).click();
  if (!(await page.getByRole("checkbox", { name: "Nodding head" }).isVisible())) await page.getByRole("button", { name: "Adjust", exact: true }).click();
  await page.getByRole("checkbox", { name: "Nodding head" }).click();
  await expect(page.getByRole("checkbox", { name: "Nodding head" })).toBeChecked();
}

test("save a clock, add a servo, compare, restore the clock, and both are there after a reload", async ({ page }) => {
  await fresh(page);
  const box = page.getByRole("textbox", { name: "Message Poiara" });
  await box.fill("a clock");
  await box.press("Enter");
  await expect(page.getByRole("tab", { name: "Parts" })).toBeVisible();
  await expect(page.getByRole("log", { name: "Chat" }).getByText("added Show the time")).toBeVisible();

  await openHistory(page);
  await saveVersion(page, "Clock");
  await closeSheet(page);
  await tickNod(page);

  await openHistory(page);
  await row(page, "Clock").getByRole("button", { name: "Compare with current" }).click();
  await expect(sheet(page).getByRole("table", { name: "Parts", exact: true }).getByRole("row").filter({ hasText: /Added.*servo/i })).toBeVisible();
  await expect(sheet(page).locator(".hist-delta")).toHaveText(/^\+\$\d/);
  await expect(sheet(page).getByText("US catalogue estimate")).toBeVisible();
  await sheet(page).getByRole("button", { name: "Restore" }).click();
  await expect(sheet(page).getByRole("status")).toContainText('What you had is saved as "Before restoring Clock"');
  await expect(row(page, "Before restoring Clock")).toBeVisible();
  await closeSheet(page);
  await page.getByRole("tab", { name: "Parts" }).click();
  await expect(servo(page)).toHaveCount(0);

  await page.reload();
  await expect(servo(page)).toHaveCount(0);
  await openHistory(page);
  await expect(row(page, "Clock")).toContainText("Same as the open design");
  await row(page, "Before restoring Clock").getByRole("button", { name: "Restore" }).click();
  await closeSheet(page);
  await expect(servo(page)).toBeVisible();
  await openHistory(page);
  await row(page, "Clock").getByRole("button", { name: "Restore" }).click();
  await closeSheet(page);
  await expect(servo(page)).toHaveCount(0);
});

test("undo and redo: buttons, keys, and a slider drag as one step and one version", async ({ page }) => {
  await seedDesign(page, clock());
  await page.getByRole("button", { name: "Adjust", exact: true }).click();
  const width = page.getByRole("spinbutton", { name: "Width" });
  const before = await width.inputValue();
  const slider = page.locator(".slider", { hasText: "Width" }).locator('input[type="range"]');
  const box = (await slider.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 25 });
  await page.mouse.up();
  await expect(width).not.toHaveValue(before);
  const after = await width.inputValue();
  await openHistory(page);
  await expect(sheet(page).getByRole("listitem")).toHaveCount(1);
  await closeSheet(page);

  await page.keyboard.press("Control+z");
  await expect(width).toHaveValue(before);
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
  await page.keyboard.press("Control+Shift+z");
  await expect(width).toHaveValue(after);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(width).toHaveValue(before);
  // in a text field the keys belong to the text
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await page.getByRole("textbox", { name: "Message Poiara" }).fill("hello");
  await page.keyboard.press("Control+z");
  await expect(width).toHaveValue(after);
});

test("a downloaded pack pins a version; a later change shows a note with Compare on the tab and in the guide", async ({ page }) => {
  await seedDesign(page, clock(), { tab: "export" });
  const button = page.getByRole("button", { name: "Download build pack" });
  await expect(button).toBeEnabled({ timeout: 90_000 });
  for (let i = 0; i < 2; i++) {
    const download = page.waitForEvent("download");
    await button.click();
    await download;
    await expect(button).toBeEnabled();
  }
  await openHistory(page);
  await expect(row(page, "Exported for printing")).toHaveCount(1);
  await closeSheet(page);
  const note = page.getByText("This design has changed since you exported it for printing");
  await expect(note).toHaveCount(0);
  await tickNod(page);
  await page.getByRole("tab", { name: "Export" }).click();
  await expect(note).toBeVisible();
  await page.getByRole("tab", { name: "Parts" }).click();
  await expect(note).toBeVisible();
  await page.getByRole("button", { name: "Build guide", exact: true }).click();
  await expect(note).toBeVisible();
  await page.getByRole("button", { name: "Compare with the version you exported" }).click();
  await expect(page.getByRole("dialog", { name: "Compare" }).getByText("Added: Nodding head")).toBeVisible();
});

test("restoring on a built bot asks first and leaves the guide alone", async ({ page }) => {
  const doc = { ...clock(), installedAt: "2026-12-01T00:00:00.000Z", guide: { completed: ["kit", "flash"], current: 2 } };
  await seedDesign(page, doc);
  await openHistory(page);
  await saveVersion(page, "As built");
  await closeSheet(page);
  await tickNod(page);
  await openHistory(page);
  const said: string[] = [];
  page.on("dialog", (d) => (said.push(d.message()), void d.accept()));
  await row(page, "As built").getByRole("button", { name: "Restore" }).click();
  await expect(sheet(page).getByRole("status")).toContainText('Restored "As built"');
  expect(said[0]).toContain("The bot on your desk stays as it is");
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).state.designs[0].doc, KEYS.designs);
  expect(saved.guide).toMatchObject(doc.guide);
  expect(saved.installedAt).toBe(doc.installedAt);
});

test("duplicate from My bots and from a version; deleting a bot says its versions go too", async ({ page }) => {
  await seedDesign(page, clock());
  await openHistory(page);
  await saveVersion(page, "Clock");
  await row(page, "Clock").getByRole("button", { name: "Duplicate as new bot" }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(page.getByTestId("design-name")).toHaveText("a clock copy");
  await page.getByRole("button", { name: "My bots" }).click();
  const bots = page.getByRole("dialog", { name: "My bots" });
  await bots.getByRole("listitem").filter({ hasText: "a clock copy" }).getByRole("button", { name: "Duplicate" }).click();
  await expect(bots.getByRole("listitem")).toHaveCount(3);
  let asked = "";
  page.once("dialog", (d) => ((asked = d.message()), void d.accept()));
  await bots.getByRole("listitem").filter({ hasText: "a clock copy copy" }).getByRole("button", { name: "Delete" }).click();
  await expect(bots.getByRole("listitem")).toHaveCount(2);
  expect(asked).toContain("and its saved versions");
  await page.reload();
  await page.getByRole("button", { name: "My bots" }).click();
  await expect(bots.getByRole("listitem")).toHaveCount(2);
});

test("when the browser refuses to save, the dialog and the top bar say so", async ({ page }) => {
  await seedDesign(page, clock());
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await openHistory(page);
  await sheet(page).getByRole("textbox", { name: "Version name" }).fill("Clock");
  await sheet(page).getByRole("button", { name: "Save version" }).click();
  await expect(sheet(page).getByRole("alert")).toContainText("Couldn't save");
  await expect(sheet(page).getByRole("status")).toHaveCount(0);
  await sheet(page).getByRole("button", { name: "Save version" }).click();
  await expect(sheet(page).getByText("Saved by you")).toHaveCount(0);
  await expect(sheet(page).getByRole("listitem")).toHaveCount(0);
  await closeSheet(page);
  await expect(page.getByText("History not saved")).toBeVisible();
});

test("undo after opening a built bot's file says the guide stays the file's, and the old design can still be its own unbuilt bot", async ({ page }) => {
  await seedDesign(page, { ...clock(), guide: { completed: ["kit"], current: 1 } }, { tab: "export" });
  const file = { ...designWith(["reminders"], "pod", "from a file"), guide: { completed: ["kit", "flash"], current: 2 }, installedAt: "2026-12-01T00:00:00.000Z" };
  // the open design has a ticked step, so the file asks first (request b-01)
  let asked = "";
  page.once("dialog", (d) => ((asked = d.message()), void d.accept()));
  await page.locator('input[type="file"]').setInputFiles({ name: "bot.poiara.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
  await expect(page.getByText("Project opened.")).toBeVisible();
  expect(asked).toContain("This replaces the open design and its build progress");
  asked = "";
  page.once("dialog", (d) => ((asked = d.message()), void d.dismiss()));
  await topbar(page, "Undo");
  expect(asked).toContain("ticked steps and install date");
  expect(asked).not.toContain("already built");
  await openHistory(page);
  await row(page, "Before opening a project file").getByRole("button", { name: "Duplicate as new bot" }).click();
  await expect(page.getByTestId("design-name")).toHaveText("a clock copy");
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).state, KEYS.designs);
  const copy = saved.designs.find((d: { id: string }) => d.id === saved.openId).doc;
  expect(copy.guide).toEqual({ completed: [], current: 0 });
  expect(copy.installedAt).toBeUndefined();
  expect(copy.features.map((f: { id: string }) => f.id)).toEqual(["clock", "face"]);
});

for (const width of [412, 1024, 1280])
  test(`at ${width} px the bar, the dialog and Compare fit`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await seedDesign(page, clock());
    if (width < 640) await page.getByRole("group", { name: "View", exact: true }).getByRole("button", { name: "Bot" }).click();
    await openHistory(page);
    await saveVersion(page, "A clock with a rather long version name that has to wrap on a phone");
    await closeSheet(page);
    await tickNod(page);
    await openHistory(page);
    const fits = () =>
      page.evaluate(() => {
        const d = document.querySelector("dialog[open]")!;
        return d.scrollWidth <= d.clientWidth && document.documentElement.scrollWidth <= window.innerWidth;
      });
    expect(await fits()).toBe(true);
    if (width < 640) {
      // one scroll, not a small list inside the dialog, and buttons a finger can hit
      expect(await sheet(page).locator(".hist-list").evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true);
      expect((await sheet(page).getByRole("button", { name: "Rename" }).first().boundingBox())!.height).toBeGreaterThanOrEqual(40);
    }
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/history-${width}.png` });
    await sheet(page).getByRole("button", { name: "Compare with current" }).first().click();
    expect(await fits()).toBe(true);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/compare-${width}.png` });
  });
