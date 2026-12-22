import { describe, it, expect } from "vitest";
import { z } from "zod";
import { ProjectDocSchema, newProject, type ProjectDoc } from "@/model/project";
import { readSaved, DesignsStateSchema } from "@/model/designs";
import { soft, softArray, softRecord } from "@/model/v1/soft";
import { TemplateRefSchema } from "@/model/v1/template";
import { IntakeSchema } from "@/model/v1/intake";
import { CostsSchema } from "@/model/v1/costs";
import { SourcingSchema, acquiredQty, hasPurchases } from "@/model/v1/sourcing";
import { SubstitutesSchema } from "@/model/v1/substitutes";
import { PrinterProfileSchema } from "@/model/v1/printer";
import { MeasuredSchema } from "@/model/v1/measured";
import { BehaviorSchema } from "@/model/v1/behavior";
import { SimSchema } from "@/model/v1/sim";
import { CommissionSchema } from "@/model/v1/commission";
import { BriefSchema } from "@/model/v1/brief";
import { PART_IDS } from "@/model/ids";
import { designWith, saved, LEGACY_DOC, LEGACY_SAVED } from "../_kit/docs";
import { GOOD } from "../_kit/fields";

const FIELDS = Object.keys(GOOD) as (keyof typeof GOOD)[];

/** Values no first-version shape accepts: wrong types, and a right type with a wrong inner field. */
const GARBAGE: Record<keyof typeof GOOD, unknown[]> = {
  template: [5, "desk-clock", { id: "", version: 1 }, { id: "x", version: 0 }, { id: "x".repeat(41), version: 1 }, null],
  intake: ["yes", 7, { budgetUsd: "lots" }, { skill: "wizard" }, { must: ["teleport"] }, null],
  costs: [[], "cheap", { supplier: "ebay" }, { shippingUsd: -1 }, { overrides: { amazon: { x: "free" } } }, null],
  sourcing: [3, "ordered", { lines: 4 }, {}, null],
  substitutes: ["none", { from: "a", to: "b" }, 12, null],
  printer: ["bambu", { presetId: "x" }, { ...GOOD.printer, material: "ABS" }, { ...GOOD.printer, bed: { x: 220, y: 220 } }, null],
  measured: ["all", { a: 1 }, 9, null],
  behavior: [true, { rules: "none" }, {}, { rules: [], quietHours: { from: "25:00", to: "07:00" } }, { rules: [], timeZone: 4 }, null],
  brief: ["silent", { exclude: "sound" }, {}, 3, null],
  sim: [[], { script: "go" }, {}, 1, null],
  commission: ["done", 4, { op: -1 }, { op: 1.5 }, { currentId: 9 }, null],
};

describe("soft helpers", () => {
  const S = z.object({ a: z.string(), t: soft(z.object({ n: z.number().int() })) });
  it("soft: a missing value, a wrong type and a wrong inner field are undefined, and the object still parses", () => {
    expect(S.parse({ a: "x" })).toEqual({ a: "x" });
    expect("t" in S.parse({ a: "x" })).toBe(false);
    expect(S.parse({ a: "x", t: "nope" }).t).toBeUndefined();
    expect(S.parse({ a: "x", t: { n: 1.5 } }).t).toBeUndefined();
    expect(S.parse({ a: "x", t: { n: 2 } }).t).toEqual({ n: 2 });
    expect(JSON.stringify(S.parse({ a: "x", t: "nope" }))).toBe('{"a":"x"}');
  });
  it("softArray drops a bad entry, keeps the rest in order, and keeps at most `max`", () => {
    const A = softArray(z.object({ n: z.number() }), 3);
    expect(A.parse([{ n: 1 }, { n: "x" }, 4, { n: 2 }])).toEqual([{ n: 1 }, { n: 2 }]);
    expect(A.parse([{ n: 1 }, { n: 2 }, { n: 3 }, { n: 4 }])).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }]);
    expect(A.parse([])).toEqual([]);
    expect(A.safeParse("list").success).toBe(false);
    expect(A.safeParse({ 0: { n: 1 } }).success).toBe(false);
  });
  it("softRecord drops a bad key or a bad value, keeps the rest, and never demands every key", () => {
    const R = softRecord(z.enum(PART_IDS), z.object({ qty: z.number().int().min(1) }));
    expect(R.parse({ "servo-sg90": { qty: 1 } })).toEqual({ "servo-sg90": { qty: 1 } });
    expect(R.parse({ "servo-sg90": { qty: 1 }, "not-a-part": { qty: 1 }, "power-hub": { qty: 0 } })).toEqual({ "servo-sg90": { qty: 1 } });
    expect(R.parse({})).toEqual({});
    expect(R.safeParse([1]).success).toBe(false);
    expect(R.safeParse(null).success).toBe(false);
    const byName = softRecord(z.string(), z.number());
    expect(byName.parse({ a: 1, b: "x", c: 3 })).toEqual({ a: 1, c: 3 });
  });
});

describe("the V1 fields on ProjectDoc", () => {
  const schemas = { template: TemplateRefSchema, intake: IntakeSchema, costs: CostsSchema, sourcing: SourcingSchema, substitutes: SubstitutesSchema, printer: PrinterProfileSchema, measured: MeasuredSchema, behavior: BehaviorSchema, brief: BriefSchema, sim: SimSchema, commission: CommissionSchema };

  it.each(FIELDS)("%s round-trips: its own schema and the doc schema both return it unchanged", (field) => {
    expect(schemas[field].parse(saved(GOOD[field]))).toEqual(GOOD[field]);
    const doc = { ...designWith(["clock", "face"]), [field]: GOOD[field] };
    const parsed = ProjectDocSchema.parse(saved(doc));
    expect(parsed).toEqual(doc);
    expect(parsed[field]).toEqual(GOOD[field]);
  });

  it.each(FIELDS)("%s: every garbage value becomes undefined and the rest of the doc is untouched", (field) => {
    const base = designWith(["clock", "face", "nod"]);
    for (const bad of GARBAGE[field]) {
      const r = ProjectDocSchema.safeParse({ ...saved(base), [field]: bad });
      expect(r.success, `${field} = ${JSON.stringify(bad)}`).toBe(true);
      if (!r.success) continue;
      expect(r.data[field], `${field} = ${JSON.stringify(bad)}`).toBeUndefined();
      expect(JSON.parse(JSON.stringify(r.data)), `${field} = ${JSON.stringify(bad)}`).toEqual(saved(base));
    }
  });

  it("a doc with garbage in all ten fields at once still parses, with all ten dropped", () => {
    const base = designWith(["clock"]);
    const r = ProjectDocSchema.parse({ ...saved(base), ...Object.fromEntries(FIELDS.map((f) => [f, GARBAGE[f][0]])) });
    expect(JSON.parse(JSON.stringify(r))).toEqual(saved(base));
  });

  it("a doc with all ten fields round-trips, and the version stays 1", () => {
    const doc = { ...designWith(["clock", "face", "reminders"]), ...GOOD };
    const parsed = ProjectDocSchema.parse(saved(doc));
    expect(parsed).toEqual(doc);
    expect(parsed.version).toBe(1);
  });

  it("one bad row inside a list or record field drops that row only", () => {
    const base = saved(designWith(["clock"]));
    const p = ProjectDocSchema.parse({
      ...base,
      substitutes: [GOOD.substitutes[0], { from: "nope", to: "ips-1.69-st7789", at: "x" }],
      measured: ["esp32s3-devkitc1", "not-a-part"],
      sourcing: { lines: { ...GOOD.sourcing.lines, "servo-sg90": { status: "lost", qty: 1, specRev: 1, updatedAt: "x" }, "made-up": { status: "ordered", qty: 1, specRev: 1, updatedAt: "x" } } },
      commission: { checks: { ok: GOOD.commission.checks!["device.wifi"], bad: { status: "maybe" } }, replaced: { "ips-2.4-st7789": "t", "made-up": "t" } },
    });
    expect(p.substitutes).toEqual([GOOD.substitutes[0]]);
    expect(p.measured).toEqual(["esp32s3-devkitc1"]);
    expect(p.sourcing?.lines).toEqual(GOOD.sourcing.lines);
    expect(p.commission).toEqual({ checks: { ok: GOOD.commission.checks!["device.wifi"] }, replaced: { "ips-2.4-st7789": "t" } });
  });

  it("the caps hold: 4 substitutes, 8 rules, 4 actions, 50 script events", () => {
    const sub = GOOD.substitutes[0];
    expect(ProjectDocSchema.parse({ ...saved(designWith(["clock"])), substitutes: Array(6).fill(sub) }).substitutes).toHaveLength(4);
    const rule = GOOD.behavior.rules[0];
    expect(BehaviorSchema.parse({ rules: Array.from({ length: 12 }, (_, i) => ({ ...rule, id: `r${i}` })) }).rules).toHaveLength(8);
    expect(BehaviorSchema.parse({ rules: [{ ...rule, do: Array(5).fill({ kind: "happy" }) }, { ...rule, do: [] }] }).rules).toEqual([]);
    expect(BehaviorSchema.parse({ rules: [{ ...rule, do: [{ kind: "message", text: "x".repeat(48) }] }] }).rules).toEqual([]);
    expect(BehaviorSchema.parse({ rules: [{ ...rule, when: { kind: "every", everyMin: 10, from: "09:00", to: "17:00", days: [1] } }] }).rules).toEqual([]);
    expect(BehaviorSchema.parse({ rules: [{ ...rule, when: { kind: "at", time: "09:00", days: [7] } }] }).rules).toEqual([]);
    expect(SimSchema.parse({ script: Array(60).fill({ at: 0, type: "button" }) }).script).toHaveLength(50);
  });

  it("no other V1 field is persisted: an unknown key is still stripped", () => {
    const p = ProjectDocSchema.parse({ ...saved(designWith(["clock"])), constraints: { bedMm: 200 }, device: { mac: "x" }, board: {} }) as Record<string, unknown>;
    expect("constraints" in p || "device" in p || "board" in p).toBe(false);
  });

  it("a doc filled to every cap stays well under the Worker's 256 KB limit", () => {
    const rule = (i: number) => ({ id: `rule-${i}`.padEnd(24, "x"), on: true, when: { kind: "every" as const, everyMin: 60, from: "09:00", to: "17:00", days: [0, 1, 2, 3, 4, 5, 6] }, do: Array(4).fill({ kind: "message" as const, text: "m".repeat(47) }) });
    const at = "2026-12-21T10:00:00.000Z";
    const full: ProjectDoc = {
      ...designWith(["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod", "speech", "voice"]),
      prompt: "p".repeat(2000),
      unsupported: Array(20).fill("u".repeat(120)),
      template: { id: "t".repeat(40), version: 99 },
      intake: { ...GOOD.intake, tools: Array(20).fill("t".repeat(40)), choice: "c".repeat(200) },
      costs: { ...GOOD.costs, overrides: { amazon: Object.fromEntries(PART_IDS.map((id) => [id, 9.99])), aliexpress: Object.fromEntries(PART_IDS.map((id) => [id, 9.99])) }, haveExtras: Array(20).fill("e".repeat(40)) },
      sourcing: { lines: Object.fromEntries(PART_IDS.map((id) => [id, { status: "mismatch" as const, qty: 10, specRev: 3, updatedAt: at, failedChecks: Array(8).fill("check-id-".padEnd(30, "x")) }])), dismissed: [...PART_IDS] },
      substitutes: Array(4).fill({ from: "ips-2.4-st7789", to: "ips-1.69-st7789", at, checkpoint: "v".repeat(36) }),
      printer: { ...GOOD.printer, name: "n".repeat(80) },
      measured: [...PART_IDS],
      behavior: { timeZone: "America/Argentina/Buenos_Aires", quietHours: { from: "22:00", to: "07:00" }, rules: Array.from({ length: 8 }, (_, i) => rule(i)) },
      sim: { script: Array.from({ length: 50 }, (_, i) => ({ at: i * 60, type: "reminder-add" as const, ms: 1000, minutes: 60, time: "09:00", text: "s".repeat(47) })) },
      commission: { currentId: "wire-display", op: 9, revision: "b0a1b2c3d", checks: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`check-${i}`.padEnd(30, "x"), { status: "recheck" as const, source: "device" as const, fp: "0a1b2c3d", at, detail: "d".repeat(160) }])), replaced: Object.fromEntries(PART_IDS.map((id) => [id, at])) },
    };
    const parsed = ProjectDocSchema.parse(saved(full));
    expect(parsed).toEqual(full);
    const bytes = new TextEncoder().encode(JSON.stringify(parsed)).length;
    expect(bytes).toBeLessThan(64 * 1024); // the Worker refuses a doc over 256 KB: a quarter of that leaves room for the rest
  });
});

describe("designs saved before V1", () => {
  it("a doc from before V1 parses to exactly what was saved", () => {
    const parsed = ProjectDocSchema.parse(saved(LEGACY_DOC));
    expect(parsed).toEqual(LEGACY_DOC);
    expect(JSON.stringify(parsed)).toBe(JSON.stringify(LEGACY_DOC));
    for (const f of FIELDS) expect(f in parsed, f).toBe(false);
  });
  it("the saved design list from before V1 loads unchanged", () => {
    const state = readSaved(LEGACY_SAVED, null, "new-id", "2026-12-21T00:00:00.000Z");
    expect(state).not.toBeNull();
    expect(JSON.stringify(state)).toBe(JSON.stringify((JSON.parse(LEGACY_SAVED) as { state: unknown }).state));
  });
  it("one design with garbage in every new field does not reject the list: every design still loads", () => {
    const state = JSON.parse(LEGACY_SAVED) as { state: { designs: { id: string; doc: Record<string, unknown> }[]; openId: string } };
    const second = { ...state.state.designs[0], id: "d-2", doc: { ...saved(designWith(["clock", "face"])), ...Object.fromEntries(FIELDS.map((f) => [f, GARBAGE[f][0]])) } };
    state.state.designs.push(second);
    const read = readSaved(JSON.stringify(state), null, "new-id", "2026-12-21T00:00:00.000Z");
    expect(read?.designs.map((d) => d.id)).toEqual(["d-1", "d-2"]);
    expect(JSON.stringify(read!.designs[0].doc)).toBe(JSON.stringify(LEGACY_DOC));
    expect(JSON.parse(JSON.stringify(read!.designs[1].doc))).toEqual(saved(designWith(["clock", "face"])));
    expect(DesignsStateSchema.safeParse(state.state).success).toBe(true);
  });
  it("newProject has none of the new fields", () => {
    const p = newProject("x");
    for (const f of FIELDS) expect(f in p, f).toBe(false);
  });
});

describe("purchases (src/model/v1/sourcing.ts)", () => {
  it("acquiredQty counts ordered, received and verified lines, not a mismatch and not a missing line", () => {
    const at = "t";
    const s = { lines: { "screws-m2x8": { status: "ordered" as const, qty: 10, specRev: 1, updatedAt: at }, "servo-sg90": { status: "received" as const, qty: 1, specRev: 1, updatedAt: at }, "power-hub": { status: "verified" as const, qty: 2, specRev: 1, updatedAt: at }, "mic-inmp441": { status: "mismatch" as const, qty: 1, specRev: 1, updatedAt: at } } };
    expect(acquiredQty(s, "screws-m2x8")).toBe(10);
    expect(acquiredQty(s, "servo-sg90")).toBe(1);
    expect(acquiredQty(s, "power-hub")).toBe(2);
    expect(acquiredQty(s, "mic-inmp441")).toBe(0);
    expect(acquiredQty(s, "esp32s3-devkitc1")).toBe(0);
    expect(acquiredQty(undefined, "esp32s3-devkitc1")).toBe(0);
  });
  it("hasPurchases is true only with an ordered, received or verified line", () => {
    const at = "t";
    expect(hasPurchases({})).toBe(false);
    expect(hasPurchases({ sourcing: { lines: {} } })).toBe(false);
    expect(hasPurchases({ sourcing: { lines: { "mic-inmp441": { status: "mismatch", qty: 1, specRev: 1, updatedAt: at } } } })).toBe(false);
    for (const status of ["ordered", "received", "verified"] as const) expect(hasPurchases({ sourcing: { lines: { "mic-inmp441": { status, qty: 1, specRev: 1, updatedAt: at } } } }), status).toBe(true);
  });
});
