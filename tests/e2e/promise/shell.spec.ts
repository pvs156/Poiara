/** Finding your way: names, the three steps, one bar on a phone, and the second week with a device. */
import { test, expect, type Page } from "@playwright/test";
import { getTemplate } from "../../../src/catalog/templates";
import { fitName, recordInstall, storedSettings } from "../../../src/devices/logic";
import { settingsFor } from "../../../src/firmware/settings";
import { instantiateTemplate } from "../../../src/templates/instantiate";
import { designSnapshot, revisionOf } from "../../../src/model/v1/revision";
import type { ProjectDoc } from "../../../src/model/project";
import { showPanel } from "../panel";
import { KEYS, seedDesign, seedStore } from "../v1/kit";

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
    const next = page.locator(".next-step");
    await expect(next).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("textbox", { name: "Message Poiara" })).toBeInViewport();
    expect(await sideScroll(page)).toBeLessThanOrEqual(0);
    expect(await small(page, ".topbar, .view-switch")).toEqual([]);
    await page.locator(".panel-pick > button").click();
    expect(await small(page, ".panel-menu")).toEqual([]);
    await page.keyboard.press("Escape");
    for (const name of ["Bot", "Behavior", "Simulate", "Parts", "Wiring", "Check", "Code", "Export"]) {
      await showPanel(page, name);
      await expect(page.getByRole("tabpanel", { name, exact: true })).toBeVisible();
      expect(await sideScroll(page), name).toBeLessThanOrEqual(0);
      await expect(next, name).toBeInViewport({ ratio: 1 });
    }
    await page.getByRole("button", { name: "More", exact: true }).click();
    for (const name of ["Devices", "Workshop", "Projects", "New project"]) await expect(page.getByRole("button", { name, exact: true })).toBeInViewport();
    expect(await small(page, ".topbar-ext-items")).toEqual([]);
  });

test("a phone's bar works from the keyboard alone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedDesign(page, clock("15:00"));
  const button = page.locator(".panel-pick > button");
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tab", { name: "Bot", exact: true })).toBeFocused();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("tab", { name: "Parts", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(button).toBeFocused();
  await expect(button).toHaveText(/Prepare: Parts/);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute("aria-expanded", "false");
});

// 200% zoom halves the window in CSS pixels: a 1280 × 800 laptop is 640 × 400, and a 1024 × 768 one 512 × 384.
for (const [width, height] of [[640, 400], [512, 384]] as const)
  test(`at 200% zoom (${width} × ${height}) every panel is reachable without a sideways page scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await seedDesign(page, clock("15:00"));
    for (const name of ["Behavior", "Check", "Export"]) {
      await showPanel(page, name);
      await expect(page.getByRole("tabpanel", { name, exact: true })).toBeVisible();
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
