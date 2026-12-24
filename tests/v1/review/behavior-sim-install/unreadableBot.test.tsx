// @vitest-environment jsdom
/** A bot whose settings can't be read before an install: nothing is replaced until the person has been told what would be. */
import { act } from "react";
import { afterEach, beforeEach, it, expect, vi } from "vitest";

vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));

import { EMPTY_DEVICES } from "@/devices/types";
import { sha256Hex } from "@/firmware/manifest";
import { decodeSettings, encodeSettings, settingsFor } from "@/firmware/settings";
import { useDevices } from "@/stores/devices";
import { InstallPanel } from "@/ui/robots/InstallPanel";
import { useInstalling } from "@/ui/robots/installing";
import { click, mount, type Mounted } from "../../_kit/render";
import { openDesign, prepareBrowser } from "../../_kit/screens";
import { KEY, POD } from "../../i/fixtures";

const g = globalThis as Record<string, unknown>;
const BIN = new Uint8Array([1, 2, 3]);
let m: Mounted;
let written: { address: number; data: Uint8Array }[];
let readable: boolean;
let mac: string;
const alertText = () => m.host.querySelector('[role="alert"]')?.textContent ?? "";
const settings = () => decodeSettings(written.find((w) => w.address === 0x310000)!.data)!;
async function install() {
  await click([...m.host.querySelectorAll("button")].find((b) => /Install to my bot|Install again/.test(b.textContent ?? "")));
  for (let i = 0; i < 200 && useInstalling.getState().on; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
  expect(useInstalling.getState().on).toBe(false);
}

beforeEach(async () => {
  prepareBrowser();
  Object.defineProperty(navigator, "serial", { value: {}, configurable: true });
  const sha256 = await sha256Hex(BIN);
  const images = [["bootloader", 0], ["partitions", 0x8000], ["app", 0x10000]].map(([name, offset]) => ({ name, offset, file: `v/${name}.bin`, sha256 }));
  vi.stubGlobal("fetch", async (u: string) => (String(u).endsWith("manifest.json") ? new Response(JSON.stringify({ version: "abc1234", coreVersion: "3", builtAt: "x", settingsOffset: 0x310000, sourceFiles: ["ident_core.h"], images })) : new Response(BIN)));
  written = [];
  readable = false;
  mac = "a0:b1:c2:d3:e4:f5";
  const has = encodeSettings({ ...settingsFor(POD), name: "Rosie", blink: 9, device: KEY });
  g.__poiaraTestLoader = () => ({
    main: async () => "ESP32-S3",
    readFlash: async () => {
      if (!readable) throw new Error("read timeout");
      return has;
    },
    writeFlash: async (o: { fileArray: typeof written }) => void written.push(...o.fileArray),
    after: async () => {},
    disconnect: async () => {},
    mac: async () => mac,
  });
  useDevices.getState().setData(EMPTY_DEVICES);
  useInstalling.setState(useInstalling.getInitialState());
  openDesign(POD);
  m = await mount(<InstallPanel />);
  await click(m.host.querySelector(".fw-keep input"));
});
afterEach(async () => {
  await m.unmount();
  vi.unstubAllGlobals();
  delete g.__poiaraTestLoader;
  delete (navigator as unknown as { serial?: unknown }).serial;
});

it("stops before anything is written, and says what installing anyway replaces", async () => {
  await install();
  expect(written.map((w) => w.address)).toEqual([]);
  expect(useDevices.getState().data.pending).toBeNull();
  expect(alertText()).toContain("Nothing was written.");
  expect(alertText()).toContain("couldn't be read");
  expect(alertText()).toContain("replaces the bot's key and what was changed on the bot");
});
it("read on the next try, the bot keeps its key and its own settings", async () => {
  await install();
  readable = true;
  await install();
  expect(alertText()).toBe("");
  expect(settings()).toMatchObject({ name: "Rosie", blink: 9, device: KEY });
});
it("a bot that still can't be read is installed on the second press", async () => {
  await install();
  await install();
  expect(alertText()).toBe("");
  expect(settings().device).toBeUndefined();
});
it("another bot that can't be read is asked about again", async () => {
  await install();
  mac = "a0:b1:c2:d3:0a:1b";
  await install();
  expect(written.map((w) => w.address)).toEqual([]);
  expect(alertText()).toContain("couldn't be read");
});
