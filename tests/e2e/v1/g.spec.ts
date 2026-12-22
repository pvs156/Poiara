import { expect, test, type Page } from "@playwright/test";
import { designWith } from "../../v1/_kit/docs";
import type { Behavior } from "../../../src/model/v1/behavior";
import type { FeatureId, StyleId } from "../../../src/model/ids";
import { seedDesign } from "./kit";

const POD: FeatureId[] = ["clock", "reminders", "alarm-sound", "dismiss-button"];
const design = (features: FeatureId[], style: StyleId, behavior?: Behavior) => ({ ...designWith(features, style), ...(behavior ? { behavior } : {}) });
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
/** The tab's own page, which scrolls inside the workspace. */
const panelFits = (page: Page) => page.locator("#panel-behavior").evaluate((el) => el.scrollWidth <= el.clientWidth);

test.describe("the Behavior tab", () => {
  test("adds the hydration reminder, edits it, and keeps it through a reload", async ({ page }) => {
    await seedDesign(page, design(POD, "pod"), { tab: "behavior" });
    await expect(page.getByText("Rules reach the bot when you install. A built bot keeps its old rules until then.")).toBeVisible();
    await page.getByRole("button", { name: "Weekday hydration reminder" }).click();
    await expect(page.getByText('Every 60 minutes from 09:00 to 17:00, Monday to Friday: show "Time to drink some water" and sound the alarm.')).toBeVisible();
    await page.getByLabel("Rule 1, minutes between").selectOption("90");
    await page.getByLabel("Rule 1, message 1").fill("Water!");
    await page.getByRole("button", { name: "Saturday" }).click();
    await page.getByLabel("Use quiet hours").check();
    await page.getByLabel("Quiet from").fill("21:30");
    await page.reload();
    await expect(page.getByText('Every 90 minutes from 09:00 to 17:00, on Monday, Tuesday, Wednesday, Thursday, Friday and Saturday: show "Water!" and sound the alarm.')).toBeVisible();
    await expect(page.getByLabel("Quiet from")).toHaveValue("21:30");
    await expect(page.getByLabel("Quiet to")).toHaveValue("07:00");
  });

  test("a nod rule on a Pod is kept, says why it can't run, and stops the export", async ({ page }) => {
    await seedDesign(page, design(POD, "pod", { rules: [{ id: "n", on: true, when: { kind: "button" }, do: [{ kind: "nod" }] }] }), { tab: "behavior" });
    const rule = page.locator(".beh-rule");
    await expect(rule.getByText("Can't run")).toBeVisible();
    await expect(rule.locator(".issue")).toContainText("The Pod doesn't have a neck");
    await page.getByRole("button", { name: "Add a rule" }).click();
    const nod = page.getByLabel("Rule 2, action 1").locator('option[value="nod"]');
    await expect(nod).toBeDisabled();
    await expect(nod).toContainText("The Pod doesn't have a neck");

    await page.getByRole("tab", { name: "Export" }).click();
    await expect(page.getByRole("button", { name: "Download build pack" })).toBeDisabled();
    await page.getByRole("button", { name: "Fix on Behavior" }).click();
    await expect(page.getByRole("tab", { name: "Behavior" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("button", { name: "Delete rule 1" }).click();
    await expect(page.locator(".issue")).toHaveCount(0);
  });

  test("the Code tab shows the zone picked on the Behavior tab", async ({ page }) => {
    await seedDesign(page, design(POD, "pod"), { tab: "behavior" });
    await page.getByLabel("Time zone").selectOption("Asia/Tokyo");
    await page.getByRole("tab", { name: "Code" }).click();
    await expect(page.getByTestId("install-zone")).toHaveText("Time zone to install: Asia/Tokyo, set on the Behavior tab.");
    await expect(page.locator("pre.code")).toContainText("JST-9");
  });

  for (const width of [412, 1024])
    test(`fits a ${width}px screen without scrolling sideways`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const full: Behavior = {
        quietHours: { from: "22:00", to: "07:00" },
        timeZone: "America/Argentina/Buenos_Aires",
        rules: [
          { id: "a", on: true, when: { kind: "every", everyMin: 60, from: "09:00", to: "17:00", days: [1, 2, 3, 4, 5] }, do: [{ kind: "message", text: "W".repeat(47) }, { kind: "sound", sound: "alarm" }, { kind: "nod" }] },
          { id: "b", on: false, when: { kind: "startup" }, do: [{ kind: "happy" }] },
        ],
      };
      await seedDesign(page, design(POD, "pod", full), { tab: "behavior" });
      if (width < 640) await page.getByRole("button", { name: "Bot", exact: true }).first().click();
      await expect(page.locator(".beh-rule")).toHaveCount(2);
      await page.getByText("Why are some choices off?").first().click();
      expect(await noSideScroll(page)).toBe(true);
      expect(await panelFits(page)).toBe(true);
      await page.screenshot({ path: `test-results/behavior-${width}.png`, fullPage: true });
    });
});
