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
/** One fake bot: the commands it answers, what its `hello` says, and the lines it prints when its port opens. */
export type FakeBot = { handlers?: Record<string, FakeReply>; hello?: Partial<Hello>; log?: string[]; readOnly?: boolean };

/**
 * Plugs a fake bot into the page: Web Serial appears to exist, and the one allowed port answers the device link
 * (src/flash/fakeDevice.ts, through the `__poiaraTestSerial` hook). Call it before the page loads.
 *
 * `handlers` maps a command to its reply. A function is sent to the page as source, so it must not use anything
 * from outside itself. `hello` and `ping` are answered unless you replace them.
 * In the page, `window.__poiaraFake` is the port: `.emit(name, data)`, `.print(line)`, `.unplug()`, `.handlers`.
 *
 * Several bots: `others` plugs in more, after the first. `window.__poiaraFakes` then holds every port, in order
 * (the first is also `__poiaraFake`). `allowed` lists, by position, the bots the browser already allows (default:
 * all of them). `picks` is the position of the bot the browser's port picker returns (default: the last), or null
 * for a picker closed without a choice. With one bot allowed the app uses it without asking; a "choose a robot"
 * press (`connect(true, true)`) opens the picker.
 */
export async function useFakeDevice(
  page: Page,
  handlers: Record<string, FakeReply> = {},
  opts: { hello?: Partial<Hello>; log?: string[]; readOnly?: boolean; others?: FakeBot[]; allowed?: number[]; picks?: number | null } = {},
): Promise<void> {
  const { others = [], allowed, picks, ...first } = opts;
  const bots = [{ ...first, handlers }, ...others].map((b) => ({
    sources: Object.entries(b.handlers ?? {}).map(([cmd, h]) => [cmd, typeof h === "function" ? { fn: h.toString() } : { value: h }] as const),
    options: { hello: b.hello, log: b.log, readOnly: b.readOnly },
  }));
  await page.addInitScript({ content: await bundleFakeDevice() });
  await page.addInitScript(
    ([list, allow, pick]) => {
      Object.defineProperty(Navigator.prototype, "serial", { get: () => ({}), configurable: true });
      const w = window as unknown as { __poiaraFakeDevice: { fakeSerialPort: (h: Record<string, (a: unknown) => unknown>, o: unknown) => unknown }; __poiaraTestSerial: unknown; __poiaraFake: unknown; __poiaraFakes: unknown[] };
      w.__poiaraFakes = list.map((bot) => {
        const made: Record<string, (a: unknown) => unknown> = {};
        for (const [cmd, h] of bot.sources) made[cmd] = "fn" in h ? ((0, eval)(`(${h.fn})`) as (a: unknown) => unknown) : () => h.value;
        return w.__poiaraFakeDevice.fakeSerialPort(made, bot.options);
      });
      w.__poiaraFake = w.__poiaraFakes[0];
      // One bot: the plain form, as before. Several: which are allowed, and which one the picker returns.
      w.__poiaraTestSerial =
        w.__poiaraFakes.length === 1 && allow === null && pick === undefined
          ? w.__poiaraFake
          : { allowed: (allow ?? w.__poiaraFakes.map((_, i) => i)).map((i) => w.__poiaraFakes[i]), picked: pick === null ? null : w.__poiaraFakes[pick ?? w.__poiaraFakes.length - 1] };
    },
    [bots, allowed ?? null, picks] as const,
  );
}
