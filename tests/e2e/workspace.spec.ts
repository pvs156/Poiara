import { test, expect, type Page } from "@playwright/test";

const EMPTY = "Describe your bot on the left to start";
const chatLog = (page: Page) => page.getByRole("log", { name: "Chat" });

async function fresh(page: Page) {
  await page.goto("/make");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
}

test("a new project opens on the empty state, with no tabs", async ({ page }) => {
  await fresh(page);
  await expect(page.getByText(EMPTY)).toBeVisible();
  await expect(page.getByRole("tablist")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^A cute desk robot/ })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Message Poiara" })).toBeVisible();
});

test("a starter chip starts the design: tabs appear and the bot is built", async ({ page }) => {
  await fresh(page);
  await page.getByRole("button", { name: /^A cute desk robot/ }).click();
  await expect(chatLog(page)).toContainText("A cute desk robot that shows the time");
  await expect(page.getByRole("tablist", { name: "Your bot" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Bot" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });
  await expect(page.getByText(EMPTY)).toHaveCount(0);
  await expect(chatLog(page).getByRole("button", { name: "Undo" })).toBeVisible();
  await expect(page.getByTestId("design-name")).toHaveText("A cute desk robot that shows the time, reminds me of things and nods when it's time");
  await page.screenshot({ path: ".superpowers/sdd/2026-12-20-poiara-chat-workspace/task-6-workspace.png" });
});

test("the composer sends on Enter, and Shift+Enter makes a new line", async ({ page }) => {
  await fresh(page);
  const box = page.getByRole("textbox", { name: "Message Poiara" });
  await box.fill("a clock");
  await box.press("Shift+Enter");
  await expect(box).toHaveValue("a clock\n");
  await box.press("Enter");
  await expect(chatLog(page)).toContainText("a clock");
  await expect(box).toHaveValue("");
  await expect(page.getByRole("tablist", { name: "Your bot" })).toBeVisible();
});

test("tabs move with the arrow keys, and Export lists what blocks it", async ({ page }) => {
  await fresh(page);
  await page.getByRole("button", { name: /^A cute desk robot/ }).click();
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });
  await page.getByRole("tab", { name: "Bot" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Parts" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab", { name: "Parts" })).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Parts" })).toBeVisible();
  await page.keyboard.press("End");
  await expect(page.getByRole("tab", { name: "Export" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: "Download build pack" })).toBeEnabled();

  await page.getByRole("tab", { name: "Bot" }).click();
  await page.getByRole("button", { name: "Adjust", exact: true }).click();
  const width = page.getByLabel("Width", { exact: true });
  await width.fill("40");
  await width.press("Tab");
  await page.getByRole("tab", { name: "Export" }).click();
  const blockers = page.getByRole("list", { name: "Before you export" });
  await expect(blockers.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Download build pack" })).toBeDisabled();
  await blockers.getByRole("button", { name: "Fix on Bot" }).click();
  await expect(page.getByRole("tab", { name: "Bot" })).toHaveAttribute("aria-selected", "true");
});

test("a saved design opens on its tabs with a note naming it", async ({ page }) => {
  await fresh(page);
  await page.getByRole("button", { name: /^A retro TV/ }).click();
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });
  await page.evaluate(() => localStorage.removeItem("poiara.chat.v1"));
  await page.reload();
  await expect(page.getByRole("tablist", { name: "Your bot" })).toBeVisible();
  await expect(chatLog(page)).toContainText("This is A retro TV desk clock with a face that blinks. Ask me to change it or ask about it.");
  await expect(chatLog(page).locator("em")).toHaveText("A retro TV desk clock with a face that blinks");
  await expect(page.getByRole("button", { name: /^A cute desk robot/ })).toHaveCount(0);
});

test("Undo puts the design back, and goes away after a later change", async ({ page }) => {
  await fresh(page);
  await page.getByRole("button", { name: /^A cute desk robot/ }).click();
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });
  const box = page.getByRole("textbox", { name: "Message Poiara" });
  await box.fill("make it wider");
  await box.press("Enter");
  await expect(chatLog(page)).toContainText("width 109 → 114");
  await box.fill("make it blue");
  await box.press("Enter");
  await expect(chatLog(page)).toContainText("color #3b82f6");
  await expect(chatLog(page).getByText("Undo isn't available after later changes.").first()).toBeVisible();
  await chatLog(page).getByRole("button", { name: "Undo" }).last().click();
  await page.getByRole("button", { name: "Adjust", exact: true }).click();
  await expect(page.locator("#p-color")).toHaveValue(/^#(?!3b82f6)/);
  await expect(page.getByLabel("Width", { exact: true })).toHaveValue("114");
});

test("collapsing the chat is remembered after a reload", async ({ page }) => {
  await fresh(page);
  await page.getByRole("button", { name: "Collapse chat" }).click();
  await expect(page.getByRole("textbox", { name: "Message Poiara" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Open chat" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Message Poiara" })).toHaveCount(0);
  await page.getByRole("button", { name: "Open chat" }).click();
  await expect(page.getByRole("textbox", { name: "Message Poiara" })).toBeVisible();
});

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 846, height: 684 },
  { width: 390, height: 844 },
]) {
  test.describe(`My bots at ${viewport.width} px`, () => {
    test.use({ viewport });
    test("every row and its buttons fit inside the dialog", async ({ page }) => {
      await fresh(page);
      await page.getByRole("textbox", { name: "Message Poiara" }).fill("a retro tv clock that beeps and has a long descriptive name");
      await page.keyboard.press("Enter");
      await expect(chatLog(page).getByText("Body → Retro TV")).toBeVisible();
      await page.getByRole("button", { name: "My bots" }).click();
      const dialog = page.getByRole("dialog", { name: "My bots" });
      await expect(dialog).toBeVisible();
      const list = dialog.getByRole("list");
      const fits = await list.evaluate((el) => el.scrollWidth <= el.clientWidth);
      expect(fits).toBe(true);
      const box = (await dialog.boundingBox())!;
      for (const name of ["Open", "Rename", "Delete"]) {
        const b = (await dialog.getByRole("button", { name, exact: true }).first().boundingBox())!;
        expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width);
        expect(b.x).toBeGreaterThanOrEqual(box.x);
      }
    });
  });
}

test.describe("on a small laptop or tablet", () => {
  test.use({ viewport: { width: 846, height: 684 } });
  test("chat and bot sit side by side, with no Chat/Bot switch", async ({ page }) => {
    await fresh(page);
    await expect(page.getByRole("group", { name: "View", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: /^A cute desk robot/ }).click();
    await expect(page.getByRole("textbox", { name: "Message Poiara" })).toBeVisible();
    await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });
    await expect(page.getByRole("tab", { name: "Export" })).toBeVisible();
    const chat = await page.getByRole("log", { name: "Chat" }).boundingBox();
    const bot = await page.getByTestId("model-status").boundingBox();
    expect(chat && bot && chat.x + chat.width <= bot.x).toBe(true);
    expect(chat!.width).toBeLessThanOrEqual(340);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("Chat and Bot switch views, and See it shows the change", async ({ page }) => {
    await fresh(page);
    const views = page.getByRole("group", { name: "View", exact: true });
    await expect(views.getByRole("button", { name: "Chat" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: /^A cute desk robot/ }).click();
    await expect(views.getByRole("button", { name: "Chat" })).toHaveAttribute("aria-pressed", "true");
    await chatLog(page).getByRole("button", { name: "See it" }).click();
    await expect(views.getByRole("button", { name: "Bot" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });
    await expect(page.getByRole("textbox", { name: "Message Poiara" })).toBeHidden();
    await views.getByRole("button", { name: "Chat" }).click();
    await expect(page.getByRole("textbox", { name: "Message Poiara" })).toBeVisible();
  });
});
