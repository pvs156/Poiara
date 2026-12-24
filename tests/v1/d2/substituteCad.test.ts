/** Item 6: "Reprint: …" against the real CAD. The pieces named are exactly the ones whose printed shape comes out different. */
import { describe, it, expect, beforeAll } from "vitest";
import { createRequire } from "node:module";
import { buildPieces, initCad, type BuiltPiece } from "@/geometry/build";
import { FEATURE_IDS, STYLE_IDS } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { SUBSTITUTES, type SubstituteOption } from "@/catalog/substitutes";
import { previewSubstitute } from "@/substitution/preview";
import { olderWith as designWith } from "../_kit/docs";

const require = createRequire(import.meta.url);
beforeAll(async () => {
  await initCad((await import("replicad-opencascadejs")).default, require.resolve("replicad-opencascadejs/wasm"));
}, 60000);

/** The piece moved to the origin, so a piece that only sits higher in the bot counts as the same print. */
function shape(p: BuiltPiece): number[] {
  const v = p.mesh.positions;
  const min = [Infinity, Infinity, Infinity];
  for (let i = 0; i < v.length; i++) min[i % 3] = Math.min(min[i % 3], v[i]);
  return Array.from(v, (x, i) => x - min[i % 3]);
}
const same = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 0.01);

async function reprinted(before: ProjectDoc, after: ProjectDoc) {
  const a = (await buildPieces(before)).pieces, b = (await buildPieces(after)).pieces;
  return b.filter((p) => !same(shape(p), shape(a.find((x) => x.name === p.name)!))).map((p) => p.name).sort();
}

describe("the pieces a swap asks to print again", () => {
  it.each(STYLE_IDS)("%s: the 1.69-inch screen, with every feature", async (style) => {
    const doc = designWith([...FEATURE_IDS], style);
    const p = previewSubstitute(doc, "ips-2.4-st7789", SUBSTITUTES);
    expect(p.refusals).toEqual([]);
    expect([...p.affectedPieces].sort()).toEqual(await reprinted(doc, p.nextDoc));
  }, 240000);
  it("a made-up pair whose part opens through a wall of the body", async () => {
    const doc = designWith(["clock", "face", "alarm-sound"]);
    const made: SubstituteOption[] = [{ from: "buzzer-passive-12mm", to: "speaker-28mm", label: "Made up", evidence: "datasheet", note: "" }];
    const p = previewSubstitute(doc, "buzzer-passive-12mm", made);
    expect([...p.affectedPieces].sort()).toEqual(await reprinted(doc, p.nextDoc));
  }, 240000);
  it("a body that had to grow", async () => {
    const start = designWith(["clock", "face", "nod"]);
    const small = previewSubstitute(start, "ips-2.4-st7789").nextDoc;
    const doc = { ...small, substitutes: undefined, shell: { ...small.shell, params: { ...small.shell.params, headHeight: 46 } } };
    const p = previewSubstitute(doc, "ips-1.69-st7789", [{ from: "ips-1.69-st7789", to: "ips-2.4-st7789", label: "Bigger", evidence: "datasheet", note: "" }]);
    expect(p.nextDoc.substitutes![0].resized).toBe(true);
    expect([...p.affectedPieces].sort()).toEqual(await reprinted(doc, p.nextDoc));
  }, 240000);
});
