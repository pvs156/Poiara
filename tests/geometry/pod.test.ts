import { describe, it, expect, beforeAll } from "vitest";
import { createRequire } from "node:module";
import { buildPieces, initCad, probeSolid } from "@/geometry/build";
import { newProject, type ProjectDoc } from "@/model/project";
import { olderParts as selectParts } from "../v1/_kit/docs";
import { STYLES, POD, bossPositions } from "@/geometry/styles";
import { withDependencies } from "@/ai/mapPrompt";
import type { FeatureId } from "@/model/ids";
import { getPart } from "@/catalog/parts";

const require = createRequire(import.meta.url);
beforeAll(async () => {
  await initCad((await import("replicad-opencascadejs")).default, require.resolve("replicad-opencascadejs/wasm"));
}, 60000);

const podParts = (f: FeatureId[]) => selectParts(f, "pod");
function podDesign(features: FeatureId[]): ProjectDoc {
  const p = newProject("pod bot");
  const all = withDependencies(features);
  p.features = all.map((id) => ({ id, enabled: true }));
  p.parts = podParts(all);
  // Pinned to the 90 × 80 × 92 Pod these probes were measured on, with the hand-written layout Pods were built with
  // (a built Pod is reprinted from it). The defaults grew in the auto-placement work, and at this size the placer
  // has no room for the power parts; tests/geometry/cadOpenings.test.ts covers the CAD of placed ("zones") Pods.
  p.shell = { styleId: "pod", params: { ...STYLES.pod.defaults, width: 90, depth: 80, height: 92, edgeRadius: undefined } };
  p.layout = "legacy";
  return p;
}

describe("pod CAD", () => {
  const p = podDesign(["clock", "face", "reminders", "speech", "voice"]);
  let built: Awaited<ReturnType<typeof buildPieces>>;
  beforeAll(async () => {
    built = await buildPieces(p);
  }, 120000);

  it("builds only the body and the back", () => {
    expect(built.pieces.map((x) => x.name)).toEqual(["body", "back"]);
    expect(Object.keys(built.solids).sort()).toEqual(["back", "body"]);
  });
  it("cuts a landscape window to the visible area, in a 2 mm bezel lip", () => {
    const body = built.solids.body!;
    const { visW, visH } = getPart("ips-2.4-st7789").extra!;
    expect(visW).toBeGreaterThan(visH);
    const zc = 6 + 0.58 * 92, front = -40;
    expect(probeSolid(body, [0, front + 1, zc], 2)).toBe(0); // through-opening
    expect(probeSolid(body, [visW / 2 - 1, front + 1, zc], 1)).toBe(0); // the opening runs the visible width
    expect(probeSolid(body, [0, front + 1, zc + visH / 2 - 1], 1)).toBe(0); // and the visible height
    expect(probeSolid(body, [visW / 2 + 1, front + 0.5, zc], 0.8)).toBe(0); // recess, outside the opening
    expect(probeSolid(body, [visW / 2 + 1, front + 2.5, zc], 0.8)).toBeGreaterThan(0); // the lip behind the recess
    expect(probeSolid(body, [visW / 2 + 3, front + 0.5, zc], 0.8)).toBeGreaterThan(0); // the wall outside the recess
    expect(probeSolid(body, [0, front + 0.5, zc + visH / 2 + 3], 0.8)).toBeGreaterThan(0); // and above it
  });
  it("opens the grille and the microphone hole on the right wall", () => {
    const body = built.solids.body!;
    expect(probeSolid(body, [44, -12, 6 + 34], 1.5)).toBe(0);
    expect(probeSolid(body, [44, 22, 6 + 34], 2)).toBe(0);
    expect(probeSolid(body, [44, -12, 6 + 34 + 2.5], 1)).toBeGreaterThan(0); // wall between grille holes
  });
  it("stands on two feet, prints face-down on a flat front", () => {
    const body = built.solids.body!;
    expect(probeSolid(body, [26, 0, 3], 2)).toBeGreaterThan(0);
    expect(probeSolid(body, [-26, 0, 3], 2)).toBeGreaterThan(0);
    expect(probeSolid(body, [0, 0, 3], 2)).toBe(0);
    for (const [x, z] of [[-35, 20], [35, 20], [-35, 90], [35, 90]]) expect(probeSolid(body, [x, -39.75, z], 0.5)).toBeGreaterThan(0); // front plane is solid at its corners
    expect(probeSolid(body, [0, -40.5, 50], 0.8)).toBe(0); // nothing proud of the front plane (logo is debossed)
  });
  it("debosses the logo into the front, lower left", () => {
    const body = built.solids.body!;
    const solidAt = (x: number, z: number) => probeSolid(body, [x, -39.85, z], 0.3);
    // The 7 mm mark (a ring with a centre dot) is cut into the face; the face beside it stays solid.
    const [lx, lz] = [-45 + 14, 6 + 12];
    for (const [dx, dz] of [[2.9, 0], [-2.9, 0], [0, 2.9], [0, -2.9], [0, 0]]) expect(solidAt(lx + dx, lz + dz), `mark at ${dx},${dz}`).toBe(0);
    expect(solidAt(-45 + 14 + 6, 6 + 12)).toBeGreaterThan(0);
  });
  it("bulges its side panels outward by at most 1.5 mm", () => {
    const bb = built.solids.body!.boundingBox.bounds;
    expect(bb[1][0]).toBeGreaterThan(45.5);
    expect(bb[1][0]).toBeLessThanOrEqual(46.5 + 1e-6);
    expect(bb[0][1]).toBeCloseTo(-40, 3);
  });
  it("has the button stub on top", () => {
    const body = built.solids.body!;
    expect(probeSolid(body, [0, 0, 98 + 4], 2)).toBe(0); // pocket
    expect(probeSolid(body, [9.2, 0, 98 + 4], 1)).toBeGreaterThan(0); // stub wall
  });
  it("ties the back-plate screw bosses into the shell and drills the plate to match", () => {
    for (const [x, z] of bossPositions(p.shell.params, false)) {
      expect(probeSolid(built.solids.body!, [x + 1.8, 40 - 2 - 4, z + POD.foot], 0.8), `boss at ${x},${z}`).toBeGreaterThan(0);
      expect(probeSolid(built.solids.back!, [x, 39, z + POD.foot], 1.5)).toBe(0);
    }
  });
});

describe("pod with a buzzer", () => {
  it("drills the buzzer's sound holes in the left wall where it sits", async () => {
    const p = podDesign(["clock", "face", "reminders"]);
    const b = STYLES.pod.legacyLayout(p.parts, p.shell.params).find((x) => x.partId === "buzzer-passive-12mm")!.box;
    const body = (await buildPieces(p)).solids.body!;
    expect(probeSolid(body, [-45 + 1, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2], 1.5)).toBe(0);
  }, 120000);
});
