/** The bed check, the plate count, the estimates and the words of PRINT-SETTINGS.txt, on simple box-shaped pieces. */
import { describe, it, expect } from "vitest";
import { checks } from "@/feasibility/checks/e";
import { runChecks } from "@/feasibility/registry";
import type { CheckContext } from "@/feasibility/types";
import { customPrinter, printerFrom } from "@/catalog/printers";
import { GENERIC_FDM } from "@/print/profile";
import { printPrep, type PrepPiece } from "@/print/prep";
import { settingsText } from "@/print/settingsText";
import { couponFiles, couponGuide } from "@/print/coupons";
import { ESTIMATE_LABEL } from "@/print/estimate";
import type { BuiltCoupon, CouponId } from "@/geometry/coupons";
import type { ProjectDoc } from "@/model/project";
import type { StyleId } from "@/model/ids";
import { exportBlockers } from "@/ui/workspace/blockers";
import { deriveProject } from "@/ui/derive";
import { bot, boundsOf, boxMesh, meshFaults } from "./mesh";
import { readStl } from "@/print/stl";

/** Boxes the size of the real pieces, where they sit in the bot. */
function pieces(doc: ProjectDoc): PrepPiece[] {
  const { width: w, depth: d, height: h, headHeight: hh } = doc.shell.params;
  const make = (name: PrepPiece["name"], min: [number, number, number], max: [number, number, number]): PrepPiece => ({
    name,
    positions: boxMesh(min, max),
    volume: (max[0] - min[0]) * (max[1] - min[1]) * (max[2] - min[2]),
  });
  const back = make("back", [-w / 2, d / 2 - 2, 0], [w / 2, d / 2, h]);
  if (doc.shell.styleId === "pod") return [make("body", [-w / 2, -d / 2, 0], [w / 2, d / 2 - 2, h + 14]), back];
  return [make("body", [-w / 2, -d / 2, 0], [w / 2, d / 2 - 2, h]), make("head", [-w / 2, -d / 2, 90], [w / 2, d / 2, 90 + hh]), make("neck", [-50, -10, 58], [50, 10, 105]), back, make("pin", [2.5, -3, 60], [21.5, 3, 66])];
}
const on = (doc: ProjectDoc, bed: { x: number; y: number; z: number }): ProjectDoc => ({ ...doc, printer: { ...customPrinter(), name: "Little printer", bed } });
const ctx = (doc: ProjectDoc, p: PrepPiece[] | null): CheckContext => ({ doc, designName: "Bot", fitIssues: [], pinError: null, inventory: [], pieces: p });
const bedCheck = (doc: ProjectDoc, p: PrepPiece[] | null) => runChecks(ctx(doc, p)).find((c) => c.id === "e.bed")!;

describe("printPrep", () => {
  it("measures each piece as it lies on the bed, and adds up the estimates", () => {
    const doc = bot("rounded-cube");
    const prep = printPrep(doc, pieces(doc));
    expect(prep.printer).toBe(GENERIC_FDM);
    expect(prep.tooBig).toEqual([]);
    const { width: w, depth: d, height: h } = doc.shell.params;
    expect(prep.pieces.find((p) => p.name === "neck")!.size).toEqual([100, 47, 20]);
    expect(prep.pieces.find((p) => p.name === "back")!.size.map((v) => +v.toFixed(3))).toEqual([w, h, 2]);
    expect(prep.pieces.find((p) => p.name === "body")!.size.map((v) => +v.toFixed(3))).toEqual([w, d - 2, h]);
    expect(prep.total.grams).toBeCloseTo(prep.pieces.reduce((a, p) => a + p.estimate.grams, 0), 6);
    expect(prep.plates.flatMap((p) => p.items)).toHaveLength(5);
  });
  it("a bigger bed takes fewer plates", () => {
    const doc = bot("rounded-cube");
    const count = (d: ProjectDoc) => printPrep(d, pieces(d)).plates.length;
    expect(count(on(doc, { x: 400, y: 400, z: 300 }))).toBe(1);
    expect(count(on(doc, { x: 130, y: 130, z: 200 }))).toBeGreaterThan(2);
  });
});

describe("e.bed, the bed check", () => {
  it("is unknown while the model is not built", () => {
    const c = bedCheck(bot("pod"), null);
    expect(c).toMatchObject({ group: "printer", status: "unknown" });
    expect(c.detail).toMatch(/isn't built yet/);
  });
  it.each(["rounded-cube", "retro-tv", "pod"] as StyleId[])("%s fits the generic bed, but is unknown until a printer is picked, and passes on one that is", (id) => {
    const doc = bot(id);
    const c = bedCheck(doc, pieces(doc));
    expect(c.status).toBe("unknown");
    expect(c.detail).toMatch(/220 × 220 × 220 mm/);
    expect(c.detail).toMatch(/pick your printer/i);
    expect(c.fix).toEqual({ label: "Pick your printer", tab: "export" });
    expect(exportBlockers(deriveProject(doc), runChecks(ctx(doc, pieces(doc))))).toEqual([]);
    for (const printer of [printerFrom("prusa-mk4s"), GENERIC_FDM]) {
      const picked = bedCheck({ ...doc, printer }, pieces(doc));
      expect(picked.status).toBe("pass");
      expect(picked.detail).toContain(printer.name);
      expect(picked.detail).not.toMatch(/pick your printer/i);
    }
  });
  it("a piece too big even for the generic bed fails before a printer is picked", () => {
    const doc = bot("pod");
    doc.shell = { ...doc.shell, params: { ...doc.shell.params, width: 230 } };
    expect(bedCheck(doc, pieces(doc))).toMatchObject({ status: "fail", blocks: true });
  });
  it("says a bed size once when the printer's name already holds it", () => {
    const wide = { ...bot("pod"), printer: GENERIC_FDM };
    wide.shell = { ...wide.shell, params: { ...wide.shell.params, width: 230 } };
    for (const words of [bedCheck(wide, pieces(wide)).detail, bedCheck({ ...bot("pod"), printer: GENERIC_FDM }, pieces(bot("pod"))).detail, text({ ...bot("pod"), printer: GENERIC_FDM }).match(/^Printer: .*$/m)![0]])
      expect(words.match(/220 × 220 × 220/g), words).toHaveLength(1);
  });
  it("a 120 mm bed: names only the pieces that are too big, each with its size, and blocks the export", () => {
    const doc = on(bot("pod"), { x: 120, y: 120, z: 120 });
    const c = bedCheck(doc, pieces(doc));
    expect(c.status).toBe("fail");
    expect(c.blocks).toBe(true);
    const { width: w, depth: d, height: h } = doc.shell.params;
    expect(c.detail).toContain(`body (${w} × ${h + 14} × ${d - 2} mm)`);
    expect(c.detail).toContain("120 × 120 × 120 mm");
    expect(c.detail).toContain("Little printer");
    const blockers = exportBlockers(deriveProject(doc), runChecks(ctx(doc, pieces(doc))));
    expect(blockers).toHaveLength(1);
    expect(blockers[0].text).toContain(c.detail);
    // The button beside a blocker on the Export tab must lead somewhere else than the tab it is on.
    expect(blockers[0].tab).toBe("bot");
  });
  it("leaves the pieces that do fit out of the message", () => {
    const doc = on(bot("rounded-cube"), { x: 132, y: 100, z: 120 });
    const { detail } = bedCheck(doc, pieces(doc));
    expect(detail).toMatch(/body/);
    expect(detail).toMatch(/head/);
    expect(detail).not.toMatch(/neck|back|\bpin\b/);
  });
  it("too tall for the printer is too big as well", () => {
    const doc = on(bot("rounded-cube"), { x: 300, y: 300, z: 72 });
    const c = bedCheck(doc, pieces(doc));
    expect(c.status).toBe("fail");
    expect(c.detail).toMatch(/head/);
    expect(c.detail).not.toMatch(/body \(/);
  });
  it("claims nothing about a physical print, and the stream has just this one provider", () => {
    expect(checks).toHaveLength(1);
    for (const p of [null, pieces(bot("pod"))]) expect(JSON.stringify(bedCheck(bot("pod"), p))).not.toMatch(/\b(tested|verified|qualified)\b/i);
  });
});

const COUPONS: Record<"nods" | "pod", CouponId[]> = { nods: ["screen-mount", "board-corner", "servo-cradle", "hinge-pin"], pod: ["screen-mount", "board-corner"] };
const text = (doc: ProjectDoc, coupons: Parameters<typeof settingsText>[2] = COUPONS[doc.shell.styleId === "pod" ? "pod" : "nods"]) => settingsText(doc, printPrep(doc, pieces(doc)), coupons);

describe("PRINT-SETTINGS.txt", () => {
  it("the Pod's never mentions a head, a neck or a pin, and says its front goes on the bed", () => {
    const pod = bot("pod");
    for (const c of [COUPONS.pod, null, "failed"] as const) {
      const t = text(pod, c as never);
      expect(t).not.toMatch(/head|neck|pin/i);
      expect(t).toMatch(/- body: .*front face on the bed/);
      expect(t).toMatch(/- back: /);
    }
    expect(couponGuide("pod", COUPONS.pod)).not.toMatch(/head|neck|pin/i);
  });
  it("a Pod's supports: names the two board posts that start in the air, and lets supports stand on the piece itself", () => {
    const supports = (doc: ProjectDoc) => text(doc).match(/^Supports: [\s\S]*?\n\n/m)![0];
    const pod = supports(bot("pod"));
    expect(pod).toMatch(/^Supports: on, and allowed everywhere/);
    expect(pod).toMatch(/two board posts/);
    expect(pod).toMatch(/22 × 26\.5 mm/);
    expect(pod).not.toMatch(/touch the bed only|need none/);
    expect(supports(bot("rounded-cube"))).toMatch(/^Supports: off to start with/);
  });
  it("the Pod's board corner needs supports as well, said beside the file; a nodding bot's doesn't", () => {
    const line = (t: string) => t.split("\n").find((l) => l.includes("board-corner.stl"))!;
    for (const t of [couponGuide("pod", COUPONS.pod), text(bot("pod"))]) expect(line(t)).toMatch(/turn supports on for this one/i);
    for (const t of [couponGuide("rounded-cube", COUPONS.nods), text(bot("rounded-cube"))]) expect(t.split("Fit test first").pop()).not.toMatch(/turn supports on/i);
  });
  it("a nodding bot's has a line for each piece it has, and none for a pin without a servo", () => {
    const t = text(bot("rounded-cube"));
    for (const n of ["body", "head", "neck", "back", "pin"]) expect(t).toContain(`- ${n}: `);
    expect(t).toContain("head: as exported, open bottom on the bed");
    const still = bot("rounded-cube", ["clock"]);
    const four = pieces(still).filter((p) => p.name !== "pin");
    expect(settingsText(still, printPrep(still, four), ["screen-mount", "board-corner"])).not.toMatch(/\bpin\b/i);
  });
  it("is written from the printer: name, bed, nozzle, material, slicer, layer and walls", () => {
    const doc = { ...bot("rounded-cube"), printer: { ...printerFrom("bambu-a1"), nozzleMm: 0.6, material: "PETG" as const } };
    const t = text(doc);
    expect(t).toContain("Bambu Lab A1");
    expect(t).toContain("256 × 256 × 256 mm");
    expect(t).toContain("from the maker's published specs, not test-printed by us");
    expect(t).toMatch(/Nozzle: 0\.6 mm/);
    expect(t).toMatch(/Material: PETG/);
    expect(t).toMatch(/Slicer: Bambu Studio/);
    expect(t).toMatch(/Walls: 2 /);
    const own = text(on(doc, { x: 300, y: 300, z: 300 }));
    expect(own).toContain("Little printer");
    expect(own).not.toContain("published specs");
  });
  it("lists the plates with their files, and one plate needs no extra file", () => {
    const doc = bot("rounded-cube");
    const n = printPrep(doc, pieces(doc)).plates.length;
    expect(n).toBeGreaterThan(1);
    const t = text(doc);
    for (let i = 1; i <= n; i++) expect(t).toContain(`plate-${i}.3mf`);
    expect(text(on(doc, { x: 400, y: 400, z: 300 }))).not.toContain("plate-1.3mf");
  });
  it("carries the estimates with their label, and every assumption behind them", () => {
    const t = text(bot("pod"));
    expect(t).toContain(ESTIMATE_LABEL);
    expect(ESTIMATE_LABEL).toBe("estimate, not sliced; your slicer's numbers are the real ones");
    expect(t).toMatch(/- total: about \d+ g, [\d.]+–[\d.]+ h/);
    expect(t).toMatch(/1\.24 g\/cm³/);
    expect(t).toMatch(/40 to 110 mm\/s/);
    expect(t).toMatch(/at least 10 seconds/);
    expect(t).toMatch(/solid/);
    expect(t).toMatch(/datasheet/);
    expect(t).not.toMatch(/\b(tested|verified|qualified|validated)\b/i);
  });
  it("says so when no printer was picked", () => {
    expect(text(bot("pod"))).toMatch(/haven't picked a printer/);
    expect(text({ ...bot("pod"), printer: GENERIC_FDM })).not.toMatch(/haven't picked a printer/);
  });
  it("points at the fit-test pieces that are in the pack, and owns up when they are not", () => {
    expect(text(bot("rounded-cube"))).toContain("coupons/servo-cradle.stl");
    expect(text(bot("rounded-cube"), "failed")).toMatch(/couldn't be made/);
    expect(text(bot("rounded-cube"), "failed")).not.toContain("coupons/");
    expect(text(bot("rounded-cube"), null)).not.toContain("coupons/");
  });
});

describe("the fit-test files", () => {
  const coupon = (id: CouponId, from: BuiltCoupon["from"]): BuiltCoupon => ({ id, from, positions: boxMesh([-5, 10, 30], [25, 20, 50]), volume: 6000 });
  it("one STL each, on the bed, turned the way it prints", () => {
    const files = couponFiles("rounded-cube", [coupon("screen-mount", "head"), coupon("servo-cradle", "body"), coupon("hinge-pin", "pin")]);
    expect(files.map((f) => f.name)).toEqual(["screen-mount.stl", "servo-cradle.stl", "hinge-pin.stl"]);
    const sizes = files.map((f) => {
      const p = readStl(f.data);
      expect(meshFaults(p)).toEqual({ openEdges: 0, collapsed: 0 });
      expect(boundsOf(p).min).toEqual([0, 0, 0]);
      return boundsOf(p).max;
    });
    expect(sizes).toEqual([[30, 10, 20], [30, 10, 20], [20, 10, 30]]);
    // The Pod's screen slice prints face down, like the Pod.
    expect(boundsOf(readStl(couponFiles("pod", [coupon("screen-mount", "body")])[0].data)).max).toEqual([30, 20, 10]);
  });
  it("the guide says what to try in each piece", () => {
    const t = couponGuide("rounded-cube", COUPONS.nods);
    for (const id of COUPONS.nods) expect(t).toContain(`${id}.stl`);
    expect(couponGuide("pod", COUPONS.pod)).not.toContain("servo");
  });
});
