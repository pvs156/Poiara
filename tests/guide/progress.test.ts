import { describe, it, expect } from "vitest";
import { buildGuide } from "@/guide/steps";
import { testsFor } from "@/guide/troubleshoot";
import { stepFingerprint, shownDone, shownTicks, staleSteps, tick, testAnswers, setAnswer, doneBlocked } from "@/guide/progress";
import { isBuilt, layoutOf } from "@/model/built";
import { newProject, type ProjectDoc } from "@/model/project";
import { olderParts as selectParts } from "../v1/_kit/docs";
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

  it("Review Focus 1: a real design change makes a ticked step stale, but isBuilt and layout are unchanged", () => {
    // The flash step's text depends only on whether the design uses Poiara's speech server; the Wi-Fi step's depends on the screen.
    const p1 = project(["clock", "nod"]);
    p1.layout = undefined;
    const steps1 = buildGuide(p1);
    const wifi1 = steps1.find((s) => s.id === "wifi")!;
    const p1t = apply(p1, tick(p1, wifi1, true));
    expect(isBuilt(p1t)).toBe(true);
    expect(layoutOf(p1t)).toBe("legacy");
    // The design changes: the screen goes away. Same guide progress, new features/parts/pins.
    const p2 = { ...project(["nod"]), guide: p1t.guide, layout: p1t.layout };
    const steps2 = buildGuide(p2);
    const wifi2 = steps2.find((s) => s.id === "wifi")!;
    expect(stepFingerprint(wifi2)).not.toBe(stepFingerprint(wifi1));
    expect(shownDone(p2, steps2).has("wifi")).toBe(false);
    expect(staleSteps(p2, steps2).has("wifi")).toBe(true);
    expect(p2.guide.completed).toContain("wifi");
    expect(isBuilt(p2)).toBe(true);
    expect(layoutOf(p2)).toBe("legacy");
  });

  it("the flash step's text depends only on whether the design uses the speech server", () => {
    const fp = (f: FeatureId[]) => stepFingerprint(buildGuide(project(f)).find((s) => s.id === "flash")!);
    expect(fp(["nod"])).toBe(fp(["clock", "nod"]));
  });

  it("adding speech makes a ticked install step stale, and isBuilt stays true", () => {
    const p1 = project(["nod"]);
    const flash1 = buildGuide(p1).find((s) => s.id === "flash")!;
    const p1t = apply(p1, tick(p1, flash1, true));
    const p2 = { ...project(["nod", "speech"]), guide: p1t.guide, layout: p1t.layout };
    const steps2 = buildGuide(p2);
    expect(stepFingerprint(steps2.find((s) => s.id === "flash")!)).not.toBe(stepFingerprint(flash1));
    expect(shownDone(p2, steps2).has("flash")).toBe(false);
    expect(staleSteps(p2, steps2).has("flash")).toBe(true);
    expect(p2.guide.completed).toContain("flash");
    expect(isBuilt(p2)).toBe(true);
  });

  it("a ticked Test step with a No answer is not shown done, but stays in completed", () => {
    let p = project(["clock", "nod"]);
    const steps = buildGuide(p);
    const tests = testsFor(p, steps);
    const testStep = steps.find((s) => s.action === "test")!;
    p = apply(p, tick(p, testStep, true));
    expect(shownTicks(p, steps, tests).has(testStep.id)).toBe(true);
    p = apply(p, setAnswer(p, tests[0], "no"));
    expect(shownTicks(p, steps, tests).has(testStep.id)).toBe(false);
    expect(p.guide.completed).toContain(testStep.id);
    expect(isBuilt(p)).toBe(true);
    p = apply(p, setAnswer(p, tests[0], "yes"));
    expect(shownTicks(p, steps, tests).has(testStep.id)).toBe(true);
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
