/** Fit-test pieces cut from the real solids, for every body, at its own and at grown sizes. */
import { describe, it, expect, beforeAll } from "vitest";
import { makeBox, measureVolume, type Shape3D } from "replicad";
import { buildCoupons, couponCuts } from "@/geometry/coupons";
import { buildSolids } from "@/geometry/build";
import { STYLES } from "@/geometry/styles";
import { STYLE_IDS, type StyleId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { bot, boundsOf, enclosed, grown, loadCad, meshFaults, solidCount } from "./mesh";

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

describe.each(cases)("fit-test pieces: %s", (_name, make) => {
  it("are each one closed solid with something in it, cut from the piece itself", () => {
    const doc = make();
    const solids = buildSolids(doc);
    const coupons = buildCoupons(doc, solids);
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
      const inside = box ? measureVolume(real.intersect(makeBox(box.min, box.max)) as Shape3D) : measureVolume(real);
      // (Loose tips of a neighbour's mount that the box also catches are left out: a few percent at most.)
      expect(c.volume, c.id).toBeLessThanOrEqual(inside + 1e-3);
      expect(c.volume, c.id).toBeGreaterThan(inside * 0.9);
      // Much smaller than printing the shell.
      if (box) expect(c.volume, c.id).toBeLessThan(measureVolume(real) * 0.3);
      const { min, max } = boundsOf(c.positions);
      for (let k = 0; k < 3; k++) expect(max[k] - min[k], `${c.id} axis ${k}`).toBeLessThan(115);
    });
  }, 240_000);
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
  it("the slices hold the features they are for", () => {
    const doc = bot("rounded-cube");
    const solids = buildSolids(doc);
    const probe = (id: string, at: [number, number, number], size: number) => {
      const cut = couponCuts(doc).find((c) => c.id === id)!;
      const slice = solids[cut.from]!.intersect(makeBox(cut.box!.min, cut.box!.max)) as Shape3D;
      return measureVolume(slice.intersect(makeBox([at[0] - size / 2, at[1] - size / 2, at[2] - size / 2], [at[0] + size / 2, at[1] + size / 2, at[2] + size / 2])) as Shape3D);
    };
    const p = doc.shell.params, zp = STYLES["rounded-cube"].pivotZ(p);
    // the hinge post round its pin hole, and the hole itself
    expect(probe("servo-cradle", [15, 3.5, zp], 1)).toBeGreaterThan(0.5);
    expect(probe("servo-cradle", [15, 0, zp], 1)).toBe(0);
    // both board rails
    for (const x of [-14.4, 14.4]) expect(probe("board-corner", [x, p.depth / 2 - 10, 20], 1), `rail at ${x}`).toBeGreaterThan(0.5);
  }, 120_000);
});
