/** The power step has two wires to strip, so the step and the cost list both name the tool for it. */
import { describe, it, expect } from "vitest";
import { extrasFor } from "@/catalog/extras";
import { toolsFor } from "@/commission/tools";
import { shownDone, stepFingerprint } from "@/guide/progress";
import { buildGuide, type GuideStep } from "@/guide/steps";
import type { ProjectDoc } from "@/model/project";
import { olderWith as designWith } from "../../_kit/docs";

const strips = (s: GuideStep) => s.instructions.some((l) => /\bstrip about\b/.test(l));
const extras = (doc: ProjectDoc) => extrasFor(doc).map((x) => x.id);

describe("a wire stripper", () => {
  it.each(["pod", "rounded-cube", "retro-tv"] as const)("%s: is a tool of the step that strips wires, and of no other, and is on the cost list", (styleId) => {
    const doc = designWith(["clock"], styleId);
    const steps = buildGuide(doc);
    expect(steps.filter(strips).map((s) => s.id)).toEqual(["power"]);
    expect(steps.filter((s) => toolsFor(s).includes("Wire stripper")).map((s) => s.id)).toEqual(["power"]);
    expect(extras(doc)).toContain("wire-stripper");
  });
  it("is not asked for when the design has no USB-C power input", () => {
    const doc = designWith(["clock"], "pod");
    const old: ProjectDoc = { ...doc, parts: doc.parts.filter((l) => l.partId !== "usbc-power-in"), pins: doc.pins.filter((x) => x.partId !== "usbc-power-in") };
    expect(buildGuide(old).some((s) => strips(s) || toolsFor(s).includes("Wire stripper"))).toBe(false);
    expect(extras(old)).not.toContain("wire-stripper");
  });
  it("a power step ticked before it was listed is still done", () => {
    const doc = designWith(["clock"], "pod");
    const now = buildGuide(doc).find((s) => s.id === "power")!;
    const stamp = stepFingerprint({ ...now, needs: now.needs.filter((n) => n !== "Wire stripper") });
    expect(stamp).not.toBe(stepFingerprint(now));
    const ticked = { ...doc, guide: { ...doc.guide, completed: ["power"], stamps: { power: stamp } } };
    expect([...shownDone(ticked, buildGuide(ticked))]).toEqual(["power"]);
  });
});
