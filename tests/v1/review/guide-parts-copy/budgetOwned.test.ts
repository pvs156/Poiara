/** The budget row says what the amount leaves out: never a thing the builder already has. */
import { describe, it, expect } from "vitest";
import { EXTRAS } from "@/catalog/extras";
import { budgetCheck } from "@/check/rows";
import { estimateCost } from "@/cost/estimate";
import { headline } from "@/cost/text";
import type { ProjectDoc } from "@/model/project";
import { olderWith as designWith } from "../../_kit/docs";
import { ctxOf } from "../../f/_ctx";

const base: ProjectDoc = { ...designWith(["clock"], "pod"), intake: { budgetUsd: 500 } };
const costs = { shippingUsd: 5, taxUsd: 2 };

describe("the budget row with tools the builder has", () => {
  it("names only what is still to pay for, as the Parts tab does", () => {
    const doc: ProjectDoc = { ...base, costs: { ...costs, haveExtras: EXTRAS.map((x) => x.id) } };
    const estimate = estimateCost({ doc, inventory: [], pieceVolumesMm3: null });
    expect(headline(estimate)).toMatch(/\+ unknown: printing, jumper wires$/);
    expect(budgetCheck(ctxOf(doc)).detail).toMatch(/ no price yet: printing and jumper wires\. /);
  });
  it("still counts a tool the builder does not have", () => {
    const doc: ProjectDoc = { ...base, costs: { ...costs, haveExtras: EXTRAS.map((x) => x.id).filter((id) => id !== "flush-cutters") } };
    expect(budgetCheck(ctxOf(doc)).detail).toMatch(/ no price yet: printing, flush cutters or pliers and jumper wires\. /);
  });
});
