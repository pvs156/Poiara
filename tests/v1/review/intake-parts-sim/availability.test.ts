/** The Check tab's stock row counts what is still to buy the way the Parts tab does: orders come off. */
import { describe, it, expect } from "vitest";
import { runChecks } from "@/feasibility/registry";
import type { ProjectDoc } from "@/model/project";
import type { SourcingLine } from "@/model/v1/sourcing";
import { designWith } from "../../_kit/docs";
import { ctxOf } from "../../f/_ctx";

const clock = designWith(["clock"]);
const detail = (doc: ProjectDoc) => runChecks(ctxOf(doc)).find((c) => c.id === "f.availability")!.detail;
const bought = (n: number, status: SourcingLine["status"], qty?: number): ProjectDoc => ({
  ...clock,
  sourcing: { lines: Object.fromEntries(clock.parts.slice(0, n).map((l) => [l.partId, { status, qty: qty ?? l.qty, specRev: 1, updatedAt: "2026-12-21T10:00:00.000Z" }])) },
});

describe("f.availability", () => {
  const all = clock.parts.length;
  it("counts every part when nothing was bought", () => {
    expect(detail(clock)).toContain(`the ${all} parts you still need`);
  });
  it.each(["ordered", "received", "verified"] as const)("says nothing is left to buy once every part is %s", (status) => {
    expect(detail(bought(all, status))).toMatch(/nothing left to buy/i);
    expect(detail(bought(all, status))).not.toMatch(/still need/);
  });
  it("counts only the parts not bought yet, and one that did not match counts again", () => {
    expect(detail(bought(all - 1, "ordered"))).toContain("the 1 part you still need");
    expect(detail(bought(all, "mismatch"))).toContain(`the ${all} parts you still need`);
  });
  it("a part of which too few were ordered is still needed", () => {
    const screws = clock.parts.find((l) => l.partId === "screws-m2x8")!;
    expect(screws.qty).toBeGreaterThan(1);
    const few = bought(all, "ordered");
    few.sourcing!.lines["screws-m2x8"]!.qty = 1;
    expect(detail(few)).toContain("the 1 part you still need");
  });
});
