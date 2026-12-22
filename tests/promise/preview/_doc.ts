/** The reference design: a silent retro TV that shows "Stretch" on weekdays at 3 PM. */
import { applyEdits, type Edit } from "@/chat/edits";
import type { ProjectDoc } from "@/model/project";
import type { FeatureId, StyleId } from "@/model/ids";
import { designWith } from "../../v1/_kit/docs";

export const WORK = [1, 2, 3, 4, 5];
export const stretch = (more: Partial<Extract<Edit, { kind: "set_rule" }>> = {}): Edit => ({ kind: "set_rule", on: true, when: { kind: "at", time: "15:00", days: WORK }, do: [{ kind: "message", text: "Stretch" }], origin: "described", ...more });
export function make(edits: Edit[], features: FeatureId[] = ["clock"], style: StyleId = "retro-tv"): ProjectDoc {
  const r = applyEdits(designWith(features, style), edits);
  if (r.refused.length) throw new Error(r.refused.join(" "));
  return r.doc;
}
export const silentTv = (): ProjectDoc => make([{ kind: "set_exclusions", add: ["sound", "buzzer", "voice", "motion"].map((what) => ({ what: what as "sound" })), remove: [], origin: "described" }, stretch()]);
export const ruleId = (d: ProjectDoc, n = 0) => d.behavior!.rules[n].id;
