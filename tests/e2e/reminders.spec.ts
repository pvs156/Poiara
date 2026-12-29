/** Change one reminder and leave the other alone, in the app: after a reload, after Undo and in the program for the board. */
import { expect, test, type Page } from "@playwright/test";
import { more, panel, showPanel } from "./panel";

const chatLog = (page: Page) => page.getByRole("log", { name: "Chat" });
async function say(page: Page, text: string) {
  const composer = page.getByRole("textbox", { name: "Message Poiara" });
  await composer.fill(text);
  await composer.press("Enter");
}
type Rule = { when: { time: string; days: number[] }; do: { text?: string }[] };
const reminders = (page: Page) =>
  page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("poiara.designs.v1")!).state;
    const rules = (s.designs.find((d: { id: string }) => d.id === s.openId).doc.behavior?.rules ?? []) as Rule[];
    return rules.map((r) => `${r.do.find((a) => a.text)?.text} ${r.when.time} ${r.when.days.join("")}`.toLowerCase());
  });
const BEFORE = ["stretch 16:30 24", "water plants 08:00 6"];
const AFTER = ["stretch 17:00 24", "water plants 08:00 6"];

test("changing the stretch reminder leaves Water plants alone", async ({ page }) => {
  await page.goto("/make");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await say(page, "Make a silent retro TV that reminds me to stretch at 4:30 pm on Tuesdays and Thursdays. No buzzer, no voice, no motion. I have a Bambu A1 mini and a $45 budget.");
  await expect.poll(() => reminders(page)).toEqual([BEFORE[0]]);
  await say(page, "Also show ‘Water plants’ at 8 am every Saturday. Keep my stretch reminder.");
  await expect.poll(() => reminders(page)).toEqual(BEFORE);
  await say(page, "Change only the stretch reminder to 5 pm. Leave Water plants alone.");
  await expect.poll(() => reminders(page)).toEqual(AFTER);
  await expect(chatLog(page).getByText("“Water plants” stays at 8 AM, on Saturday.", { exact: false })).toBeVisible();

  await page.reload();
  await expect(chatLog(page).getByText("“Water plants” stays at 8 AM", { exact: false })).toBeVisible();
  expect(await reminders(page)).toEqual(AFTER);

  await showPanel(page, "Code");
  const code = page.getByRole("region", { name: "Code", exact: true });
  await expect(code).toBeVisible();
  // The settings that go to the board: 17:00 is minute 1020, 8:00 is minute 480.
  const settings = (await code.innerText()).replace(/\s+/g, " ");
  expect(settings).toMatch(/17:00|\b1020\b/);
  expect(settings).toMatch(/0?8:00|\b480\b/);
  expect(settings).not.toMatch(/16:30|\b990\b/);
  for (const name of ["Stretch", "Water plants"]) expect(settings).toContain(name);
  await showPanel(page, "Bot");

  // Undo is for this visit only: after a reload the earlier version is still there to go back to.
  await chatLog(page).getByRole("button", { name: "Go back to this version" }).last().click();
  await expect.poll(() => reminders(page)).toEqual(BEFORE);
  await say(page, "Change only the stretch reminder to 5 pm. Leave Water plants alone.");
  await expect.poll(() => reminders(page)).toEqual(AFTER);
  await chatLog(page).getByRole("button", { name: "Undo", exact: true }).last().click();
  await expect.poll(() => reminders(page)).toEqual(BEFORE);
});

test("an older version's preview plays its own time, and History names what moved", async ({ page }) => {
  await page.goto("/make");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await say(page, "Make a silent retro TV that reminds me to stretch at 4:30 pm on Tuesdays and Thursdays.");
  await expect.poll(() => reminders(page)).toEqual([BEFORE[0]]);
  await say(page, "Also show ‘Water plants’ at 8 am every Saturday. Keep my stretch reminder.");
  await expect.poll(() => reminders(page)).toEqual(BEFORE);
  await say(page, "Change only the stretch reminder to 5 pm. Leave Water plants alone.");
  await expect.poll(() => reminders(page)).toEqual(AFTER);

  // Only the version on show has a button that changes the design.
  await expect(chatLog(page).getByRole("button", { name: "Preview Tuesday at 5 PM" })).toHaveCount(1);
  await expect(chatLog(page).getByRole("button", { name: "Edit schedule" })).toHaveCount(1);
  await chatLog(page).getByRole("button", { name: "Preview Tuesday at 4:30 PM" }).click();
  const simulate = panel(page, "Simulate");
  await expect(simulate.getByText("This is Version 1 as it was, not your design as it is now.")).toBeVisible();
  await expect(simulate.getByTestId("sim-clock")).toHaveText(/^Tue 16:(29|30)/);
  await simulate.getByRole("button", { name: "Show my design as it is now" }).click();
  await expect(simulate.getByText("as it was, not your design")).toHaveCount(0);
  expect(await reminders(page)).toEqual(AFTER);

  await showPanel(page, "Bot");
  await more(page, "History");
  const sheet = page.getByRole("dialog", { name: "History" });
  await sheet.getByRole("listitem").filter({ hasText: "Version 2" }).getByRole("button", { name: "Compare with current" }).click();
  await expect(sheet.getByText("“Stretch”: at 4:30 PM, on Tuesday and Thursday → at 5 PM, on Tuesday and Thursday")).toBeVisible();
  await expect(sheet.getByText("Water plants")).toHaveCount(0);
});
