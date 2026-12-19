import { test, expect } from "@playwright/test";
import { newProject } from "../../src/model/project";

test("landing hero has the headline and one button", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Print something\s*that does something\./);
  const hero = page.locator("[data-hero]");
  // one call to action: the switcher pills and nav links are not CTAs
  await expect(hero.locator("[data-cta]")).toHaveCount(1);
  await expect(hero.locator("[data-cta]")).toHaveText("Start with a sentence");
});

test("start with a sentence opens the Describe step and keeps the project", async ({ page }) => {
  await page.goto("/");
  await page.evaluate((proj) => {
    localStorage.setItem("poiara.ui.v1", JSON.stringify({ state: { step: 4, mode: "design" }, version: 0 }));
    localStorage.setItem("poiara.project.v1", JSON.stringify({ state: { project: proj }, version: 0 }));
  }, newProject("x"));
  await page.reload();
  await page.locator("[data-hero]").getByRole("link", { name: "Start with a sentence" }).click();
  await expect(page).toHaveURL(/\/make$/);
  await expect(page.getByRole("heading", { name: "What do you want to build?" })).toBeVisible();
  await expect(page.getByLabel("Describe your gadget")).toHaveValue("x");
});
