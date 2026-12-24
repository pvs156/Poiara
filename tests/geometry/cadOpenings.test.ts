/**
 * The CAD of placed ("zones") designs: holes follow the placer's spots, every placed part has room in the real
 * printed solid, and the keep-outs the placer avoids still match the mechanism the CAD builds (so they can't drift).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { createRequire } from "node:module";
import { makeBox, measureVolume, type Shape3D } from "replicad";
import { buildPieces, initCad, probeSolid } from "@/geometry/build";
import { placementsFor } from "@/geometry/fit";
import { PLACED_BY_RULE } from "@/geometry/placer";
import { newProject, type ProjectDoc } from "@/model/project";
import { olderParts as selectParts } from "../v1/_kit/docs";
import { STYLES, allowedFeatures, POD } from "@/geometry/styles";
import { WALL as W } from "@/geometry/checks";
import { FEATURE_IDS, STYLE_IDS, type FeatureId, type PieceName, type StyleId } from "@/model/ids";
import type { AABB, Vec3 } from "@/geometry/types";

const require = createRequire(import.meta.url);
beforeAll(async () => {
  await initCad((await import("replicad-opencascadejs")).default, require.resolve("replicad-opencascadejs/wasm"));
}, 60000);

function design(styleId: StyleId, features: FeatureId[]): ProjectDoc {
  const p = newProject("placed bot");
  const f = allowedFeatures(styleId, features);
  p.features = f.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(f, styleId);
  p.shell = { styleId, params: { ...STYLES[styleId].defaults } };
  return p;
}

/** Volume (mm³) of `shape` inside the box. */
const volumeIn = (shape: Shape3D, b: AABB) => measureVolume(shape.intersect(makeBox(b.min, b.max)) as Shape3D);
const centre = (b: AABB) => [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2) as Vec3;
const box = (min: Vec3, max: Vec3): AABB => ({ min, max });

describe.each(STYLE_IDS)("%s with every allowed feature, placed by zones", (styleId) => {
  const p = design(styleId, [...FEATURE_IDS]);
  const d = p.shell.params;
  const hw = d.width / 2, hd = d.depth / 2;
  const pod = !STYLES[styleId].nods;
  let solids: Awaited<ReturnType<typeof buildPieces>>["solids"];
  beforeAll(async () => {
    expect(p.layout).toBe("zones");
    solids = (await buildPieces(p)).solids;
  }, 120000);

  it("every part the placer filled in has room in the printed solid", () => {
    for (const pl of placementsFor(p).filter((x) => !PLACED_BY_RULE.includes(x.partId)))
      expect(volumeIn(solids[pl.piece as PieceName]!, pl.box), pl.partId).toBeLessThan(0.01);
  });

  it("cuts the speaker grille and the microphone hole where the parts sit", () => {
    const pl = placementsFor(p);
    for (const id of ["speaker-28mm", "mic-inmp441"] as const) {
      const part = pl.find((x) => x.partId === id)!;
      const face = part.faceCutouts[0].face;
      expect(["left", "right"]).toContain(face);
      const [, y, z] = centre(part.box);
      const x = (face === "right" ? 1 : -1) * (hw - W / 2);
      expect(probeSolid(solids.body!, [x, y, z], 1.5), id).toBe(0);
      // The wall stays solid well away from the hole.
      expect(probeSolid(solids.body!, [x, y, z + 16], 1), id).toBeGreaterThan(0);
    }
  });

  it("opens the back plate over the USB-C power input", () => {
    const usb = placementsFor(p).find((x) => x.partId === "usbc-power-in")!;
    const [x, , z] = centre(usb.box);
    expect(probeSolid(solids.back!, [x, hd - W / 2, z], 1.5)).toBe(0);
    expect(probeSolid(solids.back!, [x, hd - W / 2, z + 8], 1)).toBeGreaterThan(0);
    // Still the board's own opening, as before.
    const zUsb = (pod ? POD.foot : 0) + W + 18 + 8.5 + 3.2;
    expect(probeSolid(solids.back!, [0, hd - W / 2, zUsb], 1)).toBe(0);
  });
});

describe.each(STYLE_IDS)("%s with a buzzer, placed by zones", (styleId) => {
  it("drills the buzzer's sound holes where it sits", async () => {
    const p = design(styleId, ["clock", "face", "alarm-sound"]);
    const bz = placementsFor(p).find((x) => x.partId === "buzzer-passive-12mm")!;
    const face = bz.faceCutouts[0].face;
    const solids = (await buildPieces(p)).solids;
    const [cx, cy, cz] = centre(bz.box);
    if (face === "back") expect(probeSolid(solids.back!, [cx, p.shell.params.depth / 2 - W / 2, cz], 1.5)).toBe(0);
    else expect(probeSolid(solids.body!, [(face === "right" ? 1 : -1) * (p.shell.params.width / 2 - W / 2), cy, cz], 1.5)).toBe(0);
  }, 120000);
});

describe("keep-outs match the mechanism the CAD builds", () => {
  /** The 1 mm slab just outside one face of `b` (axis k, the max side when `hi`), the other two axes as `b`. */
  const slab = (b: AABB, k: number, hi: boolean): AABB => {
    const s = box([...b.min] as Vec3, [...b.max] as Vec3);
    if (hi) {
      s.min[k] = b.max[k];
      s.max[k] = b.max[k] + 1;
    } else {
      s.max[k] = b.min[k];
      s.min[k] = b.min[k] - 1;
    }
    return s;
  };

  it.each(STYLE_IDS)("%s: the board rails fill their keep-out and nothing of them reaches past it", async (styleId) => {
    // No servo, so its column (which stands beside the rails) isn't in the way of the probes.
    const p = design(styleId, ["clock", "face"]);
    const body = (await buildPieces(p)).solids.body!;
    const k = STYLES[styleId].keepOut!(p.parts, p.shell.params).find((x) => x.what === "board rails")!.box;
    // Above the floor, so the floor and feet don't count.
    const floorTop = (STYLES[styleId].nods ? 0 : POD.foot) + W + 0.5;
    const inner = box([k.min[0], k.min[1], floorTop], [k.max[0], k.max[1], k.max[2]]);
    expect(volumeIn(body, inner)).toBeGreaterThan(100);
    for (const [ax, hi] of [[0, false], [0, true], [2, true]] as const) expect(volumeIn(body, slab(inner, ax, hi)), `axis ${ax} ${hi}`).toBeLessThan(0.01);
    // And the rails reach the keep-out's sides and top.
    expect(probeSolid(body, [k.min[0] + 0.5, (k.min[1] + k.max[1]) / 2, k.max[2] - 0.5], 0.5)).toBeGreaterThan(0);
    expect(probeSolid(body, [k.max[0] - 0.5, (k.min[1] + k.max[1]) / 2, k.max[2] - 0.5], 0.5)).toBeGreaterThan(0);
  }, 120000);

  it.each(["rounded-cube", "retro-tv"] as const)("%s: the servo cradle and hinge post fill their keep-outs and stay inside them", async (styleId) => {
    const p = design(styleId, ["clock", "face", "nod"]);
    const body = (await buildPieces(p)).solids.body!;
    const keep = STYLES[styleId].keepOut!(p.parts, p.shell.params);
    const cradle = keep.find((x) => x.what === "servo cradle")!.box;
    const hinge = keep.find((x) => x.what === "hinge post")!.box;
    expect(volumeIn(body, cradle)).toBeGreaterThan(200);
    expect(volumeIn(body, hinge)).toBeGreaterThan(50);
    // Outward (toward the wall), front and back of the cradle; outward and front of the hinge post. The roof above is
    // the body's own top, so the top faces aren't probed.
    for (const [ax, hi] of [[0, false], [1, false], [1, true]] as const) expect(volumeIn(body, slab(cradle, ax, hi)), `cradle axis ${ax} ${hi}`).toBeLessThan(0.01);
    for (const [ax, hi] of [[0, true], [1, false], [1, true]] as const) {
      // Leave out the column under the post (its own keep-out) and the roof.
      const s = slab(hinge, ax, hi);
      s.max[2] = Math.min(s.max[2], p.shell.params.height - W - 0.5);
      expect(volumeIn(body, s), `hinge axis ${ax} ${hi}`).toBeLessThan(0.01);
    }
  }, 120000);
});
