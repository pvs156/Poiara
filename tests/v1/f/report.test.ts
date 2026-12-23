/** The report as text: grouping, counts, FEASIBILITY.txt, and its place in the build pack. */
import { describe, it, expect } from "vitest";
import { countText, GROUP_TITLE, groupChecks, reportText, stopsText, wordOf } from "@/check/reportText";
import { buildPack } from "@/export/buildPack";
import { pack } from "@/export/contrib/f";
import type { PackContext } from "@/export/contrib/types";
import { runChecks } from "@/feasibility/registry";
import type { Check } from "@/feasibility/types";
import { designWith } from "../_kit/docs";
import { FAKE_FIRMWARE, FAKE_PIECES, unpack } from "../_kit/pack";
import { ctxOf } from "./_ctx";

const check = (id: string, over: Partial<Check> = {}): Check => ({ id, group: "power", label: `Label ${id}`, status: "pass", detail: `Detail ${id}.`, ...over });
const doc = { ...designWith(["clock", "nod"]), unsupported: ["plays music"] };

describe("countText", () => {
  it("counts the fails and the unknowns", () => {
    const of = (...s: Check["status"][]) => countText(s.map((status, i) => check(`f.${i}`, { status })));
    expect(of("fail", "unknown", "unknown", "unknown", "pass")).toBe("1 fail, 3 unknown");
    expect(of("fail", "fail")).toBe("2 fail");
    expect(of("unknown", "pass")).toBe("1 unknown");
    expect(of("pass", "pass")).toBe("Nothing failed, nothing unknown");
  });
});

describe("groupChecks", () => {
  it("puts the groups in one fixed order, leaves out empty ones, and keeps the order inside each", () => {
    const groups = groupChecks([check("f.b", { group: "measurements" }), check("e.bed", { group: "printer" }), check("f.z"), check("f.a"), check("f.r", { group: "requirements" })]);
    expect(groups.map((g) => [g.group, g.checks.map((c) => c.id)])).toEqual([
      ["requirements", ["f.r"]],
      ["power", ["f.z", "f.a"]],
      ["printer", ["e.bed"]],
      ["measurements", ["f.b"]],
    ]);
  });
  it("loses no check, whatever its group", () => {
    const every = Object.keys(GROUP_TITLE).map((group, i) => check(`f.${i}`, { group: group as Check["group"] }));
    const odd = check("f.odd", { group: "weather" as Check["group"] });
    expect(groupChecks([...every, odd]).flatMap((g) => g.checks)).toHaveLength(every.length + 1);
  });
});

describe("stopsText", () => {
  it("says export and install for a blocking fail, and export alone for the two the app already blocks for", () => {
    expect(stopsText(check("d2.x", { status: "fail", blocks: true }))).toBe("Stops export and install");
    expect(stopsText(check("f.fit", { status: "fail" }))).toBe("Stops export");
    expect(stopsText(check("f.pin-assignment", { status: "fail" }))).toBe("Stops export");
    expect(stopsText(check("f.budget", { status: "fail" }))).toBeNull();
    expect(stopsText(check("d2.x", { status: "unknown", blocks: true }))).toBeNull();
    expect(stopsText(check("f.fit"))).toBeNull();
  });
});

describe("reportText", () => {
  const checks = runChecks(ctxOf(doc));
  const text = reportText({ designName: "Desk clock", createdAt: "2026-12-21T10:00:00.000Z", checks });
  it("has the name, the date, the count and every row with its status word", () => {
    expect(text).toContain("Desk clock");
    expect(text).toContain("2026-12-21");
    expect(text).toContain(countText(checks));
    for (const c of checks) expect(text, c.id).toContain(`[${wordOf(c).toUpperCase()}] ${c.label}: ${c.detail}`);
  });
  it("says where the results come from, and claims no physical check", () => {
    expect(text).toContain("These results come from catalogue and datasheet figures and your own answers, not from a finished build.");
    expect(text).not.toMatch(/\b(tested|verified|qualified)\b/i);
  });
});

describe("FEASIBILITY.txt in the build pack", () => {
  it("holds the same rows as the Check tab, other streams' included", async () => {
    const checks = [...runChecks(ctxOf(doc)), check("e.bed", { group: "printer", status: "unknown", label: "Print bed" })];
    const out = await unpack(await buildPack(doc, FAKE_PIECES, FAKE_FIRMWARE, {}, "UTC", "experimental", { designName: "Desk clock", checks, createdAt: "2026-12-21T10:00:00.000Z" }));
    expect(out.names).toContain("FEASIBILITY.txt");
    expect(out.names).not.toContain("PACK-ERRORS.txt");
    const text = await out.text("FEASIBILITY.txt");
    for (const c of checks) expect(text).toContain(`${c.label}: ${c.detail}`);
    expect(JSON.parse(await out.text("MANIFEST.json")).files.map((f: { path: string }) => f.path)).toContain("FEASIBILITY.txt");
  });
  it("is left out when the pack was made without checks, instead of saying nothing failed", async () => {
    expect(await pack.files({ designName: "x", checks: [], createdAt: "" } as unknown as PackContext)).toEqual([]);
  });
});
