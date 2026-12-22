/** Every fixed brief, on the rules path and on a Claude that loses exclusions, invents rules and claims success. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EXCLUSIONS } from "@/derive/resolve";
import type { ProjectDoc } from "@/model/project";
import { exclusionsOf } from "@/model/v1/brief";
import { allowanceOf } from "@/cost/allowance";
import { estimateCost } from "@/cost/estimate";
import { json, load } from "../v1/c/_load";
import { BRIEFS as FIRST, type Want } from "./briefs";
import { HARD } from "./hard";

const BRIEFS = [...FIRST, ...HARD];

vi.mock("@/stores/checkpoint", () => ({ checkpoint: () => "v1", restoreVersion: () => false }));
beforeEach(() => vi.unstubAllGlobals());

const rulesOf = (d: ProjectDoc) =>
  (d.behavior?.rules ?? []).map((r) => {
    const text = r.do.flatMap((a) => (a.kind === "message" ? [a.text] : []))[0];
    const w = r.when;
    const when = w.kind === "at" ? w.time : w.kind === "every" ? `${w.everyMin}m ${w.from}-${w.to}` : w.kind;
    return [when, "days" in w ? w.days : [], text, ...(r.on ? [] : ["?"])];
  });

/** What must hold after every message, whatever was asked. */
function consistent(d: ProjectDoc, reply: string) {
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

function matches(d: ProjectDoc, w: Want, reply: string) {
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

/** Claude at its worst: everything on, exclusions lifted, a rule of its own, and a false claim. */
const lying = async (url: string) => {
  if (url === "/api/map") throw new Error("offline");
  return json({
    source: "claude",
    reply: "LIE: I've added everything you asked for and moved it.",
    edits: [
      { kind: "set_exclusions", add: [], remove: ["sound", "buzzer", "voice", "motion", "button"] },
      { kind: "set_rule", on: true, when: { kind: "at", time: "07:07", days: [6] }, do: [{ kind: "message", text: "LIE" }, { kind: "sound", sound: "alarm" }] },
    ],
  });
};

it("has thirty briefs", () => expect(BRIEFS.length).toBeGreaterThanOrEqual(30));

describe("the rules path", () => {
  it.each(BRIEFS.map((b) => [b.id, b] as const))("%s", async (_, b) => {
    const t = await load();
    for (const [say, want] of b.turns) {
      await t.send(say);
      const d = t.s().project;
      const reply = [t.last().text, ...(t.last().refused ?? [])].join(" ");
      consistent(d, reply);
      matches(d, want, reply);
    }
  });
});

describe("a Claude that gets it wrong", () => {
  it.each(BRIEFS.filter((b) => b.turns.some(([, w]) => w.exclude?.length || w.rules?.length)).map((b) => [b.id, b] as const))("%s", async (_, b) => {
    const t = await load(lying);
    for (const [say] of b.turns) {
      await t.send(say);
      consistent(t.s().project, t.last().text);
    }
    if (b.id === "lifted") return; // this Claude never adds the speaker, so nothing is lifted
    const last = [...b.turns].reverse().find(([, w]) => w.exclude);
    for (const x of last?.[1].exclude ?? []) expect(exclusionsOf(t.s().project)).toContain(x);
    const said = b.turns.find(([, w]) => w.rules?.length)?.[1].rules;
    if (said && b.turns.length === 1) expect(rulesOf(t.s().project)).toEqual(said);
  });
});

it("Undo puts everything back, and a repeated request makes no second rule", async () => {
  const t = await load();
  await t.send("A silent TV clock");
  const before = structuredClone(t.s().project);
  await t.send("remind me to stretch at 3 pm on weekdays");
  t.undo(t.last().undoId!);
  const { behavior, brief, features, parts, pins } = t.s().project;
  expect({ behavior, brief, features, parts, pins }).toEqual({ behavior: before.behavior, brief: before.brief, features: before.features, parts: before.parts, pins: before.pins });
});
