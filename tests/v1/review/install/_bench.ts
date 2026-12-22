/** A board on the installer's cable, and a small firmware to download. */
import { vi } from "vitest";
import { act } from "react";
import { EMPTY_DEVICES } from "@/devices/types";
import { sha256Hex } from "@/firmware/manifest";
import { decodeSettings } from "@/firmware/settings";
import { useDevices } from "@/stores/devices";
import { useInstalling } from "@/ui/robots/installing";
import { prepareBrowser } from "../../_kit/screens";

const g = globalThis as Record<string, unknown>;
const BIN = new Uint8Array([1, 2, 3, 4]);
const SETTINGS = 0x310000;

export const flashed = { writes: 0, settings: null as Uint8Array | null };
export const written = () => decodeSettings(flashed.settings!)!;

/** Plugs in the robot with this MAC. `breaks`: the write stops halfway. */
export function plugIn(mac: string, breaks = false) {
  g.__poiaraTestLoader = () => ({
    main: async () => "ESP32-S3",
    readFlash: async (_a: number, n: number) => new Uint8Array(n).fill(0xff),
    writeFlash: async (o: { fileArray: { data: Uint8Array; address: number }[] }) => {
      flashed.writes++;
      if (breaks) throw new Error("The device has been lost.");
      flashed.settings = o.fileArray.find((f) => f.address === SETTINGS)!.data;
    },
    after: async () => {},
    disconnect: async () => {},
    mac: async () => mac,
  });
}

/** A browser that can install, with no robots in its list. */
export async function setUp() {
  prepareBrowser();
  Object.defineProperty(navigator, "serial", { value: {}, configurable: true });
  const sha256 = await sha256Hex(BIN);
  const images = [["bootloader", 0], ["partitions", 0x8000], ["app", 0x10000]].map(([name, offset]) => ({ name, offset, file: `v/${name}.bin`, sha256 }));
  const manifest = { version: "abc1234", coreVersion: "3", builtAt: "x", settingsOffset: SETTINGS, sourceFiles: ["ident_core.h"], images };
  vi.stubGlobal("fetch", async (u: string) => (String(u).endsWith("manifest.json") ? new Response(JSON.stringify(manifest)) : new Response(BIN)));
  Object.assign(flashed, { writes: 0, settings: null });
  useDevices.getState().setData(EMPTY_DEVICES);
  useInstalling.setState(useInstalling.getInitialState());
}

export function tearDown() {
  vi.unstubAllGlobals();
  delete g.__poiaraTestLoader;
  delete (navigator as unknown as { serial?: unknown }).serial;
}

export const button = (host: Element, name: string | RegExp) => [...host.querySelectorAll("button")].find((b) => (typeof name === "string" ? b.textContent === name : name.test(b.textContent ?? ""))) as HTMLButtonElement;

/** Waits until no install runs any more. */
export async function settled() {
  for (let i = 0; i < 400 && useInstalling.getState().on; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
  if (useInstalling.getState().on) throw new Error("the install did not end");
}
