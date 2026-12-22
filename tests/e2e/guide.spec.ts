import { test, expect, type Page } from "@playwright/test";
import { existsSync } from "node:fs";

const hasFirmware = existsSync("public/firmware/manifest.json") || existsSync("out/firmware/manifest.json");

async function designDeskBot(page: Page) {
  await page.goto("/make");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const box = page.getByRole("textbox", { name: "Message Poiara" });
  await box.fill("a cute desk robot that shows the time, reminds me of things and nods");
  await box.press("Enter");
  await expect(page.getByTestId("model-status")).toHaveText("Model ready", { timeout: 60_000 });
}

test("guide progress survives a reload", async ({ page }) => {
  await designDeskBot(page);
  await page.getByRole("button", { name: "Build guide" }).click();
  await expect(page.getByRole("heading", { name: "Check your kit" })).toBeVisible();
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: /Wire the screen/ }).click();
  await expect(page.getByRole("heading", { name: "Wire the screen" })).toBeVisible();
  await expect(page.getByText("On this screen SCL and SDA are the SPI clock and data, not I²C. VCC goes to 3V3.")).toBeVisible();
  await page.getByLabel("Done").check();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Wire the screen" })).toBeVisible();
  await expect(page.getByLabel("Done")).toBeChecked();
});

test("without Web Serial, the install step explains and offers a download", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "serial", { get: () => undefined, configurable: true });
  });
  await designDeskBot(page);
  await page.getByRole("button", { name: "Build guide" }).click();
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: /Install the software/ }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Chrome or Edge");
  await expect(page.getByRole("link", { name: "Download firmware" })).toBeVisible();
  await expect(page.getByRole("button", { name: "See what my bot is saying" })).toHaveCount(0);
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: /Test it/ }).click();
  await expect(page.getByRole("button", { name: "See what my bot is saying" })).toHaveCount(0);
  await expect(page.getByRole("main")).toContainText("Chrome or Edge");
});

type FakePort = { lines: string[]; stayOpen?: boolean; busy?: boolean; openDelay?: number; failOpens?: number };

/**
 * Fake bots on USB. Each open() streams `lines`; `stayOpen` keeps it plugged in; `busy` makes open() fail like a held port;
 * `openDelay` slows open(); `failOpens` makes the first N opens fail like a board still re-enumerating. Opening an open
 * port fails like Chrome does. With several ports, the picker (requestPort) returns the last one.
 */
async function fakeBot(page: Page, opts: FakePort | FakePort[]) {
  await page.addInitScript((all) => {
    Object.defineProperty(Navigator.prototype, "serial", { get: () => ({}), configurable: true });
    const w = window as unknown as { __poiaraTestSerial: unknown; __poiaraOpens: number };
    w.__poiaraOpens = 0;
    const ports = all.map((o) => {
      let isOpen = false;
      let fails = o.failOpens ?? 0;
      const port = {
        readable: null as ReadableStream<Uint8Array> | null,
        async open() {
          if (o.busy) throw new DOMException("The port is already open.", "InvalidStateError");
          if (isOpen) throw new DOMException("The port is already open.", "InvalidStateError");
          if (o.openDelay) await new Promise((r) => setTimeout(r, o.openDelay));
          if (fails > 0) {
            fails--;
            throw new DOMException("Failed to execute 'open' on 'SerialPort': Failed to open serial port.", "NetworkError");
          }
          isOpen = true;
          w.__poiaraOpens++;
          port.readable = new ReadableStream<Uint8Array>({
            start(c) {
              for (const l of o.lines) c.enqueue(new TextEncoder().encode(l));
              if (!o.stayOpen) setTimeout(() => c.close(), 50);
            },
          });
        },
        async close() {
          isOpen = false;
        },
      };
      return port;
    });
    w.__poiaraTestSerial = ports.length === 1 ? ports[0] : ports;
  }, Array.isArray(opts) ? opts : [opts]);
}

async function openStep(page: Page, name: RegExp) {
  await designDeskBot(page);
  await page.getByRole("button", { name: "Build guide" }).click();
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name }).click();
}

test("the bot's log shows what it prints", async ({ page }) => {
  await fakeBot(page, { lines: ["Poiara abc · features: clock\n"], stayOpen: true });
  await openStep(page, /Install the software/);
  await page.getByRole("button", { name: "See what my bot is saying" }).click();
  const log = page.getByRole("log", { name: "Your bot says" });
  await expect(log).toContainText("Poiara abc · features: clock");
  await expect(page.getByRole("button", { name: "Copy" })).toBeVisible();
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(log).not.toContainText("Poiara abc");
});

test("the bot's log is on the Test it step too", async ({ page }) => {
  await fakeBot(page, { lines: ["hello from the bot\r\n"], stayOpen: true });
  await openStep(page, /Test it/);
  await page.getByRole("button", { name: "See what my bot is saying" }).click();
  await expect(page.getByRole("log", { name: "Your bot says" })).toContainText("hello from the bot");
});

test("unplugging shows how to reconnect", async ({ page }) => {
  await fakeBot(page, { lines: ["one line\n"] });
  await openStep(page, /Install the software/);
  const button = page.getByRole("button", { name: "See what my bot is saying" });
  await button.click();
  const log = page.getByRole("log", { name: "Your bot says" });
  await expect(log).toContainText("one line");
  await expect(log).toContainText("The bot disconnected. Plug it back in and press See what my bot is saying.");
  await expect(button).toBeEnabled();
  await button.click();
  await expect(log.getByText("one line")).toHaveCount(2);
  expect(await page.evaluate(() => (window as unknown as { __poiaraOpens: number }).__poiaraOpens)).toBe(2);
});

test("a busy port says so", async ({ page }) => {
  await fakeBot(page, { lines: [], busy: true });
  await openStep(page, /Install the software/);
  await page.getByRole("button", { name: "See what my bot is saying" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Close other apps or tabs using the bot's USB port, then try again." })).toBeVisible();
  await expect(page.getByRole("button", { name: "See what my bot is saying" })).toBeEnabled();
});

test("test step shows fixes for a No", async ({ page }) => {
  await designDeskBot(page);
  await page.getByRole("button", { name: "Build guide" }).click();
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: /Test it/ }).click();
  await page.getByRole("button", { name: "No" }).first().click();
  await expect(page.getByText(/check the screen's wires/i)).toBeVisible();
});

test("install writes the three firmware images and the settings, never nvs", async ({ page }) => {
  test.skip(!hasFirmware, "run npm run firmware:build first");
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "serial", { get: () => ({}), configurable: true });
    const w = window as unknown as { __poiaraWrites: number[]; __poiaraTestLoader: unknown };
    w.__poiaraWrites = [];
    w.__poiaraTestLoader = () => ({
      main: async () => "ESP32-S3",
      readFlash: async (_addr: number, size: number) => new Uint8Array(size).fill(0xff),
      writeFlash: async (o: { fileArray: { address: number }[] }) => { for (const f of o.fileArray) w.__poiaraWrites.push(f.address); },
      after: async () => {},
      disconnect: async () => {},
    });
  });
  await designDeskBot(page);
  await page.getByRole("button", { name: "Build guide" }).click();
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: /Install the software/ }).click();
  await expect(page.getByText("This replaces settings changed on the bot.")).toBeVisible();
  await page.getByRole("button", { name: "Install to my bot" }).click();
  await expect(page.getByText(/Done\. The bot is restarting/)).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __poiaraWrites: number[] }).__poiaraWrites)).toEqual([0x0, 0x8000, 0x10000, 0x310000]);
});

test("after Install, the bot's log opens by itself", async ({ page }) => {
  test.skip(!hasFirmware, "run npm run firmware:build first");
  await fakeBot(page, { lines: ["Poiara abc · body rounded-cube\n"], stayOpen: true });
  await page.addInitScript(() => {
    (window as unknown as { __poiaraTestLoader: unknown }).__poiaraTestLoader = () => ({
      main: async () => "ESP32-S3",
      readFlash: async (_addr: number, size: number) => new Uint8Array(size).fill(0xff), // a new, blank board: a read that fails now stops the install once
      writeFlash: async () => {},
      after: async () => {},
      disconnect: async () => {},
    });
  });
  await openStep(page, /Install the software/);
  await page.getByRole("button", { name: "Install to my bot" }).click();
  await expect(page.getByText(/Done\. The bot is restarting/)).toBeVisible();
  await expect(page.getByRole("log", { name: "Your bot says" })).toContainText("Poiara abc · body rounded-cube");
});

test("leaving the step while the port opens doesn't leave it stuck open", async ({ page }) => {
  await fakeBot(page, { lines: ["still here\n"], stayOpen: true, openDelay: 1500 });
  await openStep(page, /Install the software/);
  await page.getByRole("button", { name: "See what my bot is saying" }).click();
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: /Test it/ }).click();
  await page.waitForTimeout(2000);
  await page.getByRole("button", { name: "See what my bot is saying" }).click();
  await expect(page.getByRole("log", { name: "Your bot says" })).toContainText("still here");
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});

test("with several allowed ports, the button lets you pick", async ({ page }) => {
  await fakeBot(page, [{ lines: [], busy: true }, { lines: ["the right bot\n"], stayOpen: true }]);
  await openStep(page, /Install the software/);
  await page.getByRole("button", { name: "See what my bot is saying" }).click();
  await expect(page.getByRole("log", { name: "Your bot says" })).toContainText("the right bot");
});

test("after Install, a board still restarting is retried quietly", async ({ page }) => {
  test.skip(!hasFirmware, "run npm run firmware:build first");
  await fakeBot(page, { lines: ["Poiara abc · body rounded-cube\n"], stayOpen: true, failOpens: 1 });
  await page.addInitScript(() => {
    (window as unknown as { __poiaraTestLoader: unknown }).__poiaraTestLoader = () => ({
      main: async () => "ESP32-S3",
      readFlash: async (_addr: number, size: number) => new Uint8Array(size).fill(0xff), // a new, blank board: a read that fails now stops the install once
      writeFlash: async () => {},
      after: async () => {},
      disconnect: async () => {},
    });
  });
  await openStep(page, /Install the software/);
  await page.getByRole("button", { name: "Install to my bot" }).click();
  await expect(page.getByText(/Done\. The bot is restarting/)).toBeVisible();
  await expect(page.getByRole("log", { name: "Your bot says" })).toContainText("Poiara abc · body rounded-cube");
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});

test("test answers persist, and Done is closed while any answer is No", async ({ page }) => {
  await designDeskBot(page);
  await page.getByRole("button", { name: "Build guide" }).click();
  const rail = page.getByRole("navigation", { name: "Guide steps" });
  await rail.getByRole("button", { name: /Test it/ }).click();
  await page.getByRole("button", { name: "No" }).first().click();
  await expect(page.getByText(/check the screen's wires/i)).toBeVisible();
  await expect(page.getByLabel("Done")).toBeDisabled();
  await rail.getByRole("button", { name: /Check your kit/ }).click();
  await expect(page.getByRole("heading", { name: "Check your kit" })).toBeVisible();
  await rail.getByRole("button", { name: /Test it/ }).click();
  await expect(page.getByText(/check the screen's wires/i)).toBeVisible();
  await expect(page.getByLabel("Done")).toBeDisabled();
  await page.getByRole("button", { name: "Yes" }).first().click();
  await expect(page.getByLabel("Done")).toBeEnabled();
});

test("a ticked Test step turns unticked and disabled while an answer is No", async ({ page }) => {
  await designDeskBot(page);
  await page.getByRole("button", { name: "Build guide" }).click();
  await page.getByRole("navigation", { name: "Guide steps" }).getByRole("button", { name: /Test it/ }).click();
  await page.getByLabel("Done").check();
  await expect(page.getByLabel("Done")).toBeChecked();
  await page.getByRole("button", { name: "No" }).first().click();
  await expect(page.getByLabel("Done")).not.toBeChecked();
  await expect(page.getByLabel("Done")).toBeDisabled();
  await page.getByRole("button", { name: "Yes" }).first().click();
  await expect(page.getByLabel("Done")).toBeEnabled();
});

test("a ticked step whose text changed shows as not done, with a notice", async ({ page }) => {
  await designDeskBot(page);
  await page.getByRole("button", { name: "Build guide" }).click();
  const rail = page.getByRole("navigation", { name: "Guide steps" });
  await rail.getByRole("button", { name: /Wire the screen/ }).click();
  await page.getByLabel("Done").check();
  await expect(page.getByText("This step changed since you ticked it.")).toHaveCount(0);
  // Corrupt the saved stamp, as a design change would, and reload.
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) {
      const v = localStorage.getItem(k);
      if (!v || !v.includes('"stamps"')) continue;
      localStorage.setItem(k, v.replace(/("stamps":\{[^}]*\})/, (m) => m.replace(/:"[0-9a-f]{8}"/g, ':"00000000"')));
    }
  });
  await page.reload();
  await expect(page.getByText("This step changed since you ticked it.")).toBeVisible();
  await expect(page.getByLabel("Done")).not.toBeChecked();
});
