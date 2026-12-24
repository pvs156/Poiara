/** The five separate answers every page and the pack read. */
import { describe, expect, it } from "vitest";
import { statusOf, statusText, type StatusId } from "@/check/status";
import { runChecks } from "@/feasibility/registry";
import type { Check } from "@/feasibility/types";
import { newProject, type ProjectDoc } from "@/model/project";
import { designWith } from "../../v1/_kit/docs";
import { FAKE_PIECES } from "../../v1/_kit/pack";
import { ctxOf } from "../../v1/f/_ctx";

const pieces = FAKE_PIECES.map((p) => ({ name: p.name, positions: p.mesh.positions, volume: p.volume, assembly: p.assembly }));
const of = (doc: ProjectDoc) => statusOf(runChecks(ctxOf(doc, { pieces })), doc);
const line = (doc: ProjectDoc, id: StatusId) => of(doc).lines.find((l) => l.id === id)!;
const A1: ProjectDoc["printer"] = { presetId: "bambu-a1-mini", name: "Bambu Lab A1 mini", bed: { x: 180, y: 180, z: 180 }, nozzleMm: 0.4, material: "PLA", slicer: "other" };
const clock: ProjectDoc = { ...designWith(["clock", "face"]), printer: A1 };

describe("statusOf", () => {
  it("five lines in one order; a good design is right in four and never proven in the fifth", () => {
    const s = of(clock);
    expect(s.lines.map((l) => [l.id, l.state])).toEqual([["request", "ok"], ["firmware", "ok"], ["electrical", "ok"], ["print", "ok"], ["build", "unknown"]]);
    expect(s.blockers).toBe(0);
    for (const l of s.lines) expect(l.text).toMatch(/^\S.*\.$/);
    expect(statusText(s).join("\n")).not.toMatch(/tested|verified|qualified/i);
  });
  it("installing it does not prove it", () => expect(line({ ...clock, installedAt: "2026-12-01T00:00:00.000Z" }, "build").state).toBe("unknown"));
  it("each kind of trouble shows in its own line and leaves the others alone", () => {
    const bad = (d: ProjectDoc) => of(d).lines.filter((l) => l.state === "problem").map((l) => l.id);
    expect(bad({ ...clock, unsupported: ["flies"] })).toEqual([]);
    expect(line({ ...clock, unsupported: ["flies"] }, "request").state).toBe("left-out");
    expect(bad({ ...clock, pins: [] })).toEqual(["electrical"]);
    expect(bad({ ...clock, shell: { ...clock.shell, params: { ...clock.shell.params, width: 40 } } })).toEqual(["print"]);
    expect(bad({ ...clock, behavior: { rules: [{ id: "r1", on: true, when: { kind: "button" }, do: [{ kind: "message", text: "Hi" }] }] } })).toEqual(["firmware"]);
    expect(bad({ ...clock, intake: { wifi: "no" } })).toEqual(["build"]);
  });
  it("an unpriced budget leaves the request open; one that was never set does not", () => {
    expect(line({ ...clock, intake: { budgetUsd: 500 } }, "request")).toMatchObject({ state: "unknown", text: expect.stringMatching(/full cost/i) });
    expect(line({ ...clock, intake: { budgetUsd: 1 } }, "request").state).toBe("problem");
  });
  it("missing input is never good news: no printer, no model, no parts, no checks", () => {
    expect(line({ ...clock, printer: undefined }, "print").state).toBe("unknown");
    expect(statusOf(runChecks(ctxOf(clock)), clock).lines.find((l) => l.id === "print")!.state).toBe("unknown");
    const none = of(newProject(""));
    expect(none.blockers).toBe(1);
    for (const s of [none, statusOf([], clock)]) for (const l of s.lines) expect(l.state, l.id).toBe("unknown");
  });
  it("one missing row is enough to doubt its line", () => {
    const checks = runChecks(ctxOf(clock, { pieces })).filter((c: Check) => c.id !== "f.power");
    expect(statusOf(checks, clock).lines.find((l) => l.id === "electrical")!.state).toBe("unknown");
  });
});
