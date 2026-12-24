import { describe, it, expect } from "vitest";
import { PROVIDERS, runChecks, runChecksWith, type StreamChecks } from "@/feasibility/registry";
import type { Check, CheckContext, CheckProvider } from "@/feasibility/types";
import { deriveProject } from "@/ui/derive";
import { newProject, type ProjectDoc } from "@/model/project";
import { FEATURE_IDS, STYLE_IDS } from "@/model/ids";
import { STREAM_IDS } from "@/model/v1/streams";
import { allowedFeatures } from "@/geometry/styles";
import { olderWith as designWith } from "../_kit/docs";
import { GOOD } from "../_kit/fields";

const ctxOf = (doc: ProjectDoc): CheckContext => {
  const d = deriveProject(doc);
  return { doc, designName: "Test bot", fitIssues: d.issues.map((i) => i.message), pinError: d.pinError, inventory: [], pieces: null };
};
const check = (id: string, over: Partial<Check> = {}): Check => ({ id, group: "parts", label: `Label ${id}`, status: "pass", detail: `Detail ${id}.`, ...over });

describe("the check registry", () => {
  it("lists the ten streams in the fixed order, each with its own provider list", () => {
    expect(PROVIDERS.map((p) => p.stream)).toEqual(["a", "b", "c", "d1", "d2", "e", "f", "g", "h", "i"]);
    for (const p of PROVIDERS) expect(Array.isArray(p.checks), p.stream).toBe(true);
  });
  it("with no provider registered there are no checks, for any design", () => {
    const none: StreamChecks[] = STREAM_IDS.map((stream) => ({ stream, checks: [] }));
    expect(runChecksWith(none, ctxOf(newProject("")))).toEqual([]);
    expect(runChecksWith(none, ctxOf({ ...designWith(["clock", "face", "nod"]), ...GOOD }))).toEqual([]);
    expect(runChecksWith([], ctxOf(designWith(["clock"])))).toEqual([]);
  });
  it("runChecks is runChecksWith over the shipped providers", () => {
    const ctx = ctxOf({ ...designWith(["clock", "face", "nod"]), ...GOOD });
    expect(runChecks(ctx)).toEqual(runChecksWith(PROVIDERS, ctx));
  });
  it("runs every provider in stream order, whatever order they were listed in", () => {
    const providers: StreamChecks[] = [
      { stream: "g", checks: [() => [check("g.behavior")]] },
      { stream: "d2", checks: [() => [check("d2.purchases")]] },
      { stream: "f", checks: [() => [check("f.power"), check("f.pins")], () => [check("f.budget")]] },
      { stream: "e", checks: [() => [check("e.bed")]] },
    ];
    expect(runChecksWith(providers, ctxOf(designWith(["clock"]))).map((c) => c.id)).toEqual(["d2.purchases", "e.bed", "f.power", "f.pins", "f.budget", "g.behavior"]);
  });
  it("gives every provider the same context", () => {
    const seen: CheckContext[] = [];
    const ctx = ctxOf(designWith(["clock"]));
    runChecksWith([{ stream: "e", checks: [(c) => (seen.push(c), [])] }, { stream: "f", checks: [(c) => (seen.push(c), [])] }], ctx);
    expect(seen).toEqual([ctx, ctx]);
    expect(seen[0]).toBe(ctx);
  });
  it("a provider that throws yields one unknown check, <stream>.error, and the others still run", () => {
    const boom: CheckProvider = () => {
      throw new Error("kaput");
    };
    const out = runChecksWith([{ stream: "e", checks: [boom, () => [check("e.bed")], boom] }, { stream: "f", checks: [() => [check("f.power")]] }], ctxOf(designWith(["clock"])));
    expect(out.map((c) => c.id)).toEqual(["e.error", "e.bed", "f.power"]);
    const err = out[0];
    expect(err.status).toBe("unknown");
    expect(err.blocks).toBeFalsy();
    expect(err.detail).toMatch(/could not be run/i);
    expect(`${err.label} ${err.detail}`).not.toMatch(/tested|verified|qualified/i);
  });
});

describe("the shipped providers", () => {
  /** Designs that reach every dynamic id: each body with everything it allows, an empty design, and one carrying every V1 field. */
  const designs: ProjectDoc[] = [
    newProject(""),
    ...STYLE_IDS.map((s) => designWith(allowedFeatures(s, [...FEATURE_IDS]), s)),
    { ...designWith(["clock", "face", "nod"]), ...GOOD, unsupported: ["plays music", "waters plants"] },
  ];
  it.each(designs.map((d, i) => [i, d] as const))("design %i: every check id is unique and starts with its stream's prefix", (_i, doc) => {
    const ctx = ctxOf(doc);
    const all: string[] = [];
    for (const p of PROVIDERS) {
      const ids = runChecksWith([p], ctx).map((c) => c.id);
      for (const id of ids) expect(id.startsWith(`${p.stream}.`), `${id} must start with "${p.stream}."`).toBe(true);
      all.push(...ids);
    }
    expect(all.filter((id, i) => all.indexOf(id) !== i), "duplicate check ids").toEqual([]);
    expect(runChecks(ctx).map((c) => c.id)).toEqual(all);
  });
  it("no check says or implies a physical test", () => {
    for (const doc of designs) for (const c of runChecks(ctxOf(doc))) expect(`${c.label} ${c.detail} ${c.fix?.label ?? ""}`, c.id).not.toMatch(/\b(tested|verified|qualified)\b/i);
  });
});
