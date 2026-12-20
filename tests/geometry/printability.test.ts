import { describe, it, expect, beforeAll } from "vitest";
import { createRequire } from "node:module";
import { buildPieces, initCad, probeSolid } from "@/geometry/build";
import { newProject, type ProjectDoc } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { STYLES, NECK, BOARD_LIFT, SERVO, bossPositions, NODDING_STYLES, screenWindow } from "@/geometry/styles";
import { checkNodSweep, WALL as W, CLEAR as C } from "@/geometry/checks";
import { getPart } from "@/catalog/parts";
import type { StyleId } from "@/model/ids";

const require = createRequire(import.meta.url);
beforeAll(async () => {
  await initCad((await import("replicad-opencascadejs")).default, require.resolve("replicad-opencascadejs/wasm"));
}, 60000);

const ALL = ["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"] as const;
function deskBot(styleId: StyleId): ProjectDoc {
  const p = newProject("desk bot");
  p.features = ALL.map((id) => ({ id, enabled: true }));
  p.parts = selectParts([...ALL]);
  p.shell = { styleId, params: { ...STYLES[styleId].defaults } };
  return p;
}

describe.each(NODDING_STYLES)("printable, assemblable pieces — %s", (styleId) => {
  const p = deskBot(styleId);
  const s = STYLES[styleId];
  const d = p.shell.params;
  const hw = d.width / 2, hd = d.depth / 2;
  const zp = s.pivotZ(d), z0 = s.headBottomZ(d);
  let solids: Awaited<ReturnType<typeof buildPieces>>["solids"];
  let names: string[];
  beforeAll(async () => {
    const r = await buildPieces(p);
    solids = r.solids;
    names = r.pieces.map((x) => x.name);
  }, 60000);

  it("splits the neck into its own piece so the head prints upright", () => {
    expect(names).toEqual(["body", "head", "neck", "back", "pin"]);
    expect(probeSolid(solids.head!, [0, 0, z0 - 3], 4)).toBe(0);
  });
  it("body sits flat on the bed (no feet below z = 0)", () => {
    expect(probeSolid(solids.body!, [hw - 12, hd - 12, -2], 3)).toBe(0);
    expect(probeSolid(solids.body!, [-hw + 12, -hd + 12, -2], 3)).toBe(0);
  });
  it("back-plate bosses are joined to the side walls", () => {
    for (const [x, z] of bossPositions(d)) {
      const mid = (x + Math.sign(x) * hw) / 2;
      expect(probeSolid(solids.body!, [mid, hd - W - 4, z], 1), `boss at x=${x}, z=${z}`).toBeGreaterThan(0.5);
    }
  });
  it("the servo cradle and hinge post stand on columns from the floor", () => {
    expect(probeSolid(solids.body!, [-25, -5, W + 10], 1)).toBeGreaterThan(0.5);
    expect(probeSolid(solids.body!, [18, 0, W + 10], 1)).toBeGreaterThan(0.5);
  });
  it("the neck has a wire channel from the head down to the pivot", () => {
    expect(probeSolid(solids.neck!, [NECK.channelX, NECK.channelY, zp], 2)).toBe(0);
    expect(probeSolid(solids.neck!, [NECK.channelX, NECK.channelY, z0 + 2], 2)).toBe(0);
    // Wide enough for ten wires: open 3 mm either side of its centre line.
    expect(probeSolid(solids.neck!, [NECK.channelX + 3, NECK.channelY, z0 + 2], 1)).toBe(0);
    expect(probeSolid(solids.neck!, [NECK.channelX - 3, NECK.channelY, z0 + 2], 1)).toBe(0);
  });
  it("the screen ledge in the head is braced at 45° to the front wall, so it prints without supports", () => {
    const win = screenWindow(styleId, d, getPart("ips-2.4-st7789"));
    const under = win.board.min[2] - C - 2; // the ledge's underside
    expect(probeSolid(solids.head!, [0, -hd + W + 0.75, under - 1], 0.5)).toBeGreaterThan(0.1); // brace at the wall
    expect(probeSolid(solids.head!, [0, -hd + W + 4.5, under - 3], 0.5)).toBe(0); // open below the diagonal
  });
  it("the back plate opening clears both USB-C ports", () => {
    const zUsb = W + BOARD_LIFT + 11.7;
    expect(probeSolid(solids.back!, [-9, hd - 1, zUsb], 1)).toBe(0);
    expect(probeSolid(solids.back!, [9, hd - 1, zUsb], 1)).toBe(0);
  });
});

describe("layout matches the real parts", () => {
  const p = deskBot("rounded-cube");
  const pl = STYLES["rounded-cube"].layout(p.parts, p.shell.params);
  it("the servo shaft sits on the nod axis (y = 0) with room for the horn", () => {
    const servo = pl.find((x) => x.partId === "servo-sg90")!.box;
    expect(servo.max[1] - SERVO.tab - SERVO.shaftFromEnd).toBeCloseTo(0, 5);
    expect(servo.max[0]).toBeCloseTo(-(NECK.halfX + SERVO.hornGap), 5);
  });
  it("the board is lifted for the Dupont plugs under its header pins", () => {
    const board = pl.find((x) => x.partId === "esp32s3-devkitc1")!.box;
    expect(board.min[2]).toBeGreaterThanOrEqual(W + 18);
  });
  it("a nod that would hit the board is reported against body height", () => {
    const d = p.shell.params;
    const issues = checkNodSweep("rounded-cube", { ...d, height: 50 });
    const h = issues.find((i) => i.param === "height");
    expect(h?.code).toBe("collision");
    expect(h!.min!).toBeGreaterThan(50);
    expect(checkNodSweep("rounded-cube", { ...d, height: h!.min! + 0.1 }).filter((i) => i.param === "height")).toEqual([]);
  });
});

describe.each(NODDING_STYLES)("speaker and microphone cutouts — %s", (styleId) => {
  const VOICE = ["clock", "reminders", "face", "dismiss-button", "nod", "speech", "voice"] as const;
  const p = newProject("talking bot");
  p.features = VOICE.map((id) => ({ id, enabled: true }));
  p.parts = selectParts([...VOICE]);
  p.shell = { styleId, params: { ...STYLES[styleId].defaults } };
  const hw = p.shell.params.width / 2;
  const centre = (id: string) => {
    const b = STYLES[styleId].layout(p.parts, p.shell.params).find((x) => x.partId === id)!.box;
    return [(b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2] as const;
  };
  it("cuts the speaker grille and the microphone hole where the parts sit", async () => {
    const body = (await buildPieces(p)).solids.body!;
    const [sy, sz] = centre("speaker-28mm");
    const [my, mz] = centre("mic-inmp441");
    expect(probeSolid(body, [hw - W / 2, sy, sz], 1.5)).toBe(0);
    expect(probeSolid(body, [hw - W / 2, sy, sz + 2.5], 1)).toBeGreaterThan(0); // wall between grille holes
    expect(probeSolid(body, [hw - W / 2, my, mz], 2)).toBe(0);
  }, 120000);
});
