/** The reference brief, end to end: one sentence, and every surface says the same silent thing about it. */
import { expect, test, type Page } from "@playwright/test";
import { REFERENCE } from "../../promise/briefs";

const chat = (page: Page) => page.getByRole("log", { name: "Chat" });
const say = async (page: Page, text: string) => {
  const box = page.getByRole("textbox", { name: "Message Poiara" });
  await box.fill(text);
  await box.press("Enter");
};
const doc = (page: Page) =>
  page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("poiara.designs.v1")!).state;
    return s.designs.find((d: { id: string }) => d.id === s.openId).doc;
  });

test("the reference brief: silent, scheduled, on the named printer, and moved to 4 PM without touching the parts", async ({ page }) => {
  await page.goto("/make");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await say(page, REFERENCE);
  await expect(chat(page)).toContainText("I can show “Stretch” silently at 3 PM, Monday to Friday, on a Retro TV.");
  await expect(chat(page)).toContainText("I can't confirm the full budget yet.");
  await expect(chat(page).getByRole("button", { name: "Preview Monday at 3 PM" })).toBeVisible();
  const first = await doc(page);
  expect(first.printer.presetId).toBe("bambu-a1-mini");
  expect(JSON.stringify([first.parts, first.pins])).not.toMatch(/buzzer|amp-|speaker|servo|mic-/);

  await say(page, "Move it to 4 pm");
  await expect(chat(page)).toContainText("now runs at 4 PM, Monday to Friday. It was at 3 PM");
  const moved = await doc(page);
  expect([moved.parts, moved.pins, moved.shell]).toEqual([first.parts, first.pins, first.shell]);
  expect(moved.behavior.rules).toHaveLength(1);
});
