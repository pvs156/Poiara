import { describe, it, expect } from "vitest";
import { canFlash, flash, FlashError, explainFlashError } from "@/flash/flasher";

describe("canFlash", () => {
  it("says to use Chrome or Edge when Web Serial is missing", () => {
    const r = canFlash({} as Navigator);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/Chrome or Edge/);
  });
  it("is ok when navigator.serial exists", () => {
    expect(canFlash({ serial: {} } as unknown as Navigator).ok).toBe(true);
  });
});

describe("flash error hints", () => {
  it("timeouts get the BOOT/RESET hint", () => {
    expect(explainFlashError(new Error("Failed to connect with the device: Timeout")).hint).toMatch(/Hold BOOT, tap RESET, release BOOT/);
  });
  it("cancelled port picker gets the pick-a-port hint", () => {
    const e = Object.assign(new Error("No port selected by the user."), { name: "NotFoundError" });
    expect(explainFlashError(e).hint).toMatch(/Pick the port that appears when you plug the bot in/);
  });
  it("no device gets the cable hint", () => {
    expect(explainFlashError(new Error("Couldn't find any device")).hint).toMatch(/another USB cable/);
  });
});

type Loader = Parameters<typeof flash>[2] extends infer D ? D : never;
const fakeDeps = (log: { calls: string[]; files: { address: number; size: number }[] }) => ({
  requestPort: async () => ({}) as SerialPort,
  makeLoader: () => ({
    main: async () => { log.calls.push("main"); return "ESP32-S3"; },
    writeFlash: async (o: { fileArray: { data: Uint8Array; address: number }[]; reportProgress?: (i: number, w: number, t: number) => void }) => {
      for (const [i, f] of o.fileArray.entries()) {
        log.files.push({ address: f.address, size: f.data.length });
        o.reportProgress?.(i, f.data.length, f.data.length);
      }
    },
    after: async () => { log.calls.push("after"); },
    disconnect: async () => { log.calls.push("disconnect"); },
  }),
});

describe("flash", () => {
  it("writes every image at its address, reports progress over all bytes and resets", async () => {
    const log = { calls: [] as string[], files: [] as { address: number; size: number }[] };
    const pct: number[] = [];
    await flash(
      [
        { data: new Uint8Array(100), address: 0x0 },
        { data: new Uint8Array(300), address: 0x10000 },
      ],
      (p) => pct.push(p),
      fakeDeps(log) as unknown as Loader,
    );
    expect(log.files).toEqual([{ address: 0x0, size: 100 }, { address: 0x10000, size: 300 }]);
    expect(pct).toContain(25);
    expect(pct.at(-1)).toBe(100);
    expect(log.calls).toEqual(["main", "after", "disconnect"]);
  });
  it("wraps failures in a FlashError with a hint", async () => {
    await expect(
      flash([{ data: new Uint8Array(10), address: 0 }], () => {}, {
        requestPort: async () => ({}) as SerialPort,
        makeLoader: () => ({ main: async () => { throw new Error("Timeout"); }, readFlash: async () => new Uint8Array(0), writeFlash: async () => {}, after: async () => {}, disconnect: async () => {} }),
      }),
    ).rejects.toBeInstanceOf(FlashError);
  });
});

describe("reading before writing", () => {
  it("reads the settings partition before writing, on the same connection", async () => {
    const calls: string[] = [];
    let ports = 0;
    const deps = {
      requestPort: async () => (ports++, {} as SerialPort),
      makeLoader: () => ({
        main: async () => (calls.push("main"), "ESP32-S3"),
        readFlash: async (addr: number, size: number) => (calls.push(`read 0x${addr.toString(16)} ${size}`), new Uint8Array(size).fill(0xff)),
        writeFlash: async () => void calls.push("write"),
        after: async () => void calls.push("after"),
        disconnect: async () => void calls.push("disconnect"),
      }),
    };
    let seen = 0;
    await flash(
      async (io) => {
        seen = (await io.readFlash(0x310000, 4096)).length;
        return [{ data: new Uint8Array(10), address: 0x310000 }];
      },
      () => {},
      deps as never,
    );
    expect(seen).toBe(4096);
    expect(ports).toBe(1);
    expect(calls).toEqual(["main", "read 0x310000 4096", "write", "after", "disconnect"]);
  });
});
