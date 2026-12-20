import { test, expect, type Page } from "@playwright/test";
import { existsSync } from "node:fs";

const hasFirmware = existsSync("public/firmware/manifest.json") || existsSync("out/firmware/manifest.json");

async function designDeskBot(page: Page) {
  await page.goto("/make");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByLabel("Describe your gadget").fill("a cute desk robot that shows the time, reminds me of things and nods");
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });
}

test("guide progress survives a reload", async ({ page }) => {
  await designDeskBot(page);
  await page.getByRole("button", { name: "Build guide" }).click();
  await expect(page.getByRole("heading", { name: "Check your kit" })).toBeVisible();
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: /Wire the display/ }).click();
  await expect(page.getByRole("heading", { name: "Wire the display" })).toBeVisible();
  await expect(page.getByText("VCC goes to 3V3, not 5V")).toBeVisible();
  await page.getByLabel("Done").check();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Wire the display" })).toBeVisible();
  await expect(page.getByLabel("Done")).toBeChecked();
});

test("without Web Serial, the install step explains and offers a download", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "serial", { get: () => undefined, configurable: true });
  });
  await designDeskBot(page);
  await page.getByRole("button", { name: "Build guide" }).click();
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: /Install the software/ }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Chrome or Edge");
  await expect(page.getByRole("link", { name: "Download firmware" })).toBeVisible();
});

test("test step shows fixes for a No", async ({ page }) => {
  await designDeskBot(page);
  await page.getByRole("button", { name: "Build guide" }).click();
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: /Test it/ }).click();
  await page.getByRole("button", { name: "No" }).first().click();
  await expect(page.getByText(/check the display's 4 wires/i)).toBeVisible();
});

test("install writes the three firmware images and the settings, never nvs", async ({ page }) => {
  test.skip(!hasFirmware, "run npm run firmware:build first");
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "serial", { get: () => ({}), configurable: true });
    const w = window as unknown as { __poiaraWrites: number[]; __poiaraTestLoader: unknown };
    w.__poiaraWrites = [];
    w.__poiaraTestLoader = () => ({
      main: async () => "ESP32-S3",
      readFlash: async (_addr: number, size: number) => new Uint8Array(size).fill(0xff),
      writeFlash: async (o: { fileArray: { address: number }[] }) => { for (const f of o.fileArray) w.__poiaraWrites.push(f.address); },
      after: async () => {},
      disconnect: async () => {},
    });
  });
  await designDeskBot(page);
  await page.getByRole("button", { name: "Build guide" }).click();
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: /Install the software/ }).click();
  await expect(page.getByText("This replaces settings changed on the bot.")).toBeVisible();
  await page.getByRole("button", { name: "Install to my bot" }).click();
  await expect(page.getByText(/Done\. The bot is restarting/)).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __poiaraWrites: number[] }).__poiaraWrites)).toEqual([0x0, 0x8000, 0x10000, 0x310000]);
});
