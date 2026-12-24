import { describe, it, expect, beforeAll } from "vitest";
import { createRequire } from "node:module";
import { buildPieces, initCad, probeSolid } from "@/geometry/build";
import { newProject } from "@/model/project";
import { olderParts as selectParts } from "../v1/_kit/docs";
import { STYLES, NODDING_STYLES, screenWindow } from "@/geometry/styles";
import { getPart } from "@/catalog/parts";
import { WALL as W, CLEAR as C } from "@/geometry/checks";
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
  it("returns body, head, neck, back, pin and screen frame with binary STLs", async () => {
    const res = await buildPieces(deskBot(styleId));
    expect(res.pieces.map((p) => p.name)).toEqual(["body", "head", "neck", "back", "pin", "frame"]);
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
    const d = p.shell.params;
    const head = (await buildPieces(p)).solids.head!;
    const front = -d.depth / 2;
    const win = screenWindow(styleId, d, getPart("ips-2.4-st7789"));
    expect(probeSolid(head, [win.cx, front + 1, win.cz], 1)).toBeLessThan(0.01);
    // The window's corners are open: it is the visible area, landscape.
    expect(probeSolid(head, [win.cx + win.w / 2 - 1, front + 1, win.cz + win.h / 2 - 1], 1)).toBeLessThan(0.01);
    // Inside the bezel recess but outside the window, only the recess is cut: the wall behind it is solid.
    expect(probeSolid(head, [win.cx + win.w / 2 + 1.5, front + 0.5, win.cz], 0.8)).toBeLessThan(0.01);
    expect(probeSolid(head, [win.cx + win.w / 2 + 1.5, front + 1.6, win.cz], 0.5)).toBeGreaterThan(0.1);
    // The face recess never breaks through the wall.
    expect(probeSolid(head, [win.cx, front + 1.6, win.cz + win.h / 2 + 1.5], 0.5)).toBeGreaterThan(0.1);
    // A ledge under the board, joined to the front wall.
    expect(probeSolid(head, [0, front + W + 1, win.board.min[2] - C - 1], 1)).toBeGreaterThan(0.5);
  }, 60000);
  it("keeps an old OLED bot's neck, roof opening and hinge post where they were", async () => {
    const oled = deskBot(styleId);
    oled.parts = oled.parts.map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: "oled-1.3-sh1106" as const } : l));
    const d = oled.shell.params;
    const s = STYLES[styleId];
    const zp = s.pivotZ(d), z0 = s.headBottomZ(d);
    const [o, n] = [(await buildPieces(oled)).solids, (await buildPieces(deskBot(styleId))).solids];
    // Neck block: 16 mm wide for the OLED bot, 22 mm for the 2.4-inch one.
    expect(probeSolid(o.neck!, [9.5, 0, zp - 4], 1)).toBe(0);
    expect(probeSolid(n.neck!, [9.5, 0, zp - 4], 1)).toBeGreaterThan(0.5);
    // Old channel at (-1.5, 6), radius 3: open at its centre, solid 3.6 mm to the right.
    expect(probeSolid(o.neck!, [-1.5, 6, z0 + 2], 1)).toBe(0);
    expect(probeSolid(o.neck!, [2.1, 6, z0 + 2], 0.5)).toBeGreaterThan(0.05);
    // Roof opening ±8.5 mm in x: the roof at x = 10 is solid for the OLED bot, open for the 2.4-inch one.
    expect(probeSolid(o.body!, [10, 12, d.height - W / 2], 0.8)).toBeGreaterThan(0.1);
    expect(probeSolid(n.body!, [10, 12, d.height - W / 2], 0.8)).toBe(0);
    // Hinge post starts at 8.3 for the OLED bot (solid at x = 9.5 beside the pin hole).
    expect(probeSolid(o.body!, [9.5, 3.5, zp], 0.8)).toBeGreaterThan(0.1);
    expect(probeSolid(n.body!, [9.5, 3.5, zp], 0.8)).toBe(0);
  }, 120000);
  it("still builds an old design's OLED window", async () => {
    const p = deskBot(styleId);
    p.parts = p.parts.map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: "oled-1.3-sh1106" as const } : l));
    const d = p.shell.params;
    const head = (await buildPieces(p)).solids.head!;
    const front = -d.depth / 2;
    const zc = d.height + d.neckGap + d.headHeight / 2 + 2;
    expect(probeSolid(head, [0, front + 1, zc], 1)).toBeLessThan(0.01);
    expect(probeSolid(head, [24, front + 1.6, zc], 0.5)).toBeGreaterThan(0.1);
  }, 60000);
});
