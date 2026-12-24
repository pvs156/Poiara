/** What the merged streams' checks say about one design. Requests d2-01, g-03, h-02. */
import { describe, it, expect } from "vitest";
import { runChecks } from "@/feasibility/registry";
import { designSummary } from "@/chat/summary";
import { deriveFor } from "@/derive/design";
import { buildGuide } from "@/guide/steps";
import { tick } from "@/guide/progress";
import { FEATURE_IDS } from "@/model/ids";
import { READINESS_COPY } from "@/model/readiness";
import type { ProjectDoc } from "@/model/project";
import type { SimEvent } from "@/model/v1/sim";
import { settingsFor } from "@/firmware/settings";
import { simulate, stateAt, viewAt } from "@/sim/engine";
import { designWith, olderWith } from "../_kit/docs";

const run = (doc: ProjectDoc) => runChecks({ doc, designName: "Bot", fitIssues: [], pinError: null, inventory: [], pieces: null });
const row = (doc: ProjectDoc, id: string) => run(doc).find((c) => c.id === id)!;
/** The same design with the approved swap to the 1.69-inch screen, which has no current figure. */
const swapped = (doc: ProjectDoc): ProjectDoc => {
  const next = { ...doc, substitutes: [{ from: "ips-2.4-st7789", to: "ips-1.69-st7789", at: "2026-12-21T10:00:00.000Z" }] } as ProjectDoc;
  return { ...next, ...deriveFor(next, next.features.filter((f) => f.enabled).map((f) => f.id), next.shell.styleId).patch };
};

describe("f.power and a part without a current figure (d2-01)", () => {
  const clock = olderWith(["clock", "face"]);
  it("passes with a figure for every part", () => expect(row(clock, "f.power").status).toBe("pass"));
  it("is unknown after the swap, names the screen, and stops nothing", () => {
    const doc = swapped(clock);
    expect(doc.parts.map((l) => l.partId)).toContain("ips-1.69-st7789");
    const power = row(doc, "f.power");
    expect(power.status).toBe("unknown");
    expect(power.detail).toMatch(/at least \d+ mA/);
    expect(power.detail).toMatch(/no current figure for .*1\.69/);
  });
  it("still fails when the parts with a figure are already over the limit", () => {
    const doc = swapped(olderWith([...FEATURE_IDS]));
    const hungry = { ...doc, parts: doc.parts.map((l) => (l.partId === "servo-sg90" ? { ...l, qty: 40 } : l)) };
    expect(row(hungry, "f.power")).toMatchObject({ status: "fail", blocks: true });
  });
});

describe("the chat's summary says a step is done only when the guide does (h-02)", () => {
  const doc = designWith(["clock", "face"]);
  const step = buildGuide(doc).find((s) => s.id === "flash")!;
  const line = (d: ProjectDoc) => designSummary(d, []).split("\n").find((l) => l.startsWith("Guide steps done"))!;
  it("a ticked step is listed; one that has to be done again is not", () => {
    const done = { ...doc, ...tick(doc, step, true) } as ProjectDoc;
    expect(line(done)).toContain(step.title);
    const cleared = { ...done, guide: { ...done.guide, stamps: { ...done.guide.stamps, flash: "cleared" } } };
    expect(line(cleared)).toBe("Guide steps done: none");
  });
});

it("Not ready points to the list of every problem, not to one tab (g-03)", () => {
  expect(READINESS_COPY.invalid).toBe("Not ready: fix the issues listed on the Export tab first.");
});

describe("the simulator's screen names each bot's own address, as the firmware does", () => {
  const screen = (script: SimEvent[], ms: number) => stateAt(simulate(settingsFor(designWith(["clock"]), { timeZone: "UTC" }), undefined, script, { until: 60_000 }), ms).status?.text;
  const on: SimEvent = { at: 0, type: "power-on" };
  it("connected", () => expect(screen([on], 4000)).toBe("Connected! Open http://poiara-xxxx.local"));
  it("no Wi-Fi: it says so in one line over the clock", () => expect(viewAt(simulate(settingsFor(designWith(["clock"]), { timeZone: "UTC" }), undefined, [{ at: 0, type: "wifi-off" }, on], { until: 60_000 }), 4000)).toMatchObject({ kind: "home", note: "No Wi-Fi, retrying" }));
});
