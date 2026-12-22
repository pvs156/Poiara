import { describe, it, expect } from "vitest";
import type { Check } from "@/feasibility/types";
import { exportBlockers } from "@/ui/workspace/blockers";
import { deriveProject } from "@/ui/derive";
import { readinessOf } from "@/model/readiness";
import { newProject } from "@/model/project";
import { designWith } from "../_kit/docs";

const check = (id: string, over: Partial<Check> = {}): Check => ({ id, group: "parts", label: `Label ${id}`, status: "pass", detail: `Detail ${id}.`, ...over });

describe("exportBlockers(d, checks)", () => {
  const d = deriveProject(designWith(["clock", "face"]));
  it("its old one-argument form is unchanged", () => {
    expect(exportBlockers(d)).toEqual([]);
    expect(exportBlockers(d, [])).toEqual([]);
    const none = exportBlockers(deriveProject(newProject("")));
    expect(none).toEqual([{ text: "Your bot has no parts yet. Pick at least one feature.", tab: "bot" }]);
  });
  it("only a fail with blocks: true blocks; text is the label and the detail, the tab is the fix's or Check", () => {
    const checks: Check[] = [
      check("f.power", { status: "fail", blocks: true, label: "Power", detail: "Draws 2600 mA, over the 2400 mA limit, from datasheet figures." }),
      check("e.bed", { status: "fail", blocks: true, label: "Printer bed", detail: "The body is 240 mm wide.", fix: { label: "Choose a printer", tab: "export" } }),
      check("f.budget", { status: "fail" }),
      check("f.fit", { status: "fail", blocks: false }),
      check("g.behavior", { status: "unknown", blocks: true }),
      check("f.pins", { status: "pass", blocks: true }),
    ];
    expect(exportBlockers(d, checks)).toEqual([
      { text: "Power: Draws 2600 mA, over the 2400 mA limit, from datasheet figures.", tab: "check" },
      { text: "Printer bed: The body is 240 mm wide.", tab: "export" },
    ]);
  });
  it("comes after the core blockers, and a design with no parts still gets just the one", () => {
    const doc = designWith(["clock", "face"]);
    doc.shell = { ...doc.shell, params: { ...doc.shell.params, width: 40 } };
    const tight = deriveProject(doc);
    const blocking = [check("f.power", { status: "fail", blocks: true })];
    const out = exportBlockers(tight, blocking);
    expect(out).toHaveLength(2);
    expect(out[0].tab).toBe("bot");
    expect(out[1]).toEqual({ text: "Label f.power: Detail f.power.", tab: "check" });
    expect(exportBlockers(deriveProject(newProject("")), blocking)).toHaveLength(1);
  });
  it("a blocking failure makes the design read Not ready; a non-blocking one does not", () => {
    const blocked = exportBlockers(d, [check("f.power", { status: "fail", blocks: true })]);
    expect(readinessOf(d.project, d.issues, blocked)).toBe("invalid");
    const open = exportBlockers(d, [check("f.budget", { status: "fail" }), check("f.availability", { status: "unknown" })]);
    expect(readinessOf(d.project, d.issues, open)).toBe("experimental");
  });
});
