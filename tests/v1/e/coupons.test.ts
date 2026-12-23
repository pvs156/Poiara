/** Fit-test pieces cut from the real solids, for every body, at its own and at grown sizes. */
import { describe, it, expect, beforeAll } from "vitest";
import { makeBox, measureVolume, type Shape3D } from "replicad";
import { buildCoupons, couponCuts, type BuiltCoupon, type CouponId } from "@/geometry/coupons";
import { buildSolids, type Solids } from "@/geometry/build";
import { CLEAR as C, WALL as W } from "@/geometry/checks";
import { edgeOf, BOARD_LIFT, HINGE, PIN_DEPTH, POD, SERVO, STYLES, bossPositions, displayOf, neckFor, screenWindow } from "@/geometry/styles";
import { STYLE_IDS, type StyleId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { bot, boundsOf, enclosed, grown, inside, loadCad, meshFaults, solidCount } from "./mesh";

beforeAll(loadCad, 120_000);

const legacy = (styleId: StyleId): ProjectDoc => ({
  ...bot(styleId),
  layout: "legacy",
  shell: { styleId, params: { ...STYLES[styleId].defaults, ...(styleId === "pod" ? { width: 90, depth: 80, height: 92 } : { width: 92, depth: 80, height: 58, headHeight: 58, neckGap: 17 }) } },
});
const oled = (styleId: StyleId): ProjectDoc => {
  const d = legacy(styleId);
  return { ...d, parts: d.parts.map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: "oled-1.3-sh1106" as const } : l)) };
};
const cases: [string, () => ProjectDoc][] = STYLE_IDS.flatMap((id): [string, () => ProjectDoc][] => [
  [`${id}, its own size`, () => bot(id)],
  [`${id}, grown by 1.6`, () => grown(bot(id), 1.6)],
  [`${id}, the size and layout of an old built bot`, () => legacy(id)],
  ...(STYLES[id].nods ? ([[`${id}, an old bot with the OLED`, () => oled(id)]] as [string, () => ProjectDoc][]) : []),
]);

type Point = [number, number, number];
/** Points of each slice that must be plastic, and ones that must be open, worked out from the design's sizes. */
function features(doc: ProjectDoc): Partial<Record<CouponId, { solid: Record<string, Point>; open: Record<string, Point> }>> {
  const s = STYLES[doc.shell.styleId], p = doc.shell.params;
  const hd = p.depth / 2;
  const floor = s.nods ? 0 : POD.foot;
  const pcb = floor + W + BOARD_LIFT + PIN_DEPTH; // the underside of the board
  const [bx, bossZ] = bossPositions(p, s.nods)[0];
  const bz = bossZ + floor;
  const ring = (y: number, where: string): Record<string, Point> => ({
    [`screw post, left, ${where}`]: [bx - 1.7, y, bz],
    [`screw post, right, ${where}`]: [bx + 1.7, y, bz],
    [`screw post, above, ${where}`]: [bx, y, bz + 1.7],
    [`screw post, below, ${where}`]: [bx, y, bz - 1.7],
  });
  const yb = hd - W - C - 10;
  const board = {
    solid: { ...ring(hd - W - 1, "at its mouth"), ...ring(hd - W - 7, "at its foot"), "left rail": [-(13 + C + 1), yb, pcb + 3] as Point, "right rail": [13 + C + 1, yb, pcb + 3] as Point, "end post": [0, hd - W - C - 2, pcb - 1] as Point },
    open: { "screw hole, mouth": [bx, hd - W - 1, bz] as Point, "screw hole, foot": [bx, hd - W - 7, bz] as Point, "room for the board": [0, hd - W - C - 2, pcb + 1] as Point },
  };

  const win = screenWindow(s.id, p, displayOf(doc.parts)!);
  const [x0, , z0] = win.board.min, [x1, , z1] = win.board.max;
  const wall = -hd + (s.nods ? W : POD.lip + 1); // the inside of the front
  const stops = wall + C + (win.board.max[1] - win.board.min[1]);
  const mid = (wall + stops) / 2, low = z0 + (z1 - z0) / 4;
  const screen = {
    solid: {
      "left rail": [x0 - C - 1, mid, low] as Point,
      "right rail": [x1 + C + 1, mid, low] as Point,
      ledge: [(x0 + x1) / 2, mid, z0 - C - 0.5] as Point,
      // Below the gap for the plugs on the screen's header.
      "left back stop": [x0 - C + 1.5, stops + 0.75, z0 + 5] as Point,
      "right back stop": [x1 + C - 1.5, stops + 0.75, low] as Point,
    },
    open: {
      "room for the screen": [(x0 + x1) / 2, mid, low] as Point,
      window: [win.cx, wall - 0.5, win.cz - win.h / 4] as Point,
      ...(edgeOf(p) && displayOf(doc.parts)!.extra?.pinSide === -1 ? { "room for the screen's plugs": [x0 + 1.3, stops + 0.75, (z0 + z1) / 2 - 1] as Point } : {}),
    },
  };
  if (!s.nods) return { "board-corner": board, "screen-mount": screen };

  const zp = s.pivotZ(p);
  const sx = -(neckFor(doc.parts).halfX + SERVO.hornGap) - SERVO.H; // the servo's far side
  const sy = SERVO.shaftFromEnd - SERVO.L - SERVO.tab; // and its front end
  return {
    "board-corner": board,
    "screen-mount": screen,
    "servo-cradle": {
      solid: { "cradle side": [sx - C - 1, sy + 10, zp], "cradle front": [sx + 10, sy - C - 1, zp], "cradle floor": [sx + 10, sy + 10, zp - SERVO.W / 2 - C - 0.75], "hinge post, front": [15, -3.5, zp], "hinge post, back": [15, 3.5, zp] },
      open: { "room for the servo": [sx + 10, sy + 10, zp], "hinge hole": [15, 0, zp] },
    },
    "hinge-pin": { solid: { pin: [10, 0, zp], cap: [HINGE.outerX + 0.75, 2.5, zp] }, open: {} },
  };
}

describe.each(cases)("fit-test pieces: %s", (_name, make) => {
  let doc: ProjectDoc, solids: Solids, coupons: BuiltCoupon[];
  beforeAll(async () => {
    await loadCad();
    doc = make();
    solids = buildSolids(doc);
    coupons = buildCoupons(doc, solids);
  }, 400_000);

  it("are each one closed solid with something in it, cut from the piece itself", () => {
    const servo = STYLES[doc.shell.styleId].nods;
    expect(coupons.map((c) => c.id)).toEqual(servo ? ["screen-mount", "board-corner", "servo-cradle", "hinge-pin"] : ["screen-mount", "board-corner"]);
    const cuts = couponCuts(doc);
    coupons.forEach((c, i) => {
      expect(meshFaults(c.positions), c.id).toEqual({ openEdges: 0, collapsed: 0 });
      expect(solidCount(c.positions), `${c.id} is one piece`).toBe(1);
      expect(c.volume, c.id).toBeGreaterThan(100);
      expect(Math.abs(enclosed(c.positions) / c.volume - 1), `${c.id} mesh against solid`).toBeLessThan(0.01);
      // Exactly the material the real piece has inside the cut: the slice cannot drift from what gets printed.
      const { box, from } = cuts[i];
      const real = solids[from]!;
      const inBox = box ? measureVolume(real.intersect(makeBox(box.min, box.max)) as Shape3D) : measureVolume(real);
      // (Loose tips of a neighbour's mount that the box also catches are left out: a few percent at most. That none of
      // the mounts themselves are among them is the next test.)
      expect(c.volume, c.id).toBeLessThanOrEqual(inBox + 1e-3);
      expect(c.volume, c.id).toBeGreaterThan(inBox * 0.9);
      // Much smaller than printing the shell.
      if (box) expect(c.volume, c.id).toBeLessThan(measureVolume(real) * 0.3);
      const { min, max } = boundsOf(c.positions);
      for (let k = 0; k < 3; k++) expect(max[k] - min[k], `${c.id} axis ${k}`).toBeLessThan(115);
    });
  }, 240_000);

  it("the finished pieces hold what FIT-TEST.txt says to try: rails, ledge, back stops, screw post with its hole, servo cradle and hinge post", () => {
    const wanted = features(doc);
    expect(Object.keys(wanted).sort()).toEqual(coupons.map((c) => c.id).sort());
    for (const c of coupons) {
      const { solid, open } = wanted[c.id]!;
      const found = (points: Record<string, Point>) => Object.fromEntries(Object.entries(points).map(([name, at]) => [name, inside(c.positions, at)]));
      const all = (points: Record<string, Point>, v: boolean) => Object.fromEntries(Object.keys(points).map((name) => [name, v]));
      expect(found(solid), `${c.id}: plastic`).toEqual(all(solid, true));
      expect(found(open), `${c.id}: open`).toEqual(all(open, false));
    }
  }, 120_000);
});

describe("which fit-test pieces a design has", () => {
  it("no servo, no cradle and no hinge pin; no screen, no screen mount", () => {
    expect(couponCuts(bot("rounded-cube", ["clock", "face"])).map((c) => c.id)).toEqual(["screen-mount", "board-corner"]);
    const blind = bot("rounded-cube");
    blind.parts = blind.parts.filter((l) => l.partId !== "ips-2.4-st7789");
    expect(couponCuts(blind).map((c) => c.id)).toEqual(["board-corner", "servo-cradle", "hinge-pin"]);
  });
  it("builds the solids itself when none are given", () => {
    expect(buildCoupons(bot("retro-tv", ["clock"])).map((c) => c.id)).toEqual(["screen-mount", "board-corner"]);
  }, 120_000);
});
