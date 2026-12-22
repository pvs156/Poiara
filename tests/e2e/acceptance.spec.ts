import { test, expect } from "@playwright/test";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const hasFirmware = existsSync("public/firmware/manifest.json") || existsSync("out/firmware/manifest.json");

test("a retro TV desk bot, end to end", async ({ page }) => {
  test.setTimeout(600_000);
  await page.goto("/make");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const box = page.getByRole("textbox", { name: "Message Poiara" });
  await box.fill("a cute retro tv desk robot that shows the time, reminds me of things and nods");
  await box.press("Enter");
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  await page.getByRole("button", { name: "Adjust", exact: true }).click();
  for (const f of ["Show the time", "Reminders", "Animated face", "Alarm sound", "Dismiss button", "Nodding head"]) await expect(page.getByLabel(f)).toBeChecked();
  await expect(page.getByRole("button", { name: /Retro TV/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });
  await tab("Parts").click();
  await expect(page.getByText("USB-C power adapter, 5V 3A — you may already have one")).toBeVisible();
  await expect(page.getByTestId("draw-line")).toHaveText(/^Draws about \d+(\.\d)? mA, up to \d+(\.\d)? mA$/);
  await tab("Wiring").click();
  await expect(page.locator(".wiring svg .hub")).toHaveCount(1);
  await expect(page.locator(".wiring svg .wire")).toHaveCount(20); // screen 8, buzzer 2, button 2, servo 3, power hub to board 3, USB-C power input 2
  await tab("Code").click();

  if (hasFirmware) await expect(page.getByTestId("firmware-status")).toHaveText("Firmware available", { timeout: 30_000 });
  await tab("Export").click();

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download build pack" }).click()]);
  const zip = await JSZip.loadAsync(await readFile((await download.path())!));
  const names = Object.keys(zip.files);
  for (const n of ["print/body.stl", "print/head.stl", "print/neck.stl", "print/back.stl", "print/pin.stl", "print/poiara.3mf", "parts/bom.csv", "wiring/wiring.svg", "guide.html"])
    expect(names).toContain(n);
  for (const n of hasFirmware ? ["firmware/app.bin", "firmware/FLASH.txt", "firmware/poiara-settings.bin", "firmware/source/poiara.ino"] : ["firmware/NOT-AVAILABLE.txt"]) expect(names).toContain(n);

  await page.getByRole("button", { name: "Start the build guide" }).click();
  const titles: string[] = []; // 15 steps: "Tie the wires at the neck" joined with the 2.4-inch screen, "Mount the power hub" with the hub
  for (let i = 0; i < 15; i++) {
    titles.push((await page.getByRole("main").getByRole("heading", { level: 1 }).textContent()) ?? "");
    if (i < 14) await page.getByRole("main").getByRole("button", { name: "Next", exact: true }).click();
  }
  expect(titles[0]).toBe("Check your kit");
  expect(titles.at(-1)).toBe("Test it");
  expect(titles.indexOf("Mount the power hub")).toBeGreaterThan(0);
  expect(titles.indexOf("Mount the power hub")).toBeLessThan(titles.indexOf("Wire the screen"));
  await expect(page.getByText("14 of 15 done")).toBeVisible();
});
