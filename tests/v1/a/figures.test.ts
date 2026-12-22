/** The filament and print-time estimates stay in step with the real pieces: built here with the CAD kernel. */
import { describe, it, expect, beforeAll } from "vitest";
import { createRequire } from "node:module";
import { buildPieces, initCad } from "@/geometry/build";
import { TEMPLATES } from "@/catalog/templates";
import { instantiateTemplate } from "@/templates/instantiate";
import { MATERIAL_DENSITY_G_CM3 } from "@/print/profile";

const require = createRequire(import.meta.url);
beforeAll(async () => {
  await initCad((await import("replicad-opencascadejs")).default, require.resolve("replicad-opencascadejs/wasm"));
}, 120_000);

describe("print estimates", () => {
  it.each(TEMPLATES)("$id: the pieces' solid weight in PLA is inside filamentGrams, and printHours is a normal speed for it", async (t) => {
    const { pieces } = await buildPieces(instantiateTemplate(t));
    const solid = (pieces.reduce((a, p) => a + p.volume, 0) / 1000) * MATERIAL_DENSITY_G_CM3.PLA;
    expect(solid).toBeGreaterThanOrEqual(t.filamentGrams.min);
    expect(solid).toBeLessThanOrEqual(t.filamentGrams.max);
    // Not so wide that the check above means nothing.
    expect(t.filamentGrams.max / t.filamentGrams.min).toBeLessThanOrEqual(1.4);
    // Common printers put down roughly 10 to 25 g an hour at 0.2 mm layers.
    expect(solid / t.printHours.max).toBeGreaterThanOrEqual(8);
    expect(solid / t.printHours.min).toBeLessThanOrEqual(30);
  }, 300_000);
});
