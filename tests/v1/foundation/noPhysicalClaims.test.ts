/**
 * Nothing may claim a design is physically tested: TESTED_CONFIGS stays empty, every template is a preview, and no
 * template's design ever reads "tested". This guard stays in place for every stream.
 */
import { describe, it, expect } from "vitest";
import { TESTED_CONFIGS, readinessOf, READINESS_LABEL } from "@/model/readiness";
import { TEMPLATES, type Template } from "@/catalog/templates";
import { deriveFor, restyle } from "@/derive/design";
import { deriveProject } from "@/ui/derive";
import { exportBlockers } from "@/ui/workspace/blockers";
import { newProject, type ProjectDoc } from "@/model/project";
import { FEATURE_IDS, STYLE_IDS } from "@/model/ids";
import { allowedFeatures } from "@/geometry/styles";
import { designWith } from "../_kit/docs";

/** The design a template stands for, built from the template's own fields: its body, its features, its pinned sizes. */
function docOf(t: Template): ProjectDoc {
  const start = newProject(t.name);
  const styled = { ...start, ...restyle(start, t.styleId).patch };
  const derived = { ...styled, ...deriveFor(styled, t.features, t.styleId).patch };
  return { ...derived, shell: { styleId: t.styleId, params: { ...derived.shell.params, ...t.params } }, template: { id: t.id, version: t.version } };
}
const readiness = (doc: ProjectDoc) => {
  const d = deriveProject(doc);
  return readinessOf(doc, d.issues, exportBlockers(d));
};
const { color, ...podSizes } = designWith(["clock"], "pod").shell.params;
void color;
/** A stand-in with the shape of a real template, so the guard itself is proven before stream A adds any. */
const SAMPLE: Template = {
  id: "sample",
  version: 1,
  name: "Sample clock",
  summary: "A clock.",
  styleId: "pod",
  features: ["clock"],
  params: podSizes,
  difficulty: "beginner",
  equipment: [],
  connectivity: "Wi-Fi",
  assemblyMinutes: { min: 30, max: 60 },
  printHours: { min: 4, max: 8 },
  filamentGrams: { min: 80, max: 140 },
  status: "preview",
  evidence: null,
};

describe("no design claims a physical test", () => {
  it("TESTED_CONFIGS is empty", () => {
    expect(TESTED_CONFIGS).toEqual([]);
  });
  it("every template is a preview with no evidence", () => {
    for (const t of TEMPLATES) {
      expect(t.status, t.id).toBe("preview");
      expect(t.evidence, t.id).toBeNull();
    }
  });
  it("readinessOf never returns tested for any template", () => {
    for (const t of [...TEMPLATES, SAMPLE]) {
      const r = readiness(docOf(t));
      expect(r, t.id).not.toBe("tested");
      expect(READINESS_LABEL[r], t.id).not.toBe("Tested");
    }
    expect(readiness(docOf(SAMPLE))).toBe("experimental");
  });
  it("readinessOf never returns tested for any body with any features it allows", () => {
    for (const styleId of STYLE_IDS) {
      const all = allowedFeatures(styleId, [...FEATURE_IDS]);
      for (const features of [all, all.slice(0, 1), ["clock", "face"] as const]) expect(readiness(designWith([...features], styleId)), `${styleId} ${features.join("+")}`).not.toBe("tested");
    }
  });
  it("the guard would catch a tested entry: an injected one does read tested", () => {
    const doc = docOf(SAMPLE);
    const d = deriveProject(doc);
    const injected = [{ styleId: doc.shell.styleId, features: doc.features.filter((f) => f.enabled).map((f) => f.id), parts: doc.parts.map((p) => p.partId) }];
    expect(readinessOf(doc, d.issues, exportBlockers(d), injected)).toBe("tested");
  });
});
