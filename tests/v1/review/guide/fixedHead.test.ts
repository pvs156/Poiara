/** A nodding body without a servo: the guide must still say how the head gets onto the body, and what holds it there. */
import { describe, it, expect } from "vitest";
import { buildGuide } from "@/guide/steps";
import { offlineGuideHtml } from "@/guide/offlineHtml";
import { toolsFor } from "@/commission/tools";
import { tick } from "@/guide/progress";
import { isBuilt } from "@/model/built";
import { olderWith as designWith } from "../../_kit/docs";

const ids = (d: Parameters<typeof buildGuide>[0]) => buildGuide(d).map((s) => s.id);

describe("a head without a servo", () => {
  it.each(["rounded-cube", "retro-tv"] as const)("%s: one step sets the head on the body, after the wires and before the back plate", (styleId) => {
    const doc = designWith(["clock"], styleId, "a desk clock");
    const steps = buildGuide(doc);
    const lowers = steps.filter((s) => s.instructions.some((l) => /Lower the neck through the opening/.test(l)));
    expect(lowers.map((s) => s.id)).toEqual(["fixed-head"]);
    const at = steps.indexOf(lowers[0]);
    expect(at).toBeGreaterThan(steps.findIndex((s) => s.id === "strain-relief"));
    expect(at).toBeLessThan(steps.findIndex((s) => s.id === "close"));
    expect(steps.map((s) => s.section)).toEqual(steps.map((s) => s.section).sort((a, b) => a - b));
  });
  it("says glue holds it, how high, and names no servo part", () => {
    const doc = designWith(["clock"], "rounded-cube");
    const step = buildGuide(doc).find((s) => s.id === "fixed-head")!;
    const text = [...step.instructions, step.warning].join(" ");
    expect(text).toMatch(/hot glue/i);
    expect(text).toContain(`${doc.shell.params.neckGap} mm`);
    expect(text).not.toMatch(/horn|printed pin|shaft/);
    expect(toolsFor(step).join(" ")).toMatch(/hot glue/i);
    expect(step.scene.pieces).toEqual(["body", "head", "neck"]);
  });
  it("is in the offline guide too", () => {
    const doc = designWith(["clock"], "rounded-cube");
    expect(offlineGuideHtml(doc, buildGuide(doc), {})).toContain("Lower the neck through the opening");
  });
  it("comes after the install step, so ticking it alone counts as built like its neighbours", () => {
    const doc = designWith(["clock"], "rounded-cube");
    expect(isBuilt({ ...doc, ...tick(doc, buildGuide(doc).find((s) => s.id === "fixed-head")!, true) })).toBe(true);
  });
  it("a design with a servo keeps its own head step, and a Pod has no head to fix", () => {
    expect(ids(designWith(["clock", "nod"], "rounded-cube"))).not.toContain("fixed-head");
    expect(ids(designWith(["clock", "nod"], "rounded-cube"))).toContain("head");
    expect(ids(designWith(["clock"], "pod"))).not.toContain("fixed-head");
  });
});
