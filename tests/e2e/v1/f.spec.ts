/** Stream F end to end: the Check tab on a real design, an imported one with faults, and what the build pack carries. */
import { test, expect, type Page } from "@playwright/test";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { deriveFor, restyle } from "../../../src/derive/design";
import type { FeatureId } from "../../../src/model/ids";
import { newProject, type ProjectDoc } from "../../../src/model/project";
import { fresh, seedDesign, KEYS } from "./kit";
import { more, openMore, showPanel } from "../panel";

function design(features: FeatureId[], over: Partial<ProjectDoc> = {}): ProjectDoc {
  const start = newProject("a nodding desk clock");
  const styled = { ...start, ...restyle(start, "rounded-cube").patch };
  return { ...styled, ...deriveFor(styled, features, "rounded-cube").patch, ...over };
}
const full = () => design(["clock", "face", "dismiss-button", "alarm-sound"]);
const noScreenGround = (d: ProjectDoc): ProjectDoc => ({ ...d, pins: d.pins.filter((p) => !(p.partId === "ips-2.4-ili9341" && p.partPin === "GND")) });

const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });
const row = (page: Page, id: string) => page.locator(`[data-check="${id}"]`);
const status = (page: Page, id: string) => row(page, id).locator(".check-status");
const badge = (page: Page) => page.getByTestId("readiness-badge");
const count = (page: Page) => page.getByTestId("check-count");
const wifi = (page: Page) => page.getByRole("group", { name: "Is there Wi-Fi where the bot will sit?" });
const savedDoc = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).state.designs[0].doc, KEYS.designs);

/** Opens `doc` as a project file, the way a person imports one. */
async function openFile(page: Page, doc: ProjectDoc) {
  await showPanel(page, "Export");
  await page.locator('input[type="file"]').setInputFiles({ name: "bot.poiara.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(doc)) });
  await expect(page.getByText("Project opened.")).toBeVisible();
}

test("a bot described in the chat gets a report: every row has a status word, and the badge opens it", async ({ page }) => {
  await fresh(page);
  const box = page.getByRole("textbox", { name: "Message Poiara" });
  await box.fill("a desk clock with a face");
  await box.press("Enter");
  await expect(badge(page)).toHaveText("Experimental");
  await openMore(page);
  await badge(page).click();
  await expect(tab(page, "Check")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Check", exact: true })).toBeVisible();
  const words = await page.locator("[data-check] .check-status").allTextContents();
  expect(words.length).toBeGreaterThan(12);
  expect(words.filter((w) => !["Pass", "Fail", "Unknown", "Left out"].includes(w))).toEqual([]);
  await expect(count(page)).toContainText(`${words.filter((w) => w === "Unknown").length} unknown`);
  await expect(page.getByRole("tabpanel")).not.toContainText(/\b(tested|verified|qualified)\b/i);
});

test("an answer recounts the report at once and survives a reload", async ({ page }) => {
  await seedDesign(page, full(), { tab: "check" });
  await expect(status(page, "f.online")).toHaveText("Unknown");
  await row(page, "f.online").getByRole("button", { name: "Answer this" }).click();
  await expect(wifi(page).getByRole("button", { name: "Yes" })).toBeFocused();
  await wifi(page).getByRole("button", { name: "No", exact: true }).click();
  await expect(status(page, "f.online")).toHaveText("Fail");
  await expect(count(page)).toContainText("1 fail");
  await page.reload();
  await expect(tab(page, "Check")).toHaveAttribute("aria-selected", "true");
  await expect(status(page, "f.online")).toHaveText("Fail");
  await expect(wifi(page).getByRole("button", { name: "No", exact: true })).toHaveAttribute("aria-pressed", "true");
  // It is a warning, not a stop.
  await expect(badge(page)).toHaveText("Experimental");
});

test("an imported design with a ground wire missing can't be exported until Rebuild wiring", async ({ page }) => {
  await seedDesign(page, design(["clock"]));
  await openFile(page, noScreenGround(full()));
  await expect(badge(page)).toHaveText("Not ready");
  const blockers = page.getByRole("list", { name: "Before you export" });
  await expect(blockers).toContainText("The ground wire (GND) of the Waveshare 2.4inch LCD Module (ILI9341, 240×320) is missing.");
  await expect(page.getByRole("button", { name: "Download build pack" })).toBeDisabled();
  await showPanel(page, "Check");
  await expect(status(page, "f.wiring")).toHaveText("Fail");
  await expect(row(page, "f.wiring")).toContainText("Stops export and install");
  await page.getByRole("button", { name: "Go to the first fail" }).click();
  await expect(row(page, "f.wiring")).toBeFocused();
  await expect(row(page, "f.wiring")).toBeInViewport();
  await row(page, "f.wiring").getByRole("button", { name: "Rebuild wiring" }).click();
  await expect(status(page, "f.wiring")).toHaveText("Pass");
  await expect(badge(page)).toHaveText("Experimental");
  await showPanel(page, "Export");
  await expect(blockers).toHaveCount(0);
});

test("an imported design over the power budget is blocked, and still saves and reloads", async ({ page }) => {
  await seedDesign(page, design(["clock"]));
  const d = full();
  await openFile(page, { ...d, parts: d.parts.map((l) => (l.partId === "ips-2.4-ili9341" ? { ...l, qty: 25 } : l)) });
  await expect(page.getByRole("list", { name: "Before you export" })).toContainText("This draws more than a USB port has to give");
  await expect(badge(page)).toHaveText("Not ready");
  await page.reload();
  await expect(badge(page)).toHaveText("Not ready");
  await showPanel(page, "Check");
  await expect(status(page, "f.power")).toHaveText("Fail");
  expect((await savedDoc(page)).parts.find((l: { partId: string }) => l.partId === "ips-2.4-ili9341").qty).toBe(25);
});

test("over budget: a cheaper version says what you lose, and using it brings the design under", async ({ page }) => {
  await seedDesign(page, full(), { tab: "check" });
  const budget = page.getByLabel("Budget in US dollars");
  await budget.fill("1");
  await expect(status(page, "f.budget")).toHaveText("Fail");
  const cheaper = page.getByRole("region", { name: "Nothing fits this budget" });
  await expect(cheaper).toContainText(/cheapest possible total is about \$\d+\.\d\d/);
  // A budget just under what the design costs now, read from the row itself.
  const now = Number(/Priced parts are about \$(\d+(?:\.\d\d)?)/.exec((await row(page, "f.budget").textContent()) ?? "")![1]);
  await budget.fill(String(now - 0.5));
  const version = page.getByRole("region", { name: "Cheaper versions" }).getByRole("listitem").first();
  await expect(version).toContainText(/About \$\d+\.\d\d.*You lose: /);
  await version.getByRole("button", { name: "Use this version" }).click();
  // No longer over, but shipping and tax have no price yet, so it is not a pass.
  await expect(status(page, "f.budget")).toHaveText("Unknown");
  await expect(page.getByRole("region", { name: "Cheaper versions" })).toHaveCount(0);
  expect((await savedDoc(page)).features.length).toBeLessThan(4);
});

test("a part stays unmeasured across a reload until it is ticked, and the tick is kept", async ({ page }) => {
  await seedDesign(page, full(), { tab: "check" });
  const button = row(page, "f.measure.button-adafruit-4431");
  await expect(status(page, "f.measure.button-adafruit-4431")).toHaveText("Unknown");
  await page.reload();
  await expect(status(page, "f.measure.button-adafruit-4431")).toHaveText("Unknown");
  await button.getByRole("checkbox", { name: "I measured mine and it matches 20.8 × 27.8 × 14.1 mm" }).check();
  await expect(status(page, "f.measure.button-adafruit-4431")).toHaveText("Pass");
  await expect(button).toContainText("You confirmed");
  await page.reload();
  await expect(status(page, "f.measure.button-adafruit-4431")).toHaveText("Pass");
  // The button leaves the design: its tick goes with it.
  await showPanel(page, "Bot");
  await more(page, "Adjust");
  await page.getByRole("checkbox", { name: "Dismiss button" }).uncheck();
  await expect.poll(async () => (await savedDoc(page)).measured).toBeUndefined();
});

test("a built bot is asked about before its wiring is rebuilt, and told which wires move", async ({ page }) => {
  const d = noScreenGround(full());
  // Wired on another free pin, as an older bot can be: healthy, and moved by a rebuild all the same.
  const pins = d.pins.map((p) => (p.partId === "buzzer-ps1240" && p.partPin === "leg 1" ? { ...p, boardPin: "GPIO42" } : p));
  await seedDesign(page, { ...d, pins, installedAt: "2026-12-01T00:00:00.000Z" }, { tab: "check" });
  await row(page, "f.wiring").getByRole("button", { name: "Rebuild wiring" }).click();
  await expect(row(page, "f.wiring")).toContainText("This bot is already built.");
  await expect(row(page, "f.wiring")).toContainText(/Move the leg 1 wire of the .* from GPIO42 to GPIO2\./);
  await expect(row(page, "f.wiring")).toContainText("Connect the ground wire (GND) of the Waveshare 2.4inch LCD Module (ILI9341, 240×320) to GND.");
  await expect(row(page, "f.wiring")).toContainText("install again");
  await row(page, "f.wiring").getByRole("button", { name: "No, leave it" }).click();
  await expect(status(page, "f.wiring")).toHaveText("Fail");
  await row(page, "f.wiring").getByRole("button", { name: "Rebuild wiring" }).click();
  await row(page, "f.wiring").getByRole("button", { name: "Yes, change it" }).click();
  await expect(status(page, "f.wiring")).toHaveText("Pass");
});

test("the build pack carries FEASIBILITY.txt with the tab's rows", async ({ page }) => {
  await seedDesign(page, { ...full(), unsupported: ["plays music"] }, { name: "Desk clock", tab: "check" });
  const button = page.getByRole("button", { name: "Download build pack" });
  await showPanel(page, "Export");
  await expect(button).toBeEnabled({ timeout: 90_000 });
  await expect(page.getByText("Feasibility report", { exact: false })).toBeVisible();
  await showPanel(page, "Check");
  const rows = await page.locator("[data-check]").evaluateAll((els) => els.map((el) => `[${el.querySelector(".check-status")!.textContent!.toUpperCase()}] ${el.querySelector("strong")!.textContent}: ${el.querySelector(".check-detail")!.textContent}`));
  await showPanel(page, "Export");
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const zip = await JSZip.loadAsync(await readFile((await download.path())!));
  expect(Object.keys(zip.files)).not.toContain("PACK-ERRORS.txt");
  const text = await zip.file("FEASIBILITY.txt")!.async("string");
  expect(text).toContain("Feasibility report: Desk clock");
  for (const r of rows) expect(text).toContain(r);
});

for (const width of [412, 1024])
  test(`the report fits a ${width} px window without scrolling sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await seedDesign(page, { ...noScreenGround(full()), installedAt: "2026-12-01T00:00:00.000Z", unsupported: ["plays music from my phone in every room"], intake: { budgetUsd: 30 } }, { tab: "check" });
    if (width < 640) await showPanel(page, "Check");
    await row(page, "f.wiring").getByRole("button", { name: "Rebuild wiring" }).click();
    await expect(row(page, "f.wiring")).toContainText("This bot is already built.");
    const wide = await page.evaluate(() => {
      const panel = document.querySelector('[role="tabpanel"]')!;
      return { page: document.documentElement.scrollWidth - document.documentElement.clientWidth, panel: panel.scrollWidth - panel.clientWidth };
    });
    expect(wide).toEqual({ page: 0, panel: 0 });
    if (process.env.CHECK_SHOTS) {
      await page.screenshot({ path: `${process.env.CHECK_SHOTS}/check-${width}.png` });
      await page.getByRole("tabpanel").evaluate((el) => el.scrollTo(0, 700));
      await page.screenshot({ path: `${process.env.CHECK_SHOTS}/check-${width}-b.png` });
      await page.getByRole("tabpanel").evaluate((el) => el.scrollTo(0, 1500));
      await page.screenshot({ path: `${process.env.CHECK_SHOTS}/check-${width}-c.png` });
    }
  });

test("the note beside the budget wraps as a sentence at every width, not one word a line", async ({ page }) => {
  await seedDesign(page, full(), { tab: "check" });
  const note = page.locator("#check-budget-note");
  // With the chat open, the panel is about 400, 500 and 670 px wide at the last three.
  for (const width of [412, 660, 760, 1013]) {
    await page.setViewportSize({ width, height: 900 });
    if (width < 640) await showPanel(page, "Check");
    await expect(note).toBeVisible();
    const lines = await note.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    });
    expect(lines, `${width} px`).toBeLessThanOrEqual(2);
  }
});
