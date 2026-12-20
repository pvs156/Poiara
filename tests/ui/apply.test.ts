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
    expect(p.parts.map((x) => x.partId)).toContain("ips-1.69-st7789");
    expect(p.pins.some((x) => x.partId === "servo-sg90" || x.partId === "oled-1.3-sh1106")).toBe(false);
    expect(p.pins.some((x) => x.partId === "ips-1.69-st7789" && x.boardPin === "GPIO12")).toBe(true);
    applyStyle("rounded-cube");
    const q = useProject.getState().project;
    expect(q.features.map((f) => f.id)).not.toContain("nod");
    expect(q.parts.map((x) => x.partId)).toContain("oled-1.3-sh1106");
  });
  it("ticking nod on the pod does nothing", () => {
    applyStyle("pod");
    applyFeatures(["clock", "nod"]);
    expect(useProject.getState().project.features.map((f) => f.id)).toEqual(["clock"]);
  });
});
