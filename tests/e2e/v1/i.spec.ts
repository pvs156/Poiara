/** Stream I in a real browser: installing records the robot, and My robots reads and changes one robot at a time. */
import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { newProject, type ProjectDoc } from "../../../src/model/project";
import { deriveFor, restyle } from "../../../src/derive/design";
import { KEYS, seedDesign, useFakeDevice as plugInRobots } from "./kit";

const SHOTS = process.env.POIARA_SHOTS;
const MAC_A = "A0B1C2D3E4F5";
const MAC_B = "A0B1C2D30A1B";
const NOT_CONNECTED = "Not connected. Showing what was last installed or read.";

function clock(): ProjectDoc {
  const start = newProject("a clock for my desk");
  const styled = { ...start, ...restyle(start, "pod").patch };
  return { ...styled, ...deriveFor(styled, ["clock", "face"], "pod").patch };
}

/** Two robots that keep what they are sent, on window.__robots[0 | 1]. Sent to the page as source: self-contained. */
const SETTINGS = { v: 1, name: "Clocky", tz: "GMT0BST,M3.5.0/1,M10.5.0", features: ["clock", "face"], display: "ips-2.4", body: "pod", pins: { sda: -1, scl: -1, buzzer: -1, button: -1, servo: -1, tft: { sck: 12, mosi: 11, cs: 10, dc: 13, rst: 14, bl: 21 } }, nod: { min: 70, max: 110, every: 0 }, blink: 5, server: "https://poiara.example", device: "k".repeat(32) };
const A = {
  "settings.get": () => (window as unknown as { __robots: object[] }).__robots[0],
  "settings.set": (args: unknown) => {
    const w = window as unknown as { __robots: Record<string, unknown>[]; __sent: unknown[][] };
    w.__sent[0].push(args);
    const s = Object.assign(w.__robots[0], args);
    return { name: s.name, tz: s.tz, blink: s.blink, nod: s.nod };
  },
};
const B = {
  "settings.get": () => (window as unknown as { __robots: object[] }).__robots[1],
  "settings.set": (args: unknown) => {
    const w = window as unknown as { __robots: Record<string, unknown>[]; __sent: unknown[][] };
    w.__sent[1].push(args);
    const s = Object.assign(w.__robots[1], args);
    return { name: s.name, tz: s.tz, blink: s.blink, nod: s.nod };
  },
};
async function twoRobots(page: Page) {
  await page.addInitScript((s) => {
    const w = window as unknown as { __robots: unknown[]; __sent: unknown[][] };
    w.__robots = [structuredClone(s), { ...structuredClone(s), name: "Rosie" }];
    w.__sent = [[], []];
  }, SETTINGS);
  await plugInRobots(page, A, { hello: { mac: MAC_A, fw: "abc1234" }, others: [{ handlers: B, hello: { mac: MAC_B, fw: "abc1234" } }], allowed: [0], picks: 1 });
}
const sent = (page: Page) => page.evaluate(() => (window as unknown as { __sent: unknown[][] }).__sent);
const store = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), KEYS.devices);
const openRobots = async (page: Page) => {
  await page.getByRole("button", { name: "My robots", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "My robots" });
  await expect(dialog).toBeVisible();
  return dialog;
};

/** Serves a small firmware and fakes the installer. `fail`: the write breaks. */
async function fakeInstaller(page: Page, opts: { mac: string; fail?: boolean }) {
  const bin = Buffer.from([1, 2, 3, 4]);
  const { createHash } = await import("node:crypto");
  const sha256 = createHash("sha256").update(bin).digest("hex");
  const images = [["bootloader", 0], ["partitions", 0x8000], ["app", 0x10000]].map(([name, offset]) => ({ name, offset, file: `v/${name}.bin`, sha256 }));
  await page.route("**/firmware/manifest.json", (r) => r.fulfill({ json: { version: "abc1234", coreVersion: "3", builtAt: "2026-12-21", settingsOffset: 0x310000, sourceFiles: ["ident_core.h"], images } }));
  await page.route("**/firmware/v/*.bin", (r) => r.fulfill({ body: bin, contentType: "application/octet-stream" }));
  await page.addInitScript((o) => {
    (window as unknown as { __poiaraTestLoader: unknown }).__poiaraTestLoader = () => ({
      main: async () => "ESP32-S3",
      readFlash: async (_a: number, n: number) => new Uint8Array(n).fill(0xff),
      writeFlash: async () => {
        if (o.fail) throw new Error("The write broke");
      },
      after: async () => {},
      disconnect: async () => {},
      mac: async () => o.mac.match(/../g)!.join(":").toLowerCase(),
    });
  }, opts);
}
const openInstall = async (page: Page) => {
  await page.getByRole("button", { name: "Build guide" }).click();
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: /Install the software/ }).click();
};

test("an install puts the robot in My robots, and it is still there after a reload", async ({ page }) => {
  await fakeInstaller(page, { mac: MAC_A });
  await plugInRobots(page, {}, { hello: { mac: MAC_A, fw: "abc1234" } });
  await seedDesign(page, clock(), { name: "Desk clock" });
  await openInstall(page);
  await page.getByRole("button", { name: "Install to my bot" }).click();
  await expect(page.getByText("Done. The bot is restarting — go to the next step.")).toBeVisible();
  await expect(page.getByText("Saved in My robots as Desk clock (E4F5).")).toBeVisible();
  const saved = await store(page);
  expect(saved.devices).toHaveLength(1);
  expect(saved.devices[0]).toMatchObject({ mac: MAC_A, nickname: "Desk clock", designId: "seeded-design" });
  expect(JSON.stringify(saved)).not.toMatch(/"device"|"server"/);
  await page.reload();
  await page.getByRole("button", { name: "Back to design" }).click();
  const dialog = await openRobots(page);
  const card = dialog.getByRole("article", { name: "Desk clock E4F5" });
  await expect(card).toContainText(NOT_CONNECTED);
  await expect(card).toContainText("Nothing pending");
  await expect(card.getByRole("link", { name: "poiara-e4f5.local" })).toHaveAttribute("href", "http://poiara-e4f5.local");
  await expect(dialog).toContainText("Saved in this browser only");
});

test("an install that fails records nothing", async ({ page }) => {
  await fakeInstaller(page, { mac: MAC_A, fail: true });
  await plugInRobots(page);
  await seedDesign(page, clock());
  await openInstall(page);
  await page.getByRole("button", { name: "Install to my bot" }).click();
  await expect(page.locator(".action-panel").getByRole("alert")).toBeVisible();
  expect((await store(page))?.devices ?? []).toEqual([]);
});

test("two robots: each is added, checked and renamed on its own", async ({ page }) => {
  await twoRobots(page);
  await seedDesign(page, clock());
  const dialog = await openRobots(page);
  await expect(dialog).toContainText("No robots yet");
  // the picker gives the second robot
  await dialog.getByRole("button", { name: "Add a robot over USB" }).click();
  const rosie = dialog.getByRole("article", { name: "Rosie 0A1B" });
  await expect(rosie).toContainText("Connected over USB right now.");
  await expect(rosie).toContainText("Not installed from this browser");
  // closing the dialog lets go of the port: nothing is connected any more
  await dialog.getByRole("button", { name: "Close" }).click();
  await openRobots(page);
  await expect(rosie).toContainText(NOT_CONNECTED);
  // the browser now allows both, so it asks again; this time the first robot is picked: not this card's robot
  await page.evaluate(() => {
    const w = window as unknown as { __poiaraFakes: unknown[]; __poiaraTestSerial: { picked: unknown } };
    w.__poiaraTestSerial.picked = w.__poiaraFakes[0];
  });
  await rosie.getByRole("button", { name: "Check over USB" }).click();
  await expect(rosie.getByRole("alert")).toContainText("is not Rosie (0A1B). Nothing was changed.");
  await rosie.getByRole("button", { name: "Add it to My robots" }).click();
  const clocky = dialog.getByRole("article", { name: "Clocky E4F5" });
  await expect(clocky).toBeVisible();
  const before = (await store(page)).devices.find((d: { mac: string }) => d.mac === MAC_B);

  await clocky.getByRole("button", { name: "Change settings" }).click();
  await clocky.getByRole("textbox", { name: "Name" }).fill("Tick");
  await clocky.getByLabel("Time zone").selectOption("America/New_York");
  expect(await sent(page)).toEqual([[], []]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/robots-wide.png` });
  await clocky.getByRole("button", { name: "Apply over USB" }).click();
  await expect(dialog.getByRole("article", { name: "Tick E4F5" })).toContainText("The robot confirmed the new settings.");
  expect(await sent(page)).toEqual([[{ name: "Tick", tz: "EST5EDT,M3.2.0,M11.1.0" }], []]);
  expect((await store(page)).devices.find((d: { mac: string }) => d.mac === MAC_B)).toEqual(before);
  // and the wrong robot is refused before anything is sent
  await rosie.getByRole("button", { name: "Change settings" }).click();
  await rosie.getByRole("textbox", { name: "Name" }).fill("Nope");
  await rosie.getByRole("button", { name: "Apply over USB" }).click();
  await expect(rosie.getByRole("alert")).toContainText("The robot plugged in is Tick (E4F5), not Rosie (0A1B). Nothing was changed.");
  expect((await sent(page))[1]).toEqual([]);

  await page.reload();
  await openRobots(page);
  await expect(dialog.getByRole("article")).toHaveCount(2);
  await expect(dialog.getByRole("article", { name: "Tick E4F5" })).toContainText(NOT_CONNECTED);
  await expect(dialog).not.toContainText(/synced/i);
});

test("a settings backup downloads without the key, and restoring it waits for the press", async ({ page }) => {
  await twoRobots(page);
  await seedDesign(page, clock());
  const dialog = await openRobots(page);
  await dialog.getByRole("button", { name: "Add a robot over USB" }).click();
  const card = dialog.getByRole("article").first();
  await expect(card).toContainText("Connected over USB right now.");
  await card.getByRole("button", { name: "Change settings" }).click();
  const [file] = await Promise.all([page.waitForEvent("download"), card.getByRole("button", { name: "Download settings backup" }).click()]);
  const path = await file.path();
  const text = await readFile(path, "utf8");
  expect(text).not.toMatch(/"device"|"server"/);
  expect(text).not.toContain(SETTINGS.device);

  await card.getByRole("textbox", { name: "Name" }).fill("Something else");
  await card.locator('input[type="file"]').setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(text) });
  await expect(card.getByRole("textbox", { name: "Name" })).toHaveValue("Rosie");
  expect(await sent(page)).toEqual([[], []]);
  await card.getByRole("button", { name: "Apply over USB" }).click();
  await expect(card).toContainText("The robot confirmed the new settings.");
  expect((await sent(page))[1]).toEqual([{ name: "Rosie", tz: SETTINGS.tz, blink: 5, nod: SETTINGS.nod }]);
});

test("on a phone-width screen the cards fit, and removing one asks first", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await twoRobots(page);
  await seedDesign(page, clock());
  await page.getByRole("button", { name: /^More/ }).click();
  const dialog = await openRobots(page);
  await dialog.getByRole("button", { name: "Add a robot over USB" }).click();
  const card = dialog.getByRole("article").first();
  await expect(card).toContainText("Connected over USB right now.");
  await card.getByRole("button", { name: "Change settings" }).click();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/robots-narrow.png` });
  expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
  page.once("dialog", (d) => {
    expect(d.message()).toContain("The robot itself is unchanged");
    void d.accept();
  });
  await card.getByRole("button", { name: "Remove from My robots" }).click();
  await expect(dialog).toContainText("No robots yet");
  expect((await store(page)).devices).toEqual([]);
});
