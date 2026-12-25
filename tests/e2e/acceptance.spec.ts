import { test, expect } from "@playwright/test";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { more, showPanel } from "./panel";

const hasFirmware = existsSync("public/firmware/manifest.json") || existsSync("out/firmware/manifest.json");

test("a retro TV desk bot, end to end", async ({ page }) => {
  test.setTimeout(600_000);
  await page.goto("/make");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const box = page.getByRole("textbox", { name: "Message Poiara" });
  await box.fill("a cute retro tv desk robot that shows the time and reminds me of things");
  await box.press("Enter");
  await more(page, "Adjust");
  for (const f of ["Show the time", "Reminders", "Animated face", "Alarm sound", "Dismiss button"]) await expect(page.getByLabel(f)).toBeChecked();
  await expect(page.getByRole("button", { name: /Retro TV/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });
  await showPanel(page, "Parts");
  await expect(page.getByText("USB-C phone charger (5V, 1A or more)")).toBeVisible();
  await expect(page.getByTestId("draw-line")).toHaveText(/^Draws about \d+(\.\d)? mA, up to \d+(\.\d)? mA$/);
  await showPanel(page, "Wiring");
  await expect(page.locator(".wiring svg .hub")).toHaveCount(0);
  await expect(page.locator(".wiring svg .wire")).toHaveCount(12); // screen 8, buzzer 2, button 2
  await showPanel(page, "Code");

  if (hasFirmware) await expect(page.getByTestId("firmware-status")).toHaveText("Firmware available", { timeout: 30_000 });
  await showPanel(page, "Export");

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download build pack" }).click()]);
  const zip = await JSZip.loadAsync(await readFile((await download.path())!));
  const names = Object.keys(zip.files);
  for (const n of ["print/body.stl", "print/head.stl", "print/neck.stl", "print/back.stl", "print/board-clamp.stl", "print/poiara.3mf", "parts/bom.csv", "wiring/wiring.svg", "guide.html"])
    expect(names).toContain(n);
  for (const n of hasFirmware ? ["firmware/app.bin", "firmware/FLASH.txt", "firmware/poiara-settings.bin", "firmware/source/poiara.ino"] : ["firmware/NOT-AVAILABLE.txt"]) expect(names).toContain(n);

  await page.getByRole("button", { name: "Start the build guide" }).click();
  const titles: string[] = []; 
  for (let i = 0; i < 16; i++) {
    titles.push((await page.getByRole("main").getByRole("heading", { level: 1 }).textContent()) ?? "");
    if (i < 15) {
      await page.getByRole("checkbox", { name: "Done" }).check();
      await page.getByRole("main").getByRole("button", { name: "Next", exact: true }).click();
    }
  }
  expect(titles[0]).toBe("Check your kit");
  expect(titles.at(-1)).toBe("Test it");
  // The software goes on the bare board, while its two small buttons can be reached; power comes after every wire.
  expect(titles.indexOf("Install the software")).toBe(titles.indexOf("Put the board on the back plate") - 1);
  expect(titles.indexOf("Put the board on the back plate")).toBeGreaterThan(0);
  expect(titles.indexOf("Check the wires and switch it on")).toBeGreaterThan(titles.indexOf("Wire the screen and button"));
  expect(titles.indexOf("Check the wires and switch it on")).toBeLessThan(titles.indexOf("Close the back"));
  await expect(page.getByText("15 of 16 done")).toBeVisible();
});
