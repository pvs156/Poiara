import { test, expect, type Page } from "@playwright/test";
import { newProject, type ProjectDoc } from "../../src/model/project";
import { selectParts } from "../../src/derive/selectParts";
import { assignPins } from "../../src/derive/assignPins";
import { STYLES } from "../../src/geometry/styles";
import type { FeatureId } from "../../src/model/ids";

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
  await expect(page.getByTestId("design-name")).toHaveText("A cute desk robot that shows the time");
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
  await expect(page.getByRole("tab", { name: "Behavior" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab", { name: "Behavior" })).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Behavior" })).toBeVisible();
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
  await expect(chatLog(page)).toContainText("This is A retro TV desk clock with a face that. Ask me to change it or ask about it.");
  await expect(chatLog(page).locator("em")).toHaveText("A retro TV desk clock with a face that");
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
  test.describe(`Projects at ${viewport.width} px`, () => {
    test.use({ viewport });
    test("every row and its buttons fit inside the dialog", async ({ page }) => {
      await fresh(page);
      await page.getByRole("textbox", { name: "Message Poiara" }).fill("a retro tv clock that beeps and has a long descriptive name");
      await page.keyboard.press("Enter");
      await expect(chatLog(page).getByText("Body → Retro TV")).toBeVisible();
      if (viewport.width < 640) await page.getByRole("button", { name: "More", exact: true }).click();
      await page.getByRole("button", { name: "Projects", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Projects" });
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

/** An unbuilt ("zones") Classic with these features, at these sizes (the defaults otherwise). */
function classicDesign(features: FeatureId[], sizes: Partial<ProjectDoc["shell"]["params"]> = {}) {
  const doc = newProject("a test classic");
  doc.features = features.map((id) => ({ id, enabled: true }));
  doc.shell = { styleId: "rounded-cube", params: { ...STYLES["rounded-cube"].defaults, ...sizes } };
  doc.parts = selectParts(features, "rounded-cube");
  doc.pins = assignPins(doc.parts);
  return { state: { designs: [{ id: "seeded", name: null, doc, updatedAt: "2026-01-01T00:00:00.000Z", baseUpdatedAt: null, dirty: false }], openId: "seeded" }, version: 0 };
}

async function openDesign(page: Page, design: ReturnType<typeof classicDesign>) {
  await page.goto("/make");
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem("poiara.designs.v1", JSON.stringify(d));
  }, design);
  await page.reload();
  await expect(page.getByRole("tablist", { name: "Your bot" })).toBeVisible();
}

/** The smallest Classic the clock and face fit: voice's button has no room until the body grows. */
const SMALL = { width: 104, depth: 74, height: 54.5, headHeight: 48 };
const VOICE: FeatureId[] = ["clock", "reminders", "face", "alarm-sound", "dismiss-button", "speech", "voice"];

/**
 * The board's free signal pins cut to 8, by rewriting the pin list in the served JS: the clock and face use 6, and the
 * speaker's amp needs 3 more, so adding a speaker is one pin short. Returns whether the list was found and cut.
 */
async function eightPins(page: Page): Promise<() => boolean> {
  // The list as the build writes it (no spaces) and as the development server writes it (spaces and line breaks).
  const POOL = new RegExp(`\\[\\s*${["GPIO4", "GPIO5", "GPIO6", "GPIO7", "GPIO15", "GPIO16", "GPIO17", "GPIO18", "GPIO1", "GPIO2", "GPIO10", "GPIO11", "GPIO12", "GPIO13", "GPIO14", "GPIO21", "GPIO39", "GPIO40", "GPIO41", "GPIO42", "GPIO47"].map((p) => `"${p}"`).join("\\s*,\\s*")}\\s*,?\\s*\\]`);
  const EIGHT = '["GPIO4","GPIO5","GPIO10","GPIO11","GPIO12","GPIO13","GPIO14","GPIO21"]';
  let cut = false;
  await page.route("**/_next/static/chunks/**/*.js", async (route) => {
    try {
      const res = await route.fetch();
      const body = await res.text();
      if (POOL.test(body)) cut = true;
      await route.fulfill({ response: res, body: body.replace(POOL, EIGHT) });
    } catch {
      // The page reloaded while this file was still loading: that request no longer matters.
      await route.abort().catch(() => {});
    }
  });
  return () => cut;
}

const PIN_SHORT = "This needs 1 more pins than the board has free.";

test.describe("bodies grow to fit; impossible combinations are refused", () => {
  test("chat: a refused change reads as a refusal, with no tick and no 'adding'", async ({ page }) => {
    const cut = await eightPins(page);
    await openDesign(page, classicDesign(["clock", "face"]));
    expect(cut()).toBe(true);
    const box = page.getByRole("textbox", { name: "Message Poiara" });
    await box.fill("add a speaker");
    await box.press("Enter");
    const log = chatLog(page);
    await expect(log.getByText(`I couldn't do that: ${PIN_SHORT}`)).toBeVisible();
    const refusal = log.getByRole("alert").filter({ hasText: PIN_SHORT });
    await expect(refusal).toBeVisible();
    await expect(refusal).not.toContainText("✓");
    await expect(log.getByRole("list", { name: "Changes" })).toHaveCount(0);
    await expect(log).not.toContainText(/adding|Added/i);
    await expect(log.getByRole("button", { name: "Undo" })).toHaveCount(0);
  });

  test("a feature one pin short is refused next to its box, which stays unticked", async ({ page }) => {
    const cut = await eightPins(page);
    await openDesign(page, classicDesign(["clock", "face"]));
    expect(cut()).toBe(true);
    await page.getByRole("button", { name: "Adjust", exact: true }).click();
    const speech = page.getByRole("checkbox", { name: "Speaks out loud" });
    await speech.click();
    await expect(page.getByText(PIN_SHORT)).toBeVisible();
    await expect(speech).not.toBeChecked();
  });

  test("chat: adding voice to a small Classic grows it and says so; Undo puts the old size back", async ({ page }) => {
    await openDesign(page, classicDesign(["clock", "face"], SMALL));
    const box = page.getByRole("textbox", { name: "Message Poiara" });
    await box.fill("add voice commands");
    await box.press("Enter");
    await expect(chatLog(page).getByRole("list", { name: "Changes" }).last()).toContainText(/Body grew \d+% to fit /);
    await page.getByRole("button", { name: "Adjust", exact: true }).click();
    await expect(page.getByLabel("Width", { exact: true })).not.toHaveValue("104");
    await expect(page.getByLabel("Width", { exact: true })).toHaveValue(/^\d+(\.\d)?$/);
    await chatLog(page).getByRole("button", { name: "Undo" }).last().click();
    await expect(page.getByLabel("Width", { exact: true })).toHaveValue("104");
  });

  test("Adjust: ticking a feature that needs room grows the body and shows the note under the body picker", async ({ page }) => {
    await openDesign(page, classicDesign(["clock", "face"], SMALL));
    await page.getByRole("button", { name: "Adjust", exact: true }).click();
    await page.getByRole("checkbox", { name: "Dismiss button" }).click();
    await expect(page.getByRole("checkbox", { name: "Dismiss button" })).toBeChecked();
    await expect(page.locator(".grow-note")).toHaveText(/^Body grew \d+% to fit /);
    await expect(page.getByLabel("Width", { exact: true })).not.toHaveValue("104");
    await expect(page.locator(".grow-note")).toHaveCount(0, { timeout: 8_000 });
  });

  test("Adjust: the growth note's Undo puts the old width back", async ({ page }) => {
    await openDesign(page, classicDesign(["clock", "face"], SMALL));
    await page.getByRole("button", { name: "Adjust", exact: true }).click();
    await page.getByRole("checkbox", { name: "Dismiss button" }).click();
    await expect(page.getByLabel("Width", { exact: true })).not.toHaveValue("104");
    await page.locator(".grow-note").getByRole("button", { name: "Undo" }).click();
    await expect(page.getByLabel("Width", { exact: true })).toHaveValue("104");
    await expect(page.locator(".grow-note")).toHaveCount(0);
  });

  test("a fit warning on an unbuilt design offers Grow to fit, which clears it", async ({ page }) => {
    await openDesign(page, classicDesign(VOICE, SMALL));
    const warn = page.locator(".fit-warn");
    await expect(warn).toBeVisible();
    await warn.getByRole("button", { name: "Grow to fit" }).click();
    await expect(warn).toHaveCount(0);
    await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });
  });
});

test("the header badge and the Export tab say the design is Experimental", async ({ page }) => {
  await fresh(page);
  await page.getByRole("button", { name: /^A cute desk robot/ }).click();
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });
  const badge = page.getByLabel("Readiness: Experimental").first();
  await expect(badge).toBeVisible();
  await expect(badge).toHaveText("Experimental");
  await page.getByRole("tab", { name: "Export" }).click();
  await expect(page.getByTestId("readiness-note")).toContainText("this combination hasn't been built and tested yet");
});
