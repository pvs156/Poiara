/** What a saved design has that a robot does not have yet, field by field. Pure: it reads both and changes neither. */
import { getPart } from "@/catalog/parts";
import { FEATURES } from "@/catalog/features";
import { STYLES } from "@/geometry/styles";
import { designTimeZone } from "@/behavior/settings";
import { posixTz, settingsFor } from "@/firmware/settings";
import { layoutOf } from "@/model/built";
import { FEATURE_IDS, PART_IDS } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { revisionOf } from "@/model/v1/revision";
import { editableDiff, editableOf, fitName, type Editable, type FieldChange } from "./fields";
import { expectedSettings, ownOf } from "./logic";
import type { DeviceRecord } from "./types";

/** settings: name, time zone, blink, nod. install: only a full install brings it. rebuild: the robot itself changes. */
export type PendingKind = "settings" | "install" | "rebuild";
export type PendingChange = { field: string; label: string; from: string; to: string; kind: PendingKind };
export const PENDING_NOTE: Record<PendingKind, string> = {
  settings: "comes with the next install from the build guide, or change it below",
  install: "needs a full install",
  rebuild: "needs rewiring or reprinting, then a full install",
};

type Built = Pick<ProjectDoc, "features" | "parts" | "pins" | "shell" | "layout" | "behavior">;
const SIZE_LABEL: Record<string, string> = { width: "Width", depth: "Depth", height: "Body height", headHeight: "Head height", neckGap: "Neck gap", cornerRadius: "Corner radius", faceScale: "Face size" };
const size = (key: string, v: unknown) => (typeof v === "number" ? `${Math.round(v * 100) / 100}${key === "faceScale" ? "×" : " mm"}` : "not set");
const rulesText = (b: ProjectDoc["behavior"]) => (b?.rules.length ? `${b.rules.length} ${b.rules.length === 1 ? "rule" : "rules"}` : "none");
const quietText = (b: ProjectDoc["behavior"]) => (b?.quietHours ? `${b.quietHours.from} to ${b.quietHours.to}` : "off");

function buildChanges(was: Built, now: Built): PendingChange[] {
  const out: PendingChange[] = [];
  const add = (kind: PendingKind, field: string, label: string, from: string, to: string) => void (from !== to && out.push({ field, label, from, to, kind }));
  const on = (d: Built, id: string) => (d.features.some((f) => f.id === id && f.enabled) ? "on" : "off");
  for (const id of FEATURE_IDS) add("install", `feature.${id}`, FEATURES[id].name, on(was, id), on(now, id));
  const qty = (d: Built, id: string) => d.parts.filter((l) => l.partId === id).reduce((n, l) => n + l.qty, 0);
  const count = (n: number) => (n ? `${n} fitted` : "not fitted");
  for (const id of PART_IDS) {
    const [a, b] = [qty(was, id), qty(now, id)];
    if (!a && !b) continue;
    add("rebuild", `part.${id}`, getPart(id).name, count(a), count(b));
    if (!a || !b) continue; // a new or removed part brings or takes its wires: one line is enough
    const pins = (d: Built) => new Map(d.pins.filter((p) => p.partId === id).map((p) => [p.partPin, p.boardPin]));
    const [p, q] = [pins(was), pins(now)];
    const moved = [...new Set([...p.keys(), ...q.keys()])].filter((k) => p.get(k) !== q.get(k)).sort();
    const text = (m: Map<string, string>) => moved.map((k) => `${k} ${m.get(k) ?? "not wired"}`).join(", ");
    if (moved.length) add("rebuild", `pins.${id}`, `${getPart(id).name} wiring`, text(p), text(q));
  }
  add("rebuild", "body.style", "Body", STYLES[was.shell.styleId].name, STYLES[now.shell.styleId].name);
  const [s, t] = [was.shell.params as Record<string, unknown>, now.shell.params as Record<string, unknown>];
  for (const k of Object.keys(SIZE_LABEL)) add("rebuild", `body.${k}`, SIZE_LABEL[k], size(k, s[k]), size(k, t[k]));
  const place = (l: ProjectDoc["layout"]) => (l === "legacy" ? "the older placement" : "the current placement");
  add("rebuild", "body.layout", "Where parts sit", place(was.layout), place(now.layout));
  const edited = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
  const rules = rulesText(now.behavior);
  if (edited(was.behavior?.rules ?? [], now.behavior?.rules ?? [])) add("install", "behavior.rules", "Behavior", rulesText(was.behavior), rules === rulesText(was.behavior) ? `${rules}, edited` : rules);
  add("install", "behavior.quietHours", "Quiet hours", quietText(was.behavior), quietText(now.behavior));
  return out;
}

type Here = { /** The design's display name. */ name?: string; /** The browser's zone, for a design without one. */ timeZone?: string };

/** The four settings an install of `draft` would write on a robot with no values of its own. */
function fromDesign(draft: ProjectDoc, has: Editable, opts: Here): { values: Editable; zone: string } {
  const zone = designTimeZone(draft, opts.timeZone ?? "");
  return { zone, values: editableOf(settingsFor(draft, { name: fitName(opts.name ?? "") || has.name, tz: zone ? posixTz(zone) : has.tz })) };
}

/**
 * Where the design and the robot's own value differ. `from` is the design's, `to` the one the robot keeps on an
 * install, unless the builder unticks the keep box.
 */
export function keptOnRobot(draft: ProjectDoc, record: DeviceRecord, opts: Here = {}): FieldChange[] {
  const has = expectedSettings(record);
  if (!has) return [];
  const own = ownOf(record);
  const { values, zone } = fromDesign(draft, has, opts);
  return editableDiff(values, { ...values, ...own }, { from: zone, to: record.zone });
}

/**
 * What installing `draft` on this robot now would change on it. `name` is the design's display name and `timeZone`
 * the browser's zone, as the install would use them. A value of the robot's own is not pending: see keptOnRobot.
 * Empty when nothing was installed from here: there is nothing to compare with.
 */
export function pendingFor(draft: ProjectDoc, record: DeviceRecord, opts: Here = {}): PendingChange[] {
  const { installed } = record;
  const has = expectedSettings(record);
  if (!installed || !has) return [];
  const own = ownOf(record);
  const { values, zone } = fromDesign(draft, has, opts);
  const settings = editableDiff(has, values, { from: record.zone, to: zone }).filter((c) => own[c.field] === undefined).map((c) => ({ ...c, kind: "settings" as const }));
  // A stored snapshot always has its layout; one that does not is read as a new design's.
  const was = { ...installed.snapshot, layout: installed.snapshot.layout ?? "zones" };
  const changes = buildChanges(was, { ...draft, layout: layoutOf(draft) });
  // Never "nothing pending" for a design that is not the installed one.
  if (!changes.length && revisionOf(draft) !== installed.revision) changes.push({ field: "design", label: "Design", from: "as installed", to: "edited since", kind: "install" });
  return [...settings, ...changes];
}
