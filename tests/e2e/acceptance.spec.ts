import { test, expect } from "@playwright/test";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const hasCli = spawnSync("arduino-cli", ["core", "list"], { encoding: "utf8" }).stdout?.includes("esp32:esp32") ?? false;

test("a retro TV desk bot, end to end", async ({ page }) => {
  test.setTimeout(600_000);
  await page.goto("/make");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByLabel("Describe your gadget").fill("a cute retro tv desk robot that shows the time, reminds me of things and nods");
  const next = page.getByRole("button", { name: "Next", exact: true });
  await next.click();
  for (const f of ["Show the time", "Reminders", "Animated face", "Alarm sound", "Dismiss button", "Nodding head"]) await expect(page.getByLabel(f)).toBeChecked();
  await next.click();
  await next.click();
  await expect(page.getByRole("button", { name: /Retro TV/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });
  await next.click();
  await expect(page.locator(".wiring svg .wire")).toHaveCount(11);
  await next.click();

  if (hasCli) {
    await page.getByRole("button", { name: "Compile" }).click();
    await expect(page.getByTestId("firmware-status")).toHaveText("Compiled — ready to install", { timeout: 400_000 });
  }
  await next.click();

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download build pack" }).click()]);
  const zip = await JSZip.loadAsync(await readFile((await download.path())!));
  const names = Object.keys(zip.files);
  for (const n of ["print/body.stl", "print/head.stl", "print/neck.stl", "print/back.stl", "print/pin.stl", "print/poiara.3mf", "parts/bom.csv", "wiring/wiring.svg", "guide.html", "firmware/poiara/poiara.ino"])
    expect(names).toContain(n);
  expect(names).toContain(hasCli ? "firmware/poiara.bin" : "firmware/NOT-COMPILED.txt");

  await page.getByRole("button", { name: "Start the build guide" }).click();
  const titles: string[] = [];
  for (let i = 0; i < 13; i++) {
    titles.push((await page.getByRole("main").getByRole("heading", { level: 1 }).textContent()) ?? "");
    if (i < 12) await page.getByRole("main").getByRole("button", { name: "Next", exact: true }).click();
  }
  expect(titles[0]).toBe("Check your kit");
  expect(titles.at(-1)).toBe("Test it");
  await expect(page.getByText("12 of 13 done")).toBeVisible();
});
