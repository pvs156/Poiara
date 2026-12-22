/** Turns a library template into a design. Pure. Owner: stream A. */
import type { Template } from "@/catalog/templates";
import { deriveFor } from "@/derive/design";
import { STYLES } from "@/geometry/styles";
import { newProject, type ProjectDoc } from "@/model/project";
import { DESIGN_KEYS, designSnapshot, type DesignSnapshot } from "@/model/v1/revision";

/** The template as a new design: its features in its body at its pinned sizes, and which template it came from. */
export function instantiateTemplate(t: Template): ProjectDoc {
  const shell = { styleId: t.styleId, params: { ...t.params, color: STYLES[t.styleId].defaults.color } };
  const start = { ...newProject(t.name), shell };
  // The pinned sizes win. A template whose parts would need a bigger body fails its test instead of quietly growing.
  return { ...start, ...deriveFor(start, t.features, t.styleId).patch, shell, template: { id: t.id, version: t.version } };
}

/**
 * A patch that replaces a design with the template: every design key, `undefined` for the ones the template does not
 * have, so no swap or behavior rule of the old design is left behind. The compiled firmware is cleared, as every
 * change of parts does. The builder's own answers, purchases, printer, region and guide ticks are not in it.
 */
export function templatePatch(t: Template): Record<(typeof DESIGN_KEYS)[number], unknown> & Partial<DesignSnapshot> & Pick<ProjectDoc, "firmware"> {
  const made = designSnapshot(instantiateTemplate(t));
  const all = Object.fromEntries(DESIGN_KEYS.map((k) => [k, made[k]])) as Record<(typeof DESIGN_KEYS)[number], unknown> & Partial<DesignSnapshot>;
  return { ...all, firmware: { status: "none", files: {} } };
}
