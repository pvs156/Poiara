import { describe, it, expect } from "vitest";
import { fitScale, fits, sliderMin, placementsIn, minimumsFor } from "@/geometry/fit";
import { placeParts } from "@/geometry/placer";
import { checkFit, requiredNeckGap } from "@/geometry/checks";
import { STYLES, allowedFeatures, legacyMinimums } from "@/geometry/styles";
import { olderParts as selectParts } from "../v1/_kit/docs";
import { getPart } from "@/catalog/parts";
import { FEATURE_IDS, STYLE_IDS, type FeatureId, type StyleId } from "@/model/ids";
import type { ShellParams } from "@/model/project";
import type { AABB } from "@/geometry/types";

const full = (styleId: StyleId) => selectParts(allowedFeatures(styleId, [...FEATURE_IDS]), styleId);
const size = (b: AABB) => [0, 1, 2].map((k) => +(b.max[k] - b.min[k]).toFixed(6));
const SCALED = ["width", "depth", "height", "headHeight"] as const;

describe.each(STYLE_IDS)("%s defaults with every allowed feature (Review Focus 2)", (styleId) => {
  const d = STYLES[styleId].defaults;
  const parts = full(styleId);
  it("fit as they are: scale 1, the same params, no issues", () => {
    const r = fitScale(styleId, parts, d);
    expect(r.scale).toBe(1);
    expect(r.params).toEqual(d);
    expect(r.grownFor).toBeNull();
    expect(r.issues).toEqual([]);
    expect(fits(styleId, parts, d, "zones")).toBe(true);
    expect(checkFit(parts, styleId, d, "zones")).toEqual([]);
  });
  it("fit with each feature on its own", () => {
    for (const f of allowedFeatures(styleId, [...FEATURE_IDS])) expect(fitScale(styleId, selectParts([f], styleId), d).scale, f).toBe(1);
  });
});

/** The Classic's size before the power hub (84 × 80 × 58 / 54, neck gap 17), with the square top edges it had. */
const OLD_CLASSIC: ShellParams = { width: 84, depth: 80, height: 58, headHeight: 54, neckGap: 17, cornerRadius: 6, faceScale: 1, color: "#f4efe6" };

describe("growth", () => {
  const parts = full("rounded-cube");
  const r = fitScale("rounded-cube", parts, OLD_CLASSIC);

  it("is the smallest step that fits", () => {
    expect(r.scale).toBeGreaterThan(1);
    expect(r.scale).toBeLessThanOrEqual(1.6);
    expect(Math.round((r.scale - 1) / 0.02) * 0.02 + 1).toBeCloseTo(r.scale, 9);
    expect(fits("rounded-cube", parts, r.params, "zones")).toBe(true);
    expect(r.issues).toEqual([]);
    // One step smaller doesn't fit.
    const s = r.scale - 0.02;
    const smaller = { ...r.params, ...Object.fromEntries(SCALED.map((k) => [k, OLD_CLASSIC[k] * s])) };
    expect(fits("rounded-cube", parts, smaller, "zones")).toBe(false);
  });

  it("is uniform: every size grows by the same factor, nothing else changes", () => {
    for (const k of SCALED) expect(r.params[k] / OLD_CLASSIC[k], k).toBeCloseTo(r.scale, 3);
    expect(Math.abs(r.params.width / OLD_CLASSIC.width - r.params.height / OLD_CLASSIC.height)).toBeLessThan(0.001);
    expect(r.params.cornerRadius).toBe(OLD_CLASSIC.cornerRadius);
    expect(r.params.faceScale).toBe(OLD_CLASSIC.faceScale);
    expect(r.params.color).toBe(OLD_CLASSIC.color);
  });

  it("keeps the neck, hinge and servo cradle their size in mm", () => {
    const before = STYLES["rounded-cube"].keepOut!(parts, OLD_CLASSIC);
    const after = STYLES["rounded-cube"].keepOut!(parts, r.params);
    for (const what of ["neck", "servo cradle", "hinge post", "hinge column"]) {
      const a = before.find((k) => k.what === what)!.box, b = after.find((k) => k.what === what)!.box;
      // x and y are fixed in mm; the cradle and the hinge post reach up to the (taller) roof, so only z grows.
      expect(size(b).slice(0, 2), what).toEqual(size(a).slice(0, 2));
    }
    const servo = (p: ShellParams) => placeParts("rounded-cube", parts, p).placements.find((x) => x.partId === "servo-sg90")!.box;
    expect(size(servo(r.params))).toEqual(size(servo(STYLES["rounded-cube"].defaults)));
  });

  it("names the first part that didn't fit", () => {
    expect(r.grownFor).toBe(placeParts("rounded-cube", parts, OLD_CLASSIC).unplaced[0]);
    expect(r.grownFor).not.toBeNull();
  });

  it("raises the neck gap when the grown head would clip the body (round up to 0.5 mm)", () => {
    // The grown head is deeper, so its bottom edge sweeps lower: 17 is no longer enough.
    expect(requiredNeckGap("rounded-cube", { ...r.params, neckGap: 17 })).toBeGreaterThan(17);
    expect(r.params.neckGap).toBeGreaterThanOrEqual(requiredNeckGap("rounded-cube", r.params));
    expect(r.params.neckGap % 0.5).toBe(0);
    expect(r.params.neckGap).toBeLessThan(requiredNeckGap("rounded-cube", r.params) + 0.5);
  });

  it("raises the neck gap at a large scale too", () => {
    // A small Classic with a short neck: at s ≈ 1.5 the head would clip the body at ±20°.
    const small = { ...OLD_CLASSIC, ...Object.fromEntries(SCALED.map((k) => [k, OLD_CLASSIC[k] * 0.85])), neckGap: 10 } as ShellParams;
    const g = fitScale("rounded-cube", parts, small);
    expect(g.scale).toBeGreaterThanOrEqual(1.5);
    expect(requiredNeckGap("rounded-cube", { ...g.params, neckGap: 10 })).toBeGreaterThan(10);
    expect(g.params.neckGap).toBe(Math.ceil(requiredNeckGap("rounded-cube", g.params) * 2) / 2);
    expect(g.params.neckGap % 0.5).toBe(0);
    expect(checkFit(parts, "rounded-cube", g.params, "zones")).toEqual([]);
  });

  it("never grows a nodder without a servo's neck gap", () => {
    const noNod = selectParts(["clock", "face"], "rounded-cube");
    expect(fitScale("rounded-cube", noNod, OLD_CLASSIC).params.neckGap).toBe(OLD_CLASSIC.neckGap);
  });

  it("grows the Pod evenly too", () => {
    const old: ShellParams = { ...STYLES.pod.defaults, width: 90, depth: 80, height: 92 };
    const g = fitScale("pod", full("pod"), old);
    expect(g.scale).toBeGreaterThan(1);
    for (const k of ["width", "depth", "height"] as const) expect(g.params[k] / old[k], k).toBeCloseTo(g.scale, 3);
    expect(checkFit(full("pod"), "pod", g.params, "zones")).toEqual([]);
  });
});

describe("a small body that fits is left alone (Review Focus 4)", () => {
  // The fewest features, in a Classic 70 mm wide: no screen, so the head can be narrow.
  const parts = selectParts(["alarm-sound"], "rounded-cube");
  const p: ShellParams = { ...OLD_CLASSIC, width: 70, depth: 130, height: 75.5, headHeight: 70, neckGap: 17.5 };
  it("fits", () => expect(checkFit(parts, "rounded-cube", p, "zones")).toEqual([]));
  it("has scale 1 and identical params", () => {
    const r = fitScale("rounded-cube", parts, p);
    expect(r.scale).toBe(1);
    expect(r.params).toEqual(p);
    expect(r.grownFor).toBeNull();
  });
});

describe("too big", () => {
  it("one issue naming the part when nothing fits by 1.6", () => {
    const hubs = Array.from({ length: 40 }, () => ({ partId: "power-hub" as const, qty: 1, role: "test" }));
    const r = fitScale("rounded-cube", [...full("rounded-cube"), ...hubs], STYLES["rounded-cube"].defaults);
    expect(r.issues).toHaveLength(1);
    expect(r.issues[0].message).toBe(`${getPart("power-hub").name} doesn't fit, even at the largest size.`);
    expect(r.issues[0].code).toBe("too-big");
    expect(r.params).toEqual(STYLES["rounded-cube"].defaults);
  });
});

describe("speed (Review Focus 5)", () => {
  it("fitScale on the full Classic takes under 50 ms (median of 5)", () => {
    const parts = full("rounded-cube");
    for (const p of [STYLES["rounded-cube"].defaults, OLD_CLASSIC]) {
      const times: number[] = [];
      for (let i = 0; i < 5; i++) {
        const t = performance.now();
        fitScale("rounded-cube", parts, p);
        times.push(performance.now() - t);
      }
      times.sort((a, b) => a - b);
      expect(times[2], `${p.width} wide`).toBeLessThan(50);
    }
  });
});

describe("sliderMin", () => {
  const parts = full("rounded-cube");
  const d = STYLES["rounded-cube"].defaults;
  it.each(SCALED)("%s for the full Classic is at most the fitted size, on a 0.5 mm step, and fits there", (key) => {
    const m = sliderMin("rounded-cube", parts, d, key);
    expect(m).toBeLessThanOrEqual(d[key]);
    expect((m * 2) % 1).toBe(0);
    expect(fits("rounded-cube", parts, { ...d, [key]: m }, "zones")).toBe(true);
    expect(fits("rounded-cube", parts, { ...d, [key]: m - 0.5 }, "zones")).toBe(false);
  });
  it("gives the smallest that fits even when the design doesn't fit now", () => {
    const m = sliderMin("rounded-cube", parts, { ...d, width: 60 }, "width");
    expect(m).toBe(sliderMin("rounded-cube", parts, d, "width"));
  });
});

describe("layouts", () => {
  const parts = full("rounded-cube");
  const d = STYLES["rounded-cube"].defaults;
  it("zones placements are the placer's, legacy placements the hand-written ones", () => {
    expect(placementsIn("rounded-cube", parts, d, "zones")).toEqual(placeParts("rounded-cube", parts, d).placements);
    expect(placementsIn("rounded-cube", parts, d, "legacy")).toEqual(STYLES["rounded-cube"].legacyLayout(parts, d));
  });
  it("minimums route by layout", () => {
    expect(minimumsFor("rounded-cube", parts, d, "legacy")).toEqual(legacyMinimums("rounded-cube", parts, d.cornerRadius));
    expect(minimumsFor("rounded-cube", parts, d, "zones").width).toBe(sliderMin("rounded-cube", parts, d, "width"));
  });
  it("an unplaced part is a fit issue, so the 3D view never quietly drops one", () => {
    const tall = { ...d, headHeight: 30 };
    expect(placeParts("rounded-cube", parts, tall).unplaced).toContain("ips-2.4-st7789");
    const issues = checkFit(parts, "rounded-cube", tall, "zones");
    expect(issues.some((i) => i.message.includes(getPart("ips-2.4-st7789").name))).toBe(true);
  });
  it("an unplaced board is a fit issue", () => {
    const shallow = { ...d, depth: 60 };
    expect(placeParts("rounded-cube", parts, shallow).unplaced).toContain("esp32s3-devkitc1");
    expect(checkFit(parts, "rounded-cube", shallow, "zones").some((i) => i.message.includes(getPart("esp32s3-devkitc1").name))).toBe(true);
  });
  it("legacy checkFit keeps the old minimums", () => {
    // A built bot's parts from before the power hub: the hand-written layout has a spot for each.
    const parts = selectParts(["clock", "face"] as FeatureId[], "rounded-cube").filter((l) => l.partId !== "power-hub" && l.partId !== "usbc-power-in");
    const min = legacyMinimums("rounded-cube", parts).width!;
    expect(checkFit(parts, "rounded-cube", { ...d, width: min - 1 }, "legacy").some((i) => i.param === "width")).toBe(true);
    expect(checkFit(parts, "rounded-cube", { ...d, width: min + 0.5 }, "legacy")).toEqual([]);
  });
  it("a legacy design with parts its hand-written layout has no spot for gets a fit issue naming them", () => {
    const parts = selectParts(["clock", "face"] as FeatureId[], "rounded-cube");
    const issues = checkFit(parts, "rounded-cube", d, "legacy");
    expect(issues.some((i) => i.message.includes(getPart("power-hub").name) && i.message.includes(getPart("usbc-power-in").name))).toBe(true);
    const old = parts.filter((l) => l.partId !== "power-hub" && l.partId !== "usbc-power-in");
    expect(checkFit(old, "rounded-cube", d, "legacy")).toEqual([]);
  });
});
