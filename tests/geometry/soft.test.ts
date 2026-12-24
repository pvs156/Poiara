/** The soft finish: rounded top edges and a separate screen frame. A design saved without it keeps the body it had. */
import { describe, it, expect, beforeAll } from "vitest";
import { createRequire } from "node:module";
import { measureVolume, type Shape3D } from "replicad";
import { buildPieces, initCad, probeSolid } from "@/geometry/build";
import { checkFit, headClipsBody, requiredNeckGap, NOD_RANGE, WALL as W } from "@/geometry/checks";
import { STYLES, NODDING_STYLES, bossPositions, buttonAt, piecesOf, screenWindow } from "@/geometry/styles";
import { getPart } from "@/catalog/parts";
import { olderParts as selectParts } from "../v1/_kit/docs";
import { newProject, ProjectDocSchema, type ProjectDoc, type ShellParams } from "@/model/project";
import { STYLE_IDS, type FeatureId, type StyleId } from "@/model/ids";

const require = createRequire(import.meta.url);
beforeAll(async () => {
  await initCad((await import("replicad-opencascadejs")).default, require.resolve("replicad-opencascadejs/wasm"));
}, 60000);

const DESK: FeatureId[] = ["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"];
function design(styleId: StyleId, params: ShellParams = STYLES[styleId].defaults): ProjectDoc {
  const p = newProject("desk bot");
  const f = DESK.filter((id) => !STYLES[styleId].unavailable[id]);
  p.features = f.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(f, styleId);
  p.shell = { styleId, params: { ...params } };
  return p;
}

/** The bodies' sizes, and the volumes (mm³) of their pieces, as they were before the soft finish. */
const BEFORE: Record<StyleId, { params: ShellParams; volume: Record<string, number> }> = {
  "rounded-cube": {
    params: { width: 109, depth: 104, height: 75.5, cornerRadius: 6, headHeight: 70, neckGap: 17.5, faceScale: 1, color: "#f4efe6" },
    volume: { body: 155619.99, head: 76876.03, neck: 22354.82, back: 15015.25, pin: 166.11 },
  },
  "retro-tv": {
    params: { width: 111, depth: 103, height: 75, cornerRadius: 6, headHeight: 76.5, neckGap: 18, faceScale: 1.3, color: "#d9534f" },
    volume: { body: 155002.24, head: 80036.26, neck: 22709.69, back: 15212.05, pin: 166.11 },
  },
  pod: {
    params: { width: 124, depth: 110.5, height: 127, cornerRadius: 18, headHeight: 0, neckGap: 0, faceScale: 1, color: "#e9603f" },
    volume: { body: 160756.25, back: 30423.13 },
  },
};

describe.each(STYLE_IDS)("a %s saved before the soft finish", (styleId) => {
  it("prints the same pieces, to a tenth of a cubic millimetre", async () => {
    const { params, volume } = BEFORE[styleId];
    const { pieces } = await buildPieces(design(styleId, params));
    expect(pieces.map((x) => x.name)).toEqual(Object.keys(volume));
    for (const x of pieces) expect(x.volume, x.name).toBeCloseTo(volume[x.name], 1);
  }, 120000);
  it("loads without gaining it", () => {
    const doc = ProjectDocSchema.parse(JSON.parse(JSON.stringify(design(styleId, BEFORE[styleId].params))));
    expect(doc.shell.params.edgeRadius).toBeUndefined();
  });
});

describe.each(NODDING_STYLES)("a new %s", (styleId) => {
  const p = design(styleId);
  const s = STYLES[styleId], d = p.shell.params;
  const hw = d.width / 2, hd = d.depth / 2, roof = s.headBottomZ(d) + d.headHeight;
  let solids: Awaited<ReturnType<typeof buildPieces>>["solids"];
  beforeAll(async () => {
    solids = (await buildPieces(p)).solids;
  }, 120000);

  it("fits its parts", () => expect(checkFit(p.parts, styleId, d)).toEqual([]));

  it("is rounded over at the top of the body and the head", () => {
    expect(d.edgeRadius).toBeGreaterThan(8);
    for (const [solid, top] of [[solids.body!, d.height], [solids.head!, roof]] as const) {
      expect(probeSolid(solid, [hw - 1.5, 0, top - 1.5], 2)).toBe(0);
      expect(probeSolid(solid, [0, -hd + 1.5, top - 1.5], 2)).toBe(0);
    }
  });

  it("keeps a 2 mm wall round the curve", () => {
    const e = d.edgeRadius!, at = (r: number, top: number): [number, number, number] => [hw - e + r * Math.SQRT1_2, 12, top - e + r * Math.SQRT1_2];
    for (const [solid, top] of [[solids.body!, d.height], [solids.head!, roof]] as const) {
      expect(probeSolid(solid, at(e - W / 2, top), 1)).toBeGreaterThan(0.95);
      expect(probeSolid(solid, at(e - W - 1, top), 0.5)).toBe(0);
      expect(probeSolid(solid, at(e + 1, top), 0.5)).toBe(0);
    }
  });

  it("nods the whole way without the printed head or neck touching the printed body", () => {
    const pivot = s.pivotZ(d);
    for (const deg of [NOD_RANGE.min, 0, NOD_RANGE.max])
      for (const n of ["head", "neck"] as const) {
        const turned = solids[n]!.clone().rotate(deg, [0, 0, pivot], [1, 0, 0]) as Shape3D;
        expect(measureVolume(turned.intersect(solids.body!.clone()) as Shape3D), `${n} at ${deg}°`).toBeLessThan(0.01);
      }
  });

  it("needs less of a gap under the head than a square body does", () => {
    expect(headClipsBody(styleId, d)).toBe(false);
    expect(requiredNeckGap(styleId, d)).toBeLessThan(requiredNeckGap(styleId, { ...d, edgeRadius: undefined }) - 1);
  });

  it("sets the button in the flat of the top", () => {
    const [bx, by] = buttonAt(styleId, p.parts, d);
    const [solid, top] = s.buttonOn === "head" ? [solids.head!, roof] : [solids.body!, d.height];
    expect(probeSolid(solid, [bx, by, top - W / 2], 1.5)).toBe(0);
    for (const [dx, dy] of [[7, 0], [-7, 0], [0, 7], [0, -7]]) expect(probeSolid(solid, [bx + dx, by + dy, top - 0.5], 0.8), `${dx},${dy}`).toBeGreaterThan(0.5);
  });

  it("keeps the back plate's screws in the plate", () => {
    const { back, body } = solids;
    for (const [x, z] of bossPositions(d, true)) {
      expect(probeSolid(back!, [x, hd - W / 2, z], 1.5)).toBe(0);
      for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) expect(probeSolid(back!, [x + dx, hd - 0.4, z + dz], 0.6), `${x},${z}`).toBeGreaterThan(0.1);
      expect(probeSolid(body!, [x + 1.7, hd - W - 4, z], 0.5)).toBeGreaterThan(0.1);
    }
  });
});

it("a new Pod is bevelled round its front edge, all the way round, with its wall behind the bevel", async () => {
  const p = design("pod"), d = p.shell.params, e = d.edgeRadius!;
  const body = (await buildPieces(p)).solids.body!;
  const hw = d.width / 2, y = -d.depth / 2, zc = 6 + d.height / 2;
  expect(body.boundingBox.bounds[0][1]).toBeCloseTo(y, 2);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const at = (inset: number, back: number): [number, number, number] => [dx * (hw - inset), y + back, zc + dz * (d.height / 2 - inset)];
    expect(probeSolid(body, at(e / 4, e / 4), 0.5), `${dx},${dz} edge`).toBe(0);
    expect(probeSolid(body, at(e * 0.75, e * 0.75), 0.5), `${dx},${dz} wall`).toBeCloseTo(0.5 ** 3, 4);
  }
}, 120000);

describe.each(STYLE_IDS)("the %s's screen frame", (styleId) => {
  it("fills the recess round the screen, clear of its edges, and lies flat to print", async () => {
    const p = design(styleId), d = p.shell.params;
    expect(piecesOf(p)).toContain("frame");
    const { solids } = await buildPieces(p);
    const win = screenWindow(styleId, d, getPart("ips-2.4-st7789"));
    const holder = STYLES[styleId].nods ? solids.head! : solids.body!;
    expect(measureVolume(solids.frame!.clone().intersect(holder.clone()) as Shape3D)).toBeLessThan(0.01);
    const [[x0, y0, z0], [x1, y1, z1]] = solids.frame!.boundingBox.bounds;
    expect(y0).toBeCloseTo(-d.depth / 2, 3);
    expect(y1 - y0).toBeGreaterThanOrEqual(0.9);
    expect(win.recessW - (x1 - x0)).toBeCloseTo(0.4, 2);
    expect(win.recessH - (z1 - z0)).toBeCloseTo(0.4, 2);
    expect(probeSolid(solids.frame!, [win.cx, y0 + 0.4, win.cz], 0.8)).toBe(0);
  }, 120000);
  it("is left out without a screen, and on a body saved before it", () => {
    const p = design(styleId);
    expect(piecesOf({ ...p, parts: p.parts.filter((l) => l.partId !== "ips-2.4-st7789") })).not.toContain("frame");
    expect(piecesOf(design(styleId, BEFORE[styleId].params))).not.toContain("frame");
  });
});

it("square corners switch the rounding off instead of breaking the body", async () => {
  const { pieces } = await buildPieces(design("rounded-cube", { ...STYLES["rounded-cube"].defaults, cornerRadius: 1 }));
  for (const x of pieces) expect(x.volume).toBeGreaterThan(0);
}, 120000);
