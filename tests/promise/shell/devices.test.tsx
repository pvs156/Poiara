// @vitest-environment jsdom
/** Gap 14, the second week: move the reminder, see one change with the hardware unchanged, update, and go back. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createHash } from "node:crypto";

const spy = vi.hoisted(() => ({ manifest: null as unknown }));
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: { manifest: spy.manifest }, state: "ready" }), loadFirmware: async () => null }));

import { MyBots } from "@/ui/MyBots";
import { MyRobots } from "@/ui/robots/MyRobots";
import { Recovery } from "@/ui/robots/Recovery";
import { DeviceNote } from "@/ui/shell/ProjectDevices";
import { useInstalling } from "@/ui/robots/installing";
import { useDevices } from "@/stores/devices";
import { EMPTY_DEVICES } from "@/devices/types";
import { decodeSettings, encodeSettings, settingsFor } from "@/firmware/settings";
import { sha256Hex } from "@/firmware/manifest";
import { fakeSerialPort } from "@/flash/fakeDevice";
import { releaseLink } from "@/flash/linkSession";
import { useProject } from "@/model/store";
import type { ProjectDoc } from "@/model/project";
import { designSnapshot, revisionOf } from "@/model/v1/revision";
import { designWith } from "../../v1/_kit/docs";
import { change, click, mount, type Mounted } from "../../v1/_kit/render";
import { openDesign } from "../../v1/_kit/screens";
import { AT, KEY, MAC_A, NYC, robot, settingsOf } from "../../v1/i/fixtures";

const g = globalThis as Record<string, unknown>;
const rules = (time: string) => ({ timeZone: "America/New_York", rules: [{ id: "stretch", on: true, when: { kind: "at" as const, time, days: [1, 2, 3, 4, 5] }, do: [{ kind: "message" as const, text: "Stretch" }] }] });
const THREE: ProjectDoc = { ...designWith(["clock", "face"], "retro-tv", "a stretch tv"), layout: "zones", behavior: rules("15:00") };
const flash = new Map<number, Uint8Array>();
const onBot = () => decodeSettings(flash.get(0x310000)!)!.beh!.r[0].t;
let m: Mounted;
const text = () => m.host.textContent ?? "";
const button = (name: string) => [...m.host.querySelectorAll("button")].find((b) => b.textContent === name) as HTMLButtonElement;
const until = async (ok: () => unknown) => {
  for (let i = 0; i < 300 && !ok(); i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
  expect(ok(), text()).toBeTruthy();
};
const moveToFour = () => change(() => useProject.getState().set({ behavior: rules("16:00") }));
const device = () => useDevices.getState().data.devices[0];

beforeEach(async () => {
  const BIN = new Uint8Array([1, 2, 3, 4]);
  const sha256 = await sha256Hex(BIN);
  spy.manifest = { version: "abc1234", coreVersion: "3", builtAt: "x", settingsOffset: 0x310000, sourceFiles: ["ident_core.h"], images: [["bootloader", 0], ["partitions", 0x8000], ["app", 0x10000]].map(([name, offset]) => ({ name, offset, file: `v/${name}.bin`, sha256 })) };
  vi.stubGlobal("fetch", async (u: string) => (String(u).endsWith("manifest.json") ? new Response(JSON.stringify(spy.manifest)) : new Response(BIN)));
  vi.stubGlobal("confirm", () => true);
  Object.defineProperty(navigator, "serial", { value: {}, configurable: true });
  flash.set(0x310000, encodeSettings({ ...settingsFor(THREE, { name: "Clocky", tz: NYC }), device: KEY }));
  g.__poiaraTestLoader = () => ({
    main: async () => "ESP32-S3 (QFN56) (revision v0.2)",
    readFlash: async (a: number, n: number) => flash.get(a)!.slice(0, n),
    writeFlash: async (o: { fileArray: { data: Uint8Array; address: number }[] }) => void o.fileArray.forEach((f) => flash.set(f.address, f.data)),
    after: async () => {},
    disconnect: async () => {},
    mac: async () => "a0:b1:c2:d3:e4:f5",
    flashBytes: async () => 8 * 1024 * 1024,
    md5: async (a: number) => createHash("md5").update(flash.get(a)!).digest("hex"),
  });
  g.__poiaraTestSerial = fakeSerialPort({}, { hello: { mac: MAC_A, fw: "abc1234" } });
  useInstalling.setState(useInstalling.getInitialState());
  openDesign(THREE);
  useProject.getState().rename(useProject.getState().openId, "Clocky");
  useDevices.getState().setData({ devices: [robot(MAC_A, useProject.getState().project, { designId: useProject.getState().openId })], pending: null });
});
afterEach(async () => {
  await m.unmount();
  await releaseLink();
  vi.unstubAllGlobals();
  for (const k of ["__poiaraTestLoader", "__poiaraTestSerial"]) delete g[k];
  delete (navigator as unknown as { serial?: unknown }).serial;
  useDevices.getState().setData(EMPTY_DEVICES);
});

describe("the project says what is on its device", () => {
  it("with the exact revision, and after an edit what is waiting and that the hardware stays", async () => {
    const installed = revisionOf(useProject.getState().project);
    m = await mount(<DeviceNote />);
    expect(text()).toContain("Clocky (E4F5): Nothing to install.");
    expect(text()).toContain(installed);
    await moveToFour();
    expect(text()).toContain("Clocky (E4F5): 1 change to install, hardware unchanged.");
    expect(text()).toContain("“Stretch”: at 3 PM, Monday to Friday → at 4 PM, Monday to Friday");
    expect(text()).toContain("Parts, wiring and body stay the same.");
    expect(text()).toContain(installed); // still the one on the device
    expect(text()).toContain("remembered in this browser only");
    await click(button("Review and update in Devices"));
    expect(useInstalling.getState().dialog).toBe(true);
  });
  it("in Projects too; a project on no device says nothing about one", async () => {
    await change(() => void useProject.getState().newDesign("another"));
    m = await mount(<MyBots onClose={() => {}} />);
    const lines = [...m.host.querySelectorAll(".device-line")].map((l) => l.textContent);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^On Clocky \(E4F5\): revision r[0-9a-f]{8}, installed .*2026.*Nothing to install\.$/);
  });
});

describe("the second week", () => {
  it("updates only the rule after a yes, then puts the earlier version back", async () => {
    m = await mount(<MyRobots onClose={() => {}} />);
    await moveToFour();
    expect(text()).toContain("1 change to install, hardware unchanged.");
    await click(button("Update this device"));
    await until(() => button("Confirm and install"));
    expect(onBot()).toBe(15 * 60); // nothing is written before the yes
    expect(m.host.querySelector<HTMLInputElement>('input[type="radio"]:checked')!.closest("label")!.textContent).toContain("Your project as it is now");
    await click(button("Confirm and install"));
    await until(() => text().includes("Done."));
    expect(onBot()).toBe(16 * 60);
    expect(device().installed!.revision).toBe(revisionOf(useProject.getState().project));
    expect(text()).toContain("Nothing pending");
    await until(() => text().includes("The bot reported version abc1234."));
    await click(button("Close"));

    await click(button("Go back to the version before"));
    await until(() => button("Confirm and install"));
    expect(text()).toContain("Your project keeps its newer changes");
    await click(button("Confirm and install"));
    await until(() => onBot() === 15 * 60 && text().includes("Done."));
    expect(useProject.getState().project.behavior!.rules[0].when).toMatchObject({ time: "16:00" });
    expect(text()).toContain("1 change to install, hardware unchanged.");
  });
  it("a changed body is not offered as an update here", async () => {
    m = await mount(<MyRobots onClose={() => {}} />);
    const { shell } = useProject.getState().project;
    await change(() => useProject.getState().set({ shell: { ...shell, params: { ...shell.params, width: shell.params.width + 5 } } }));
    expect(text()).toContain("1 change to install, 1 needs rewiring or reprinting.");
    expect(button("Update this device")).toBeUndefined();
  });
});

describe("another browser", () => {
  it("a device added over USB can be linked to its project, and no revision is made up", async () => {
    useDevices.getState().setData({ devices: [robot(MAC_A, THREE, { installed: null, designId: null, designName: undefined, lastRead: { settings: settingsOf(THREE), at: AT } })], pending: null });
    m = await mount(<MyRobots onClose={() => {}} />);
    expect(text()).toContain("Using another browser or computer?");
    expect(text()).toContain("are the same as this project's");
    await click(button("Link to this project"));
    expect(device()).toMatchObject({ designId: useProject.getState().openId, installed: null });
    await m.unmount();
    m = await mount(<DeviceNote />);
    expect(text()).toContain("Installed version not known in this browser");
    expect(text()).not.toContain("It has revision");
  });
  it("an interrupted install says where its retry is kept, and what to do elsewhere", async () => {
    useDevices.getState().setData({ devices: [], pending: { mac: MAC_A, version: "abc1234", startedAt: AT, designId: "d", designName: "Clocky", snapshot: designSnapshot(THREE) } });
    m = await mount(<Recovery onRetry={() => {}} />);
    expect(text()).toContain("saved in this browser only");
    expect(text()).toContain("install it from its build guide");
  });
});
