import { describe, it, expect } from "vitest";
import { placeParts, PLACED_BY_RULE } from "@/geometry/placer";
import { STYLES, allowedFeatures, screenWindow } from "@/geometry/styles";
import { aabbOverlap, WALL, CLEAR } from "@/geometry/checks";
import { selectParts } from "@/derive/selectParts";
import { getPart } from "@/catalog/parts";
import { FEATURE_IDS, STYLE_IDS, type FeatureId, type StyleId } from "@/model/ids";
import type { AABB } from "@/geometry/types";

const inside = (b: AABB, z: AABB) => [0, 1, 2].every((k) => b.min[k] >= z.min[k] - 1e-6 && b.max[k] <= z.max[k] + 1e-6);
const centre = (b: AABB) => [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2);
const clearanceOf = (id: string) => getPart(id as never).placement?.clearance ?? 0;

/** Every allowed feature at once, then each feature on its own. */
const cases = (styleId: StyleId): [string, FeatureId[]][] => [
  ["every feature", allowedFeatures(styleId, [...FEATURE_IDS])],
  ...allowedFeatures(styleId, [...FEATURE_IDS]).map((f) => [f, [f]] as [string, FeatureId[]]),
];

describe.each(STYLE_IDS)("placer on %s defaults", (styleId) => {
  const style = STYLES[styleId];
  const d = style.defaults;
  const zones = style.zones(d);
  const pieces = style.pieceBoxes(d);

  describe.each(cases(styleId))("%s", (_, features) => {
    const parts = selectParts(features, styleId);
    const res = placeParts(styleId, parts, d);

    it("places every part", () => {
      expect(res.unplaced).toEqual([]);
      const want = parts.filter((l) => getPart(l.partId).placement).map((l) => l.partId).sort();
      expect(res.placements.map((p) => p.partId).sort()).toEqual(want);
    });

    it("no two parts in a piece overlap, keeping their clearance", () => {
      const pl = res.placements;
      for (let i = 0; i < pl.length; i++)
        for (let j = i + 1; j < pl.length; j++) {
          if (pl[i].piece !== pl[j].piece) continue;
          const fixed = PLACED_BY_RULE.includes(pl[i].partId) && PLACED_BY_RULE.includes(pl[j].partId);
          const m = fixed ? CLEAR : Math.max(clearanceOf(pl[i].partId), clearanceOf(pl[j].partId));
          expect(aabbOverlap(pl[i].box, pl[j].box, m - 1e-6), `${pl[i].partId} vs ${pl[j].partId}`).toBe(false);
        }
    });

    it("every part lies inside its zone and its piece", () => {
      for (const p of res.placements) {
        const zone = zones.find((z) => z.name === res.zoneOf[p.partId]);
        expect(zone, p.partId).toBeDefined();
        expect(zone!.piece).toBe(p.piece);
        expect(inside(p.box, zone!.box), `${p.partId} in ${zone!.name}`).toBe(true);
        expect(inside(p.box, pieces[p.piece]!), `${p.partId} in ${p.piece}`).toBe(true);
      }
    });

    it("parts placed by fill keep clear of the fixed mechanism", () => {
      const keep = style.keepOut?.(parts, d) ?? [];
      for (const p of res.placements.filter((x) => !PLACED_BY_RULE.includes(x.partId)))
        for (const k of keep.filter((x) => x.piece === p.piece))
          expect(aabbOverlap(p.box, k.box, clearanceOf(p.partId) - 1e-6), `${p.partId} vs ${k.what}`).toBe(false);
    });

    it("keeps the hub's headroom free", () => {
      const hub = res.placements.find((p) => p.partId === "power-hub");
      if (!hub) return;
      const head = getPart("power-hub").placement!.headroom!;
      expect(head).toBe(15);
      const room: AABB = { min: [hub.box.min[0], hub.box.min[1], hub.box.max[2]], max: [hub.box.max[0], hub.box.max[1], hub.box.max[2] + head] };
      for (const p of res.placements.filter((x) => x.partId !== "power-hub" && x.piece === hub.piece))
        expect(aabbOverlap(room, p.box), p.partId).toBe(false);
      for (const k of (style.keepOut?.(parts, d) ?? []).filter((x) => x.piece === hub.piece)) expect(aabbOverlap(room, k.box), k.what).toBe(false);
    });
  });

  const all = selectParts(allowedFeatures(styleId, [...FEATURE_IDS]), styleId);

  it("is deterministic", () => {
    expect(placeParts(styleId, all, d)).toEqual(placeParts(styleId, all, d));
  });

  it("pins the board with its USB end against the back wall", () => {
    const b = placeParts(styleId, all, d).placements.find((p) => p.partId === "esp32s3-devkitc1")!.box;
    expect(Math.abs(b.max[1] - (d.depth / 2 - WALL - CLEAR))).toBeLessThanOrEqual(1);
  });

  it("puts the screen board exactly where the window puts it", () => {
    const screen = getPart(style.display);
    const b = placeParts(styleId, all, d).placements.find((p) => p.partId === style.display)!.box;
    expect(centre(b)).toEqual(centre(screenWindow(styleId, d, screen).board));
  });

  it("places the board, screen, servo and button on today's hand-written spots", () => {
    const today = style.layout(all, d);
    for (const p of placeParts(styleId, all, d).placements.filter((x) => PLACED_BY_RULE.includes(x.partId))) {
      const was = today.find((x) => x.partId === p.partId)!;
      expect(p.box, p.partId).toEqual(was.box);
      expect(p.piece, p.partId).toBe(was.piece);
    }
  });

  it("opens the speaker through the wall of the zone it sits in", () => {
    const res = placeParts(styleId, all, d);
    const spk = res.placements.find((p) => p.partId === "speaker-28mm")!;
    const zone = zones.find((z) => z.name === res.zoneOf["speaker-28mm"])!;
    expect(zone.outward).not.toBeNull();
    expect(spk.faceCutouts.map((c) => c.face)).toEqual([zone.outward === "up" ? "top" : zone.outward === "down" ? "bottom" : zone.outward]);
  });

  it("skips parts with no placement rule without reporting them", () => {
    const res = placeParts(styleId, all, d);
    for (const id of ["adapter-usbc-5v3a", "wires-dupont-ff-20", "screws-m2x8"] as const) {
      expect(all.some((l) => l.partId === id)).toBe(true);
      expect(res.unplaced).not.toContain(id);
      expect(res.placements.some((p) => p.partId === id)).toBe(false);
    }
  });
});

describe("placer limits", () => {
  it("a Classic only 40 mm wide has no room for the voice parts", () => {
    // At the old Classic size (84 × 80 × 58 / 54): the grown default depth leaves room in front of the board.
    // The mic (14 × 14 × 3) still fits on the right wall above the board rails; the speaker and amp don't.
    const parts = selectParts(["speech", "voice"], "rounded-cube");
    const res = placeParts("rounded-cube", parts, { ...STYLES["rounded-cube"].defaults, width: 40, depth: 80, height: 58, headHeight: 54 });
    expect(res.unplaced).toEqual(expect.arrayContaining(["speaker-28mm", "amp-max98357a"]));
  });

  it("zones scale with the body", () => {
    const d = STYLES["rounded-cube"].defaults;
    const floor = (w: number) => STYLES["rounded-cube"].zones({ ...d, width: w }).find((z) => z.name === "floor")!.box;
    expect(floor(d.width + 20).max[0] - floor(d.width).max[0]).toBeCloseTo(10, 6);
  });
});
