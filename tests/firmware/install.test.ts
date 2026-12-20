import { describe, it, expect } from "vitest";
import { newProject, type ProjectDoc } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import type { FeatureId } from "@/model/ids";
import { decodeSettings, settingsFor } from "@/firmware/settings";
import { sha256Hex, type FirmwareManifest } from "@/firmware/manifest";
import { loadManifest, fetchImages, installFirmware } from "@/firmware/install";
import { FlashError } from "@/flash/flasher";

function project(features: FeatureId[]): ProjectDoc {
  const p = newProject("desk bot");
  p.features = features.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(features);
  p.pins = assignPins(p.parts);
  return p;
}

const BYTES = { bootloader: new Uint8Array([1, 2, 3]), partitions: new Uint8Array([4, 5]), app: new Uint8Array([6, 7, 8, 9]) };
async function manifest(over: Partial<Record<keyof typeof BYTES, number>> = {}): Promise<FirmwareManifest> {
  const offs = { bootloader: 0x0, partitions: 0x8000, app: 0x10000, ...over };
  const images = [];
  for (const name of ["bootloader", "partitions", "app"] as const) images.push({ name, file: `v1/${name}.bin`, offset: offs[name], sha256: await sha256Hex(BYTES[name]) });
  return { version: "v1", coreVersion: "4.0.0", builtAt: "x", images, settingsOffset: 0x310000, sourceFiles: ["poiara.ino"] };
}
/** A fetch that serves the manifest and images; `tamper` flips a byte of the app. */
const server = (m: FirmwareManifest | string | null, tamper = false) =>
  (async (url: string | URL | Request) => {
    const u = String(url);
    if (u.endsWith("/firmware/manifest.json")) {
      if (m === null) return new Response("", { status: 404 });
      return new Response(typeof m === "string" ? m : JSON.stringify(m));
    }
    const name = u.match(/\/(bootloader|partitions|app)\.bin$/)?.[1] as keyof typeof BYTES | undefined;
    if (!name) return new Response("", { status: 404 });
    const b = BYTES[name].slice();
    if (tamper && name === "app") b[0] ^= 0xff;
    return new Response(b);
  }) as typeof fetch;

function recorder() {
  const written: { address: number; data: Uint8Array }[] = [];
  let connected = false;
  const deps = {
    requestPort: async () => { connected = true; return {} as SerialPort; },
    makeLoader: () => ({
      main: async () => "ESP32-S3",
      writeFlash: async (o: { fileArray: { data: Uint8Array; address: number }[] }) => { written.push(...o.fileArray); },
      after: async () => {},
      disconnect: async () => {},
    }),
  };
  return { written, deps, connected: () => connected };
}

describe("install", () => {
  it("loadManifest returns null on a 404 or bad JSON", async () => {
    expect(await loadManifest(server(null))).toBeNull();
    expect(await loadManifest(server("not json"))).toBeNull();
    expect(await loadManifest(server(JSON.stringify({ hello: 1 })))).toBeNull();
  });

  it("fetchImages checks every hash", async () => {
    const m = await manifest();
    expect((await fetchImages(m, server(m))).map((i) => i.address)).toEqual([0x0, 0x8000, 0x10000]);
    await expect(fetchImages(m, server(m, true))).rejects.toThrow(FlashError);
    await expect(fetchImages(m, server(m, true))).rejects.toMatchObject({ hint: "The firmware files changed while downloading. Reload the page and try again." });
  });

  it("writes the three images and the design's settings at their offsets", async () => {
    const m = await manifest();
    const r = recorder();
    const p = project(["clock", "face", "nod"]);
    await installFirmware(p, () => {}, { fetchFn: server(m), deps: r.deps, timeZone: "Europe/London" });
    expect(r.written.map((w) => w.address)).toEqual([0x0, 0x8000, 0x10000, 0x310000]);
    expect(decodeSettings(r.written[3].data)).toEqual(settingsFor(p, { timeZone: "Europe/London" }));
  });

  it("never connects when an image changed on the way", async () => {
    const m = await manifest();
    const r = recorder();
    await expect(installFirmware(project(["clock"]), () => {}, { fetchFn: server(m, true), deps: r.deps })).rejects.toThrow(FlashError);
    expect(r.connected()).toBe(false);
    expect(r.written).toEqual([]);
  });

  it("refuses a manifest that would write over nvs, before connecting", async () => {
    const m = await manifest({ app: 0xa000 });
    const r = recorder();
    await expect(installFirmware(project(["clock"]), () => {}, { fetchFn: server(m), deps: r.deps })).rejects.toThrow(/Wi-Fi/);
    expect(r.connected()).toBe(false);
  });

  it("says so when the firmware can't be downloaded", async () => {
    const r = recorder();
    await expect(installFirmware(project(["clock"]), () => {}, { fetchFn: server(null), deps: r.deps })).rejects.toThrow(FlashError);
  });
});
