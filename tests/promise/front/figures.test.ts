/** The bed sizes and print times the landing page and the library state, worked out again from the real pieces. */
import { beforeAll, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { buildPieces, initCad } from "@/geometry/build";
import { TEMPLATES } from "@/catalog/templates";
import { BODY_FIGURES, EXAMPLE_FIGURES, bedText, figuresOf, type Figures } from "@/landing/figures";
import { heroProject } from "@/landing/meshData";
import type { ProjectDoc } from "@/model/project";
import { STYLE_IDS } from "@/model/ids";
import { fitsPlate } from "@/print/plates";
import { printPrep } from "@/print/prep";
import { exampleProject } from "@/templates/example";
import { instantiateTemplate } from "@/templates/instantiate";

const require = createRequire(import.meta.url);
beforeAll(async () => {
  await initCad((await import("replicad-opencascadejs")).default, require.resolve("replicad-opencascadejs/wasm"));
}, 120_000);

async function prepOf(doc: ProjectDoc) {
  const { pieces } = await buildPieces(doc);
  return printPrep(doc, pieces.map((p) => ({ name: p.name, positions: p.mesh.positions, volume: p.volume })));
}
/** The stated bed holds every piece, and one a millimetre smaller in either way doesn't. */
async function holds(doc: ProjectDoc, stated: Figures) {
  const prep = await prepOf(doc);
  expect(figuresOf(prep)).toEqual(stated);
  const fits = (side: number, z: number) => prep.pieces.every((p) => fitsPlate(p.size, { x: side, y: side, z }));
  expect(fits(stated.side, stated.height)).toBe(true);
  expect(fits(stated.side - 1, stated.height)).toBe(false);
  expect(fits(stated.side, stated.height - 1)).toBe(false);
}

describe("the stated print figures", () => {
  it.each(STYLE_IDS)("%s, as the landing page shows it", (id) => holds(heroProject(id), BODY_FIGURES[id]), 300_000);
  it("the example", () => holds(exampleProject(), EXAMPLE_FIGURES), 300_000);
  it.each(TEMPLATES)("$id asks for the bed its own pieces need", async (t) => {
    expect(t.equipment[0]).toContain(`3D printer with a bed of at least ${bedText(figuresOf(await prepOf(instantiateTemplate(t))))}`);
  }, 300_000);
});
