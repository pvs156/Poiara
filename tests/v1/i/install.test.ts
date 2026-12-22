/** Installing onto a known robot: who it is, which values are its own, and what the caller gets to record. */
import { describe, it, expect } from "vitest";
import { installFirmware } from "@/firmware/install";
import { sha256Hex, type FirmwareManifest } from "@/firmware/manifest";
import { decodeSettings, encodeSettings, settingsFor } from "@/firmware/settings";
import type { DeviceOverrides } from "@/devices/types";
import { KEY, LONDON, MAC_A, NODDER, NYC, POD, settingsOf } from "./fixtures";

const BYTES = { bootloader: new Uint8Array([1]), partitions: new Uint8Array([2]), app: new Uint8Array([3]) };
const manifest = async (sourceFiles = ["ident_core.h", "poiara.ino"]): Promise<FirmwareManifest> => ({
  version: "abc1234", coreVersion: "3", builtAt: "x", settingsOffset: 0x310000, sourceFiles,
  images: await Promise.all((["bootloader", "partitions", "app"] as const).map(async (name, i) => ({ name, file: `v/${name}.bin`, offset: [0, 0x8000, 0x10000][i], sha256: await sha256Hex(BYTES[name]) }))),
});
const site = (m: FirmwareManifest, asked: string[] = []) =>
  (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith("manifest.json")) return new Response(JSON.stringify(m));
    if (u.endsWith("/api/bots")) return asked.push(String(init?.body)), Response.json({ id: "b", key: KEY });
    return new Response(BYTES[/(\w+)\.bin$/.exec(u)![1] as keyof typeof BYTES]);
  }) as typeof fetch;
function loader(over: Record<string, unknown> = {}) {
  const written: { address: number; data: Uint8Array }[] = [];
  const make = {
    main: async () => "ESP32-S3",
    readFlash: async (_a: number, n: number) => new Uint8Array(n).fill(0xff),
    writeFlash: async (o: { fileArray: { data: Uint8Array; address: number }[] }) => void written.push(...o.fileArray),
    after: async () => {},
    disconnect: async () => {},
    ...over,
  };
  return { deps: { requestPort: async () => ({}) as SerialPort, makeLoader: () => make }, settings: () => decodeSettings(written.find((w) => w.address === 0x310000)!.data)! };
}
const run = async (l: ReturnType<typeof loader>, opts: object = {}, doc = POD, m?: FirmwareManifest) => installFirmware(doc, () => {}, { fetchFn: site(m ?? (await manifest())), deps: l.deps, timeZone: "America/New_York", name: "Clocky", ...opts });

describe("installFirmware on a known robot", () => {
  it("reads the MAC in the installer's own form, and gives it back as 12 upper-case hex", async () => {
    const res = await run(loader({ mac: async () => "a0:b1:c2:d3:e4:f5" }));
    expect(res).toMatchObject({ mac: MAC_A, firmwareVersion: "abc1234", ownAddress: true });
  });
  it("a first install names the robot after the design's name, not the prompt", async () => {
    const l = loader({ mac: async () => MAC_A });
    await run(l, { overridesFor: () => ({}) });
    expect(l.settings()).toEqual(settingsFor(POD, { name: "Clocky", timeZone: "America/New_York" }));
    expect(l.settings().name).toBe("Clocky");
  });
  it("a reinstall keeps the robot's own name, time zone, blink and nod", async () => {
    const own: DeviceOverrides = { name: "Rosie", tz: LONDON, blink: 9, nod: { min: 80, max: 100, every: 60 } };
    const asked: (string | null)[] = [];
    const l = loader({ mac: async () => MAC_A });
    const res = await run(l, { overridesFor: (mac: string | null) => (asked.push(mac), own) }, NODDER);
    expect(asked).toEqual([MAC_A]);
    expect(l.settings()).toMatchObject(own);
    expect(l.settings().features).toEqual(["clock", "face", "nod"]);
    expect(res.settings).toEqual(l.settings());
  });
  describe("a value counts as the robot's own only when it was changed there", () => {
    const has = (over: object = {}) => encodeSettings({ ...settingsOf(POD), ...over });
    const renamed = { name: "Kitchen", timeZone: "Europe/London", installedFor: () => settingsOf(POD), overridesFor: () => ({}) };
    it("a robot still as it was installed takes the design's new name and time zone, and nothing is pinned", async () => {
      const l = loader({ mac: async () => MAC_A, readFlash: async () => has() });
      const res = await run(l, renamed);
      expect(l.settings()).toMatchObject({ name: "Kitchen", tz: LONDON });
      expect(res).toMatchObject({ own: {}, kept: false });
    });
    it("only the field that was changed on it stays", async () => {
      const l = loader({ mac: async () => MAC_A, readFlash: async () => has({ blink: 9 }) });
      const res = await run(l, renamed);
      expect(l.settings()).toMatchObject({ name: "Kitchen", tz: LONDON, blink: 9 });
      expect(res).toMatchObject({ own: { blink: 9 }, kept: true });
    });
    it("a value that is already its own stays, also when it equals what was installed", async () => {
      const l = loader({ mac: async () => MAC_A, readFlash: async () => has() });
      const res = await run(l, { ...renamed, overridesFor: () => ({ tz: NYC }) });
      expect(l.settings()).toMatchObject({ name: "Kitchen", tz: NYC });
      expect(res.own).toEqual({ tz: NYC });
    });
    it("on a retry the backup decides alone: what the broken install wrote is not the owner's", async () => {
      const l = loader({ mac: async () => MAC_A, readFlash: async () => has({ name: "Half" }) });
      const res = await run(l, { ...renamed, backupFor: () => ({ ...settingsOf(POD), blink: 9 }) });
      expect(l.settings()).toMatchObject({ name: "Kitchen", tz: LONDON, blink: 9 });
      expect(res.own).toEqual({ blink: 9 });
    });
    it("a robot this browser did not install: nothing to compare with, so everything found stays", async () => {
      const l = loader({ mac: async () => MAC_A, readFlash: async () => has() });
      await run(l, { ...renamed, installedFor: () => null });
      expect(l.settings()).toMatchObject({ name: "Clocky", tz: NYC });
    });
  });
  it("what it gives back to record never has the device key or the server, though the robot does", async () => {
    const l = loader({ mac: async () => MAC_A, readFlash: async () => encodeSettings({ ...settingsFor(POD), device: KEY }) });
    const res = await run(l, { origin: "https://poiara.example" });
    expect(l.settings()).toMatchObject({ device: KEY, server: "https://poiara.example" });
    expect(res.settings).not.toHaveProperty("device");
    expect(res.settings).not.toHaveProperty("server");
  });
  it("a loader that cannot tell the MAC, or fails to, still installs: the robot is just not known", async () => {
    for (const l of [loader(), loader({ mac: async () => { throw new Error("no"); } }), loader({ mac: async () => "??" })]) {
      expect((await run(l)).mac).toBeNull();
      expect(l.settings().name).toBe("Clocky");
    }
  });
  it("older firmware has no address of its own", async () => {
    expect((await run(loader(), {}, POD, await manifest(["poiara.ino"]))).ownAddress).toBe(false);
  });
});
