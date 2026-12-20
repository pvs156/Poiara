import { describe, it, expect } from "vitest";
import { STYLES, minimums, NODDING_STYLES, allowedFeatures } from "@/geometry/styles";
import { checkFit, aabbOverlap, WALL, CLEAR } from "@/geometry/checks";
import { selectParts } from "@/derive/selectParts";
import { withDependencies } from "@/ai/mapPrompt";
import type { FeatureId } from "@/model/ids";

const desk = selectParts(["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"]);

describe.each(NODDING_STYLES)("style %s", (styleId) => {
  const style = STYLES[styleId];
  it("defaults fit with no issues", () => {
    expect(checkFit(desk, styleId, style.defaults)).toEqual([]);
  });
  it("placements never overlap (0.4 mm margin)", () => {
    const pl = style.layout(desk, style.defaults);
    for (let i = 0; i < pl.length; i++)
      for (let j = i + 1; j < pl.length; j++) expect(aabbOverlap(pl[i].box, pl[j].box, CLEAR), `${pl[i].partId} vs ${pl[j].partId}`).toBe(false);
  });
  it("every piece fits a 220 mm bed", () => {
    for (const b of Object.values(style.pieceBoxes(style.defaults)))
      for (let k = 0; k < 3; k++) expect(b.max[k] - b.min[k]).toBeLessThanOrEqual(220);
  });
  it("width below the minimum names the slider and the minimum", () => {
    const min = minimums(styleId, desk).width!;
    expect(min).toBeGreaterThanOrEqual(35.4 + 2 * WALL + 2 * CLEAR);
    const issues = checkFit(desk, styleId, { ...style.defaults, width: min - 1 });
    const w = issues.find((i) => i.param === "width");
    expect(w?.code).toBe("too-small");
    expect(w?.min).toBeCloseTo(min, 1);
    expect(w?.message).toMatch(/width/i);
  });
  it("a corner radius too big for the walls is a wall issue", () => {
    const issues = checkFit(desk, styleId, { ...style.defaults, cornerRadius: 60 });
    expect(issues.some((i) => i.code === "wall" && i.param === "cornerRadius")).toBe(true);
  });
});

describe("minimums", () => {
  it("head needs room for the OLED", () => {
    expect(minimums("rounded-cube", selectParts(["clock"])).width).toBeCloseTo(35.4 + 2 * WALL + 2 * CLEAR, 1);
  });
});

const podParts = (f: FeatureId[]) => selectParts(f, "pod");
const POD_FULL = podParts(withDependencies(["clock", "face", "reminders", "speech", "voice"]));
describe("pod", () => {
  const s = STYLES.pod;
  it("defaults fit a fully loaded pod with no issues", () => expect(checkFit(POD_FULL, "pod", s.defaults)).toEqual([]));
  it("is 90 × 80 × 92 on 6 mm feet, with only body and back", () => {
    expect(s.pieces).toEqual(["body", "back"]);
    expect(s.nods).toBe(false);
    expect(s.display).toBe("ips-1.69-st7789");
    const b = s.pieceBoxes(s.defaults).body!;
    expect([b.max[0] - b.min[0], b.max[1] - b.min[1]]).toEqual([90, 80]);
    expect(b.min[2]).toBe(0);
    expect(s.topZ(s.defaults)).toBeCloseTo(6 + 92 + 8, 5);
  });
  it("puts the screen's centre at 58% of the body height", () => {
    const scr = s.layout(POD_FULL, s.defaults).find((p) => p.partId === "ips-1.69-st7789")!.box;
    expect((scr.min[2] + scr.max[2]) / 2).toBeCloseTo(6 + 0.58 * 92, 1);
    expect((scr.min[0] + scr.max[0]) / 2).toBeCloseTo(0, 5);
  });
  it("speaker and microphone sit against the right wall, with no overlaps", () => {
    const pl = s.layout(POD_FULL, s.defaults);
    for (const id of ["speaker-28mm", "mic-inmp441", "amp-max98357a"]) expect(pl.find((p) => p.partId === id)!.box.max[0]).toBeCloseTo(45 - WALL - CLEAR, 5);
    for (let i = 0; i < pl.length; i++) for (let j = i + 1; j < pl.length; j++) expect(aabbOverlap(pl[i].box, pl[j].box, CLEAR), `${pl[i].partId} vs ${pl[j].partId}`).toBe(false);
  });
  it("every piece fits a 220 mm bed", () => {
    for (const b of Object.values(s.pieceBoxes(s.defaults))) for (let k = 0; k < 3; k++) expect(b!.max[k] - b!.min[k]).toBeLessThanOrEqual(220);
  });
  it("nod is unavailable with the spec's words", () => {
    expect(allowedFeatures("pod", ["clock", "nod"])).toEqual(["clock"]);
    expect(allowedFeatures("rounded-cube", ["clock", "nod"])).toEqual(["clock", "nod"]);
    expect(s.unavailable.nod).toBe("The Pod doesn't have a neck. Pick the Rounded cube or Retro TV to nod.");
  });
  it("a body too short for the screen names the height slider", () => {
    const i = checkFit(POD_FULL, "pod", { ...s.defaults, height: 40 }).find((x) => x.param === "height");
    expect(i?.code).toBe("too-small");
  });
  it("places the buzzer when the pod has an alarm but no speaker", () => {
    const parts = podParts(withDependencies(["clock", "face", "reminders"]));
    expect(parts.map((p) => p.partId)).toContain("buzzer-passive-12mm");
    const pl = s.layout(parts, s.defaults);
    expect(pl.map((p) => p.partId).sort()).toEqual(parts.map((p) => p.partId).filter((id) => !["wires-dupont-ff-20", "screws-m2x8"].includes(id)).sort());
    for (let i = 0; i < pl.length; i++) for (let j = i + 1; j < pl.length; j++) expect(aabbOverlap(pl[i].box, pl[j].box, CLEAR), `${pl[i].partId} vs ${pl[j].partId}`).toBe(false);
    expect(checkFit(parts, "pod", s.defaults)).toEqual([]);
  });
  it("gives the pod no head-height minimum", () => {
    expect(Object.keys(minimums("pod", POD_FULL)).sort()).toEqual(["depth", "height", "width"]);
  });
});
it.each(NODDING_STYLES)("%s fits the speaker and microphone with the full desk bot", (id) => {
  const parts = selectParts(withDependencies(["clock", "face", "nod", "voice"]));
  expect(checkFit(parts, id, STYLES[id].defaults)).toEqual([]);
  const pl = STYLES[id].layout(parts, STYLES[id].defaults);
  for (const pid of ["speaker-28mm", "mic-inmp441", "amp-max98357a"]) {
    const b = pl.find((p) => p.partId === pid)!.box;
    expect(b.max[0]).toBeCloseTo(STYLES[id].defaults.width / 2 - WALL - CLEAR, 5);
    expect(b.min[0]).toBeGreaterThan(20); // clear of the hinge post
  }
  for (let i = 0; i < pl.length; i++) for (let j = i + 1; j < pl.length; j++) if (pl[i].piece === pl[j].piece) expect(aabbOverlap(pl[i].box, pl[j].box, CLEAR), `${pl[i].partId} vs ${pl[j].partId}`).toBe(false);
});
