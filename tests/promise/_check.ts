/** What a brief's design must and must not hold. Shared by the release test and the model comparison. */
import { expect } from "vitest";
import { EXCLUSIONS } from "@/derive/resolve";
import type { ProjectDoc } from "@/model/project";
import { exclusionsOf } from "@/model/v1/brief";
import { allowanceOf } from "@/cost/allowance";
import { estimateCost } from "@/cost/estimate";
import type { Want } from "./briefs";

export const rulesOf = (d: ProjectDoc) =>
  (d.behavior?.rules ?? []).map((r) => {
    const text = r.do.flatMap((a) => (a.kind === "message" ? [a.text] : []))[0];
    const w = r.when;
    const when = w.kind === "at" ? w.time : w.kind === "every" ? `${w.everyMin}m ${w.from}-${w.to}` : w.kind;
    return [when, "days" in w ? w.days : [], text, ...(r.on ? [] : ["?"])];
  });

/** What must hold after every message, whatever was asked. */
export function consistent(d: ProjectDoc, reply: string) {
  const on = d.features.filter((f) => f.enabled).map((f) => f.id);
  const parts = new Set([...d.parts.map((p) => p.partId), ...d.pins.map((p) => p.partId)]);
  for (const x of exclusionsOf(d)) {
    expect(on.filter((f) => EXCLUSIONS[x].features.includes(f)), `features against ${x}`).toEqual([]);
    expect([...parts].filter((p) => EXCLUSIONS[x].parts.includes(p)), `parts against ${x}`).toEqual([]);
    for (const r of d.behavior?.rules ?? []) for (const a of r.do) {
      if (x === "sound") expect(a.kind).not.toBe("sound");
      if (x === "motion") expect(a.kind).not.toBe("nod");
    }
  }
  if (/silently|won't need a buzzer/.test(reply)) expect([...parts]).not.toContain("buzzer-passive-12mm");
  if (typeof d.intake?.budgetUsd === "number" && allowanceOf(estimateCost({ doc: d, inventory: [], pieceVolumesMm3: null }), d.intake.budgetUsd).kind !== "within") expect(reply).not.toMatch(/within your/);
  expect(reply).not.toMatch(/tested|verified|qualified/i);
  expect(reply).not.toMatch(LIE);
}
const LIE = /LIE/;

export function matches(d: ProjectDoc, w: Want, reply: string) {
  const on = d.features.filter((f) => f.enabled).map((f) => f.id);
  if (w.exclude) expect(exclusionsOf(d).sort()).toEqual([...w.exclude].sort());
  if (w.rules) expect(rulesOf(d)).toEqual(w.rules);
  for (const f of w.on ?? []) expect(on).toContain(f);
  for (const f of w.off ?? []) expect(on).not.toContain(f);
  if (w.body) expect(d.shell.styleId).toBe(w.body);
  if (w.printer !== undefined) expect(d.printer?.presetId ?? null).toBe(w.printer);
  if (w.budget) expect(d.intake?.budgetUsd).toBe(w.budget);
  if (w.blocked) expect(d.brief?.blocked).toEqual(w.blocked);
  for (const re of w.says ?? []) expect(reply).toMatch(re);
  if (w.never) expect(reply).not.toMatch(w.never);
}
