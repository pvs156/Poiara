import { describe, it, expect } from "vitest";
import { placeParts, PLACED_BY_RULE } from "@/geometry/placer";
import { STYLES, allowedFeatures, screenWindow } from "@/geometry/styles";
import { aabbOverlap, WALL, CLEAR } from "@/geometry/checks";
import { olderParts as selectParts } from "../v1/_kit/docs";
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
    const screen = getPart("ips-2.4-st7789"); // the older parts' screen: these are the bodies built bots have
    const b = placeParts(styleId, all, d).placements.find((p) => p.partId === "ips-2.4-st7789")!.box;
    expect(centre(b)).toEqual(centre(screenWindow(styleId, d, screen).board));
  });

  it("places the board, screen, servo and button on today's hand-written spots", () => {
    const today = style.legacyLayout(all, d);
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

/** Whether a fixed mechanism box belongs to this part (the board's rails, the servo's cradle, the screen's mount). */
const owns = (partId: string, k: { owner?: string }) => k.owner === partId;

describe.each(STYLE_IDS)("placer off the defaults on %s", (styleId) => {
  const style = STYLES[styleId];
  const d = style.defaults;
  const parts = selectParts(allowedFeatures(styleId, [...FEATURE_IDS]), styleId);
  const grid: [number, number, number][] = [];
  for (const w of [0.55, 0.7, 0.85, 1, 1.2]) for (const dp of [0.55, 0.7, 0.85, 1, 1.2]) for (const h of [0.55, 0.7, 0.85, 1, 1.2]) grid.push([d.width * w, d.depth * dp, d.height * h]);
  // Sizes a review found reported as fitting with parts overlapping.
  const seen: Record<StyleId, [number, number, number]> = { "retro-tv": [77.7, 109.2, 54], "rounded-cube": [89.4, 110.2, 45.3], pod: [133.9, 79.6, 76.2] };
  grid.push(seen[styleId]);
  it("when everything is placed, nothing overlaps another part or the mechanism", () => {
    let fitted = 0;
    for (const [width, depth, height] of grid) {
      const p = { ...d, width, depth, height };
      const res = placeParts(styleId, parts, p);
      if (res.unplaced.length) continue;
      fitted++;
      const pl = res.placements;
      const at = `${width.toFixed(1)}×${depth.toFixed(1)}×${height.toFixed(1)}`;
      for (let i = 0; i < pl.length; i++)
        for (let j = i + 1; j < pl.length; j++) {
          if (pl[i].piece !== pl[j].piece) continue;
          const fixed = PLACED_BY_RULE.includes(pl[i].partId) && PLACED_BY_RULE.includes(pl[j].partId);
          const m = fixed ? CLEAR : Math.max(clearanceOf(pl[i].partId), clearanceOf(pl[j].partId));
          expect(aabbOverlap(pl[i].box, pl[j].box, m - 1e-6), `${at}: ${pl[i].partId} vs ${pl[j].partId}`).toBe(false);
        }
      for (const q of pl)
        for (const k of (style.keepOut?.(parts, p) ?? []).filter((x) => x.piece === q.piece && !owns(q.partId, x)))
          expect(aabbOverlap(q.box, k.box, PLACED_BY_RULE.includes(q.partId) ? 0 : clearanceOf(q.partId) - 1e-6), `${at}: ${q.partId} vs ${k.what}`).toBe(false);
    }
    expect(fitted).toBeGreaterThan(0);
  });
});

describe("the amp sits by its speaker", () => {
  it.each(STYLE_IDS)("%s: on the speaker's wall, close to it", (styleId) => {
    const d = STYLES[styleId].defaults;
    const res = placeParts(styleId, selectParts(allowedFeatures(styleId, [...FEATURE_IDS]), styleId), d);
    expect(getPart("amp-max98357a").placement!.zones).toEqual(["right-wall", "floor", "back-wall"]);
    expect(res.zoneOf["amp-max98357a"]).toBe(res.zoneOf["speaker-28mm"]);
    const c = (id: string) => centre(res.placements.find((p) => p.partId === id)!.box);
    const [a, s] = [c("amp-max98357a"), c("speaker-28mm")];
    expect(Math.hypot(a[0] - s[0], a[1] - s[1], a[2] - s[2])).toBeLessThan(50);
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
