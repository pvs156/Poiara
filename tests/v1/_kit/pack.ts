/** Stand-ins for the built model and the firmware, and a way to read a build pack back, for pack tests. */
import JSZip from "jszip";
import type { PackFirmware } from "@/export/buildPack";
import type { BuiltPiece } from "@/geometry/build";
import type { PieceName } from "@/model/ids";

export const FAKE_FIRMWARE: PackFirmware = {
  images: [
    { name: "bootloader", data: new Uint8Array([1]), address: 0x0 },
    { name: "partitions", data: new Uint8Array([2]), address: 0x8000 },
    { name: "app", data: new Uint8Array([3]), address: 0x10000 },
  ],
  source: { "poiara.ino": "void setup() {}", "partitions.csv": "nvs, data, nvs, 0x9000, 0x5000" },
  version: "abc1234",
};

export const fakePiece = (name: PieceName): BuiltPiece => ({
  name,
  volume: 1000,
  stl: new Uint8Array(84 + 50),
  mesh: { positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), normals: new Float32Array(9) },
});
export const FAKE_PIECES = (["body", "head", "neck", "back", "pin"] as PieceName[]).map(fakePiece).map((p) => (p.name === "body" ? { ...p, assembly: [] } : p));

export async function unpack(blob: Blob): Promise<{ zip: JSZip; names: string[]; text: (path: string) => Promise<string>; bytes: (path: string) => Promise<Uint8Array> }> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  return {
    zip,
    names: Object.keys(zip.files).filter((n) => !zip.files[n].dir),
    text: (path) => zip.file(path)!.async("string"),
    bytes: (path) => zip.file(path)!.async("uint8array"),
  };
}
