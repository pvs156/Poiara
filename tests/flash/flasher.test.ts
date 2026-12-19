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

describe("flash", () => {
  it("writes the image at 0x0, reports progress and resets", async () => {
    const calls: string[] = [];
    let seen: { address: number; size: number } | null = null;
    const pct: number[] = [];
    await flash(new Uint8Array(1000), (p) => pct.push(p), {
      requestPort: async () => ({}) as SerialPort,
      makeLoader: () => ({
        main: async () => { calls.push("main"); return "ESP32-S3"; },
        writeFlash: async (o) => {
          seen = { address: o.fileArray[0].address, size: o.fileArray[0].data.length };
          o.reportProgress?.(0, 500, 1000);
          o.reportProgress?.(0, 1000, 1000);
        },
        after: async () => { calls.push("after"); },
        disconnect: async () => { calls.push("disconnect"); },
      }),
    });
    expect(seen).toEqual({ address: 0, size: 1000 });
    expect(pct.at(-1)).toBe(100);
    expect(calls).toEqual(["main", "after", "disconnect"]);
  });
  it("wraps failures in a FlashError with a hint", async () => {
    await expect(
      flash(new Uint8Array(10), () => {}, {
        requestPort: async () => ({}) as SerialPort,
        makeLoader: () => ({ main: async () => { throw new Error("Timeout"); }, writeFlash: async () => {}, after: async () => {}, disconnect: async () => {} }),
      }),
    ).rejects.toBeInstanceOf(FlashError);
  });
});
