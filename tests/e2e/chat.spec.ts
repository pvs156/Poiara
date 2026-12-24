import { test, expect, type Page, type Route } from "@playwright/test";
import { newProject } from "../../src/model/project";
import { selectParts } from "../../src/derive/selectParts";
import { assignPins } from "../../src/derive/assignPins";
import { expectEmpty, expectOpen, more, showPanel } from "./panel";

const chatLog = (page: Page) => page.getByRole("log", { name: "Chat" });
const composer = (page: Page) => page.getByRole("textbox", { name: "Message Poiara" });
const OFFLINE_ANSWER = "I can't answer that one right now. Ask me about the cost, the parts, the size, printing, power, Wi-Fi or building it.";
const BUILT_CONFIRM = "This bot is already built. Changing this swaps parts you've already wired. Go ahead?";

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
  await expect(chatLog(page).getByText(/^Here is a Retro TV that shows the time/)).toBeVisible();
  await expect(chatLog(page).getByRole("list", { name: "Changes" })).toContainText("Body → Retro TV");
  await showPanel(page, "Parts");
  const table = page.getByRole("tabpanel", { name: "Parts" }).getByRole("table");
  await expect(table).toContainText("ESP32-S3-DEV-KIT-N8R8-M board");
  await expect(table).toContainText("TDK PS1240P02BT buzzer");
  await expect(table).toContainText("Waveshare 2.4inch LCD Module");
});

test("wider shows 122 → 127 with Undo; Undo restores it, then says so", async ({ page }) => {
  await startRetro(page);
  await say(page, "make it wider");
  await expect(chatLog(page)).toContainText("now 127 mm (it was 122)");
  await chatLog(page).getByRole("button", { name: "Undo" }).last().click();
  await more(page, "Adjust");
  await expect(page.getByLabel("Width", { exact: true })).toHaveValue("122");
  await expect(chatLog(page).getByText("Undone", { exact: true })).toBeVisible();
});

test("moving a size slider in Adjust turns that change's Undo into a way back to it", async ({ page }) => {
  await startRetro(page);
  await say(page, "make it wider");
  await expect(chatLog(page)).toContainText("now 127 mm (it was 122)");
  await expect(chatLog(page).getByRole("button", { name: "Undo" }).last()).toBeVisible();
  await more(page, "Adjust");
  const width = page.getByLabel("Width", { exact: true });
  await width.fill("70");
  await width.press("Tab");
  await expect(chatLog(page).getByRole("button", { name: "Go back to this version" }).last()).toBeVisible();
  await expect(chatLog(page).getByRole("button", { name: "Undo" })).toHaveCount(0);
});

test("looking at the Code tab after a chat change keeps that change's Undo", async ({ page }) => {
  await startRetro(page);
  await say(page, "add a speaker");
  await expect(chatLog(page).getByText(/^Added a speaking voice\./).last()).toBeVisible();
  await showPanel(page, "Code");
  await expect(page.getByRole("region", { name: "Code", exact: true })).toBeVisible();
  await page.waitForTimeout(1000); // the Code panel records the firmware status once it has loaded
  await showPanel(page, "Bot");
  const undoButton = chatLog(page).getByRole("button", { name: "Undo" }).last();
  await expect(undoButton).toBeVisible();
  await undoButton.click();
  await expect.poll(async () => (await storedDoc(page)).features.find((f) => f.id === "speech")?.enabled ?? false).toBe(false);
});

test("with no Claude key the offline note shows once across several messages", async ({ page }) => {
  await startRetro(page);
  await say(page, "add a speaker");
  await expect(chatLog(page).getByText(/^Added a speaking voice\./).last()).toBeVisible();
  await say(page, "make it wider");
  await expect(chatLog(page)).toContainText("now 127 mm (it was 122)");
  await expect(chatLog(page).getByText("The AI isn't answering", { exact: false })).toHaveCount(1);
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
  await expectOpen(page);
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
  await expect(chatLog(page).getByText(/^The body is now the Pod\./)).toBeVisible();
  await expect.poll(() => storedStyle(page)).toBe("pod");
});

test("a built design: asking for a feature it already has doesn't ask first or change anything", async ({ page }) => {
  await openBuilt(page);
  await expect.poll(() => storedStyle(page)).toBe("retro-tv");
  const before = await storedDoc(page);
  await say(page, "add a clock");
  await expect(chatLog(page).getByText("It already shows the time.")).toBeVisible();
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
    await expect(chatLog(page).getByText(/^Added a speaking voice\./).last()).toBeVisible();
    await say(page, "make it wider");
    await expect(chatLog(page)).toContainText("now 127 mm (it was 122)");
    await expect(chatLog(page).getByText("The AI isn't answering", { exact: false })).toHaveCount(1);
  });
}

test("Shift+Enter makes a new line and does not send", async ({ page }) => {
  await fresh(page);
  await composer(page).fill("a clock");
  await composer(page).press("Shift+Enter");
  await composer(page).pressSequentially("that beeps");
  await expect(composer(page)).toHaveValue("a clock\nthat beeps");
  await expectEmpty(page);
});
