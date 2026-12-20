import { describe, it, expect } from "vitest";
import { makeManifest, FirmwareManifestSchema } from "@/firmware/manifest";

/** Partition table bytes (32-byte entries, AA 50 magic, then the MD5 line). */
function table(rows: [string, number, number, number, number][]): Uint8Array {
  const b = new Uint8Array(0xc00).fill(0xff);
  const v = new DataView(b.buffer);
  rows.forEach(([name, type, subtype, offset, size], i) => {
    const o = i * 32;
    b.set([0xaa, 0x50, type, subtype], o);
    v.setUint32(o + 4, offset, true);
    v.setUint32(o + 8, size, true);
    b.fill(0, o + 12, o + 32);
    b.set(new TextEncoder().encode(name), o + 12);
  });
  b.set([0xeb, 0xeb], rows.length * 32);
  return b;
}
const GOOD = table([
  ["nvs", 1, 2, 0x9000, 0x5000],
  ["otadata", 1, 0, 0xe000, 0x2000],
  ["app0", 0, 0x10, 0x10000, 0x300000],
  ["poiara", 1, 0x40, 0x310000, 0x1000],
  ["spiffs", 1, 0x82, 0x311000, 0x4ef000],
]);
const images = (app = new Uint8Array(1000), appAt = 0x10000) => [
  { name: "bootloader" as const, bytes: new Uint8Array(100), offset: 0x0 },
  { name: "partitions" as const, bytes: GOOD, offset: 0x8000 },
  { name: "app" as const, bytes: app, offset: appAt },
];
const base = { version: "abc1234", coreVersion: "4.0.0", builtAt: "2026-12-19T00:00:00Z", sourceFiles: ["poiara.ino"] };

describe("makeManifest", () => {
  it("lists three images with sha256 and the settings offset", async () => {
    const m = await makeManifest({ ...base, images: images(), partitionTable: GOOD });
    expect(FirmwareManifestSchema.parse(m)).toEqual(m);
    expect(m.images.map((i) => [i.name, i.offset, i.file])).toEqual([
      ["bootloader", 0x0, "abc1234/bootloader.bin"],
      ["partitions", 0x8000, "abc1234/partitions.bin"],
      ["app", 0x10000, "abc1234/app.bin"],
    ]);
    for (const i of m.images) expect(i.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(m.settingsOffset).toBe(0x310000);
    expect(m.sourceFiles).toEqual(["poiara.ino"]);
  });

  it("refuses a partition table without the settings partition", async () => {
    const noSettings = table([["nvs", 1, 2, 0x9000, 0x5000], ["app0", 0, 0x10, 0x10000, 0x300000]]);
    await expect(makeManifest({ ...base, images: images(), partitionTable: noSettings })).rejects.toThrow(/settings partition/);
  });

  it("refuses an image that would land on nvs", async () => {
    await expect(makeManifest({ ...base, images: images(new Uint8Array(10), 0x9000), partitionTable: GOOD })).rejects.toThrow(/nvs/);
  });

  it("refuses an app too big for its partition", async () => {
    await expect(makeManifest({ ...base, images: images(new Uint8Array(0x300001)), partitionTable: GOOD })).rejects.toThrow(/too big/);
  });
});
