/** Finding your way: names, one bar on a phone, and the second week with a device. */
import { test, expect, type Page } from "@playwright/test";
import { getTemplate } from "../../../src/catalog/templates";
import { fitName, recordInstall, storedSettings } from "../../../src/devices/logic";
import { settingsFor } from "../../../src/firmware/settings";
import { instantiateTemplate } from "../../../src/templates/instantiate";
import { designSnapshot, revisionOf } from "../../../src/model/v1/revision";
import type { ProjectDoc } from "../../../src/model/project";
import { KEYS, seedDesign, seedStore } from "../v1/kit";
import { openMore, panel, showPanel } from "../panel";

const rules = (time: string) => ({ timeZone: "America/New_York", rules: [{ id: "stretch", on: true, when: { kind: "at" as const, time, days: [1, 2, 3, 4, 5] }, do: [{ kind: "message" as const, text: "Stretch" }] }] });
const clock = (time: string): ProjectDoc => ({ ...instantiateTemplate(getTemplate("desk-clock")!), behavior: rules(time) });
const sideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** Every button and tab on show in these places that is smaller than a finger. */
const small = (page: Page, within: string) =>
  page.locator(within).evaluateAll((roots) =>
    roots.flatMap((r) =>
      [...r.querySelectorAll<HTMLElement>("button")]
        .filter((b) => b.checkVisibility({ visibilityProperty: true }))
        .map((b) => ({ b, r: b.getBoundingClientRect() }))
        .filter(({ r }) => r.width < 43.5 || r.height < 43.5)
        .map(({ b, r }) => `${b.textContent} ${Math.round(r.width)}×${Math.round(r.height)}`),
    ),
  );

for (const width of [360, 390, 412])
  test(`at ${width} px there is one bar: every panel opens, each target is 44 px, and nothing scrolls sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await seedDesign(page, clock("15:00"), { name: "The clock with the wide body for the office" });
    const next = page.locator(".mk-go");
    await expect(next).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("textbox", { name: "Message Poiara" })).toBeInViewport();
    expect(await sideScroll(page)).toBeLessThanOrEqual(0);
    expect(await small(page, ".topbar")).toEqual([]);
    for (const name of ["Bot", "Behavior", "Simulate", "Parts", "Wiring", "Check", "Code", "Export"]) {
      await showPanel(page, name);
      await expect(panel(page, name)).toBeVisible();
      expect(await sideScroll(page), name).toBeLessThanOrEqual(0);
      await expect(next, name).toBeInViewport({ ratio: 1 });
    }
    await openMore(page);
    for (const name of ["Devices", "Workshop", "Projects", "New project"]) await expect(page.getByRole("button", { name, exact: true })).toBeInViewport();
    expect(await small(page, ".topbar-ext-items")).toEqual([]);
  });

test("a phone's bar works from the keyboard alone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedDesign(page, clock("15:00"));
  const button = page.getByRole("button", { name: "More", exact: true });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".topbar-ext-items button").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Enter");
  await page.locator(".topbar-ext-items").getByRole("button", { name: "Parts", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(panel(page, "Parts")).toBeVisible();
  await expect(button).toHaveAttribute("aria-expanded", "false");
});

// 200% zoom halves the window in CSS pixels: a 1280 × 800 laptop is 640 × 400, and a 1024 × 768 one 512 × 384.
for (const [width, height] of [[640, 400], [512, 384]] as const)
  test(`at 200% zoom (${width} × ${height}) every panel is reachable without a sideways page scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await seedDesign(page, clock("15:00"));
    for (const name of ["Behavior", "Check", "Export"]) {
      await showPanel(page, name);
      await expect(panel(page, name)).toBeVisible();
      expect(await sideScroll(page), name).toBeLessThanOrEqual(0);
    }
  });

test("a project says which revision its device has, and that a moved reminder leaves the hardware alone", async ({ page }) => {
  const old = clock("15:00");
  const at = "2026-12-01T10:00:00.000Z";
  await seedDesign(page, clock("16:00"), { name: "Desk clock" });
  const settings = storedSettings(settingsFor(old, { name: fitName("Desk clock"), tz: "EST5EDT,M3.2.0,M11.1.0" }));
  const devices = recordInstall([], { mac: "A0B1C2D3E4F5", designId: "seeded-design", designName: "Desk clock", revision: revisionOf(old), snapshot: designSnapshot(old), settings, firmwareVersion: "abc1234", at, timeZone: "America/New_York", ownAddress: true });
  await seedStore(page, KEYS.devices, { devices, pending: null });
  await showPanel(page, "Behavior");
  const note = page.getByRole("group", { name: "Devices with this project" });
  await expect(note).toContainText("1 change to install, hardware unchanged");
  await expect(note).toContainText(revisionOf(old));
  await expect(note).toContainText("Parts, wiring and body stay the same.");
  await note.getByRole("button", { name: "Review and update in Devices" }).click();
  await expect(page.getByRole("article", { name: "Desk clock E4F5" }).getByRole("button", { name: "Update this device" })).toBeVisible();
});
