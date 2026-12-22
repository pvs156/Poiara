/** Updating: the board is checked before any write, the bot's settings are backed up and merged, and the write is read back. */
import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { flash, FlashError } from "@/flash/flasher";
import { fetchImages, installFirmware, type InstallOptions } from "@/firmware/install";
import { sha256Hex, type FirmwareManifest } from "@/firmware/manifest";
import { decodeSettings, encodeSettings, settingsFor } from "@/firmware/settings";
import type { ProjectDoc } from "@/model/project";
import { designWith } from "../_kit/docs";
import { KEY, LONDON, MAC_A, NODDER, POD, settingsOf } from "./fixtures";

const MB = 1024 * 1024;
const header = (chipId: number) => Uint8Array.from({ length: 30 }, (_, i) => (i === 0 ? 0xe9 : i === 12 ? chipId : 0));
const BYTES = { bootloader: header(9), partitions: new Uint8Array([2]), app: header(9) };
const manifest = async (over: Partial<FirmwareManifest> = {}, bytes: Record<string, Uint8Array> = BYTES): Promise<FirmwareManifest> => ({
  version: "abc1234", coreVersion: "3", builtAt: "x", settingsOffset: 0x310000, sourceFiles: ["ident_core.h"], chip: "ESP32-S3", minFlashBytes: 8 * MB, settingsFormat: 1,
  images: await Promise.all((["bootloader", "partitions", "app"] as const).map(async (name, i) => ({ name, file: `v/${name}.bin`, offset: [0, 0x8000, 0x10000][i], sha256: await sha256Hex(bytes[name]) }))),
  ...over,
});
const site = (m: FirmwareManifest, asked: string[], bytes: Record<string, Uint8Array> = BYTES) =>
  (async (url: string | URL | Request) => {
    const u = String(url);
    asked.push(u);
    if (u.endsWith("manifest.json")) return new Response(JSON.stringify(m));
    if (u.endsWith("/api/bots")) return Response.json({ id: "b", key: KEY });
    return new Response(bytes[/(\w+)\.bin$/.exec(u)![1]] as BodyInit);
  }) as typeof fetch;

/** A board that keeps what is written to it. `calls` is the order of what the installer did. */
function board(over: Record<string, unknown> = {}, settings: Uint8Array = new Uint8Array(4096).fill(0xff)) {
  const calls: string[] = [];
  const mem = new Map<number, Uint8Array>([[0x310000, settings]]);
  const loader = {
    main: async () => (calls.push("main"), "ESP32-S3 (QFN56) (revision v0.2)"),
    readFlash: async (a: number, n: number) => (calls.push("read"), mem.get(a)!.slice(0, n)),
    writeFlash: async (o: { fileArray: { data: Uint8Array; address: number }[] }) => {
      calls.push("write");
      for (const f of o.fileArray) mem.set(f.address, f.data);
    },
    after: async () => void calls.push("reset"),
    disconnect: async () => void calls.push("disconnect"),
    mac: async () => "a0:b1:c2:d3:e4:f5",
    flashBytes: async () => 8 * MB,
    md5: async (a: number, n: number) => {
      calls.push("md5");
      const padded = new Uint8Array(n).fill(0xff);
      padded.set(mem.get(a)!);
      return createHash("md5").update(padded).digest("hex");
    },
    ...over,
  };
  return { calls, mem, deps: { requestPort: async () => ({}) as SerialPort, makeLoader: () => loader }, settings: () => decodeSettings(mem.get(0x310000)!)! };
}
const TALKER: ProjectDoc = designWith(["clock", "speech"], "pod", "a talker");
async function run(b: ReturnType<typeof board>, opts: InstallOptions = {}, doc = POD, m?: FirmwareManifest) {
  const asked: string[] = [];
  const res = installFirmware(doc, () => {}, { fetchFn: site(m ?? (await manifest()), asked), deps: b.deps, timeZone: "America/New_York", name: "Clocky", ...opts });
  return { asked, res: await res.then((r) => ({ ok: r, err: null }), (err: FlashError) => ({ ok: null, err })) };
}

describe("a board that can't run this firmware is refused before any write", () => {
  const newer = encodeSettings(settingsFor(POD));
  newer[4] = 2;
  it.each([
    ["an ESP32-C3", board({ main: async () => "ESP32-C3 (QFN32) (revision v0.4)" }), /ESP32-C3/],
    ["4 MB of flash", board({ flashBytes: async () => 4 * MB }), /4 MB/],
    ["a newer settings format on the bot", board({}, newer), /newer firmware/],
  ])("%s: with its reason, nothing written, and no key asked for", async (_what, b, reason) => {
    let writing = 0;
    const { asked, res } = await run(b, { onWriting: () => void writing++ }, TALKER);
    expect(res.err).toBeInstanceOf(FlashError);
    expect(res.err!.hint).toMatch(reason);
    expect(res.err!.message).toBe("Nothing was written.");
    expect(b.calls).not.toContain("write");
    expect(writing).toBe(0);
    expect(asked.filter((u) => u.includes("/api/bots"))).toEqual([]);
  });
  it("the caller can refuse a robot too, before anything is read from it", async () => {
    const b = board();
    const { res } = await run(b, { refuse: (mac) => (mac === MAC_A ? "Not this one." : null) });
    expect(res.err!.hint).toBe("Not this one.");
    expect(b.calls).toEqual(["main", "disconnect"]);
  });
  it("a version other than the one that was confirmed is not installed", async () => {
    const b = board();
    const { res } = await run(b, { version: "0ld" });
    expect(res.err!.hint).toMatch(/Reload the page/);
    expect(b.calls).toEqual([]);
  });
});

describe("what the loader can't report", () => {
  it("does not stop the install, and is given back as not identified", async () => {
    for (const over of [{ flashBytes: undefined, main: async () => "" }, { main: async () => "", flashBytes: async () => { throw new Error("no"); } }, { main: async () => undefined, flashBytes: async () => null }]) {
      const seen: unknown[] = [];
      const { res } = await run(board(over), { onBoard: (b) => seen.push(b) });
      expect(res.ok!.board).toEqual({ chip: null, flashBytes: null, unidentified: ["chip", "flash size"] });
      expect(seen).toEqual([res.ok!.board]);
    }
  });
  it("a board it can report is given back", async () => {
    expect((await run(board())).res.ok!.board).toEqual({ chip: "ESP32-S3 (QFN56) (revision v0.2)", flashBytes: 8 * MB, unidentified: [] });
  });
});

describe("the settings found on the bot", () => {
  const found = { ...settingsFor(NODDER, { name: "Rosie", tz: LONDON, blink: 9, nod: { min: 80, max: 100, every: 60 } }), device: KEY, server: "https://poiara.example" };
  it("are handed over without the key before the first write, and kept when asked", async () => {
    const b = board({}, encodeSettings(found));
    const before: unknown[] = [];
    const { res } = await run(b, { keepBot: () => true, onWriting: (w) => (expect(b.calls).not.toContain("write"), before.push(w)) });
    expect(before).toEqual([{ mac: MAC_A, version: "abc1234", backup: settingsOf(NODDER, "Rosie", LONDON) && { ...settingsOf(NODDER, "Rosie", LONDON), blink: 9, nod: { min: 80, max: 100, every: 60 } } }]);
    expect(JSON.stringify(before)).not.toContain(KEY);
    expect(b.settings()).toMatchObject({ name: "Rosie", tz: LONDON, blink: 9, nod: { min: 80, max: 100, every: 60 }, features: ["clock", "face"], pins: settingsFor(POD).pins, device: KEY });
    expect(res.ok).toMatchObject({ own: { name: "Rosie", tz: LONDON, blink: 9, nod: { min: 80, max: 100, every: 60 } }, kept: true });
  });
  it("are replaced by the design's when not kept, along with what this browser remembered", async () => {
    const b = board({}, encodeSettings(found));
    const { res } = await run(b, { keepBot: () => false, overridesFor: () => ({ name: "Rosie", blink: 9 }) });
    expect(b.settings()).toMatchObject({ ...settingsFor(POD, { name: "Clocky", timeZone: "America/New_York" }), device: KEY });
    expect(res.ok).toMatchObject({ own: {}, kept: false });
  });
  it("on a retry the backup from before the interruption wins, and stays the backup", async () => {
    const backup = settingsOf(POD, "Rosie", LONDON);
    for (const onBot of [new Uint8Array(4096).fill(0xff), encodeSettings(settingsFor(POD, { name: "Half" }))]) {
      const b = board({}, onBot);
      let seen: unknown;
      await run(b, { keepBot: () => true, backupFor: () => backup, onWriting: (w) => (seen = w.backup) });
      expect(b.settings()).toMatchObject({ name: "Rosie", tz: LONDON });
      expect(seen).toEqual(backup);
    }
  });
  it("a blank bot, one that can't be read and one with settings of another shape have no backup, and still install", async () => {
    for (const b of [board(), board({ readFlash: undefined }), board({}, encodeSettings({ name: "Rosie" } as never))]) {
      let seen: unknown = "unset";
      const { res } = await run(b, { onWriting: (w) => (seen = w.backup) });
      expect(seen).toBeNull();
      expect(res.ok!.device).toBe("none");
    }
  });
});

describe("reading the write back", () => {
  it("compares every written region before the restart", async () => {
    const b = board();
    const { res } = await run(b);
    expect(res.ok!.checked).toBe(true);
    expect(b.calls).toEqual(["main", "read", "write", "md5", "md5", "md5", "md5", "reset", "disconnect"]);
  });
  it("a region that differs is an error, and the bot is not restarted", async () => {
    let n = 0;
    const b = board({ md5: async (a: number) => (n++, a === 0x10000 ? "0".repeat(32) : createHash("md5").update(Uint8Array.from([...b.mem.get(a)!, ...new Uint8Array((4 - (b.mem.get(a)!.length % 4)) % 4).fill(0xff)])).digest("hex")) });
    const { res } = await run(b);
    expect(res.err!.message).toMatch(/0x10000/);
    expect(res.err!.hint).toMatch(/not what was sent/);
    expect(n).toBe(3);
    expect(b.calls).not.toContain("reset");
  });
  it("a loader that can't, or fails to, still installs, but nothing says it was checked", async () => {
    for (const over of [{ md5: undefined }, { md5: async () => { throw new Error("timeout"); } }, { md5: async () => "?" }]) expect((await run(board(over))).res.ok!.checked).toBe(false);
  });
  it("sizes are rounded up to 4 bytes, as the installer writes them", async () => {
    const asked: [number, number][] = [];
    await flash([{ data: new Uint8Array(5), address: 16 }], () => {}, board({ md5: async (a: number, n: number) => (asked.push([a, n]), "?") }).deps as never);
    expect(asked).toEqual([[16, 8]]);
  });
});

describe("downloading", () => {
  it("an image built for another chip is refused, whatever the manifest says", async () => {
    const bytes = { ...BYTES, app: header(5) };
    const m = await manifest({}, bytes);
    await expect(fetchImages(m, site(m, [], bytes))).rejects.toThrow(/app\.bin is not for the ESP32-S3/);
    const older = await manifest({ chip: undefined }, bytes);
    await expect(fetchImages(older, site(older, [], bytes))).resolves.toHaveLength(3);
  });
});
