import type { FeatureId, StyleId } from "@/model/ids";
import { FEATURE_IDS } from "@/model/ids";
import { useProject } from "@/model/store";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import { STYLES, allowedFeatures } from "@/geometry/styles";
import { withDependencies } from "@/ai/mapPrompt";

/** Recompute features, parts and pins for this feature set in this body. Features the body can't do are left out. */
function rederive(enabled: FeatureId[], styleId: StyleId) {
  const { project } = useProject.getState();
  const on = allowedFeatures(styleId, withDependencies(enabled));
  const parts = selectParts(on, styleId);
  let pins = project.pins;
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

export function applyFeatures(enabled: FeatureId[]) {
  const { project, set } = useProject.getState();
  set(rederive(enabled, project.shell.styleId));
}

export function applyStyle(styleId: StyleId) {
  const { project, set } = useProject.getState();
  const enabled = project.features.filter((f) => f.enabled).map((f) => f.id);
  set({
    shell: { styleId, params: { ...STYLES[styleId].defaults, color: project.shell.styleId === styleId ? project.shell.params.color : STYLES[styleId].defaults.color } },
    ...(project.parts.length || enabled.length ? rederive(enabled, styleId) : {}),
  });
}
