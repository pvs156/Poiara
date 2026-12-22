import type { FlashOptions } from "esptool-js";

export class FlashError extends Error {
  constructor(message: string, public hint: string) {
    super(message);
  }
}

export function canFlash(nav: Navigator | undefined = typeof navigator === "undefined" ? undefined : navigator): { ok: boolean; reason?: string } {
  if (nav && "serial" in nav && (nav as Navigator & { serial?: unknown }).serial) return { ok: true };
  return { ok: false, reason: "Installing from the browser needs Chrome or Edge on a computer. You can still download the firmware file." };
}

export function explainFlashError(err: unknown): FlashError {
  const msg = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : "";
  let hint = "Unplug the bot, plug it back in, and try again.";
  if (name === "NotFoundError" || /no port selected/i.test(msg)) hint = "Pick the port that appears when you plug the bot in (often “USB JTAG/serial” or “CP210x”).";
  else if (/timeout|failed to connect|wrong boot mode/i.test(msg)) hint = "Hold BOOT, tap RESET, release BOOT, then retry.";
  else if (/couldn'?t find|no device|not found|unable to open|busy|in use/i.test(msg)) hint = "Try another USB cable — some only charge — and close any other app using the port.";
  return new FlashError(msg, hint);
}

type LoaderLike = {
  main: () => Promise<string>;
  readFlash: (addr: number, size: number) => Promise<Uint8Array>;
  writeFlash: (o: Pick<FlashOptions, "fileArray" | "reportProgress"> & Partial<FlashOptions>) => Promise<void>;
  after: () => Promise<void>;
  disconnect: () => Promise<void>;
  /** The chip's MAC, in any usual form. Optional: a loader without it still installs. */
  mac?: () => Promise<string>;
};
export type Deps = { requestPort: () => Promise<SerialPort>; makeLoader: (port: SerialPort) => LoaderLike | Promise<LoaderLike> };

type TestHook = { __poiaraTestLoader?: () => LoaderLike };

async function defaultDeps(): Promise<Deps> {
  // End-to-end tests install a fake loader here (no USB in a test browser). Unset in real use.
  const hook = (globalThis as TestHook).__poiaraTestLoader;
  if (hook) return { requestPort: async () => ({}) as SerialPort, makeLoader: () => hook() };
  const { ESPLoader, Transport } = await import("esptool-js");
  return {
    requestPort: () => (navigator as Navigator & { serial: { requestPort: () => Promise<SerialPort> } }).serial.requestPort(),
    makeLoader: (port) => {
      const transport = new Transport(port, false);
      const loader = new ESPLoader({ transport, baudrate: 921600, romBaudrate: 115200 } as ConstructorParameters<typeof ESPLoader>[0]);
      return {
        main: () => loader.main(),
        readFlash: (addr, size) => loader.readFlash(addr, size),
        writeFlash: (o) => loader.writeFlash({ flashSize: "keep", flashMode: "keep", flashFreq: "keep", eraseAll: false, compress: true, ...o } as FlashOptions),
        after: () => loader.after(),
        disconnect: () => transport.disconnect(),
        mac: () => loader.chip.readMac(loader),
      };
    },
  };
}

export type FlashImage = { data: Uint8Array; address: number };
/** What a write plan can do on the open connection before anything is written. */
export type FlashIO = {
  readFlash(addr: number, size: number): Promise<Uint8Array>;
  /** The chip's MAC as the loader gives it, or null when it can't tell. Never throws. */
  mac(): Promise<string | null>;
};

/**
 * Writes each image at its address (one connection), then resets the board. Progress is over all bytes.
 * Given a function instead of images, it's called once connected, before writing, so it can read the bot first.
 */
export async function flash(plan: FlashImage[] | ((io: FlashIO) => Promise<FlashImage[]>), onProgress: (pct: number) => void, deps?: Deps): Promise<void> {
  const d = deps ?? (await defaultDeps());
  let loader: LoaderLike | null = null;
  try {
    const port = await d.requestPort();
    loader = await d.makeLoader(port);
    await loader.main();
    const l = loader;
    const images = typeof plan === "function" ? await plan({ readFlash: (addr, size) => l.readFlash(addr, size), mac: async () => (await l.mac?.().catch(() => null)) ?? null }) : plan;
    const total = images.reduce((a, i) => a + i.data.length, 0) || 1;
    const before = images.map((_, i) => images.slice(0, i).reduce((a, x) => a + x.data.length, 0));
    await loader.writeFlash({
      fileArray: images.map((i) => ({ data: i.data, address: i.address })),
      reportProgress: (i, written) => onProgress(Math.round(((before[i] + written) / total) * 100)),
    } as Pick<FlashOptions, "fileArray" | "reportProgress">);
    onProgress(100);
    await loader.after();
  } catch (e) {
    throw e instanceof FlashError ? e : explainFlashError(e);
  } finally {
    await loader?.disconnect().catch(() => {});
  }
}
