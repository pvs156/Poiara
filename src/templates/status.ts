/** How a design relates to the template it came from. Pure. Owner: stream A. */
import { getTemplate, type Template } from "@/catalog/templates";
import { FEATURES } from "@/catalog/features";
import { getPart } from "@/catalog/parts";
import { STYLES } from "@/geometry/styles";
import type { PartId } from "@/model/ids";
import { layoutOf } from "@/model/built";
import type { ProjectDoc, ShellParams } from "@/model/project";
import { instantiateTemplate } from "./instantiate";

export type TemplateStatus = { kind: "none" | "matches" | "modified" | "older"; /** What differs from the template, in plain words. */ diffs: string[] };

/** The sizes, named as in the Adjust drawer. Colour is not one: it never counts. */
const SIZES: { key: Exclude<keyof ShellParams, "color">; label: string; unit: string }[] = [
  { key: "width", label: "Width", unit: " mm" },
  { key: "depth", label: "Depth", unit: " mm" },
  { key: "height", label: "Body height", unit: " mm" },
  { key: "headHeight", label: "Head height", unit: " mm" },
  { key: "neckGap", label: "Neck gap", unit: " mm" },
  { key: "cornerRadius", label: "Corner radius", unit: " mm" },
  { key: "faceScale", label: "Face size", unit: "×" },
];

/** Each template's design, made once: the status is read on every render of the header. */
const made = new WeakMap<Template, ProjectDoc>();
function designOf(t: Template): ProjectDoc {
  let doc = made.get(t);
  if (!doc) made.set(t, (doc = instantiateTemplate(t)));
  return doc;
}

const enabled = (doc: ProjectDoc) => doc.features.filter((f) => f.enabled).map((f) => f.id);
function quantities(doc: ProjectDoc): Map<PartId, number> {
  const out = new Map<PartId, number>();
  for (const l of doc.parts) out.set(l.partId, (out.get(l.partId) ?? 0) + l.qty);
  return out;
}
const wiring = (doc: ProjectDoc, id: PartId) => new Map(doc.pins.filter((p) => p.partId === id).map((p) => [p.partPin, p.boardPin]));

/** What `doc` has that `base` does not, and the other way round: body, sizes, features, parts, pins. */
function differences(doc: ProjectDoc, base: ProjectDoc): string[] {
  const out: string[] = [];
  if (doc.shell.styleId !== base.shell.styleId) out.push(`Body: ${STYLES[doc.shell.styleId].name} instead of ${STYLES[base.shell.styleId].name}`);
  else
    for (const { key, label, unit } of SIZES) {
      const [now, was] = [doc.shell.params[key], base.shell.params[key]];
      if (now !== was) out.push(`${label}: ${+now.toFixed(3)}${unit} instead of ${+was.toFixed(3)}${unit}`);
    }
  if (layoutOf(doc) !== layoutOf(base)) out.push("Body: parts placed the older way");

  const [on, wasOn] = [enabled(doc), enabled(base)];
  for (const id of on) if (!wasOn.includes(id)) out.push(`Added feature: ${FEATURES[id].name}`);
  for (const id of wasOn) if (!on.includes(id)) out.push(`Removed feature: ${FEATURES[id].name}`);

  const [have, had] = [quantities(doc), quantities(base)];
  for (const id of have.keys()) if (!had.has(id)) out.push(`Added part: ${getPart(id).name}`);
  for (const id of had.keys()) if (!have.has(id)) out.push(`Removed part: ${getPart(id).name}`);
  for (const [id, qty] of have) {
    const was = had.get(id);
    if (was === undefined) continue; // an added part: its wiring is new with it
    if (qty !== was) out.push(`Quantity of ${getPart(id).name}: ${qty} instead of ${was}`);
    const [pins, wasPins] = [wiring(doc, id), wiring(base, id)];
    const moved = [...new Set([...pins.keys(), ...wasPins.keys()])].filter((k) => pins.get(k) !== wasPins.get(k)).length;
    if (moved) out.push(`Wiring: ${moved} ${moved === 1 ? "pin" : "pins"} changed on ${getPart(id).name}`);
  }
  return out;
}

/** `templateStatus` against a given template: the library's current version of the one the design came from, or null. */
export function statusAgainst(t: Template | null, doc: ProjectDoc): TemplateStatus {
  // A version newer than this build knows can't be compared either.
  if (!doc.template || !t || doc.template.version > t.version) return { kind: "none", diffs: [] };
  const diffs = differences(doc, designOf(t));
  if (doc.template.version < t.version) return { kind: "older", diffs };
  return { kind: diffs.length ? "modified" : "matches", diffs };
}

/** `templateLabel` against a given template. */
export function labelAgainst(t: Template | null, doc: ProjectDoc): string | null {
  const { kind } = statusAgainst(t, doc);
  if (!doc.template || !t || kind === "none") return null;
  // Older: the version it was made from is no longer in the library to compare with, so the label claims neither.
  const prefix = { matches: "", modified: "Modified from ", older: "Based on " }[kind];
  return `${prefix}${t.name} v${doc.template.version}`;
}

const templateOf = (doc: ProjectDoc) => (doc.template ? getTemplate(doc.template.id) : null);

/**
 * none: from no template this build knows. matches: the template's design, whatever its colour, region or wording.
 * modified: something differs, and `diffs` says what. older: made from an earlier version than the library has now;
 * `diffs` is then against the new version.
 */
export function templateStatus(doc: ProjectDoc): TemplateStatus {
  return statusAgainst(templateOf(doc), doc);
}

/** "Desk clock v1", "Modified from Desk clock v1", "Based on Desk clock v1" (an older version), or null for a design from no template. */
export function templateLabel(doc: ProjectDoc): string | null {
  return labelAgainst(templateOf(doc), doc);
}
