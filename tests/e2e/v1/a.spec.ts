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

test("the same template opened twice: the second design gets its model and its download, and its own name", async ({ page }) => {
  await fresh(page);
  await page.getByRole("button", { name: "Customize Desk clock" }).click();
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 90_000 });
  const fromLibrary = async (button: string) => {
    await page.getByRole("button", { name: "Library", exact: true }).click();
    await page.getByRole("dialog", { name: "Robot library" }).getByRole("button", { name: button }).click();
  };
  await fromLibrary("Customize Desk clock");
  await expect(page.getByTestId("model-status")).toHaveText("Model ready");
  await expect(page.getByTestId("design-name")).toHaveText("Desk clock 2");
  await fromLibrary("Build Desk clock");
  await expect(page.getByRole("button", { name: "Download build pack" })).toBeEnabled();
  await expect(page.getByTestId("design-name")).toHaveText("Desk clock 3");
  expect((await saved(page)).designs).toHaveLength(3);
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

const wide = (): ProjectDoc => {
  const doc = template("desk-clock");
  return { ...doc, shell: { ...doc.shell, params: { ...doc.shell.params, width: 130 } } };
};
/** Where the label ends, where the buttons on the right begin, and the badge before it. */
const bar = (page: Page) =>
  page.evaluate(() => {
    const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    return { badge: box(".topbar-left .readiness").right, left: box(".lib-label").left, right: box(".lib-label").right, buttons: box(".topbar-right").left };
  });

for (const [what, doc, name] of [
  ["a design that matches", template("desk-clock"), null],
  ["a modified design with a long name", wide(), "The clock with the wide body for the office"],
] as const) {
  test(`the template label never runs under the top bar's buttons: ${what}`, async ({ page }) => {
    await seedDesign(page, doc, { name });
    const text = what === "a design that matches" ? "Desk clock v1" : "Modified from Desk clock v1";
    await expect(label(page, text)).toBeVisible();
    // the bar as it is, then with every stream's buttons (they sit in the bar from 1100 px up)
    for (const crowded of [false, true]) {
      if (crowded)
        await page.evaluate(() => {
          // a stand-in for each of the other streams' buttons that is not here yet
          const items = document.querySelector(".topbar-ext-items")!;
          const here = [...items.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") ?? b.textContent);
          for (const [name, text] of [["Undo", "↶"], ["Redo", "↷"], ["History", "History"], ["My robots", "My robots"], ["My Workshop", "My Workshop"]])
            if (!here.includes(name)) items.append(Object.assign(document.createElement("button"), { className: "ghost", textContent: text }));
        });
      for (const width of [640, 768, 860, 900, 1024, 1100, 1160, 1280, 1440]) {
        await page.setViewportSize({ width, height: 720 });
        const at = await bar(page);
        expect(at.right, `label against buttons at ${width} px, crowded: ${crowded}`).toBeLessThanOrEqual(at.buttons + 0.5);
        expect(at.left, `label against badge at ${width} px, crowded: ${crowded}`).toBeGreaterThanOrEqual(at.badge);
        expect(at.right - at.left, `something to press at ${width} px, crowded: ${crowded}`).toBeGreaterThanOrEqual(24);
      }
    }
    await page.setViewportSize({ width: 640, height: 720 });
    await label(page, text).click();
    await expect(page.getByRole("group", { name: "Template" })).toBeInViewport({ ratio: 1 });
  });
}

test("on a phone the label of a modified design is a whole word, and its popover names the template", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await seedDesign(page, wide());
  const button = label(page, "Modified from Desk clock v1");
  await expect(button).toBeVisible();
  const word = button.getByText("Modified", { exact: true });
  await expect(word).toBeVisible();
  expect(await word.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await button.click();
  await expect(page.getByRole("group", { name: "Template" })).toContainText("Changed from Desk clock v1");
});

test("the shelf leaves room for what else is in the empty state, and stays clear of the top bar", async ({ page }) => {
  for (const [width, height] of [[1280, 720], [1024, 768], [412, 915]] as const) {
    await page.setViewportSize({ width, height });
    await fresh(page);
    if (width < 640) await page.getByRole("group", { name: "View", exact: true }).getByRole("button", { name: "Bot" }).click();
    await expect(page.getByRole("article")).toHaveCount(2);
    // another stream's item in the same slot comes after the shelf
    const at = await page.evaluate(() => {
      const other = Object.assign(document.createElement("div"), { textContent: "Another stream's item" });
      other.style.cssText = "margin-top: 12px; height: 46px; flex: none;";
      document.querySelector(".empty-state")!.append(other);
      const box = (e: Element) => e.getBoundingClientRect();
      const pane = box(document.querySelector(".empty-state")!);
      const [copy, shelf, next] = [document.querySelector(".empty-copy")!, document.querySelector(".lib-shelf")!, other].map(box);
      return { pane: [pane.top, pane.bottom], copy: [copy.top, copy.bottom], shelf: [shelf.top, shelf.bottom], other: [next.top, next.bottom] };
    });
    const where = `${width} × ${height}: ${JSON.stringify(at)}`;
    expect(at.copy[0] - at.pane[0], where).toBeGreaterThanOrEqual(8);
    expect(at.shelf[0], where).toBeGreaterThanOrEqual(at.copy[1]);
    expect(at.other[0], where).toBeGreaterThanOrEqual(at.shelf[1]);
    expect(at.other[1], where).toBeLessThanOrEqual(at.pane[1]);
    expect(at.shelf[1] - at.shelf[0], where).toBeGreaterThan(200);
  }
});
