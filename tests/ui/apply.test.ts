// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { useProject } from "@/model/store";
import { applyFeatures, applyStyle } from "@/ui/steps/apply";

beforeEach(() => useProject.getState().reset("desk bot"));

describe("the body choice drives features, parts and pins", () => {
  it("switching to the pod with nod ticked drops nod, the servo and the OLED, and reassigns pins", () => {
    applyFeatures(["clock", "face", "nod"]);
    applyStyle("pod");
    const p = useProject.getState().project;
    expect(p.features.map((f) => f.id)).toEqual(["clock", "face"]);
    expect(p.parts.map((x) => x.partId)).toContain("ips-2.4-ili9341");
    expect(p.pins.some((x) => x.partId === "servo-sg90" || x.partId === "oled-1.3-sh1106")).toBe(false);
    expect(p.pins.some((x) => x.partId === "ips-2.4-ili9341" && x.boardPin === "GPIO12")).toBe(true);
    applyStyle("rounded-cube");
    const q = useProject.getState().project;
    expect(q.features.map((f) => f.id)).not.toContain("nod");
    expect(q.parts.map((x) => x.partId)).toContain("ips-2.4-ili9341");
  });
  it("ticking nod on the pod does nothing", () => {
    applyStyle("pod");
    applyFeatures(["clock", "nod"]);
    expect(useProject.getState().project.features.map((f) => f.id)).toEqual(["clock"]);
  });
});

describe("ticking a feature grows the body or refuses", () => {
  const small = () => {
    applyFeatures(["clock", "face"]);
    const { project, set } = useProject.getState();
    set({ shell: { ...project.shell, params: { ...project.shell.params, width: 112, depth: 84, height: 58, headHeight: 76 } } });
  };
  it("adding voice to a small Classic grows it and returns the note", () => {
    small();
    const before = useProject.getState().project.shell.params;
    const r = applyFeatures(["clock", "face", "voice"]);
    const after = useProject.getState().project.shell.params;
    expect(after.width).toBeGreaterThan(before.width);
    expect(r.refusals).toEqual([]);
    expect(r.note).toMatch(/^Body grew \d+% to fit /);
  });
  it("a built (legacy) design keeps its size", () => {
    small();
    useProject.getState().set({ layout: "legacy" });
    const before = useProject.getState().project.shell.params;
    const r = applyFeatures(["clock", "face", "voice"]);
    expect(useProject.getState().project.shell.params).toEqual(before);
    expect(r.note).toBeNull();
  });
  it("one undoable change: the store's rev moves once", () => {
    small();
    const rev = useProject.getState().rev;
    applyFeatures(["clock", "face", "voice"]);
    expect(useProject.getState().rev).toBe(rev + 1);
  });
});
