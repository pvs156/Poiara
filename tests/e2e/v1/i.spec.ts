/** Stream I in a real browser: installing records the robot, and My robots reads and changes one robot at a time. */
import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { newProject, type ProjectDoc } from "../../../src/model/project";
import { deriveFor, restyle } from "../../../src/derive/design";
import { decodeSettings, encodeSettings, type BotSettings } from "../../../src/firmware/settings";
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
/** The guide's steps: a rail, or below 640 px (stream H) a select in its place. */
const goToStep = async (page: Page, title: string) => {
  if (page.viewportSize()!.width >= 640) return page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: title }).click();
  const select = page.getByRole("combobox", { name: "Guide step" });
  const option = await select.getByRole("option", { name: title }).textContent();
  await select.selectOption({ label: option! });
};
const openInstall = async (page: Page) => {
  await page.getByRole("button", { name: "Build guide" }).click();
  await goToStep(page, "Install the software");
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

/**
 * An installer that keeps what it writes across a reload (sessionStorage), with the robot's own settings already on
 * it. `breaks`: the first write stops halfway, with the settings area erased (`breaksSecond`: the second one does).
 * `chip`: what the loader reports. `hold`: a write stops at 40% until window.__release is called.
 */
async function realisticInstaller(page: Page, opts: { breaks?: boolean; breaksSecond?: boolean; chip?: string; hold?: boolean } = {}) {
  await fakeInstaller(page, { mac: MAC_A });
  await page.route("**/firmware/manifest.json", async (r) => {
    const bin = Buffer.from([1, 2, 3, 4]);
    const { createHash } = await import("node:crypto");
    const sha256 = createHash("sha256").update(bin).digest("hex");
    const images = [["bootloader", 0], ["partitions", 0x8000], ["app", 0x10000]].map(([name, offset]) => ({ name, offset, file: `v/${name}.bin`, sha256 }));
    await r.fulfill({ json: { version: "abc1234", coreVersion: "3", builtAt: "2026-12-21", settingsOffset: 0x310000, sourceFiles: ["ident_core.h"], images, notes: ["Each robot has its own address."] } });
  });
  const own = [...encodeSettings({ ...(SETTINGS as unknown as BotSettings), name: "Rosie", blink: 9, nod: { min: 80, max: 100, every: 60 } })];
  await page.addInitScript(
    ([o, start]) => {
      const w = window as unknown as { __poiaraTestLoader: unknown; __release?: () => void };
      const get = (): Record<string, number[]> => JSON.parse(sessionStorage.getItem("flash") ?? "null") ?? { [0x310000]: start };
      const put = (f: Record<string, number[]>) => sessionStorage.setItem("flash", JSON.stringify(f));
      w.__poiaraTestLoader = () => ({
        main: async () => o.chip ?? "ESP32-S3 (QFN56) (revision v0.2)",
        readFlash: async (a: number, n: number) => new Uint8Array(get()[a] ?? new Array(n).fill(0xff)),
        writeFlash: async (x: { fileArray: { data: Uint8Array; address: number }[]; reportProgress?: (i: number, n: number, total: number) => void }) => {
          const nth = Number(sessionStorage.getItem("writes") ?? 0) + 1;
          sessionStorage.setItem("writes", String(nth));
          const total = x.fileArray.reduce((n, f) => n + f.data.length, 0);
          if (o.hold) x.reportProgress?.(0, total * 0.4, total);
          if (nth === (o.breaks ? 1 : o.breaksSecond ? 2 : 0)) {
            put({ [0x310000]: new Array(4096).fill(0xff) });
            throw new Error("The device has been lost.");
          }
          if (o.hold) await new Promise<void>((done) => (w.__release = done));
          put({ ...get(), ...Object.fromEntries(x.fileArray.map((f) => [f.address, [...f.data]])) });
        },
        after: async () => {},
        disconnect: async () => {},
        mac: async () => "a0:b1:c2:d3:e4:f5",
        flashBytes: async () => 8 * 1024 * 1024,
      });
    },
    [opts, own] as const,
  );
}
const onRobot = async (page: Page) => decodeSettings(Uint8Array.from(await page.evaluate((at) => JSON.parse(sessionStorage.getItem("flash")!)[at] as number[], 0x310000)))!;

test("an interrupted install is still there after a reload, and Retry puts the robot's settings back", async ({ page }) => {
  await realisticInstaller(page, { breaks: true });
  await plugInRobots(page, {}, { hello: { mac: MAC_A, fw: "abc1234" } });
  await seedDesign(page, clock(), { name: "Desk clock" });
  await openInstall(page);
  await page.getByLabel("Keep the settings I changed on the bot").check();
  await page.getByRole("button", { name: "Install to my bot" }).click();
  await expect(page.locator(".action-panel").getByRole("alert")).toBeVisible();
  await page.reload();
  const box = page.getByRole("region", { name: "The last install did not finish" });
  await expect(box).toContainText("Desk clock (E4F5)");
  await expect(box.getByRole("listitem")).toHaveCount(4);
  await expect(box).toContainText("hold BOOT, tap RESET, then release BOOT");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/recovery.png` });
  // My robots shows the same
  await page.getByRole("button", { name: "Back to design" }).click();
  const dialog = await openRobots(page);
  await expect(dialog.getByRole("region", { name: "The last install did not finish" })).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Build guide" }).click();
  await box.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("Done. The bot is restarting — go to the next step.")).toBeVisible();
  await expect(page.getByText("The bot reported version abc1234.")).toBeVisible();
  await expect(box).toHaveCount(0);
  expect(await onRobot(page)).toMatchObject({ name: "Rosie", tz: SETTINGS.tz, blink: 9, nod: { min: 80, max: 100, every: 60 }, features: ["clock", "face"] });
  const saved = await store(page);
  expect(saved.pending).toBeNull();
  expect(saved.devices).toHaveLength(1);
  if (SHOTS) await page.locator(".action-panel").screenshot({ path: `${SHOTS}/installed.png` });
});

test("another board is refused with its reason, nothing is written, and no key is asked for", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => void (new URL(r.url()).pathname === "/api/bots" && asked.push(r.url())));
  await realisticInstaller(page, { chip: "ESP32-C3 (QFN32) (revision v0.4)" });
  await plugInRobots(page);
  const talker = { ...clock(), features: [...clock().features, { id: "speech" as const, enabled: true }] };
  await seedDesign(page, talker);
  await openInstall(page);
  await page.getByRole("button", { name: "Install to my bot" }).click();
  await expect(page.locator(".action-panel").getByRole("alert")).toContainText("This board has an ESP32-C3 chip.");
  await expect(page.locator(".action-panel").getByRole("alert")).toContainText("Nothing was written.");
  expect(await page.evaluate(() => sessionStorage.getItem("flash"))).toBeNull();
  expect((await store(page))?.pending ?? null).toBeNull();
  expect(asked).toEqual([]);
});

test("a robot's card updates it after a look and a Confirm; leaving the page while it writes asks first", async ({ page }) => {
  await realisticInstaller(page, { hold: true });
  await plugInRobots(page, {}, { hello: { mac: MAC_A, fw: "0ld0ld0" } });
  await seedDesign(page, clock(), { name: "Desk clock" });
  await openInstall(page);
  await page.getByRole("button", { name: "Install to my bot" }).click();
  const release = () => page.waitForFunction(() => { const w = window as unknown as { __release?: () => void }; if (!w.__release) return false; w.__release(); w.__release = undefined; return true; });
  await release();
  await expect(page.getByText("The bot reported version 0ld0ld0, not abc1234.")).toBeVisible();
  await page.getByRole("button", { name: "Back to design" }).click();
  await page.setViewportSize({ width: 412, height: 900 });
  await page.getByRole("button", { name: /^More/ }).click();
  const dialog = await openRobots(page);
  const card = dialog.getByRole("article", { name: "Desk clock E4F5" });
  await card.getByRole("button", { name: "Update or reinstall" }).click();
  const panel = card.getByRole("group", { name: "Update or reinstall Desk clock" });
  await expect(panel).toContainText("0ld0ld0 (the robot said so)");
  await expect(panel).toContainText("ESP32-S3 (E4F5)");
  await expect(panel).toContainText("Each robot has its own address.");
  await expect(panel).toContainText("No earlier version available yet.");
  await expect(panel.getByLabel("Keep the settings I changed on the bot")).toBeChecked();
  expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
  if (SHOTS) {
    await panel.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/update-narrow.png` });
  }
  await panel.getByRole("button", { name: "Confirm and install" }).click();
  await expect(panel.getByText("Installing…")).toBeVisible();
  await page.waitForFunction(() => !!(window as unknown as { __release?: () => void }).__release);
  const asks = page.waitForEvent("dialog");
  void page.close({ runBeforeUnload: true });
  const d = await asks;
  expect(d.type()).toBe("beforeunload");
  await d.dismiss();
  await release();
  await expect(panel).toContainText("Done. The bot is restarting.");
  expect((await store(page)).pending).toBeNull();
  expect((await onRobot(page)).name).toBe("Desk clock");
});

for (const width of [1280, 1024, 412]) {
  test(`at ${width} px: My robots closed while it writes, the page still says so and then has the result`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await realisticInstaller(page, { hold: true });
    await plugInRobots(page, {}, { hello: { mac: MAC_A, fw: "abc1234" } });
    await seedDesign(page, clock(), { name: "Desk clock" });
    await openInstall(page);
    await page.getByRole("button", { name: "Install to my bot" }).click();
    const release = () => page.waitForFunction(() => { const w = window as unknown as { __release?: () => void }; if (!w.__release) return false; w.__release(); w.__release = undefined; return true; });
    // leaving the guide's step while it writes
    await expect(page.getByRole("button", { name: "Installing… 40%" })).toBeVisible();
    const status = page.getByRole("group", { name: "Install", exact: true });
    await expect(status).toHaveCount(0); // the step itself shows it
    await goToStep(page, "Check your kit");
    await expect(status).toBeVisible();
    // Next can be pressed: a click there would fail if the notice covered it
    await page.getByRole("button", { name: "Next", exact: true }).click({ trial: true });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/status-guide-${width}.png` });
    await page.getByRole("button", { name: "Back to design" }).click();
    await expect(status).toContainText("Installing Desk clock: 40% Keep the bot plugged in and this page open.");
    await expect(status).toBeInViewport({ ratio: 1 });
    // it covers no button: the chat can still be used
    const [a, b] = [(await status.boundingBox())!, (await page.locator(".composer").boundingBox())!];
    expect(a.y + a.height).toBeLessThanOrEqual(b.y);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/status-${width}.png` });
    await status.getByRole("button", { name: "Details" }).click();
    const dialog = page.getByRole("dialog", { name: "My robots" });
    await expect(dialog.getByRole("progressbar", { name: "Installing" })).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(status).toBeVisible();
    await release();
    await expect(status).toContainText("Desk clock is installed.");
    await status.getByRole("button", { name: "Details" }).click();
    await expect(dialog).toContainText("Done. The bot is restarting.");
    await expect(dialog).toContainText("The bot reported version abc1234.");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/result-${width}.png` });
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(status).toHaveCount(0);
  });

  test(`at ${width} px: a card's update that breaks shows the steps and Retry where the builder is looking`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await realisticInstaller(page, { breaksSecond: true });
    await plugInRobots(page, {}, { hello: { mac: MAC_A, fw: "abc1234" } });
    await seedDesign(page, clock(), { name: "Desk clock" });
    await openInstall(page);
    await page.getByRole("button", { name: "Install to my bot" }).click();
    await expect(page.getByText("The bot reported version abc1234.")).toBeVisible();
    await page.getByRole("button", { name: "Back to design" }).click();
    if (width < 1100) await page.getByRole("button", { name: /^More/ }).click();
    const dialog = await openRobots(page);
    const card = dialog.getByRole("article", { name: "Desk clock E4F5" });
    await card.getByRole("button", { name: "Update or reinstall" }).click();
    await card.getByRole("button", { name: "Confirm and install" }).click();
    const box = dialog.getByRole("region", { name: "The last install did not finish" });
    await expect(box).toHaveCount(1);
    await expect(box.getByText("hold BOOT, tap RESET, then release BOOT")).toBeInViewport();
    await expect(box.getByRole("button", { name: "Retry" })).toBeInViewport();
    await expect(card.getByRole("button", { name: "Confirm and install" })).toHaveCount(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/broken-card-${width}.png` });
    await box.getByRole("button", { name: "Retry" }).click();
    await expect(card).toContainText("Done. The bot is restarting.");
    await expect(box).toHaveCount(0);
    expect((await store(page)).pending).toBeNull();
  });
}
