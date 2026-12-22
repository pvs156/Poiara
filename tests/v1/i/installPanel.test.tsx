// @vitest-environment jsdom
/** The install step: what a finished install records and announces, and that a failed one does neither. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";

const events = vi.hoisted(() => [] as { designId: string; mac: string | null; snapshot: unknown; revision: string; firmwareVersion: string; timeZone: string; at: string }[]);
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));
vi.mock("@/ui/ext/streams/b", () => ({ ext: { on: { "install:succeeded": (p: (typeof events)[number]) => events.push(p) } } }));

import { InstallPanel } from "@/ui/robots/InstallPanel";
import { useInstalling } from "@/ui/robots/installing";
import { useDevices } from "@/stores/devices";
import { EMPTY_DEVICES } from "@/devices/types";
import { useProject } from "@/model/store";
import { sha256Hex } from "@/firmware/manifest";
import { decodeSettings } from "@/firmware/settings";
import { designSnapshot, revisionOf } from "@/model/v1/revision";
import { mount, click, change, type Mounted } from "../_kit/render";
import { openDesign, prepareBrowser } from "../_kit/screens";
import { LONDON, MAC_A, MAC_B, POD, robot } from "./fixtures";

const g = globalThis as Record<string, unknown>;
const BIN = new Uint8Array([1, 2, 3]);
let written: { address: number; data: Uint8Array }[] = [];
let hold: Promise<void> | null = null;
const settingsWritten = () => decodeSettings(written.find((w) => w.address === 0x310000)!.data)!;
/** Plugs in a board for the installer. */
const board = (over: object = {}) => {
  g.__poiaraTestLoader = () => ({
    main: async () => "ESP32-S3",
    readFlash: async (_a: number, n: number) => new Uint8Array(n).fill(0xff),
    writeFlash: async (o: { fileArray: typeof written }) => {
      if (hold) await hold;
      written.push(...o.fileArray);
    },
    after: async () => {},
    disconnect: async () => {},
    mac: async () => "a0:b1:c2:d3:e4:f5",
    ...over,
  });
};
let m: Mounted;
const text = () => m.host.textContent ?? "";
const until = async (ok: () => boolean) => {
  for (let i = 0; i < 200 && !ok(); i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
  expect(ok()).toBe(true);
};
const install = async () => {
  await click([...m.host.querySelectorAll("button")].find((b) => /Install to my bot|install again/.test(b.textContent ?? "")));
  await until(() => !text().includes("Installing…"));
};

beforeEach(async () => {
  prepareBrowser();
  Object.defineProperty(navigator, "serial", { value: {}, configurable: true });
  const sha256 = await sha256Hex(BIN);
  const images = [["bootloader", 0], ["partitions", 0x8000], ["app", 0x10000]].map(([name, offset]) => ({ name, offset, file: `v/${name}.bin`, sha256 }));
  vi.stubGlobal("fetch", async (u: string) => (String(u).endsWith("manifest.json") ? new Response(JSON.stringify({ version: "abc1234", coreVersion: "3", builtAt: "x", settingsOffset: 0x310000, sourceFiles: ["ident_core.h"], images })) : new Response(BIN)));
  written = [];
  hold = null;
  events.length = 0;
  useDevices.getState().setData(EMPTY_DEVICES);
  useInstalling.setState(useInstalling.getInitialState());
  openDesign(POD);
  useProject.getState().rename(useProject.getState().openId, "Clocky");
  board();
  m = await mount(<InstallPanel />);
});
afterEach(async () => {
  await m.unmount();
  vi.unstubAllGlobals();
  delete g.__poiaraTestLoader;
  delete (navigator as unknown as { serial?: unknown }).serial;
});

describe("an install that succeeds", () => {
  it("adds the robot with the installed design, names it after the design, and announces it once", async () => {
    const { project, openId } = useProject.getState();
    await install();
    expect(text()).toContain("Done. The bot is restarting — go to the next step.");
    expect(text()).toContain("Saved in My robots as Clocky (E4F5).");
    const [r, ...rest] = useDevices.getState().data.devices;
    expect(rest).toEqual([]);
    expect(r).toMatchObject({ mac: MAC_A, nickname: "Clocky", designId: openId, installed: { revision: revisionOf(project), snapshot: designSnapshot(project), firmwareVersion: "abc1234" } });
    expect(r.installed!.settings.name).toBe("Clocky");
    expect(settingsWritten().name).toBe("Clocky");
    expect(events).toEqual([{ designId: openId, revision: revisionOf(project), snapshot: designSnapshot(project), at: r.installed!.at, firmwareVersion: "abc1234", mac: MAC_A, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }]);
    expect(useProject.getState().project.installedAt).toBe(r.installed!.at);
  });
  it("records the design as it was at the press, not as it was edited or switched while it ran", async () => {
    const { project, openId } = useProject.getState();
    let go!: () => void;
    hold = new Promise((r) => (go = r));
    await click([...m.host.querySelectorAll("button")].find((b) => b.textContent === "Install to my bot"));
    await change(() => {
      useProject.getState().set({ shell: { ...project.shell, params: { ...project.shell.params, width: project.shell.params.width + 9 } } });
      useProject.getState().newDesign("another one");
    });
    go();
    await until(() => events.length === 1);
    expect(events[0]).toMatchObject({ designId: openId, snapshot: designSnapshot(project), revision: revisionOf(project) });
    expect(useDevices.getState().data.devices[0].installed!.snapshot).toEqual(designSnapshot(project));
  });
  it("reinstalling a known robot keeps its own name, zone, blink and nod, and leaves the other robot alone", async () => {
    const other = robot(MAC_B);
    const own = { name: "Rosie", tz: LONDON, blink: 9, nod: { min: 80, max: 100, every: 60 } };
    await change(() => useDevices.getState().setData({ devices: [robot(MAC_A, POD, { nickname: "Rosie", overrides: own, designId: useProject.getState().openId }), other], pending: null }));
    await install();
    expect(settingsWritten()).toMatchObject(own);
    const list = useDevices.getState().data.devices;
    expect(list).toHaveLength(2);
    expect(list.find((r) => r.mac === MAC_A)).toMatchObject({ nickname: "Rosie", overrides: own });
    expect(list.find((r) => r.mac === MAC_B)).toEqual(other);
  });
  it("the design's own time zone is the one installed and announced", async () => {
    await change(() => useProject.getState().set({ behavior: { timeZone: "Europe/London", rules: [] } }));
    await install();
    expect(settingsWritten().tz).toBe(LONDON);
    expect(events[0].timeZone).toBe("Europe/London");
  });
  it("a loader that can't tell the MAC still installs and announces it, and says the robot was not added", async () => {
    board({ mac: undefined });
    await install();
    expect(text()).toContain("Done.");
    expect(text()).toContain("its ID couldn't be read, so it isn't in My robots yet");
    expect(useDevices.getState().data.devices).toEqual([]);
    expect(events).toMatchObject([{ mac: null }]);
  });
});

describe("an install that fails or is cancelled", () => {
  it.each([
    ["the write fails", { writeFlash: async () => { throw new Error("timeout"); } }],
    ["the board doesn't connect", { main: async () => { throw new Error("Failed to connect"); } }],
    ["the port picker is closed", { main: async () => { throw Object.assign(new Error("No port selected by the user."), { name: "NotFoundError" }); } }],
  ])("%s: nothing is recorded and nothing is announced", async (_what, over) => {
    const before = { devices: [robot(MAC_A, POD, { designId: useProject.getState().openId })], pending: null };
    await change(() => useDevices.getState().setData(before));
    board(over);
    await install();
    expect(m.host.querySelector('[role="alert"]')).not.toBeNull();
    expect(useDevices.getState().data.devices).toEqual(before.devices);
    // Only one that had begun to write leaves something: the note that it did not finish.
    expect(!!useDevices.getState().data.pending).toBe("writeFlash" in over);
    expect(events).toEqual([]);
    expect(useProject.getState().project.installedAt).toBeUndefined();
  });
});
