import { test, expect, type Page } from "@playwright/test";
import { newProject } from "../../src/model/project";
import { selectParts } from "../../src/derive/selectParts";
import { assignPins } from "../../src/derive/assignPins";

/** A fresh /make, then the first chat message starts the design. */
async function startWith(page: Page, sentence: string) {
  await page.goto("/make");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const box = page.getByRole("textbox", { name: "Message Poiara" });
  await box.fill(sentence);
  await box.press("Enter");
  await expect(page.getByRole("tablist", { name: "Your bot" })).toBeVisible();
}
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });
const adjust = (page: Page) => page.getByRole("button", { name: "Adjust", exact: true });

test("chat → adjust → export, with a fit error on a too-small width", async ({ page }) => {
  await startWith(page, "a cute desk robot that shows the time, reminds me of things and nods");
  await adjust(page).click();
  await expect(page.getByLabel("Show the time")).toBeChecked();

  await tab(page, "Parts").click();
  await expect(page.getByRole("heading", { name: "Parts" })).toBeVisible();
  await expect(page.getByText("ESP32-S3 DevKitC-1 board")).toBeVisible();

  await tab(page, "Bot").click();
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);

  const width = page.getByLabel("Width", { exact: true });
  await width.fill("50");
  await width.press("Tab");
  await expect(page.getByRole("main").getByRole("alert").first()).toContainText(/width/i);
  await tab(page, "Export").click();
  await expect(page.getByRole("button", { name: "Download build pack" })).toBeDisabled();
  await expect(page.getByRole("list", { name: "Before you export" })).toContainText(/width/i);
  await tab(page, "Bot").click();
  await width.fill("112"); // not the default 109: a model that already matches the design is kept, so only a new width rebuilds. At 84 the placer has no room for the power hub
  await width.press("Tab");
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  await expect(page.getByTestId("model-status")).toHaveText("Building model…");
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });

  for (const [t, h] of [["Wiring", "Wiring"], ["Code", "Code"], ["Export", "Export"]]) {
    await tab(page, t).click();
    await expect(page.getByRole("heading", { name: h, level: 1 })).toBeVisible();
  }
  await expect(page.getByRole("list", { name: "Before you export" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Download build pack" })).toBeEnabled({ timeout: 60_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download build pack" }).click()]);
  expect(download.suggestedFilename()).toBe("poiara-rounded-cube-build-pack.zip");
});

test("Buying in switches every parts link", async ({ page }) => {
  await startWith(page, "a desk robot that shows the time");
  await tab(page, "Parts").click();
  await expect(page.getByRole("heading", { name: "Parts" })).toBeVisible();

  const picker = page.getByLabel("Buying in:");
  await expect(picker).toHaveValue("US");
  await picker.selectOption("IN");
  const firstPart = page.getByRole("table").getByRole("link").first();
  await expect(firstPart).toHaveAttribute("href", /^https:\/\/www\.amazon\.in\//);
  await expect(page.getByText("US price")).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/no soldering/i);
});

test("Code shows the bot's settings, not a compiler", async ({ page }) => {
  await startWith(page, "a desk robot that shows the time, has a face and nods");
  await tab(page, "Code").click();
  await expect(page.getByRole("heading", { name: "Code", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your bot's settings" })).toBeVisible();
  await expect(page.getByTestId("settings-summary")).toHaveText(/^Features: .*clock.* · 2\.4in display on GPIO\d+\/\d+\/\d+\/\d+\/\d+\/\d+/);
  await expect(page.getByRole("link", { name: "See the firmware source" })).toHaveAttribute("href", "https://github.com/pvs156/Poiara/tree/main/firmware/poiara");
  await expect(page.getByRole("button", { name: "Compile" })).toHaveCount(0);
});

test("the map route is served by the Worker", async ({ request }) => {
  const r = await request.post("/api/map", { data: { prompt: "a clock that nods" } });
  expect(r.status()).toBe(200);
  const body = (await r.json()) as { features: string[] };
  expect(body.features).toContain("clock");
});

test.describe("a time zone Poiara doesn't know yet", () => {
  test.use({ timezoneId: "Asia/Kathmandu" });
  test("the Code tab says the clock will skip daylight saving", async ({ page }) => {
    await startWith(page, "a desk robot that shows the time");
    await tab(page, "Code").click();
    await expect(page.getByRole("note")).toContainText(/Your time zone \(Asia\/Kath?mandu\) isn't in our list yet/); // browsers may report the older spelling
  });
});

test("the Pod is a body you can pick, and it can't nod", async ({ page }) => {
  await startWith(page, "a clock with a face");
  await adjust(page).click();
  const pod = page.getByRole("button", { name: /^Pod/ });
  await pod.click();
  await expect(pod).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Neck gap")).toHaveCount(0);

  await tab(page, "Parts").click();
  await expect(page.getByRole("heading", { name: "Parts" })).toBeVisible();
  await expect(page.getByText('2.4" IPS colour screen (ST7789, 320×240)').first()).toBeVisible();
  await expect(page.getByText('1.3" I²C OLED')).toHaveCount(0);

  await tab(page, "Bot").click();
  await expect(page.getByRole("heading", { name: "Features" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Nodding head" })).toBeDisabled();
  await expect(page.getByText("The Pod doesn't have a neck. Pick the Rounded cube or Retro TV to nod.")).toBeVisible();
});

test("a saved design with the old OLED moves to the bigger screen", async ({ page }) => {
  const doc = newProject("an old clock bot");
  doc.features = [{ id: "clock", enabled: true }, { id: "face", enabled: true }];
  doc.parts = selectParts(["clock", "face"]).map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: "oled-1.3-sh1106" as const } : l));
  doc.pins = assignPins(doc.parts);
  doc.shell.params = { ...doc.shell.params, width: 80, cornerRadius: 12 };
  const designs = { state: { designs: [{ id: "old", name: null, doc, updatedAt: "2026-01-01T00:00:00.000Z", baseUpdatedAt: null, dirty: false }], openId: "old" }, version: 0 };
  await page.goto("/make");
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem("poiara.designs.v1", JSON.stringify(d));
    localStorage.setItem("poiara.ui.v1", JSON.stringify({ state: { tab: "parts", mode: "design" }, version: 0 }));
  }, designs);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Parts" })).toBeVisible();
  await expect(page.getByText("Updated to the bigger 2.4-inch screen.")).toBeVisible();
  await expect(page.getByText('2.4" IPS colour screen (ST7789, 320×240)')).toBeVisible();
  await expect(page.getByText('1.3" I²C OLED')).toHaveCount(0);
});

test("an unbuilt design saved before the power hub moves to it and says so", async ({ page }) => {
  const doc = newProject("an old nodding bot");
  doc.features = [{ id: "clock", enabled: true }, { id: "face", enabled: true }, { id: "nod", enabled: true }];
  doc.parts = selectParts(["clock", "face", "nod"], "rounded-cube", { power: false });
  doc.pins = assignPins(doc.parts);
  const designs = { state: { designs: [{ id: "old", name: null, doc, updatedAt: "2026-01-01T00:00:00.000Z", baseUpdatedAt: null, dirty: false }], openId: "old" }, version: 0 };
  await page.goto("/make");
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem("poiara.designs.v1", JSON.stringify(d));
    localStorage.setItem("poiara.ui.v1", JSON.stringify({ state: { tab: "parts", mode: "design" }, version: 0 }));
  }, designs);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Parts" })).toBeVisible();
  await expect(page.getByText("Updated to power through the hub from a 5V 3A adapter.")).toBeVisible();
  await expect(page.getByText("USB-C power adapter, 5V 3A — you may already have one")).toBeVisible();
});

test("a half-built design moved to the bigger screen says so in the guide", async ({ page }) => {
  const doc = newProject("a half-built clock bot");
  doc.features = [{ id: "clock", enabled: true }, { id: "face", enabled: true }];
  doc.parts = selectParts(["clock", "face"]).map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: "oled-1.3-sh1106" as const } : l));
  doc.pins = assignPins(doc.parts);
  doc.guide = { completed: ["kit", "prep"], current: 2 };
  const designs = { state: { designs: [{ id: "half", name: null, doc, updatedAt: "2026-01-01T00:00:00.000Z", baseUpdatedAt: null, dirty: false }], openId: "half" }, version: 0 };
  await page.goto("/make");
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem("poiara.designs.v1", JSON.stringify(d));
    localStorage.setItem("poiara.ui.v1", JSON.stringify({ state: { tab: "bot", mode: "guide" }, version: 0 }));
  }, designs);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Mount the ESP32 board" })).toBeVisible();
  await expect(page.getByRole("main").getByText("Updated to the bigger 2.4-inch screen.")).toBeVisible();
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: /Check your kit/ }).click();
  await expect(page.getByRole("main").getByText("Updated to the bigger 2.4-inch screen.")).toBeVisible();
});
