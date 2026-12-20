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
  // Task 1 changed the screen; Task 4 rewrites this and removes the todo.
  it.todo("cuts the screen window through the head front");
});
