/** A mark of the design as it is, to tell later whether it was changed. Pure. Owner: stream D2. */
import type { ProjectDoc } from "@/model/project";
import { designSnapshot } from "@/model/v1/revision";

/** JSON with object keys sorted, so a save and reload never changes it. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
}

/**
 * Every design key except the swaps themselves, as 8 hex digits (FNV-1a). Stricter than `revisionOf`, which leaves out
 * the colour and the sentence: "Switch back" must notice those edits too, or it would throw them away.
 */
export function designMark(doc: ProjectDoc): string {
  const text = stable({ ...designSnapshot(doc), substitutes: null });
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
