import type { FeatureId, StyleId } from "@/model/ids";
import { useProject } from "@/model/store";
import { deriveFor, restyle } from "@/derive/design";

export { deriveFor, restyle };

export function applyFeatures(enabled: FeatureId[]) {
  const { project, set } = useProject.getState();
  set(deriveFor(project, enabled, project.shell.styleId));
}

export function applyStyle(styleId: StyleId) {
  const { project, set } = useProject.getState();
  set(restyle(project, styleId));
}
