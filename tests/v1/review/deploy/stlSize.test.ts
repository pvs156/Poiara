/** A print file fine enough for any printer, and no finer: the Pod's curved skin once came out as 1.1 million triangles (55 MB, 7 s). */
import { it, expect, beforeAll } from "vitest";
import { createRequire } from "node:module";
import { buildPieces, initCad } from "@/geometry/build";
import { piecesOf } from "@/geometry/styles";
import { TEMPLATES } from "@/catalog/templates";
import { instantiateTemplate } from "@/templates/instantiate";

const require = createRequire(import.meta.url);
beforeAll(async () => {
  await initCad((await import("replicad-opencascadejs")).default, require.resolve("replicad-opencascadejs/wasm"));
}, 60_000);

/** The volume (mm³) a binary STL encloses. */
function stlVolume(stl: Uint8Array): number {
  const v = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  let six = 0;
  for (let o = 84; o < stl.byteLength; o += 50) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = Array.from({ length: 9 }, (_, i) => v.getFloat32(o + 12 + i * 4, true));
    six += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return Math.abs(six) / 6;
}

it("a Pod's print files stay under 10 MB each and keep the solid's volume to 0.05%", async () => {
  const pod = TEMPLATES.map((t) => instantiateTemplate(t)).find((d) => d.shell.styleId === "pod")!;
  const { pieces } = await buildPieces(pod);
  expect(pieces.map((p) => p.name)).toEqual(piecesOf(pod));
  for (const p of pieces) {
    expect(p.stl.byteLength, p.name).toBeLessThan(10_000_000);
    expect(Math.abs(stlVolume(p.stl) - p.volume) / p.volume, p.name).toBeLessThan(0.0005);
  }
}, 120_000);
