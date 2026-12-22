/** The ten streams together, in one browser: from the library to a (fake) robot and back to the first version. */
import { test, expect, type Page } from "@playwright/test";
import JSZip from "jszip";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { ProjectDoc } from "../../../src/model/project";
import { getTemplate } from "../../../src/catalog/templates";
import { instantiateTemplate } from "../../../src/templates/instantiate";
import { fresh, KEYS, seedDesign, useFakeDevice } from "./kit";

const MAC = "A0B1C2D3E4F5";
const SCREEN = '2.4" IPS colour screen (ST7789, 320×240)';
const BOARD = "ESP32-S3 DevKitC-1 board";
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });
const doc = (page: Page): Promise<ProjectDoc> =>
  page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key)!).state;
    return s.designs.find((d: { id: string }) => d.id === s.openId).doc;
  }, KEYS.designs);
const shape = (d: ProjectDoc) => ({ parts: d.parts, pins: d.pins, shell: d.shell });
const bomRow = (page: Page, name: string) => page.locator("table.bom tbody tr").filter({ hasText: name });

/** A small firmware to download, and an installer that writes to nothing. */
async function fakeInstaller(page: Page) {
  const bin = Buffer.from([1, 2, 3, 4]);
  const sha256 = createHash("sha256").update(bin).digest("hex");
  const images = [["bootloader", 0], ["partitions", 0x8000], ["app", 0x10000]].map(([name, offset]) => ({ name, offset, file: `v/${name}.bin`, sha256 }));
  await page.route("**/firmware/manifest.json", (r) => r.fulfill({ json: { version: "abc1234", coreVersion: "3", builtAt: "2026-12-21", settingsOffset: 0x310000, sourceFiles: ["ident_core.h"], images } }));
  await page.route("**/firmware/v/*.bin", (r) => r.fulfill({ body: bin, contentType: "application/octet-stream" }));
  await page.addInitScript((mac) => {
    (window as unknown as { __poiaraTestLoader: unknown }).__poiaraTestLoader = () => ({
      main: async () => "ESP32-S3",
      readFlash: async (_a: number, n: number) => new Uint8Array(n).fill(0xff),
      writeFlash: async () => {},
      after: async () => {},
      disconnect: async () => {},
      mac: async () => mac.match(/../g)!.join(":").toLowerCase(),
    });
  }, MAC);
}

test("from the library to a robot, and back to the first version", async ({ page }) => {
  test.setTimeout(300_000);
  await fakeInstaller(page);
  await useFakeDevice(page, { "check.run": { wifi: true, ip: "192.168.1.20", clockSynced: true, time: "2026-12-21 14:05:09", buttonPresses: 0, uptimeMs: 90000 } }, { hello: { mac: MAC, fw: "abc1234" } });
  await fresh(page);

  await test.step("open the desk clock and keep it as a version", async () => {
    await page.getByRole("button", { name: "Customize Desk clock" }).click();
    await expect(page.getByTestId("design-name")).toHaveText("Desk clock");
    await page.getByRole("button", { name: "History", exact: true }).click();
    await dialog(page, "History").getByRole("textbox", { name: "Version name" }).fill("First clock");
    await dialog(page, "History").getByRole("button", { name: "Save version" }).click();
    await dialog(page, "History").getByRole("button", { name: "Close" }).click();
  });
  const first = await doc(page);

  await test.step("answer the requirements", async () => {
    await page.getByRole("button", { name: "Adjust", exact: true }).click();
    await page.getByRole("button", { name: "Requirements" }).click();
    const card = dialog(page, "Requirements");
    await card.getByRole("group", { name: "What would you like to spend on parts?" }).getByRole("button", { name: "Up to $80" }).click();
    await card.getByRole("group", { name: "Can you solder?" }).getByRole("button", { name: "Yes" }).click();
    await card.getByRole("group", { name: "Is there Wi-Fi where the bot will sit?" }).getByRole("button", { name: "Yes", exact: true }).click();
    await card.getByRole("button", { name: /^(Save|Update my bot)$/ }).click();
    await expect(card).toHaveCount(0);
    expect((await doc(page)).intake).toMatchObject({ budgetUsd: 80, canSolder: "yes", wifi: "yes" });
  });

  await test.step("an owned board lowers Remaining", async () => {
    await tab(page, "Parts").click();
    const before = await page.getByRole("tabpanel").innerText();
    await page.getByRole("button", { name: "My Workshop", exact: true }).click();
    const w = dialog(page, "My Workshop");
    await w.getByRole("button", { name: "Add a part" }).click();
    await w.getByLabel("Part", { exact: true }).selectOption({ label: BOARD });
    await w.getByLabel("Memory variant").selectOption("N8R8");
    await w.getByLabel("USB connector").selectOption({ label: "Two USB-C ports" });
    await w.getByLabel("I checked this against the part in my hand").check();
    await w.getByRole("button", { name: "Save" }).click();
    await w.getByRole("button", { name: "Close" }).click();
    await expect(bomRow(page, BOARD)).toContainText("To buy 0");
    const amount = (t: string) => Number(/Remaining[^$]*\$(\d+\.\d\d)/.exec(t)![1]);
    expect(amount(await page.getByRole("tabpanel").innerText())).toBeLessThan(amount(before));
  });

  await test.step("order the screen, swap it, and switch back", async () => {
    await page.getByLabel(`Purchase status: ${SCREEN}`).selectOption("Ordered");
    await expect(bomRow(page, SCREEN)).toContainText("1 ordered");
    const details = bomRow(page, SCREEN).locator("details.row-details");
    await details.getByText("Details", { exact: true }).click();
    await details.getByRole("button", { name: "See what changes" }).click();
    await details.getByRole("button", { name: "Use this screen" }).click();
    const swap = page.getByRole("region", { name: "Swapped part: 1.69-inch screen" });
    await expect(swap).toBeVisible();
    await expect(page.getByRole("region", { name: "Parts you bought" })).toContainText("No longer in this design");
    await tab(page, "Check").click();
    await expect(page.locator('[data-check="f.power"] .check-status')).toHaveText("Unknown");
    await tab(page, "Parts").click();
    await swap.getByRole("button", { name: "Switch back" }).click();
    await expect(swap).toHaveCount(0);
    expect(shape(await doc(page))).toEqual(shape(first));
  });

  await test.step("the clock has no buzzer, so the hydration preset waits for Alarm sound", async () => {
    await tab(page, "Behavior").click();
    await expect(page.getByRole("button", { name: "Weekday hydration reminder" })).toBeDisabled();
    await tab(page, "Bot").click();
    await page.getByRole("checkbox", { name: "Alarm sound" }).check();
    await expect.poll(async () => (await doc(page)).parts.map((l) => l.partId)).toContain("buzzer-passive-12mm");
  });

  await test.step("pick a printer, add the hydration rule and simulate it", async () => {
    await tab(page, "Export").click();
    await page.getByRole("region", { name: "Your printer" }).getByLabel("Printer").selectOption("bambu-a1");
    await tab(page, "Behavior").click();
    await page.getByRole("button", { name: "Weekday hydration reminder" }).click();
    await tab(page, "Simulate").click();
    await page.getByRole("button", { name: "+1 h" }).click();
    await expect(page.getByRole("log", { name: "What happens" })).toContainText("Rule 1 runs");
  });

  await test.step("the Check tab has no failure that stops anything", async () => {
    await tab(page, "Check").click();
    await expect(page.locator(".check-stops")).toHaveCount(0);
    await expect(page.locator('[data-check="g.behavior"]')).toHaveAttribute("data-status", /pass|unknown/);
    await expect(page.locator('[data-check="e.bed"]')).toHaveAttribute("data-status", "pass", { timeout: 90_000 });
    expect((await page.locator('[data-check$=".error"]').count())).toBe(0);
  });

  await test.step("the pack holds every stream's files, and its manifest is right", async () => {
    await tab(page, "Export").click();
    const button = page.getByRole("button", { name: "Download build pack" });
    await expect(button).toBeEnabled({ timeout: 90_000 });
    const [file] = await Promise.all([page.waitForEvent("download"), button.click()]);
    const zip = await JSZip.loadAsync(await readFile((await file.path())!));
    const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
    expect(names).not.toContain("PACK-ERRORS.txt");
    for (const n of ["parts/bom.csv", "parts/COSTS.txt", "parts/shopping-checklist.html", "print/PRINT-SETTINGS.txt", "print/poiara.3mf", "FEASIBILITY.txt", "MANIFEST.json"]) expect(names).toContain(n);
    for (const folder of ["print/coupons/", "behavior/", "sim/"]) expect(names.some((n) => n.startsWith(folder)), folder).toBe(true);
    const manifest = JSON.parse(await zip.file("MANIFEST.json")!.async("string")) as { files: { path: string; sha256: string }[] };
    expect(manifest.files.map((f) => f.path).sort()).toEqual(names.filter((n) => n !== "MANIFEST.json").sort());
    for (const f of manifest.files) expect(createHash("sha256").update(await zip.file(f.path)!.async("uint8array")).digest("hex"), f.path).toBe(f.sha256);
  });

  await test.step("install, run the bot's checks, and see its card", async () => {
    await page.getByRole("button", { name: "Build guide", exact: true }).click();
    const steps = page.getByRole("navigation", { name: "Guide steps" });
    await steps.getByRole("button", { name: /Install the software/ }).click();
    await page.getByRole("button", { name: "Install to my bot" }).click();
    await expect(page.getByText("Saved in My robots as Desk clock (E4F5).")).toBeVisible();
    await steps.getByRole("button", { name: /Test it/ }).click();
    await page.getByRole("button", { name: "Run checks" }).click();
    // the board is the one this browser installed to: stream I's record, read by stream H's check
    for (const id of ["device.board", "device.firmware", "device.wifi", "device.clock"]) await expect(page.locator(`[data-check="${id}"]`)).toContainText("Pass");
    await page.getByRole("button", { name: "Back to design" }).click();
    await page.getByRole("button", { name: "My robots", exact: true }).click();
    await expect(dialog(page, "My robots").getByRole("article", { name: "Desk clock E4F5" })).toContainText("Nothing pending");
    await dialog(page, "My robots").getByRole("button", { name: "Close" }).click();
  });

  await test.step("History has the print, the purchase and the install; the first version comes back", async () => {
    await page.getByRole("button", { name: "History", exact: true }).click();
    const sheet = dialog(page, "History");
    for (const text of ["Exported for printing", "First clock"]) await expect(sheet.getByText(text, { exact: true }).first()).toBeVisible();
    const kinds = await page.evaluate((k) => (JSON.stringify(JSON.parse(localStorage.getItem(k)!)).match(/"kind":"(\w+)"/g) ?? []).map((m) => m.slice(8, -1)), KEYS.history);
    for (const kind of ["named", "bought", "printed", "installed"]) expect(kinds, kind).toContain(kind);
    page.on("dialog", (d) => void d.accept());
    await sheet.getByRole("listitem").filter({ has: page.getByText("First clock", { exact: true }) }).getByRole("button", { name: "Restore" }).click();
    await expect.poll(async () => (await doc(page)).behavior?.rules ?? []).toEqual([]);
    const now = await doc(page);
    expect(shape(now)).toEqual(shape(first));
    // what isn't design stays: the install, the purchase and the answers
    expect(now.installedAt).toBeTruthy();
    expect(now.sourcing?.lines["ips-2.4-st7789"]?.status).toBe("ordered");
    expect(now.intake?.budgetUsd).toBe(80);
  });
});

const clock = () => instantiateTemplate(getTemplate("desk-clock")!);
/** The clock changed since its template, with a long name: the fullest the left of the bar gets. */
const modified = (): ProjectDoc => {
  const d = clock();
  return { ...d, shell: { ...d.shell, params: { ...d.shell.params, width: 130 } } };
};

test("the top bar with every stream's buttons is one line and nothing overlaps, from 640 px up (a-03)", async ({ page }) => {
  await seedDesign(page, modified(), { name: "The clock with the wide body for the office" });
  await expect(page.locator(".lib-label")).toBeVisible();
  for (const width of [640, 768, 900, 1024, 1100, 1160, 1279, 1280, 1360, 1440, 1600]) {
    await page.setViewportSize({ width, height: 720 });
    const bar = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const lines = [...document.querySelectorAll<HTMLElement>(".topbar-right button")].filter((b) => b.offsetWidth && b.textContent).map((b) => {
        const r = document.createRange();
        r.selectNodeContents(b);
        return new Set([...r.getClientRects()].filter((x) => x.width).map((x) => Math.round(x.top / 12))).size;
      });
      return { lines: Math.max(...lines), left: box(".lib-label").right, right: box(".topbar-right").left, end: box(".topbar-right").right, page: document.documentElement.scrollWidth };
    });
    expect(bar.lines, `lines at ${width} px`).toBe(1);
    expect(bar.left, `label against buttons at ${width} px`).toBeLessThanOrEqual(bar.right);
    expect(bar.end, `the bar ends inside ${width} px`).toBeLessThanOrEqual(width);
    expect(bar.page, `page width at ${width} px`).toBeLessThanOrEqual(width);
  }
});

for (const width of [412, 1024])
  test(`every tab, and each dialog behind More, fits a ${width} px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await seedDesign(page, modified(), { name: "The clock with the wide body for the office" });
    const fits = async (what: string) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), what).toBeLessThanOrEqual(0);
    if (width < 640) await page.getByRole("group", { name: "View" }).getByRole("button", { name: "Bot" }).click();
    for (const name of ["Bot", "Parts", "Wiring", "Check", "Behavior", "Simulate", "Code", "Export"]) {
      await tab(page, name).click();
      await expect(tab(page, name)).toHaveAttribute("aria-selected", "true");
      await fits(name);
    }
    for (const [button, title] of [["Library", "Robot library"], ["History", "History"], ["My robots", "My robots"], ["My Workshop", "My Workshop"]]) {
      await page.getByRole("button", { name: "More", exact: true }).click();
      await page.getByRole("button", { name: button, exact: true }).click();
      const d = dialog(page, title);
      await expect(d).toBeVisible();
      await fits(title);
      expect(await d.evaluate((el) => el.scrollWidth - el.clientWidth), title).toBeLessThanOrEqual(0);
      await d.getByRole("button", { name: "Close" }).click();
    }
  });

test("My Workshop opens on top of the Requirements dialog, and closing it leaves the answers there", async ({ page }) => {
  await seedDesign(page, clock());
  await page.getByRole("button", { name: "Adjust", exact: true }).click();
  await page.getByRole("button", { name: "Requirements" }).click();
  const requirements = dialog(page, "Requirements");
  await requirements.getByRole("group", { name: "Do you already own some of the parts?" }).getByRole("button", { name: "Yes" }).click();
  await requirements.getByRole("button", { name: /My Workshop/ }).click();
  const workshop = dialog(page, "My Workshop");
  await workshop.getByRole("button", { name: "Add a part" }).click();
  await expect(workshop.getByLabel("Part", { exact: true })).toBeFocused();
  await workshop.getByRole("button", { name: "Close" }).click();
  await expect(workshop).toHaveCount(0);
  // an answered question is a row with its answer and a Change button
  await expect(requirements.getByRole("button", { name: "Change Parts you own" })).toBeVisible();
});

test("on a phone the empty chat leads to the ready designs (a-02); wider screens show both sides already", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 860 });
  await fresh(page);
  await page.getByRole("button", { name: "Or start from a ready design" }).click();
  await expect(page.getByRole("button", { name: "Customize Desk clock" })).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 860 });
  await expect(page.getByRole("button", { name: "Or start from a ready design" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Customize Desk clock" })).toBeVisible();
});
