/** Item 8: changing doc.costs, what a reload keeps, and that a price never counts as a design change. */
import { describe, it, expect, beforeEach } from "vitest";
import { clearedPrice, parseUsd, withAmount, withExtra, withPrice, withPrinting, withSupplier } from "@/cost/edit";
import { CostsSchema } from "@/model/v1/costs";
import { useProject } from "@/model/store";
import { designWith, saved } from "../_kit/docs";

describe("typed amounts", () => {
  it.each([["0", 0], ["4.99", 4.99], [" 12 ", 12], ["1.", 1], [".5", 0.5], ["4.999", 5], ["99999", 99999], ["1,299", 1299], ["12,345.5", 12345.5]])("%j is %d", (text, usd) => expect(parseUsd(text)).toEqual({ ok: true, usd }));
  it("empty means unknown", () => expect(parseUsd("  ")).toEqual({ ok: true, usd: undefined }));
  it.each(["-1", "abc", "1e9", "1,5", "1,", "1,29", "1,2345", ",299", "1299,000", "100,000", "Infinity", "NaN", "100000", "."])("%j is refused", (text) => expect(parseUsd(text)).toEqual({ ok: false }));
});

describe("changing the costs", () => {
  it("prices are kept per supplier; clearing the last one leaves nothing behind", () => {
    const a = withPrice(undefined, "esp32s3-devkitc1", 11.5);
    expect(a).toEqual({ overrides: { amazon: { "esp32s3-devkitc1": 11.5 } } });
    const b = withPrice(withSupplier(a, "aliexpress"), "esp32s3-devkitc1", 7);
    expect(b).toEqual({ supplier: "aliexpress", overrides: { amazon: { "esp32s3-devkitc1": 11.5 }, aliexpress: { "esp32s3-devkitc1": 7 } } });
    expect(clearedPrice(b, "esp32s3-devkitc1")).toEqual({ supplier: "aliexpress", overrides: { amazon: { "esp32s3-devkitc1": 11.5 } } });
    expect(clearedPrice(a, "esp32s3-devkitc1")).toBeUndefined();
  });
  it("amounts, tools and the printing choice", () => {
    expect(withAmount(undefined, "shippingUsd", 0)).toEqual({ shippingUsd: 0 });
    expect(withAmount({ shippingUsd: 0, taxUsd: 1 }, "shippingUsd", undefined)).toEqual({ taxUsd: 1 });
    expect(withExtra(withExtra(undefined, "screwdriver", true), "screwdriver", true)).toEqual({ haveExtras: ["screwdriver"] });
    expect(withExtra({ haveExtras: ["screwdriver"] }, "screwdriver", false)).toBeUndefined();
    expect(withPrinting({ spoolUsd: 20 }, "own")).toEqual({ spoolUsd: 20, printing: "own" });
  });
  it("never changes its input, and always writes what the schema reads back", () => {
    const before = Object.freeze({ overrides: Object.freeze({ amazon: Object.freeze({ a: 1 }) }), haveExtras: Object.freeze(["x"]) as unknown as string[] });
    for (const next of [withPrice(before, "b", 2), withExtra(before, "y", true), withSupplier(before, "aliexpress"), withPrinting(before, "service"), withAmount(before, "taxUsd", 3)]) expect(CostsSchema.parse(saved(next))).toEqual(next);
  });
});

describe("in the open design", () => {
  beforeEach(() => useProject.getState().replace(designWith(["clock"])));
  it("a costs-only patch does not bump rev", () => {
    const { rev, set, project } = useProject.getState();
    set({ costs: withAmount(project.costs, "shippingUsd", 4.99) });
    set({ costs: undefined });
    expect(useProject.getState().rev).toBe(rev);
    set({ prompt: "another" });
    expect(useProject.getState().rev).toBe(rev + 1);
  });
});
