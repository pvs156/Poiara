import { describe, it, expect, beforeAll } from "vitest";
import { createRequire } from "node:module";
import { buildPieces, initCad, probeSolid } from "@/geometry/build";
import { newProject } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { STYLES, NODDING_STYLES } from "@/geometry/styles";
import { STYLE_IDS } from "@/model/ids";

const require = createRequire(import.meta.url);

beforeAll(async () => {
  const oc = (await import("replicad-opencascadejs")).default;
  await initCad(oc, require.resolve("replicad-opencascadejs/wasm"));
}, 60000);

function deskBot(styleId: (typeof STYLE_IDS)[number]) {
  const p = newProject("desk bot");
  p.features = ["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"].map((id) => ({ id: id as never, enabled: true }));
  p.parts = selectParts(["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"]);
  p.shell = { styleId, params: { ...STYLES[styleId].defaults } };
  return p;
}

describe.each(NODDING_STYLES)("buildPieces %s", (styleId) => {
  it("returns body, head, neck, back and pin with binary STLs", async () => {
    const res = await buildPieces(deskBot(styleId));
    expect(res.pieces.map((p) => p.name)).toEqual(["body", "head", "neck", "back", "pin"]);
    for (const piece of res.pieces) {
      expect(piece.stl.byteLength).toBeGreaterThan(84);
      const tri = new DataView(piece.stl.buffer, piece.stl.byteOffset).getUint32(80, true);
      expect(piece.stl.byteLength).toBe(84 + tri * 50);
      expect(piece.volume).toBeGreaterThan(0);
      expect(piece.mesh.positions.length % 9).toBe(0);
    }
  }, 60000);
  it("cuts the screen window through the head front", async () => {
    const p = deskBot(styleId);
    const res = await buildPieces(p);
    const head = res.solids.head!;
    const front = -p.shell.params.depth / 2;
    const zc = p.shell.params.height + p.shell.params.neckGap + p.shell.params.headHeight / 2 + 2;
    expect(probeSolid(head, [0, front + 1, zc], 1)).toBeLessThan(0.01);
    // A point in the front wall beside the window is solid.
    expect(probeSolid(head, [24, front + 1.6, zc], 0.5)).toBeGreaterThan(0.1);
    // The face recess never breaks through the wall.
    expect(probeSolid(head, [24, front + 1.6, zc - 6], 0.5)).toBeGreaterThan(0.1);
  }, 60000);
});
