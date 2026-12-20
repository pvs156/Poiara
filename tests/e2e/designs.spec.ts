import { test, expect, type Page } from "@playwright/test";
import { newProject } from "../../src/model/project";

const myBots = (page: Page) => page.getByRole("dialog", { name: "My bots" });
const items = (page: Page) => myBots(page).getByRole("listitem");
const item = (page: Page, name: string) => items(page).filter({ hasText: name });
const designName = (page: Page) => page.getByTestId("design-name");
const EMPTY = "Describe your bot on the left to start";
async function say(page: Page, text: string) {
  const box = page.getByRole("textbox", { name: "Message Poiara" });
  await box.fill(text);
  await box.press("Enter");
  await expect(page.getByRole("log", { name: "Chat" })).toContainText(text);
}

async function openMyBots(page: Page) {
  await page.getByRole("button", { name: "My bots" }).click();
  await expect(myBots(page)).toBeVisible();
}
async function closeMyBots(page: Page) {
  await myBots(page).getByRole("button", { name: "Close" }).click();
  await expect(myBots(page)).toBeHidden();
}

test("an old saved project becomes the first of my bots", async ({ page }) => {
  await page.goto("/make");
  await page.evaluate((proj) => {
    localStorage.clear();
    localStorage.setItem("poiara.project.v1", JSON.stringify({ state: { project: proj }, version: 0 }));
  }, newProject("keep me"));
  await page.reload();
  await expect(designName(page)).toHaveText("keep me");
  await expect(page.getByText(EMPTY)).toBeVisible();
  await openMyBots(page);
  await expect(items(page)).toHaveCount(1);
  await expect(items(page).first()).toContainText("keep me");
  await expect(items(page).first()).toContainText("Open now");
});

test("a corrupt saved project gives one fresh design", async ({ page }) => {
  await page.goto("/make");
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("poiara.project.v1", "{bad");
  });
  await page.reload();
  await expect(designName(page)).toHaveText("Untitled bot");
  await expect(page.getByText(EMPTY)).toBeVisible();
  await openMyBots(page);
  await expect(items(page)).toHaveCount(1);
  await expect(items(page).first()).toContainText("Untitled bot");
});

async function severalDesigns(page: Page) {
  await page.goto("/make");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await say(page, "a lamp");
  await expect(designName(page)).toHaveText("a lamp");
  await page.getByRole("button", { name: "New project" }).click();
  await expect(designName(page)).toHaveText("Untitled bot");
  await expect(page.getByText(EMPTY)).toBeVisible();
  await expect(page.getByRole("log", { name: "Chat" })).not.toContainText("a lamp");
  await say(page, "a clock");
  await expect(designName(page)).toHaveText("a clock");
  await openMyBots(page);
  await expect(items(page)).toHaveCount(2);
  await expect(item(page, "a clock")).toContainText("Open now");

  await item(page, "a lamp").getByRole("button", { name: "Open" }).click();
  await expect(myBots(page)).toBeHidden();
  await expect(designName(page)).toHaveText("a lamp");
  await expect(page.getByRole("log", { name: "Chat" })).toContainText("a lamp");
  await expect(page.getByRole("log", { name: "Chat" })).not.toContainText("a clock");

  await openMyBots(page);
  await item(page, "a lamp").getByRole("button", { name: "Rename" }).click();
  const field = myBots(page).getByRole("textbox", { name: /New name/ });
  await field.fill("Desk lamp");
  await field.press("Enter");
  await expect(item(page, "Desk lamp")).toBeVisible();

  await page.reload();
  await expect(designName(page)).toHaveText("Desk lamp");
  await openMyBots(page);
  await expect(items(page)).toHaveCount(2);
  await expect(item(page, "Desk lamp")).toContainText("Open now");

  page.once("dialog", (d) => d.accept());
  await item(page, "a clock").getByRole("button", { name: "Delete" }).click();
  await expect(items(page)).toHaveCount(1);
  await closeMyBots(page);
  await expect(designName(page)).toHaveText("Desk lamp");
}

test("my bots keeps several designs, signed out", async ({ page }) => {
  await severalDesigns(page);
});

test("signed out, the app sends no designs to the server", async ({ page }) => {
  const seen: string[] = [];
  page.on("request", (r) => seen.push(r.url()));
  await severalDesigns(page);
  expect(seen.filter((u) => u.includes("/api/designs"))).toEqual([]);
});

test("two tabs don't wipe each other's designs", async ({ context }) => {
  const one = await context.newPage();
  await one.goto("/make");
  await one.evaluate(() => localStorage.clear());
  await one.reload();
  await say(one, "first design");
  const two = await context.newPage();
  await two.goto("/make");
  await expect(designName(two)).toHaveText("first design");

  await one.getByRole("button", { name: "New project" }).click();
  await say(one, "made in tab one");
  await openMyBots(two);
  await item(two, "first design").getByRole("button", { name: "Rename" }).click();
  const field = myBots(two).getByRole("textbox", { name: /New name/ });
  await field.fill("first design, edited in tab two");
  await field.press("Enter");
  await closeMyBots(two);
  await expect(designName(two)).toHaveText("first design, edited in tab two");

  await one.reload();
  await openMyBots(one);
  await expect(items(one)).toHaveCount(2);
  await expect(item(one, "made in tab one")).toBeVisible();
  await expect(item(one, "first design, edited in tab two")).toBeVisible();
});
