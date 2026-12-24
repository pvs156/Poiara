import { beforeAll, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { buildPieces, initCad } from "@/geometry/build";
import { placementsFor } from "@/geometry/fit";
import { allowedFeatures, NODDING_STYLES, STYLES } from "@/geometry/styles";
import { deriveFor } from "@/derive/design";
import { planWiring, Space, throughNeck, WIRE_LENGTH, WIRE_SLACK, type SolidPiece, type WiringPlan } from "@/geometry/wiring";
import type { Vec3 } from "@/geometry/types";
import { HERO_FEATURES, heroProject } from "@/landing/meshData";
import { olderParts } from "../v1/_kit/docs";
import { FEATURE_IDS, STYLE_IDS, type FeatureId } from "@/model/ids";

const require = createRequire(import.meta.url);
beforeAll(async () => {
  await initCad((await import("replicad-opencascadejs")).default as never, require.resolve("replicad-opencascadejs/wasm"));
}, 60000);

/** The smallest bot, the landing page's, and one with every part Poiara has, each in the body it is grown to. */
const MIXES: [string, FeatureId[]][] = [
  ["only a clock", ["clock"]],
  ["the usual parts", HERO_FEATURES],
  ["everything", [...FEATURE_IDS]],
];
/** Bots that were built keep the older parts; new ones are made from today's. */
const bots = STYLE_IDS.flatMap((s) => MIXES.flatMap(([name, f]) => (["today's parts", "the older parts"] as const).map((parts) => [s, name, parts, f] as const)));

describe.each(bots)("the wires of a %s with %s, %s", (styleId, _name, parts, features) => {
  const older = parts === "the older parts";
  const hero = older ? { ...heroProject(styleId), parts: olderParts(HERO_FEATURES, styleId) } : heroProject(styleId);
  const made = deriveFor(hero, allowedFeatures(styleId, features), styleId);
  const doc = { ...hero, ...made.patch };
  const placements = placementsFor(doc);
  let pieces: SolidPiece[];
  let plan: WiringPlan;
  beforeAll(async () => {
    pieces = (await buildPieces(doc)).pieces.map((p) => ({ name: p.name, positions: p.mesh.positions }));
    const t = performance.now();
    plan = planWiring({ pieces, placements, pins: doc.pins });
    if (process.env.SHOW) console.log("SHOW", styleId, _name, Math.round(performance.now() - t), "ms", JSON.stringify(plan.issues.map((i) => i.message)), "longest", Math.round(Math.max(...plan.routes.map((r) => r.length))));
  }, 120000);

  it("has a way through for every wire, room for every plug, and long enough jumper wires", () => {
    expect(plan.issues).toEqual([]);
    expect(plan.routes.map((r) => r.key)).toHaveLength(doc.pins.length);
    // With today's parts the room to work with is measured with the back off, when the wires are put on (tests/geometry/kit).
    for (const r of plan.routes) expect(r.length, r.key).toBeLessThanOrEqual(older ? WIRE_LENGTH - WIRE_SLACK : WIRE_LENGTH);
  });
  it("never runs a wire through plastic", () => {
    const space = new Space(pieces);
    for (const r of plan.routes)
      for (let i = 1; i < r.path.length; i++)
        for (let t = 0; t <= 1; t += 0.05) {
          const p = r.path[i].map((v, k) => r.path[i - 1][k] + (v - r.path[i - 1][k]) * t) as Vec3;
          expect(space.at(p), `${r.key} at ${p.map((v) => v.toFixed(1))}`).not.toBe(1);
        }
  });
  it.runIf(older && NODDING_STYLES.includes(styleId as never))("takes every wire from the head down the neck's channel", () => {
    const z = STYLES[styleId].pivotZ(doc.shell.params);
    const up = new Set(placements.filter((p) => p.piece === "head").map((p) => p.partId));
    const wires = plan.routes.filter((r) => up.has(r.partId));
    expect(wires.length).toBeGreaterThanOrEqual(8);
    for (const r of wires) expect(throughNeck(r.path, z), r.key).toBe(true);
  });
});
