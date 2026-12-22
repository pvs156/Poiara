/**
 * Shared helpers for the V1 streams' end-to-end specs (tests/e2e/v1/<id>.spec.ts). Frozen: a stream that needs
 * another helper keeps it in its own spec.
 */
import type { Page } from "@playwright/test";
import { build } from "esbuild";
import path from "node:path";
import type { ProjectDoc } from "../../../src/model/project";
import type { Hello } from "../../../src/flash/deviceLink";

/** The keys the app keeps in localStorage. */
export const KEYS = {
  designs: "poiara.designs.v1",
  ui: "poiara.ui.v1",
  chat: "poiara.chat.v1",
  history: "poiara.history.v1",
  inventory: "poiara.inventory.v1",
  workshop: "poiara.workshop.v1",
  devices: "poiara.devices.v1",
} as const;

/** A first visit: the design tool with nothing saved. */
export async function fresh(page: Page): Promise<void> {
  await page.goto("/make");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
}

/**
 * Opens the design tool on `doc` as the one saved design, as if it had been made earlier. Returns its id.
 * Other saved designs and the chat are cleared; the browser stores (inventory, history, …) are left as they are.
 */
export async function seedDesign(page: Page, doc: ProjectDoc, opts: { id?: string; name?: string | null; tab?: string } = {}): Promise<string> {
  const id = opts.id ?? "seeded-design";
  const now = new Date().toISOString();
  const designs = { state: { designs: [{ id, name: opts.name ?? null, doc, updatedAt: now, baseUpdatedAt: null, dirty: false }], openId: id }, version: 0 };
  const ui = { state: { tab: opts.tab ?? "bot", chatOpen: true, mode: "design" }, version: 0 };
  await page.goto("/make");
  await page.evaluate(
    ([keys, d, u]) => {
      localStorage.setItem(keys.designs, d);
      localStorage.setItem(keys.ui, u);
      localStorage.removeItem(keys.chat);
    },
    [KEYS, JSON.stringify(designs), JSON.stringify(ui)] as const,
  );
  await page.reload();
  return id;
}

/** Puts `value` under a store's localStorage key (one of KEYS, or any other) and reloads, so the store reads it. */
export async function seedStore(page: Page, key: string, value: unknown): Promise<void> {
  if (page.url() === "about:blank") await page.goto("/make");
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify(value)] as const);
  await page.reload();
}

let fakeDeviceBundle: Promise<string> | null = null;
/** src/flash/fakeDevice.ts as one script that defines window.__poiaraFakeDevice. */
function bundleFakeDevice(): Promise<string> {
  fakeDeviceBundle ??= build({
    entryPoints: [path.resolve(__dirname, "../../../src/flash/fakeDevice.ts")],
    bundle: true,
    write: false,
    format: "iife",
    globalName: "__poiaraFakeDevice",
    platform: "browser",
    logLevel: "silent",
    // Playwright may run an init script inside a function, where the bundle's `var` would not be a global.
  }).then((r) => `${r.outputFiles[0].text}\n;window.__poiaraFakeDevice = __poiaraFakeDevice;`);
  return fakeDeviceBundle;
}

/** A command's reply: a plain value sent as it is, or a function of the request's arguments. */
export type FakeReply = unknown | ((args: unknown) => unknown);

/**
 * Plugs a fake bot into the page: Web Serial appears to exist, and the one allowed port answers the device link
 * (src/flash/fakeDevice.ts, through the `__poiaraTestSerial` hook). Call it before the page loads.
 *
 * `handlers` maps a command to its reply. A function is sent to the page as source, so it must not use anything
 * from outside itself. `hello` and `ping` are answered unless you replace them.
 * In the page, `window.__poiaraFake` is the port: `.emit(name, data)`, `.print(line)`, `.unplug()`, `.handlers`.
 */
export async function useFakeDevice(page: Page, handlers: Record<string, FakeReply> = {}, opts: { hello?: Partial<Hello>; log?: string[]; readOnly?: boolean } = {}): Promise<void> {
  const sources = Object.entries(handlers).map(([cmd, h]) => [cmd, typeof h === "function" ? { fn: h.toString() } : { value: h }] as const);
  await page.addInitScript({ content: await bundleFakeDevice() });
  await page.addInitScript(
    ([list, options]) => {
      Object.defineProperty(Navigator.prototype, "serial", { get: () => ({}), configurable: true });
      const w = window as unknown as { __poiaraFakeDevice: { fakeSerialPort: (h: Record<string, (a: unknown) => unknown>, o: unknown) => unknown }; __poiaraTestSerial: unknown; __poiaraFake: unknown };
      const made: Record<string, (a: unknown) => unknown> = {};
      for (const [cmd, h] of list) made[cmd] = "fn" in h ? ((0, eval)(`(${h.fn})`) as (a: unknown) => unknown) : () => h.value;
      w.__poiaraFake = w.__poiaraFakeDevice.fakeSerialPort(made, options);
      w.__poiaraTestSerial = w.__poiaraFake;
    },
    [sources, opts] as const,
  );
}
