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
  writeFlash: (o: Pick<FlashOptions, "fileArray" | "reportProgress"> & Partial<FlashOptions>) => Promise<void>;
  after: () => Promise<void>;
  disconnect: () => Promise<void>;
};
type Deps = { requestPort: () => Promise<SerialPort>; makeLoader: (port: SerialPort) => LoaderLike | Promise<LoaderLike> };

async function defaultDeps(): Promise<Deps> {
  const { ESPLoader, Transport } = await import("esptool-js");
  return {
    requestPort: () => (navigator as Navigator & { serial: { requestPort: () => Promise<SerialPort> } }).serial.requestPort(),
    makeLoader: (port) => {
      const transport = new Transport(port, false);
      const loader = new ESPLoader({ transport, baudrate: 921600, romBaudrate: 115200 } as ConstructorParameters<typeof ESPLoader>[0]);
      return {
        main: () => loader.main(),
        writeFlash: (o) => loader.writeFlash({ flashSize: "keep", flashMode: "keep", flashFreq: "keep", eraseAll: false, compress: true, ...o } as FlashOptions),
        after: () => loader.after(),
        disconnect: () => transport.disconnect(),
      };
    },
  };
}

/** Flash a merged ESP32-S3 image (bootloader + partitions + app) at offset 0x0, then reset the board. */
export async function flash(bin: Uint8Array, onProgress: (pct: number) => void, deps?: Deps): Promise<void> {
  const d = deps ?? (await defaultDeps());
  let loader: LoaderLike | null = null;
  try {
    const port = await d.requestPort();
    loader = await d.makeLoader(port);
    await loader.main();
    await loader.writeFlash({
      fileArray: [{ data: bin, address: 0x0 }],
      reportProgress: (_i, written, total) => onProgress(Math.round((written / total) * 100)),
    });
    onProgress(100);
    await loader.after();
  } catch (e) {
    throw explainFlashError(e);
  } finally {
    await loader?.disconnect().catch(() => {});
  }
}
