/** Reads an ESP-IDF partition table (the partitions.bin the build writes at 0x8000). */

export type PartitionEntry = { name: string; type: number; subtype: number; offset: number; size: number };

export function parsePartitionTable(bin: Uint8Array): PartitionEntry[] {
  const out: PartitionEntry[] = [];
  const v = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  for (let o = 0; o + 32 <= bin.length; o += 32) {
    // 0xAA50 is an entry; 0xEBEB is the MD5 line that ends the table; 0xFF is blank flash.
    if (bin[o] !== 0xaa || bin[o + 1] !== 0x50) break;
    const raw = bin.slice(o + 12, o + 28);
    const end = raw.indexOf(0);
    out.push({
      name: new TextDecoder().decode(end < 0 ? raw : raw.slice(0, end)),
      type: bin[o + 2],
      subtype: bin[o + 3],
      offset: v.getUint32(o + 4, true),
      size: v.getUint32(o + 8, true),
    });
  }
  return out;
}
