/** Every fixed brief: the Check report, what stops the export, the pack's text, the costs and the status say the same. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { budgetState } from "@/check/budget";
import { askedText } from "@/check/reportText";
import { requirementsOf } from "@/check/requirements";
import { isLeftOut, lineOf, statusOf } from "@/check/status";
import { allowanceOf, allowanceText } from "@/cost/allowance";
import { estimateCost } from "@/cost/estimate";
import { bothTotals } from "@/cost/text";
import { buildPack } from "@/export/buildPack";
import { runChecks } from "@/feasibility/registry";
import { conflictsFor, allowanceFor } from "@/intake/summary";
import { openDraft } from "@/intake/draft";
import type { ProjectDoc } from "@/model/project";
import { readinessOf } from "@/model/readiness";
import { deriveProject } from "@/ui/derive";
import { blockingOnly } from "@/ui/robots/blocking";
import { exportBlockers } from "@/ui/workspace/blockers";
import { load } from "../../v1/c/_load";
import { FAKE_FIRMWARE, FAKE_PIECES, unpack } from "../../v1/_kit/pack";
import { ctxOf } from "../../v1/f/_ctx";
import { BRIEFS } from "../briefs";

vi.mock("@/stores/checkpoint", () => ({ checkpoint: () => "v1", restoreVersion: () => false }));
beforeEach(() => vi.unstubAllGlobals());

const pieces = FAKE_PIECES.map((p) => ({ name: p.name, positions: p.mesh.positions, volume: p.volume }));

function agree(doc: ProjectDoc) {
  const d = deriveProject(doc);
  const checks = runChecks(ctxOf(doc, { pieces }));
  const status = statusOf(checks, doc);
  const stops = exportBlockers(d, checks);
  // What stops the export is one number, and an install is never freer than a blocking check allows.
  expect(status.blockers).toBe(stops.length);
  for (const c of blockingOnly(checks)) expect(stops.some((b) => b.text.startsWith(`${c.label}: `)), c.id).toBe(!!doc.parts.length);
  if (doc.parts.length) expect(readinessOf(doc, d.issues, stops) === "invalid").toBe(status.blockers > 0);
  // A line is a problem exactly when one of its rows failed, and good only when none is open.
  for (const l of status.lines) {
    const own = checks.filter((c) => lineOf(c, doc) === l.id);
    expect(l.state === "problem", `${l.id}: ${l.text}`).toBe(own.some((c) => c.status === "fail" && !isLeftOut(c)));
    if (l.state === "ok") expect(own.filter((c) => c.status !== "pass").map((c) => c.id)).toEqual([]);
  }
  expect(status.lines.find((l) => l.id === "build")!.state).not.toBe("ok");
  // The rows are the requirements as they are now.
  const want = { met: "pass", broken: "fail", draft: "unknown", conflict: "unknown", unsupported: "fail" } as const;
  for (const r of requirementsOf(doc)) if (doc.parts.length || r.status !== "met") expect(checks.find((c) => c.id === `f.${r.id}`)?.status, r.id).toBe(want[r.status]);
  // Money: one sentence, and never "within" while something has no price.
  const budget = checks.find((c) => c.id === "f.budget");
  const usd = doc.intake?.budgetUsd;
  if (budget && typeof usd === "number") {
    const input = { doc, inventory: [], pieceVolumesMm3: pieces.map((p) => p.volume) };
    const a = allowanceOf(estimateCost(input), usd);
    expect(budgetState(input).kind).toBe(a.kind);
    expect(budget.detail).toContain(allowanceText(a));
    expect(budget.status).toBe({ within: "pass", over: "fail", unknown: "unknown" }[a.kind]);
    if (a.unpriced.length) expect(budget.detail).not.toMatch(/within/);
    const card = allowanceFor(doc, openDraft())!;
    expect(card.kind).toBe(a.kind);
    expect(conflictsFor(doc, openDraft()).some((c) => c.id === "budget")).toBe(a.kind === "over");
  }
  return { checks, status, budget, usd };
}

describe("no two reports contradict each other", () => {
  it.each(BRIEFS.map((b) => [b.id, b] as const))("%s", async (_, b) => {
    const t = await load();
    for (const [say] of b.turns) {
      await t.send(say);
      agree(t.s().project);
    }
    const doc = t.s().project;
    const { checks, status, budget, usd } = agree(doc);
    if (!doc.parts.length) return;
    const pack = await unpack(await buildPack(doc, FAKE_PIECES, FAKE_FIRMWARE, {}, "UTC", "experimental", { designName: "Bot", checks, inventory: [], createdAt: "2026-12-22T10:00:00.000Z" }));
    expect(pack.names).not.toContain("PACK-ERRORS.txt");
    const [report, costs, ready] = [await pack.text("FEASIBILITY.txt"), await pack.text("parts/COSTS.txt"), await pack.text("READINESS.txt")];
    for (const l of status.lines) for (const text of [report, ready]) expect(text).toContain(`${l.label}: ${l.text}`);
    for (const c of checks) expect(report).toContain([`${c.label}: ${c.detail}`, askedText(c)].filter(Boolean).join(" "));
    if (budget && typeof usd === "number") {
      const a = allowanceOf(estimateCost({ doc, inventory: [], pieceVolumesMm3: pieces.map((p) => p.volume) }), usd);
      expect(costs).toContain(allowanceText(a));
      for (const name of a.unpriced) expect(costs).toContain(name);
    } else expect(costs).not.toMatch(/budget/i);
    for (const text of [report, costs, ready]) expect(text).not.toMatch(/\b(tested|verified|qualified) (by|on|design|bot)\b/i);
    expect(bothTotals(estimateCost({ doc, inventory: [], pieceVolumesMm3: null }))).toMatch(/unknown/);
  });
});

it("the reference brief: $45, priced parts under it, and nobody says it fits", async () => {
  const t = await load();
  await t.send(BRIEFS[0].turns[0][0]);
  const { checks, status } = agree(t.s().project);
  expect(checks.filter((c) => c.id.startsWith("f.exclude.")).map((c) => c.status)).toEqual(["pass", "pass", "pass", "pass"]);
  expect(status.lines.find((l) => l.id === "request")).toMatchObject({ state: "unknown", text: expect.stringMatching(/full cost/i) });
  expect(checks.find((c) => c.id === "f.budget")!.detail).toMatch(/can't confirm the full budget yet/);
});
