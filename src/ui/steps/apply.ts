import type { FeatureId, StyleId } from "@/model/ids";
import { FEATURE_IDS } from "@/model/ids";
import { useProject } from "@/model/store";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import { STYLES } from "@/geometry/styles";
import { withDependencies } from "@/ai/mapPrompt";

/** Recompute everything that derives from the enabled feature set. */
export function applyFeatures(enabled: FeatureId[]) {
  const { project, set } = useProject.getState();
  const on = withDependencies(enabled);
  const parts = selectParts(on);
  let pins = project.pins;
  try {
    pins = assignPins(parts);
  } catch {
    pins = [];
  }
  set({
    features: FEATURE_IDS.filter((id) => on.includes(id)).map((id) => ({ id, enabled: true })),
    parts,
    pins,
    firmware: { status: "none", files: {} },
  });
}

export function applyStyle(styleId: StyleId) {
  const { project, set } = useProject.getState();
  set({ shell: { styleId, params: { ...STYLES[styleId].defaults, color: project.shell.styleId === styleId ? project.shell.params.color : STYLES[styleId].defaults.color } } });
}
