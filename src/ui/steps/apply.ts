import type { FeatureId, StyleId } from "@/model/ids";
import { FEATURE_IDS } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import { STYLES, allowedFeatures } from "@/geometry/styles";
import { withDependencies } from "@/ai/mapPrompt";

/** Recompute features, parts and pins for this feature set in this body. Features the body can't do are left out. */
export function deriveFor(doc: ProjectDoc, enabled: FeatureId[], styleId: StyleId): Pick<ProjectDoc, "features" | "parts" | "pins" | "firmware"> {
  const on = allowedFeatures(styleId, withDependencies(enabled));
  const parts = selectParts(on, styleId);
  let pins = doc.pins;
  try {
    pins = assignPins(parts);
  } catch {
    pins = [];
  }
  return {
    features: FEATURE_IDS.filter((id) => on.includes(id)).map((id) => ({ id, enabled: true })),
    parts,
    pins,
    firmware: { status: "none" as const, files: {} },
  };
}

/** The body changed: its defaults (the colour is kept only when the body is the same), and parts re-derived if there are any. */
export function restyle(doc: ProjectDoc, styleId: StyleId): Partial<ProjectDoc> {
  const enabled = doc.features.filter((f) => f.enabled).map((f) => f.id);
  return {
    shell: { styleId, params: { ...STYLES[styleId].defaults, color: doc.shell.styleId === styleId ? doc.shell.params.color : STYLES[styleId].defaults.color } },
    ...(doc.parts.length || enabled.length ? deriveFor(doc, enabled, styleId) : {}),
  };
}

export function applyFeatures(enabled: FeatureId[]) {
  const { project, set } = useProject.getState();
  set(deriveFor(project, enabled, project.shell.styleId));
}

export function applyStyle(styleId: StyleId) {
  const { project, set } = useProject.getState();
  set(restyle(project, styleId));
}
