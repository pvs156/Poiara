/** The shopping checklist beside an inventory: what is already ordered is never listed as still to buy. */
import { describe, it, expect, vi } from "vitest";
import type { PartLine } from "@/model/project";

/** The builder owns 4 screws. The inventory match knows nothing about orders. */
vi.mock("@/inventory/match", () => ({
  matchInventory: (parts: PartLine[]) =>
    parts.map((l) => {
      const reuse = l.partId === "screws-m2x8" ? 4 : 0;
      return { partId: l.partId, required: l.qty, reuse, uncertain: 0, rejected: 0, toBuy: l.qty - reuse };
    }),
}));

import { shoppingChecklistHtml } from "@/sourcing/checklist";
import { markOrdered } from "@/sourcing/status";
import { olderWith as designWith } from "../_kit/docs";

const NOW = "2026-12-21T10:00:00.000Z";
const doc = designWith(["clock"]);
const screws = (d: typeof doc) => shoppingChecklistHtml({ doc: d, designName: "x", createdAt: NOW, inventory: [] }).split("<section").find((s) => s.includes('data-part="screws-m2x8"'))!;

describe("the shopping checklist with owned parts", () => {
  it("says how many to buy until they are ordered, and then only what is still missing", () => {
    expect(screws(doc)).toContain("Need 10, you have 4, buy 6<");
    expect(screws({ ...doc, sourcing: markOrdered(doc, "screws-m2x8", 5, NOW).sourcing })).toContain("Need 10, you have 4, buy 1<");
    const all = screws({ ...doc, sourcing: markOrdered(doc, "screws-m2x8", 6, NOW).sourcing });
    expect(all).toContain("Need 10, you have 4<");
    expect(all).toContain("Ordered (6)");
  });
});
