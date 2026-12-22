/** Stream C, item 3: guided requirements intake, in a real browser. */
import { test, expect, type Page } from "@playwright/test";
import { designWith } from "../../v1/_kit/docs";
import { fresh, KEYS, seedDesign } from "./kit";

const chat = (page: Page) => page.getByRole("log", { name: "Chat" });
const card = (page: Page) => page.getByRole("group", { name: "Requirements" });
const box = (page: Page) => page.getByRole("textbox", { name: "Message Poiara" });
const row = (page: Page, name: string) => card(page).getByRole("group", { name, exact: true });

async function say(page: Page, text: string) {
  await box(page).fill(text);
  await box(page).press("Enter");
}
/** The open design as saved. */
const doc = (page: Page) =>
  page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key)!).state;
    return s.designs.find((d: { id: string }) => d.id === s.openId).doc;
  }, KEYS.designs);

test('"Help me focus" offers choices, keeps a half-answered card over a reload, and builds only on Choose parts', async ({ page }) => {
  await fresh(page);
  await say(page, "Help me focus");
  await expect(card(page).getByRole("group", { name: "Pick one" }).getByRole("button")).toHaveCount(3);
  await expect(card(page)).toContainText("Not available yet: a countdown or pomodoro timer.");
  await expect(page.getByTestId("design-name")).toHaveText("Untitled bot");
  await expect(page.getByText("This bot has no parts yet.")).toBeVisible();

  await card(page).getByRole("button", { name: /^A big clock/ }).click();
  await row(page, "What would you like to spend on parts?").getByRole("button", { name: "Up to $80" }).click();
  await row(page, "Can you solder?").getByRole("button", { name: "Skip / not sure" }).click();
  expect((await doc(page)).parts).toEqual([]);

  await page.reload();
  await expect(card(page)).toContainText("Up to $80");
  await expect(card(page).getByRole("button", { name: /^A big clock/ })).toHaveAttribute("aria-pressed", "true");
  await expect(row(page, "Can you solder?")).toHaveCount(0);
  await expect(row(page, "Which tools do you have?")).toBeVisible();

  await card(page).getByRole("button", { name: "Choose parts" }).click();
  await expect(chat(page)).toContainText("added Show the time");
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });
  await expect(page.getByTestId("design-name")).toHaveText("Help me focus");
  expect((await doc(page)).intake).toMatchObject({ must: ["clock"], nice: ["face"], budgetUsd: 80, canSolder: "unknown" });
});

test('"A plant pot that waters itself" is explained, with alternatives and no parts', async ({ page }) => {
  await fresh(page);
  await say(page, "A plant pot that waters itself");
  await expect(chat(page)).toContainText('Poiara can\'t build "A plant pot that waters itself" yet.');
  await expect(card(page).getByRole("group", { name: "Pick one" }).getByRole("button")).toHaveText([/A desk clock/, /A reminder bot/, /An animated face/]);
  expect((await doc(page)).parts).toEqual([]);
  await card(page).getByRole("button", { name: "Describe it differently" }).click();
  await expect(box(page)).toBeFocused();
  await say(page, "a clock with a face");
  await expect(chat(page)).toContainText("You described it again below.");
  await expect(chat(page)).toContainText("added Show the time");
  await expect(page.getByTestId("design-name")).toHaveText("a clock with a face");
});

test('"A clock that plays my Spotify" builds the clock at once and lists what is left out', async ({ page }) => {
  await fresh(page);
  await say(page, "A clock that plays my Spotify");
  await expect(chat(page)).toContainText("added Show the time");
  await expect.poll(async () => (await doc(page)).unsupported).toEqual(["plays my Spotify"]);
  await chat(page).getByRole("button", { name: "Check this build fits you" }).click();
  await expect(card(page)).toContainText("plays my Spotify");
  await page.getByRole("button", { name: "Adjust", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Not supported yet" })).toBeVisible();
});

test("a stated budget and no Wi-Fi are not asked again, and the summary says what that breaks", async ({ page }) => {
  await fresh(page);
  await say(page, "A clock for under $5, no Wi-Fi at my desk");
  await chat(page).getByRole("button", { name: "Check this build fits you" }).click();
  await expect(card(page)).toContainText("Up to $5");
  await expect(row(page, "What would you like to spend on parts?")).toHaveCount(0);
  await expect(row(page, "Is there Wi-Fi where the bot will sit?")).toHaveCount(0);
  await expect(row(page, "Can you solder?")).toBeVisible();
  await expect(card(page)).toContainText("The clock needs Wi-Fi to keep time. Without it, that won't work.");
  await expect(card(page)).toContainText("over your $5 budget");
});

test("Requirements in Adjust: saving unchanged answers keeps hand edits; a changed one changes only that", async ({ page }) => {
  const d = designWith(["clock", "face"]);
  await seedDesign(page, { ...d, region: "US", intake: { must: ["clock"], nice: ["face"], budgetUsd: 120, confirmedAt: "2026-12-21T10:00:00.000Z" } });
  await page.getByRole("button", { name: "Adjust", exact: true }).click();
  const width = page.getByLabel("Width", { exact: true });
  await width.fill("131");
  await width.press("Tab");
  await page.locator("#p-color").fill("#112233");
  await expect.poll(async () => (await doc(page)).shell.params).toMatchObject({ width: 131, color: "#112233" });
  const before = await doc(page);

  await page.getByRole("button", { name: "Requirements" }).click();
  const dialog = page.getByRole("dialog", { name: "Requirements" });
  await expect(dialog).toContainText("Up to $120");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await doc(page)).toEqual(before);

  await page.getByRole("button", { name: "Requirements" }).click();
  await dialog.getByRole("group", { name: "Add something" }).getByRole("button", { name: /Alarm sound/ }).click();
  await dialog.getByRole("button", { name: "Update my bot" }).click();
  await expect(chat(page)).toContainText("added Alarm sound");
  await expect.poll(async () => (await doc(page)).shell.params).toMatchObject({ width: 131, color: "#112233" });
});

test("after an Undo, Change them builds the same bot again, and a vague sentence still gets its card", async ({ page }) => {
  await fresh(page);
  await say(page, "a retro tv to help me focus and play music");
  await expect(chat(page)).toContainText('Poiara can\'t build "play music" yet. There are a few ways to help you focus.');
  await card(page).getByRole("button", { name: /^A big clock/ }).click();
  await card(page).getByRole("button", { name: "Choose parts" }).click();
  await expect(page.getByTestId("design-name")).toHaveText("a retro tv to help me focus and play music");
  await chat(page).getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("design-name")).toHaveText("Untitled bot");

  await page.reload();
  await chat(page).getByRole("button", { name: "Change them" }).click();
  await expect(card(page).locator(".intake-out")).toContainText("play music");
  await card(page).getByRole("button", { name: "Choose parts" }).click();
  await expect(page.getByTestId("design-name")).toHaveText("a retro tv to help me focus and play music");
  await expect.poll(async () => (await doc(page)).unsupported).toEqual(["play music"]);
  expect((await doc(page)).shell.styleId).toBe("retro-tv");

  await chat(page).getByRole("button", { name: "Undo" }).click();
  await say(page, "Help me focus");
  await expect(chat(page)).toContainText("There are a few ways to help you focus. Which is closest?");
  await expect(card(page)).toHaveCount(1);
  await expect(chat(page)).not.toContainText('build "Help me focus"');
});

test("a question first is answered, not read as a product, and names nothing", async ({ page }) => {
  await fresh(page);
  await say(page, "What can you build?");
  await expect(chat(page)).toContainText("Poiara builds small desk bots that can show the time");
  await expect(chat(page)).not.toContainText("can't build");
  await expect(card(page).getByRole("group", { name: "Pick one" }).getByRole("button")).toHaveCount(3);
  await expect(page.getByTestId("design-name")).toHaveText("Untitled bot");
  await say(page, "Remind me to stretch and drink water");
  await expect(chat(page)).toContainText("added Reminders");
  await expect(chat(page)).not.toContainText("I couldn't do");
  expect((await doc(page)).unsupported).toEqual([]);
});

for (const viewport of [{ width: 412, height: 860 }, { width: 1024, height: 720 }]) {
  test(`the card and the dialog fit at ${viewport.width} px`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await fresh(page);
    await say(page, "Help me focus and play music");
    await card(page).getByRole("button", { name: /^A clock with break reminders/ }).click();
    // the button stays in reach while the card is longer than the chat
    await expect(card(page).getByRole("button", { name: "Choose parts" })).toBeInViewport();
    await page.screenshot({ path: info.outputPath("card.png") });
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);
    const fits = await card(page).evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
    expect(fits).toBe(true);
    await card(page).getByRole("button", { name: "Choose parts" }).click();
    if (viewport.width < 640) await page.getByRole("group", { name: "View" }).getByRole("button", { name: "Bot" }).click();
    await page.getByRole("button", { name: "Adjust", exact: true }).click();
    await page.getByRole("button", { name: "Requirements" }).click();
    const dialog = page.getByRole("dialog", { name: "Requirements" });
    await expect(dialog).toBeVisible();
    await page.screenshot({ path: info.outputPath("dialog.png") });
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(await overflow()).toBeLessThanOrEqual(0);
  });
}
