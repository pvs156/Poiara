import { describe, it, expect } from "vitest";
import { parsePartitionTable } from "@/firmware/partitions";

/** Builds an ESP-IDF partition table: 32-byte entries, magic AA 50, then an MD5 entry and 0xFF fill. */
function table(rows: [string, number, number, number, number][]): Uint8Array {
  const b = new Uint8Array(0xc00).fill(0xff);
  const v = new DataView(b.buffer);
  rows.forEach(([name, type, subtype, offset, size], i) => {
    const o = i * 32;
    b[o] = 0xaa;
    b[o + 1] = 0x50;
    b[o + 2] = type;
    b[o + 3] = subtype;
    v.setUint32(o + 4, offset, true);
    v.setUint32(o + 8, size, true);
    b.set(new TextEncoder().encode(name), o + 12);
    for (let k = o + 12 + name.length; k < o + 28; k++) b[k] = 0;
    v.setUint32(o + 28, 0, true);
  });
  const m = rows.length * 32;
  b[m] = 0xeb;
  b[m + 1] = 0xeb;
  return b;
}

describe("parsePartitionTable", () => {
  it("reads the Poiara layout", () => {
    const bin = table([
      ["nvs", 1, 2, 0x9000, 0x5000],
      ["otadata", 1, 0, 0xe000, 0x2000],
      ["app0", 0, 0x10, 0x10000, 0x300000],
      ["poiara", 1, 0x40, 0x310000, 0x1000],
      ["spiffs", 1, 0x82, 0x311000, 0x4ef000],
    ]);
    const rows = parsePartitionTable(bin);
    expect(rows.map((r) => r.name)).toEqual(["nvs", "otadata", "app0", "poiara", "spiffs"]);
    expect(rows.find((r) => r.name === "poiara")).toEqual({ name: "poiara", type: 1, subtype: 0x40, offset: 0x310000, size: 0x1000 });
  });

  it("returns nothing for a blank table", () => {
    expect(parsePartitionTable(new Uint8Array(0xc00).fill(0xff))).toEqual([]);
  });
});
