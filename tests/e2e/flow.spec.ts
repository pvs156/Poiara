import { test, expect } from "@playwright/test";

test("describe → shape → export, with a fit error on a too-small width", async ({ page }) => {
  await page.goto("/make");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByLabel("Describe your gadget").fill("a cute desk robot that shows the time, reminds me of things and nods");
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Features" })).toBeVisible();
  await expect(page.getByLabel("Show the time")).toBeChecked();
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Parts" })).toBeVisible();
  await expect(page.getByText("ESP32-S3 DevKitC-1 board")).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Shape" })).toBeVisible();
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);

  const width = page.getByLabel("Width", { exact: true });
  await width.fill("50");
  await width.press("Tab");
  await expect(page.getByRole("main").getByRole("alert").first()).toContainText(/width/i);
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await width.fill("80");
  await width.press("Tab");
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  await expect(page.getByTestId("model-status")).toHaveText("Building model…");
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });

  for (const h of ["Wire", "Code", "Export"]) {
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByRole("heading", { name: h })).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "Download build pack" })).toBeEnabled({ timeout: 60_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download build pack" }).click()]);
  expect(download.suggestedFilename()).toBe("poiara-rounded-cube-build-pack.zip");
});
