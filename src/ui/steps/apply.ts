import type { FeatureId, StyleId } from "@/model/ids";
import { useProject } from "@/model/store";
import { deriveFor, growthNote, restyle, type DesignChange } from "@/derive/design";
import { applyEdits, EDITED_KEYS } from "@/chat/edits";
import { fitScale } from "@/geometry/fit";
import { layoutOf } from "@/model/built";

export { deriveFor, restyle };

/** Applies the change in one `set` unless it is refused; returns it so the caller can show the refusal or growth note. */
function commit(change: DesignChange): DesignChange {
  if (!change.refusals.length) useProject.getState().set(change.patch);
  return change;
}

export function applyFeatures(enabled: FeatureId[]): DesignChange {
  const { project } = useProject.getState();
  const had = project.features.filter((f) => f.enabled).map((f) => f.id);
  // The same way as a change in the chat, so what was ruled out stays out and the reasons are the same words.
  const { doc, refused, because, grown } = applyEdits(project, [{ kind: "set_features", add: enabled.filter((id) => !had.includes(id)), remove: had.filter((id) => !enabled.includes(id)) }]);
  const patch = Object.fromEntries(EDITED_KEYS.filter((k) => JSON.stringify(doc[k]) !== JSON.stringify(project[k])).map((k) => [k, doc[k]]));
  if (Object.keys(patch).length) useProject.getState().set(patch);
  return { patch, refusals: [...refused, ...because], note: grown };
}

export function applyStyle(styleId: StyleId): DesignChange {
  const { project } = useProject.getState();
  return commit(restyle(project, styleId));
}

/** The fit warning's "Grow to fit": the smallest even growth that fits, as one change. "zones" designs only. */
export function growToFit(): DesignChange {
  const { project } = useProject.getState();
  if (layoutOf(project) !== "zones") return { patch: {}, refusals: [], note: null };
  const { styleId, params } = project.shell;
  const fit = fitScale(styleId, project.parts, params);
  if (fit.issues.length) return { patch: {}, refusals: fit.issues.map((i) => i.message), note: null };
  if (fit.scale <= 1 && fit.params === params) return { patch: {}, refusals: [], note: null };
  return commit({ patch: { shell: { styleId, params: fit.params } }, refusals: [], note: fit.scale > 1 ? growthNote(fit.scale, fit.grownFor) : null });
}
