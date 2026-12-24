/** The budget, and the cheaper versions of a design that is over it. Prices are read from estimateCost, never written here. */
import { describe, it, expect } from "vitest";
import { budgetState, type PriceFn } from "@/check/budget";
import { cheaperVariants } from "@/check/cheaper";
import { FEATURES } from "@/catalog/features";
import { estimateCost } from "@/cost/estimate";
import type { CostInput } from "@/cost/types";
import { deriveFor } from "@/derive/design";
import { FEATURE_IDS, type FeatureId, type PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { allowedFeatures } from "@/geometry/styles";
import { olderWith as designWith, saved } from "../_kit/docs";

const on = (doc: ProjectDoc) => doc.features.filter((f) => f.enabled).map((f) => f.id);
const input = (doc: ProjectDoc, budgetUsd?: number | "unknown"): CostInput => ({ doc: budgetUsd === undefined ? doc : { ...doc, intake: { budgetUsd } }, inventory: [], pieceVolumesMm3: null });
const total = (doc: ProjectDoc) => estimateCost(input(doc)).remainingCents;
const all = designWith(allowedFeatures("rounded-cube", [...FEATURE_IDS]), "rounded-cube");
/** Prices only the parts list, so a test can say exactly what a part costs. */
const priced = (cents: Partial<Record<PartId, number>>): PriceFn => (i) => {
  const sum = i.doc.parts.reduce((a, l) => a + (cents[l.partId] ?? 0) * l.qty, 0);
  return { currency: "USD", basis: "US catalogue estimate", checkedOn: null, lines: [], fullCents: sum, remainingCents: sum, unknown: ["shipping", "tax"] };
};

describe("budgetState", () => {
  it("is none until a budget is given; not sure is not a budget", () => {
    expect(budgetState(input(all)).kind).toBe("none");
    expect(budgetState(input(all, "unknown")).kind).toBe("none");
  });
  it("compares the remaining estimate with the budget, to the cent", () => {
    const usd = total(all) / 100;
    // The estimate has things without a price in it, so an amount that covers the priced ones is not "within".
    expect(budgetState(input(all, usd)).kind).toBe("unknown");
    const complete: PriceFn = (i) => ({ ...estimateCost(i), lines: [], unknown: [] });
    expect(budgetState(input(all, usd), complete).kind).toBe("within");
    expect(budgetState(input(all, usd - 0.01), complete).kind).toBe("over");
    expect(budgetState(input(all, usd - 0.01)).kind).toBe("over");
    expect(budgetState(input(all, 0)).kind).toBe("over");
  });
  it("uses what is left to pay, not the full price", () => {
    const owned: PriceFn = (i) => ({ ...estimateCost(i), lines: [], fullCents: 9000, remainingCents: 1000 });
    expect(budgetState(input(all, 20), owned).kind).toBe("within");
  });
});

describe("cheaperVariants", () => {
  it("offers nothing without a budget, or within it", () => {
    expect(cheaperVariants(input(all))).toEqual({ variants: [], cheapest: null });
    expect(cheaperVariants(input(all, 100_000))).toEqual({ variants: [], cheapest: null });
  });
  it("offers up to two versions under the budget, each with its total and what is lost", () => {
    const budget = total(all) / 100 - 1;
    const { variants } = cheaperVariants(input(all, budget));
    expect(variants.length).toBeGreaterThan(0);
    expect(variants.length).toBeLessThanOrEqual(2);
    for (const v of variants) {
      expect(v.totalCents).toBeLessThanOrEqual(Math.round(budget * 100));
      expect(v.lost.length).toBeGreaterThan(0);
      expect([...v.features, ...v.lost].sort()).toEqual([...on(all)].sort());
      // The total is the price of the design you get by applying it.
      const applied = { ...all, ...deriveFor(all, v.features, all.shell.styleId).patch };
      expect(on(applied)).toEqual(v.features);
      expect(total(applied)).toBe(v.totalCents);
    }
  });
  it("keeps the most features any version under the budget can", () => {
    const doc = designWith(["clock", "face", "nod", "alarm-sound"]);
    const price = priced({ "ips-2.4-st7789": 1000, "servo-sg90": 300, "buzzer-passive-12mm": 100 });
    const { variants } = cheaperVariants(input(doc, 12), price);
    expect(variants[0]).toEqual({ features: ["clock", "face", "alarm-sound"], lost: ["nod"], totalCents: 1100 });
    // The next best still loses something else or costs less: never the same price for fewer features.
    for (const v of variants.slice(1)) expect(v.totalCents < variants[0].totalCents || !v.features.every((f) => variants[0].features.includes(f))).toBe(true);
  });
  it("only offers versions whose features have what they depend on", () => {
    for (const usd of [20, 30, 40, 50, 60])
      for (const v of cheaperVariants(input(all, usd)).variants) for (const f of v.features) for (const need of FEATURES[f].dependsOn ?? []) expect(v.features, `${usd}: ${f} needs ${need}`).toContain(need);
  });
  it("breaks a tie in favour of the features marked must have", () => {
    const doc = designWith(["clock", "nod", "alarm-sound"]);
    const price = priced({ "servo-sg90": 300, "buzzer-passive-12mm": 300 });
    const kept = (must: FeatureId[]) => cheaperVariants({ ...input(doc), doc: { ...doc, intake: { budgetUsd: 4, must } } }, price).variants[0].features;
    expect(kept(["nod"])).toEqual(["clock", "nod"]);
    expect(kept(["alarm-sound"])).toEqual(["clock", "alarm-sound"]);
  });
  it("when nothing fits, gives the cheapest version there is", () => {
    const { variants, cheapest } = cheaperVariants(input(all, 1));
    expect(variants).toEqual([]);
    expect(cheapest!.totalCents).toBeGreaterThan(100);
    expect(cheapest!.totalCents).toBeLessThan(total(all));
  });
  it("with one feature left, the cheapest version is the design itself", () => {
    const one = designWith(["clock"]);
    expect(cheaperVariants(input(one, 1))).toEqual({ variants: [], cheapest: { features: ["clock"], lost: [], totalCents: total(one) } });
  });
  it("does not change the design it is given", () => {
    const doc = { ...saved(all), intake: { budgetUsd: 30 } };
    const before = saved(doc);
    cheaperVariants(input(doc, 30));
    expect(saved(doc)).toEqual(before);
  });
  it("offers the same versions when the body is too small for its parts", () => {
    const tight = { ...all, shell: { ...all.shell, params: { ...all.shell.params, width: 80 } } };
    expect(cheaperVariants(input(tight, 45))).toEqual(cheaperVariants(input(all, 45)));
  });
});
