import { describe, it, expect } from "vitest";
import { newProject, type ProjectDoc } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import type { FeatureId } from "@/model/ids";
import { decodeSettings, encodeSettings, settingsFor } from "@/firmware/settings";
import { withDependencies } from "@/ai/mapPrompt";
import { sha256Hex, type FirmwareManifest } from "@/firmware/manifest";
import { loadManifest, fetchImages, installFirmware, wantsDevice, requestDeviceKey } from "@/firmware/install";
import { FlashError } from "@/flash/flasher";

function project(features: FeatureId[]): ProjectDoc {
  const p = newProject("desk bot");
  const all = withDependencies(features);
  p.features = all.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(all);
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

function recorder(opts: { flash?: Uint8Array; readFails?: boolean } = {}) {
  const written: { address: number; data: Uint8Array }[] = [];
  let connected = false;
  const deps = {
    requestPort: async () => { connected = true; return {} as SerialPort; },
    makeLoader: () => ({
      main: async () => "ESP32-S3",
      readFlash: async (_addr: number, size: number) => {
        if (opts.readFails) throw new Error("read timeout");
        return opts.flash ? opts.flash.slice(0, size) : new Uint8Array(size).fill(0xff);
      },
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

const ORIGIN = "https://poiara.example.workers.dev";
/** The firmware server plus /api/bots; `calls` records the API paths asked for. */
const site = (m: FirmwareManifest, calls: string[], bots: () => Response = () => Response.json({ id: "bot-1", key: "N".repeat(43) })) =>
  (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith("/api/bots")) {
      calls.push("/api/bots");
      expect(init?.method).toBe("POST");
      return bots();
    }
    return server(m)(url, init);
  }) as typeof fetch;
const settingsAt = (r: ReturnType<typeof recorder>) => decodeSettings(r.written.find((w) => w.address === 0x310000)!.data)!;

describe("the bot's device key", () => {
  it("wants one only for speech or voice", () => {
    expect(wantsDevice(project(["clock"]))).toBe(false);
    expect(wantsDevice(project(["speech"]))).toBe(true);
    expect(wantsDevice(project(["voice"]))).toBe(true);
  });
  it("keeps the bot's existing key on reinstall and never asks for a new one", async () => {
    const old = encodeSettings({ ...settingsFor(project(["clock"])), device: "K".repeat(43) });
    const calls: string[] = [];
    const r = recorder({ flash: old });
    const res = await installFirmware(project(["clock", "speech"]), () => {}, { fetchFn: site(await manifest(), calls), deps: r.deps, origin: ORIGIN });
    expect(res.device).toBe("kept");
    expect(calls).not.toContain("/api/bots");
    expect(settingsAt(r).device).toBe("K".repeat(43));
    expect(settingsAt(r).server).toBe(ORIGIN);
  });
  it("keeps an existing key even when voice is now off", async () => {
    const old = encodeSettings({ ...settingsFor(project(["voice"])), device: "K".repeat(43) });
    const r = recorder({ flash: old });
    const res = await installFirmware(project(["clock"]), () => {}, { fetchFn: site(await manifest(), []), deps: r.deps, origin: ORIGIN });
    expect(res.device).toBe("kept");
    expect(settingsAt(r).device).toBe("K".repeat(43));
  });
  it("asks for a key only when speech or voice is on and none is found", async () => {
    const m = await manifest();
    const calls: string[] = [];
    const plain = recorder();
    expect((await installFirmware(project(["clock"]), () => {}, { fetchFn: site(m, calls), deps: plain.deps, origin: ORIGIN })).device).toBe("none");
    expect(calls).toEqual([]);
    expect("device" in settingsAt(plain)).toBe(false);
    expect("server" in settingsAt(plain)).toBe(false);
    const talker = recorder();
    expect((await installFirmware(project(["voice"]), () => {}, { fetchFn: site(m, calls), deps: talker.deps, origin: ORIGIN })).device).toBe("new");
    expect(calls).toEqual(["/api/bots"]);
    expect(settingsAt(talker).device).toBe("N".repeat(43));
    expect(settingsAt(talker).server).toBe(ORIGIN);
  });
  it("a failed read or a failed key request never stops the install", async () => {
    const m = await manifest();
    const unreadable = recorder({ readFails: true });
    expect((await installFirmware(project(["clock"]), () => {}, { fetchFn: site(m, []), deps: unreadable.deps, origin: ORIGIN })).device).toBe("none");
    expect(unreadable.written.map((w) => w.address)).toEqual([0x0, 0x8000, 0x10000, 0x310000]);
    const offline = recorder();
    expect((await installFirmware(project(["voice"]), () => {}, { fetchFn: site(m, [], () => Response.json({}, { status: 500 })), deps: offline.deps, origin: ORIGIN })).keyLimit).toBe(false);
    const limited = recorder();
    const res = await installFirmware(project(["voice"]), () => {}, { fetchFn: site(m, [], () => Response.json({ error: "slow down" }, { status: 429 })), deps: limited.deps, origin: ORIGIN });
    expect(res.device).toBe("none");
    expect(res.keyLimit).toBe(true);
    expect(limited.written.map((w) => w.address)).toEqual([0x0, 0x8000, 0x10000, 0x310000]);
    expect("device" in settingsAt(limited)).toBe(false);
    const corrupt = encodeSettings({ ...settingsFor(project(["clock"])), device: "K".repeat(43) });
    corrupt[20] ^= 0xff;
    const broken = recorder({ flash: corrupt });
    expect((await installFirmware(project(["voice"]), () => {}, { fetchFn: site(m, []), deps: broken.deps, origin: ORIGIN })).device).toBe("new");
  });
  it("the key never reaches the project or localStorage", async () => {
    const store = new Map<string, string>();
    const ls = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0 };
    const g = globalThis as { localStorage?: unknown };
    const had = g.localStorage;
    g.localStorage = ls;
    try {
      const p = project(["voice"]);
      const before = JSON.stringify(p);
      const r = recorder();
      expect((await installFirmware(p, () => {}, { fetchFn: site(await manifest(), []), deps: r.deps, origin: ORIGIN })).device).toBe("new");
      expect(JSON.stringify(p)).toBe(before);
      expect(JSON.stringify(p)).not.toContain("N".repeat(43));
      for (const v of store.values()) expect(v).not.toContain("N".repeat(43));
    } finally {
      g.localStorage = had;
    }
  });
  it("requestDeviceKey returns null on any failure, and says when a limit is the reason", async () => {
    expect(await requestDeviceKey((async () => Response.json({ error: "slow down" }, { status: 429 })) as never, "x")).toBe("limit");
    expect(await requestDeviceKey((async () => { throw new Error("offline"); }) as never, "x")).toBeNull();
    expect(await requestDeviceKey((async () => Response.json({ id: "a", key: "short" })) as never, "x")).toBeNull();
    expect(await requestDeviceKey((async () => Response.json({ id: "a", key: "Q".repeat(43) })) as never, "x")).toEqual({ id: "a", key: "Q".repeat(43) });
  });
});
