import { describe, it, expect } from "vitest";
import { buildGuide } from "@/guide/steps";
import { testsFor } from "@/guide/troubleshoot";
import { stepFingerprint, shownDone, staleSteps, tick, testAnswers, setAnswer, doneBlocked } from "@/guide/progress";
import { isBuilt, layoutOf } from "@/model/built";
import { newProject, type ProjectDoc } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import type { FeatureId } from "@/model/ids";
import { withDependencies } from "@/ai/mapPrompt";

function project(features: FeatureId[]): ProjectDoc {
  const p = newProject("desk bot");
  const all = withDependencies(features);
  p.features = all.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(all, p.shell.styleId);
  p.pins = assignPins(p.parts);
  return p;
}
const apply = (p: ProjectDoc, patch: Partial<ProjectDoc>): ProjectDoc => ({ ...p, ...patch });

describe("ticks follow the design", () => {
  it("fingerprint is deterministic", () => {
    const p = project(["clock", "nod"]);
    const s = buildGuide(p)[0];
    expect(stepFingerprint(s)).toBe(stepFingerprint(buildGuide(p)[0]));
  });

  it("a changed step loses its tick on screen; an untouched one keeps it", () => {
    let p = project(["clock", "nod"]);
    const steps = buildGuide(p);
    const kit = steps.find((s) => s.id === "kit")!;
    const wire = steps.find((s) => s.id !== "kit" && s.id !== "flash" && s.instructions.some((i) => /wire/.test(i)))!;
    p = apply(p, tick(p, kit, true));
    p = apply(p, tick(p, wire, true));
    expect(shownDone(p, steps)).toEqual(new Set([kit.id, wire.id]));
    const changed = steps.map((s) => (s.id === wire.id ? { ...s, instructions: [...s.instructions, "new line"] } : s));
    expect(shownDone(p, changed)).toEqual(new Set([kit.id]));
    expect(staleSteps(p, changed)).toEqual(new Set([wire.id]));
    expect(p.guide.completed).toContain(wire.id);
  });

  it("a legacy tick with no stamp stays done", () => {
    const p = project(["clock"]);
    const steps = buildGuide(p);
    p.guide = { completed: [steps[0].id], current: 0 };
    expect(shownDone(p, steps).has(steps[0].id)).toBe(true);
    expect(staleSteps(p, steps).size).toBe(0);
  });

  it("untick removes only that step and its stamp", () => {
    let p = project(["clock"]);
    const steps = buildGuide(p);
    p.guide = { completed: ["ghost-step", steps[0].id], current: 0 };
    p = apply(p, tick(p, steps[1], true));
    p = apply(p, tick(p, steps[1], false));
    expect(p.guide.completed).toEqual(["ghost-step", steps[0].id]);
    expect(p.guide.stamps?.[steps[1].id]).toBeUndefined();
  });

  it("Review Focus 1: a stale flash tick hides, but isBuilt and layout are unchanged", () => {
    let p = project(["clock"]);
    p.layout = undefined;
    const steps = buildGuide(p);
    const flash = steps.find((s) => s.id === "flash")!;
    p = apply(p, tick(p, flash, true));
    const layoutBefore = layoutOf(p);
    const changed = steps.map((s) => (s.id === "flash" ? { ...s, instructions: ["different"] } : s));
    expect(shownDone(p, changed).has("flash")).toBe(false);
    expect(isBuilt(p)).toBe(true);
    expect(layoutOf(p)).toBe(layoutBefore);
    expect(layoutBefore).toBe("legacy");
  });
});

describe("test answers persist", () => {
  it("are stored, dropped when the wording changes, and gate Done", () => {
    let p = project(["clock", "nod"]);
    const tests = testsFor(p);
    p = apply(p, setAnswer(p, tests[0], "no"));
    p = apply(p, setAnswer(p, tests[1], "yes"));
    expect(testAnswers(p, tests)).toEqual({ [tests[0].id]: "no", [tests[1].id]: "yes" });
    expect(doneBlocked(p, tests)).toBe(true);
    const reworded = tests.map((t, i) => (i === 0 ? { ...t, onNo: [...t.onNo, "extra fix"] } : t));
    expect(testAnswers(p, reworded)).toEqual({ [tests[1].id]: "yes" });
    expect(doneBlocked(p, reworded)).toBe(false);
    p = apply(p, setAnswer(p, tests[0], "yes"));
    expect(doneBlocked(p, tests)).toBe(false);
  });
});
