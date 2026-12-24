import type { FlashOptions } from "esptool-js";
import { md5Hex } from "@/firmware/md5";
import { checkRelease, UPDATED } from "@/release/check";
import { PICK_PORT } from "./ports";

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
  if (name === "NotFoundError" || /no port selected/i.test(msg)) hint = `Pick the port that appears when you plug the bot in. ${PICK_PORT}`;
  else if (/timeout|failed to connect|wrong boot mode/i.test(msg)) hint = "Hold BOOT, tap RESET, release BOOT, then retry.";
  else if (/couldn'?t find|no device|not found|unable to open|busy|in use/i.test(msg)) hint = "Try another USB cable — some only charge — and close any other app using the port.";
  return new FlashError(msg, hint);
}

type LoaderLike = {
  /** Connects, and gives the chip's description ("ESP32-S3 (QFN56) (revision v0.2)"). */
  main: () => Promise<string>;
  readFlash: (addr: number, size: number) => Promise<Uint8Array>;
  writeFlash: (o: Pick<FlashOptions, "fileArray" | "reportProgress"> & Partial<FlashOptions>) => Promise<void>;
  after: () => Promise<void>;
  disconnect: () => Promise<void>;
  /** The chip's MAC, in any usual form. Optional: a loader without it still installs. */
  mac?: () => Promise<string>;
  /** The size of the flash chip, or null when its id is not a known one. Optional. */
  flashBytes?: () => Promise<number | null>;
  /** The MD5 of what the flash holds there, as 32 hex digits. Optional: without it a write is not checked. */
  md5?: (addr: number, size: number) => Promise<string>;
};
export type Deps = { requestPort: () => Promise<SerialPort>; makeLoader: (port: SerialPort) => LoaderLike | Promise<LoaderLike> };

type TestHook = { __poiaraTestLoader?: () => LoaderLike };

/**
 * The installer and what it needs for this board's chip, which would otherwise load in the middle of an install. The
 * install step asks for it when it opens: a page that stays open for days has it before a new release takes it away.
 */
export async function loadInstaller(): Promise<typeof import("esptool-js")> {
  try {
    const esptool = await import("esptool-js");
    await esptool.getStubJsonByChipName("ESP32-S3", 0);
    return esptool;
  } catch {
    throw new FlashError("The installer couldn't load.", (await checkRelease()) ? UPDATED : "Check your connection, then try again. Nothing was written.");
  }
}

async function defaultDeps(): Promise<Deps> {
  // End-to-end tests install a fake loader here (no USB in a test browser). Unset in real use.
  const hook = (globalThis as TestHook).__poiaraTestLoader;
  if (hook) return { requestPort: async () => ({}) as SerialPort, makeLoader: () => hook() };
  const { ESPLoader, Transport } = await loadInstaller();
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
        flashBytes: async () => {
          const size = await loader.detectFlashSize();
          const bytes = size ? loader.flashSizeBytes(size as Parameters<typeof loader.flashSizeBytes>[0]) : 0;
          return bytes > 0 ? bytes : null;
        },
        md5: (addr, size) => loader.flashMd5sum(addr, size),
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
  /** The loader's description of the chip, or null when it gave none. */
  chip: string | null;
  /** The size of the flash, or null when the loader can't tell. Never throws. */
  flashBytes(): Promise<number | null>;
};

/**
 * Reads back the MD5 of every region that was written. True when all match, false when the loader can't tell.
 * Throws when a region holds something else. The installer pads each image to 4 bytes with 0xFF; so does this.
 */
async function readBack(loader: LoaderLike, images: FlashImage[]): Promise<boolean> {
  if (!loader.md5) return false;
  for (const { data, address } of images) {
    const written = new Uint8Array(Math.ceil(data.length / 4) * 4).fill(0xff);
    written.set(data);
    const found = await loader.md5(address, written.length).catch(() => "");
    if (!/^[0-9a-f]{32}$/i.test(found)) return false;
    if (found.toLowerCase() !== md5Hex(written)) throw new FlashError(`The flash at 0x${address.toString(16)} does not match.`, "What the bot holds is not what was sent, so the install is not complete. Try another USB cable or port, then install again.");
  }
  return true;
}

/**
 * Writes each image at its address (one connection), reads the result back, then resets the board. Progress is over
 * all bytes. Given a function instead of images, it's called once connected, before writing, so it can read the bot
 * first, and refuse it by throwing. `checked`: every region was read back and matches.
 */
export async function flash(plan: FlashImage[] | ((io: FlashIO) => Promise<FlashImage[]>), onProgress: (pct: number) => void, deps?: Deps): Promise<{ checked: boolean }> {
  const d = deps ?? (await defaultDeps());
  let loader: LoaderLike | null = null;
  try {
    const port = await d.requestPort();
    loader = await d.makeLoader(port);
    const chip = (await loader.main()) || null;
    const l = loader;
    const images = typeof plan === "function" ? await plan({ chip, readFlash: async (addr, size) => l.readFlash(addr, size), mac: async () => (await l.mac?.().catch(() => null)) ?? null, flashBytes: async () => (await l.flashBytes?.().catch(() => null)) ?? null }) : plan;
    const total = images.reduce((a, i) => a + i.data.length, 0) || 1;
    const before = images.map((_, i) => images.slice(0, i).reduce((a, x) => a + x.data.length, 0));
    await loader.writeFlash({
      fileArray: images.map((i) => ({ data: i.data, address: i.address })),
      reportProgress: (i, written) => onProgress(Math.round(((before[i] + written) / total) * 100)),
    } as Pick<FlashOptions, "fileArray" | "reportProgress">);
    onProgress(100);
    const checked = await readBack(loader, images);
    await loader.after();
    return { checked };
  } catch (e) {
    throw e instanceof FlashError ? e : explainFlashError(e);
  } finally {
    await loader?.disconnect().catch(() => {});
  }
}
