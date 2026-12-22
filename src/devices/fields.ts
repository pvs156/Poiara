/** The four settings that can change over USB without an install: name, time zone, blink and nod. Pure. */
import { clampNod } from "@/firmware/settings";
import type { StoredSettings } from "./types";
import { tzText } from "./timezone";

export type Editable = { name: string; /** POSIX TZ string. */ tz: string; blink: number; nod: { min: number; max: number; every: number } };
export type EditableField = keyof Editable;
export const EDITABLE_FIELDS: EditableField[] = ["name", "tz", "blink", "nod"];
export const FIELD_LABEL: Record<EditableField, string> = { name: "Name", tz: "Time zone", blink: "Blink", nod: "Nod" };

/** The firmware's limits (settings_core.h and ident_core.h): bytes for text, seconds for times. */
export const NAME_BYTES = 24;
export const TZ_BYTES = 63;
export const BLINK = { min: 1, max: 60 } as const;
export const NOD_EVERY_MAX = 3600;

/** A name as the robot can keep it: one line, at most 24 bytes, never cut inside a character. "" when nothing is left. */
export function fitName(s: string): string {
  let out = "";
  let bytes = 0;
  for (const ch of s.replace(/[\s\p{Cc}]+/gu, " ").trim()) {
    bytes += new TextEncoder().encode(ch).length;
    if (bytes > NAME_BYTES) break;
    out += ch;
  }
  return out.trim();
}

const whole = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));

/** The changes as the robot will take them: clamped, and without a value it would refuse. Only the four fields pass. */
export function fitChanges(c: Partial<Editable>): Partial<Editable> {
  const out: Partial<Editable> = {};
  const name = c.name === undefined ? "" : fitName(c.name);
  if (name) out.name = name;
  if (c.tz !== undefined && /^[\x21-\x7e]{3,63}$/.test(c.tz)) out.tz = c.tz;
  if (c.blink !== undefined && Number.isFinite(c.blink)) out.blink = whole(c.blink, BLINK.min, BLINK.max);
  if (c.nod && [c.nod.min, c.nod.max, c.nod.every].every(Number.isFinite)) {
    const n = clampNod({ min: Math.round(c.nod.min), max: Math.round(c.nod.max), every: whole(c.nod.every, 0, NOD_EVERY_MAX) });
    out.nod = { min: n.min, max: n.max, every: n.every };
  }
  return out;
}

export const editableOf = (s: StoredSettings): Editable => ({ name: s.name, tz: s.tz, blink: s.blink, nod: { min: s.nod.min, max: s.nod.max, every: s.nod.every } });

export function sameValue<F extends EditableField>(field: F, a: Editable[F], b: Editable[F]): boolean {
  if (field !== "nod") return a === b;
  const [x, y] = [a, b] as Editable["nod"][];
  return x.min === y.min && x.max === y.max && x.every === y.every;
}

/** A value in words. `zone` is the zone name picked for this robot, if any. */
export function valueText(field: EditableField, e: Editable, zone?: string): string {
  if (field === "name") return e.name;
  if (field === "tz") return tzText(e.tz, zone);
  if (field === "blink") return `every ${e.blink} s`;
  return `${e.nod.min}° to ${e.nod.max}°, ${e.nod.every > 0 ? `every ${e.nod.every} s` : "only when something happens"}`;
}

export type FieldChange = { field: EditableField; label: string; from: string; to: string };
/** Which of the four differ, in words. */
export function editableDiff(from: Editable, to: Editable, zones: { from?: string; to?: string } = {}): FieldChange[] {
  return EDITABLE_FIELDS.filter((f) => !sameValue(f, from[f], to[f])).map((f) => ({ field: f, label: FIELD_LABEL[f], from: valueText(f, from, zones.from), to: valueText(f, to, zones.to) }));
}
