import { describe, it, expect } from "vitest";
import { buildGuide } from "@/guide/steps";
import { offlineGuideHtml } from "@/guide/offlineHtml";
import { testsFor, stepRef } from "@/guide/troubleshoot";
import { newProject, type ProjectDoc } from "@/model/project";
import { olderParts as selectParts } from "../v1/_kit/docs";
import { assignPins } from "@/derive/assignPins";
import type { FeatureId, StyleId } from "@/model/ids";
import { withDependencies } from "@/ai/mapPrompt";

function project(features: FeatureId[], styleId: StyleId = "rounded-cube"): ProjectDoc {
  const p = newProject("desk bot");
  const all = withDependencies(features);
  p.features = all.map((id) => ({ id, enabled: true }));
  p.shell = { ...p.shell, styleId };
  p.parts = selectParts(all, styleId);
  p.pins = assignPins(p.parts);
  return p;
}

const allText = (p: ProjectDoc, steps = buildGuide(p)) => testsFor(p, steps).flatMap((t) => t.onNo);

describe("troubleshooting names the step it means", () => {
  const designs: [string, ProjectDoc][] = [
    ["a clock-only Classic", project(["clock"])],
    ["a voice Pod with a clock", project(["clock", "voice"], "pod")],
  ];
  for (const [name, p] of designs) {
    it(`${name}: every "step N, title" is step N of the guide`, () => {
      const steps = buildGuide(p);
      const refs = allText(p).flatMap((l) => [...l.matchAll(/step (\d+), ([^.—]+)/g)]);
      expect(refs.length).toBeGreaterThan(0);
      for (const m of refs) {
        const s = steps[Number(m[1]) - 1];
        expect(s, `no step ${m[1]}`).toBeTruthy();
        expect(m[2].trim()).toBe(s!.title);
      }
    });
    it(`${name}: no bare "redo step N"`, () => {
      for (const l of allText(p)) expect(l).not.toMatch(/redo step \d+(?![\d,])/);
    });
  }

  it("stepRef returns its place in the guide and its title, or null when the step is absent", () => {
    const steps = buildGuide(project(["clock"]));
    expect(stepRef(steps, "wifi")).toBe(`step ${steps.findIndex((x) => x.id === "wifi") + 1}, Connect to Wi-Fi`);
    expect(stepRef(steps, "nope")).toBeNull();
  });

  it("drops the reference cleanly when the step is not in the guide", () => {
    const p = project(["clock"]);
    const lines = allText(p, []);
    expect(lines.some((l) => l.startsWith("Says “syncing time…”"))).toBe(true);
    for (const l of lines) expect(l).not.toMatch(/redo\s*(step)?\s*[.,]|redo step/);
  });

  for (const [name, p] of designs) {
    it(`${name}: the offline guide's heading number for Connect to Wi-Fi matches the troubleshooting step N`, () => {
      const html = offlineGuideHtml(p, buildGuide(p), {});
      const head = html.match(/<h2><span>(\d+)<\/span>Connect to Wi-Fi<\/h2>/);
      expect(head).toBeTruthy();
      const ref = html.match(/step (\d+), Connect to Wi-Fi/);
      expect(ref).toBeTruthy();
      expect(head![1]).toBe(ref![1]);
    });
  }
});
