import { expect, test, type Page } from "@playwright/test";
import { designWith } from "../../v1/_kit/docs";
import { behaviorHash } from "../../../src/behavior/image";
import { behaviorSettings } from "../../../src/behavior/settings";
import type { Behavior } from "../../../src/model/v1/behavior";
import type { FeatureId, StyleId } from "../../../src/model/ids";
import { seedDesign, useFakeDevice } from "./kit";
import type { Sim } from "../../../src/model/v1/sim";

const POD: FeatureId[] = ["clock", "reminders", "alarm-sound", "dismiss-button"];
const design = (features: FeatureId[], style: StyleId, behavior?: Behavior) => ({ ...designWith(features, style), ...(behavior ? { behavior } : {}) });
/** What the firmware says about its rules when these are installed on a Pod. */
const rulesOf = (behavior: Behavior) => behaviorHash(behaviorSettings(design(POD, "pod", behavior)).beh);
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

const WATER: Behavior = { rules: [{ id: "water", on: true, when: { kind: "every", everyMin: 60, from: "09:00", to: "17:00", days: [1, 2, 3, 4, 5] }, do: [{ kind: "message", text: "Time to drink some water" }, { kind: "sound", sound: "alarm" }] }] };
const simPanelFits = (page: Page) => page.locator("#panel-simulate").evaluate((el) => el.scrollWidth <= el.clientWidth);
const minutes = async (page: Page) => {
  const [, h, m, s] = /(\d\d):(\d\d):(\d\d)/.exec(await page.getByTestId("sim-clock").innerText())!;
  return Number(h) * 60 + Number(m) + Number(s) / 60;
};

test.describe("the Simulate tab", () => {
  test("shows its three labels, moves the virtual clock, lists a firing, and keeps the script through a reload", async ({ page }) => {
    await seedDesign(page, design(POD, "pod", WATER), { tab: "simulate" });
    for (const label of ["Simulation, not a test of your bot", "Simulated online reply", "Untested on hardware"]) await expect(page.getByText(label).first()).toBeVisible();
    const clock = page.getByTestId("sim-clock");
    await expect(clock).toHaveText("Mon 08:55:00");
    await page.getByRole("button", { name: "+1 h" }).click();
    await expect(clock).toHaveText("Mon 09:55:00");
    const log = page.getByRole("log", { name: "What happens" });
    await expect(log).toContainText('Rule 1 runs: show "Time to drink some water" and sound the alarm.');
    await expect(page.getByRole("img", { name: /Time to drink some water/ })).toBeVisible();
    await page.getByRole("button", { name: "Press the button" }).click();
    await expect(log).toContainText("Button pressed: the alert is dismissed.");
    await page.getByRole("button", { name: "Reset" }).click();
    await expect(clock).toHaveText("Mon 08:55:00");
    await page.getByRole("button", { name: "60×" }).click();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect.poll(() => minutes(page)).toBeGreaterThan(8 * 60 + 56);
    await page.getByRole("button", { name: "Pause" }).click();
    const stopped = await clock.innerText();
    await page.waitForTimeout(400);
    await expect(clock).toHaveText(stopped);
    await page.reload();
    await expect(page.locator(".sim-script")).toContainText("Mon 09:55:00");
    await expect(page.locator(".sim-script")).toContainText("Press the button");
  });

  test("compares with a bot over USB, and names the first difference in a pasted log", async ({ page }) => {
    await useFakeDevice(page, { "sim.time": (a: unknown) => ({ test: true, ...(a as object) }) });
    const sim: Sim = { start: { day: 1, time: "08:55" }, script: [{ at: 0, type: "power-on" }, { at: 600, type: "button" }] };
    await seedDesign(page, { ...design(POD, "pod", WATER), sim }, { tab: "simulate" });
    await page.getByRole("button", { name: "Connect my bot" }).click();
    await expect(page.getByText("Press the RST button on the bot's board.")).toBeVisible();
    const emit = (name: string, data: Record<string, unknown>) => page.evaluate(([n, d]) => (window as unknown as { __poiaraFake: { emit: (n: string, d: unknown) => void } }).__poiaraFake.emit(n, d), [name, data] as const);
    await emit("boot", { rules: 1, hash: rulesOf(WATER) });
    await page.getByRole("button", { name: "Set the bot's test clock to Mon 08:59:55" }).click();
    await expect(page.getByText("Its screen says TEST CLOCK")).toBeVisible();
    await emit("beh.fire", { d: 1, t: "09:00", rule: "water" });
    await emit("alert.start", { d: 1, t: "09:00", from: "rule", text: "Time to drink some water", sound: true });
    await expect(page.getByText("Press the button.", { exact: true })).toBeVisible();
    await emit("alert.stop", { d: 1, t: "09:05" });
    await expect(page.getByText("Your bot matches the simulation")).toBeVisible();
    await page.getByText("Paste a log instead").click();
    await page.getByLabel("Your bot's log").fill('@evt boot {"rules":1}\n@evt beh.fire {"d":1,"t":"09:00","rule":"water"}\n@evt alert.start {"d":1,"t":"09:00","from":"rule","text":"Drink","sound":true}');
    await page.getByRole("button", { name: "Compare the log" }).click();
    await expect(page.locator(".sim-result .issue")).toContainText('your bot shows "Drink"');
  });

  test("quiet hours are watched on the bot before it is a match, and leaving the tab gives the bot its own time back", async ({ page }) => {
    const behavior = { ...WATER, quietHours: { from: "09:30", to: "11:00" } };
    await useFakeDevice(page, {
      "beh.rules": { rules: 1, hash: rulesOf(behavior) },
      "sim.time": (a: unknown) => {
        const w = window as unknown as { sent?: unknown[] };
        (w.sent ??= []).push(a);
        return {};
      },
    });
    const sent = () => page.evaluate(() => (window as unknown as { sent?: unknown[] }).sent ?? []);
    const sim: Sim = { start: { day: 1, time: "08:55" }, script: [{ at: 0, type: "power-on" }, { at: 0, type: "advance", time: "10:01" }] };
    await seedDesign(page, { ...design(POD, "pod", behavior), sim }, { tab: "simulate" });
    await page.getByRole("button", { name: "Connect my bot" }).click();
    await page.getByRole("button", { name: "Leave out the start" }).click();
    const emit = (name: string, data: Record<string, unknown>) => page.evaluate(([n, d]) => (window as unknown as { __poiaraFake: { emit: (n: string, d: unknown) => void } }).__poiaraFake.emit(n, d), [name, data] as const);
    await emit("beh.fire", { d: 1, t: "09:00", rule: "water" });
    await emit("alert.start", { d: 1, t: "09:00", from: "rule", text: "Time to drink some water", sound: true });
    await expect(page.getByText("Nothing should happen at 10:00: quiet hours hold rule 1 back.")).toBeVisible();
    await page.getByRole("button", { name: "Set the bot's test clock to Mon 09:59:55" }).click();
    await expect(page.getByText("Watching for 10 seconds")).toBeVisible();
    await page.locator(".sim-compare").screenshot({ path: "test-results/simulate-compare.png" });
    await expect(page.getByText("Your bot matches the simulation")).toBeVisible({ timeout: 20_000 });
    await page.getByRole("tab", { name: "Behavior" }).click();
    await expect.poll(sent).toEqual([{ d: 1, t: "09:59:55" }, { off: true }]);
  });

  for (const [name, features, style] of [["Pod", POD, "pod"], ["nodding bot", [...POD, "face", "nod"], "rounded-cube"]] as [string, FeatureId[], StyleId][])
    test(`on a phone the button and the whole ${name} are in view together`, async ({ page }) => {
      await page.setViewportSize({ width: 412, height: 900 });
      await seedDesign(page, design(features, style, WATER), { tab: "simulate" });
      await page.getByRole("button", { name: "Bot", exact: true }).first().click();
      await page.getByRole("button", { name: "+1 h" }).click();
      const press = page.getByRole("button", { name: "Press the button" });
      await press.evaluate((el) => el.scrollIntoView({ block: "end" }));
      await expect(press).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".sim-screen")).toBeInViewport({ ratio: 1 });
      if (features.includes("nod")) await expect(page.locator(".sim-head")).toBeInViewport({ ratio: 1 });
      await press.click();
      await expect(page.locator(".sim-screen")).not.toHaveAttribute("aria-label", /drink some water/);
      for (const b of await page.locator(".sim-btn:visible").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    });

  test("a sound preview starts only after Sound is switched on", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { tones: number; AudioContext: typeof AudioContext };
      w.tones = 0;
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (this: OscillatorNode, ...a: [number?]) {
        w.tones++;
        return start.apply(this, a);
      };
    });
    const tones = () => page.evaluate(() => (window as unknown as { tones: number }).tones);
    await seedDesign(page, design(POD, "pod", WATER), { tab: "simulate" });
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.waitForTimeout(300);
    expect(await tones()).toBe(0);
    await page.getByRole("button", { name: "Reset" }).click();
    await page.getByLabel("Sound", { exact: true }).check();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect.poll(tones).toBeGreaterThan(0);
  });

  for (const width of [412, 1024])
    test(`fits a ${width}px screen without scrolling sideways, on a bot that nods and talks`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await seedDesign(page, { ...design([...POD, "face", "nod", "speech", "voice"], "rounded-cube", WATER), sim: { script: [{ at: 0, type: "power-on" }, { at: 60, type: "reminder-add", time: "09:30", text: "W".repeat(47) }] } }, { tab: "simulate" });
      if (width < 640) await page.getByRole("button", { name: "Bot", exact: true }).first().click();
      await page.getByRole("button", { name: "+1 h" }).click();
      await page.getByRole("button", { name: "Hold and talk" }).click();
      await expect(page.locator(".sim-caption")).toContainText("Would say:");
      await page.getByText("Why are some choices off?").click();
      await page.getByText("Paste a log instead").click();
      expect(await noSideScroll(page)).toBe(true);
      expect(await simPanelFits(page)).toBe(true);
      await page.locator("#panel-simulate").evaluate((el) => (el.style.cssText += ";height:auto;max-height:none;overflow:visible;animation:none"));
      await expect(page.locator(".sim-head canvas")).toBeVisible({ timeout: 60_000 });
      await page.waitForTimeout(1000);
      await page.locator("#panel-simulate > *").first().screenshot({ path: `test-results/simulate-${width}.png` });
    });
});
