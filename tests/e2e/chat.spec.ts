import { test, expect, type Page, type Route } from "@playwright/test";
import { newProject } from "../../src/model/project";
import { selectParts } from "../../src/derive/selectParts";
import { assignPins } from "../../src/derive/assignPins";

const chatLog = (page: Page) => page.getByRole("log", { name: "Chat" });
const composer = (page: Page) => page.getByRole("textbox", { name: "Message Poiara" });
const OFFLINE_ANSWER = "I can't answer questions while I'm offline. The Wiring, Code and Build guide tabs explain each step.";
const BUILT_CONFIRM = "This bot is already built. Changing this swaps parts you've already wired. Go ahead?";
const UNDO_GONE = "Undo isn't available after later changes.";

async function fresh(page: Page) {
  await page.goto("/make");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
}

async function say(page: Page, text: string) {
  await composer(page).fill(text);
  await composer(page).press("Enter");
}

/** A retro TV design with a clock and a face, ready to chat about. */
async function startRetro(page: Page) {
  await fresh(page);
  await say(page, "a retro tv clock that beeps");
  await expect(chatLog(page).getByText("Body → Retro TV")).toBeVisible();
}

const storedDoc = (page: Page) =>
  page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("poiara.designs.v1")!).state;
    return s.designs.find((d: { id: string }) => d.id === s.openId).doc as { features: { id: string; enabled: boolean }[]; parts: unknown; pins: unknown; shell: unknown };
  });

const storedStyle = (page: Page) =>
  page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("poiara.designs.v1")!).state;
    return s.designs.find((d: { id: string }) => d.id === s.openId).doc.shell.styleId as string;
  });

test("the first message starts the design: reply, change notes and the clock's parts", async ({ page }) => {
  await fresh(page);
  await say(page, "a retro tv clock that beeps");
  await expect(chatLog(page).getByText(/^Started a Retro TV body/)).toBeVisible();
  await expect(chatLog(page).getByRole("list", { name: "Changes" })).toContainText("Body → Retro TV");
  await page.getByRole("tab", { name: "Parts" }).click();
  const table = page.getByRole("tabpanel", { name: "Parts" }).getByRole("table");
  await expect(table).toContainText("ESP32-S3 DevKitC-1 board");
  await expect(table).toContainText("Passive buzzer 12 mm");
  await expect(table).toContainText("IPS colour screen");
});

test("wider shows 111 → 116 with Undo; Undo restores it, then says it is gone", async ({ page }) => {
  await startRetro(page);
  await say(page, "make it wider");
  await expect(chatLog(page)).toContainText("111 → 116");
  await chatLog(page).getByRole("button", { name: "Undo" }).last().click();
  await page.getByRole("button", { name: "Adjust", exact: true }).click();
  await expect(page.getByLabel("Width", { exact: true })).toHaveValue("111");
  await expect(chatLog(page).getByText(UNDO_GONE).last()).toBeVisible();
});

test("moving a size slider in Adjust makes that change's Undo unavailable", async ({ page }) => {
  await startRetro(page);
  await say(page, "make it wider");
  await expect(chatLog(page)).toContainText("111 → 116");
  await expect(chatLog(page).getByRole("button", { name: "Undo" }).last()).toBeVisible();
  await page.getByRole("button", { name: "Adjust", exact: true }).click();
  const width = page.getByLabel("Width", { exact: true });
  await width.fill("70");
  await width.press("Tab");
  await expect(chatLog(page).getByText(UNDO_GONE).last()).toBeVisible();
  await expect(chatLog(page).getByRole("button", { name: "Undo" })).toHaveCount(0);
});

test("looking at the Code tab after a chat change keeps that change's Undo", async ({ page }) => {
  await startRetro(page);
  await say(page, "add a speaker");
  await expect(chatLog(page).getByRole("list", { name: "Changes" }).last()).toContainText("added Speaks out loud");
  await page.getByRole("tab", { name: "Code" }).click();
  await expect(page.getByRole("tabpanel", { name: "Code" })).toBeVisible();
  await page.waitForTimeout(1000); // the Code panel records the firmware status once it has loaded
  await page.getByRole("tab", { name: "Bot" }).click();
  const undoButton = chatLog(page).getByRole("button", { name: "Undo" }).last();
  await expect(undoButton).toBeVisible();
  await undoButton.click();
  await expect.poll(async () => (await storedDoc(page)).features.find((f) => f.id === "speech")?.enabled ?? false).toBe(false);
});

test("with no Claude key the offline note shows once across several messages", async ({ page }) => {
  await startRetro(page);
  await say(page, "add a speaker");
  await expect(chatLog(page).getByRole("list", { name: "Changes" }).last()).toContainText("added Speaks out loud");
  await say(page, "make it wider");
  await expect(chatLog(page)).toContainText("111 → 116");
  await expect(chatLog(page).getByText("Working offline", { exact: false })).toHaveCount(1);
});

test("a question gets the offline answer, word for word", async ({ page }) => {
  await startRetro(page);
  await say(page, "what does the servo do?");
  await expect(chatLog(page).getByText(OFFLINE_ANSWER, { exact: true })).toBeVisible();
});

function builtDesign() {
  const doc = newProject("a built retro clock");
  doc.features = [{ id: "clock", enabled: true }, { id: "face", enabled: true }];
  doc.shell = { ...doc.shell, styleId: "retro-tv" };
  doc.parts = selectParts(["clock", "face"]);
  doc.pins = assignPins(doc.parts);
  doc.guide = { completed: ["kit", "prep", "flash"], current: 3 };
  return { state: { designs: [{ id: "built", name: null, doc, updatedAt: "2026-01-01T00:00:00.000Z", baseUpdatedAt: null, dirty: false }], openId: "built" }, version: 0 };
}

async function openBuilt(page: Page) {
  await page.goto("/make");
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem("poiara.designs.v1", JSON.stringify(d));
  }, builtDesign());
  await page.reload();
  await expect(page.getByRole("tablist", { name: "Your bot" })).toBeVisible();
}

test("a built design asks first: No leaves the body, Yes changes it", async ({ page }) => {
  await openBuilt(page);
  await expect.poll(() => storedStyle(page)).toBe("retro-tv");
  await say(page, "make it a pod");
  await expect(chatLog(page).getByText(BUILT_CONFIRM)).toBeVisible();
  await expect(chatLog(page).getByRole("button", { name: /^Yes/ })).toBeVisible();
  await chatLog(page).getByRole("button", { name: /^No/ }).click();
  await expect(chatLog(page).getByRole("button", { name: /^Yes/ })).toHaveCount(0);
  await expect(chatLog(page).getByText("OK, I left it as it is.")).toBeVisible();
  await page.waitForTimeout(500);
  await expect.poll(() => storedStyle(page)).toBe("retro-tv");

  await say(page, "make it a pod");
  await expect(chatLog(page).getByText(BUILT_CONFIRM)).toHaveCount(2);
  await chatLog(page).getByRole("button", { name: /^Yes/ }).click();
  await expect(chatLog(page).getByText("Body → Pod")).toBeVisible();
  await expect.poll(() => storedStyle(page)).toBe("pod");
});

test("a built design: asking for a feature it already has doesn't ask first or change anything", async ({ page }) => {
  await openBuilt(page);
  await expect.poll(() => storedStyle(page)).toBe("retro-tv");
  const before = await storedDoc(page);
  await say(page, "add a clock");
  await expect(chatLog(page).getByText(/^Okay, adding/)).toBeVisible();
  await expect(chatLog(page).getByText(BUILT_CONFIRM)).toHaveCount(0);
  await expect(chatLog(page).getByRole("button", { name: "Undo" })).toHaveCount(0);
  await page.waitForTimeout(500);
  const after = await storedDoc(page);
  expect({ features: after.features, parts: after.parts, pins: after.pins, shell: after.shell }).toEqual({ features: before.features, parts: before.parts, pins: before.pins, shell: before.shell });
});

for (const [label, fail] of [
  ["returns 500", (r: Route) => r.fulfill({ status: 500, body: "boom" })],
  ["is unreachable", (r: Route) => r.abort()],
] as const) {
  test(`when /api/chat ${label}: the offline note shows once and simple commands still work`, async ({ page }) => {
    await page.route("**/api/chat", fail);
    await startRetro(page);
    await say(page, "add a speaker");
    await expect(chatLog(page).getByRole("list", { name: "Changes" }).last()).toContainText("added Speaks out loud");
    await say(page, "make it wider");
    await expect(chatLog(page)).toContainText("111 → 116");
    await expect(chatLog(page).getByText("Working offline", { exact: false })).toHaveCount(1);
  });
}

test("Shift+Enter makes a new line and does not send", async ({ page }) => {
  await fresh(page);
  await composer(page).fill("a clock");
  await composer(page).press("Shift+Enter");
  await composer(page).pressSequentially("that beeps");
  await expect(composer(page)).toHaveValue("a clock\nthat beeps");
  await expect(page.getByRole("tablist", { name: "Your bot" })).toHaveCount(0);
});
