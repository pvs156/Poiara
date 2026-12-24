import { describe, it, expect } from "vitest";
import { STYLES, minimums, legacyMinimums, NODDING_STYLES, allowedFeatures, screenWindow, NECK, LEGACY_NECK, neckFor, HINGE, SERVO } from "@/geometry/styles";
import { getPart } from "@/catalog/parts";
import { checkFit, aabbOverlap, WALL, CLEAR } from "@/geometry/checks";
import { placementsIn, sliderMin, minimumsFor } from "@/geometry/fit";
import { olderParts as selectParts } from "../v1/_kit/docs";
import { withDependencies } from "@/ai/mapPrompt";
import type { FeatureId } from "@/model/ids";
import { STYLE_IDS } from "@/model/ids";

const desk = selectParts(["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"]);

describe.each(NODDING_STYLES)("style %s", (styleId) => {
  const style = STYLES[styleId];
  it("defaults fit with no issues", () => {
    expect(checkFit(desk, styleId, style.defaults)).toEqual([]);
  });
  it("placements never overlap (0.4 mm margin)", () => {
    const pl = placementsIn(styleId, desk, style.defaults, "zones");
    for (let i = 0; i < pl.length; i++)
      for (let j = i + 1; j < pl.length; j++) expect(aabbOverlap(pl[i].box, pl[j].box, CLEAR), `${pl[i].partId} vs ${pl[j].partId}`).toBe(false);
  });
  it("every piece fits a 220 mm bed", () => {
    for (const b of Object.values(style.pieceBoxes(style.defaults)))
      for (let k = 0; k < 3; k++) expect(b.max[k] - b.min[k]).toBeLessThanOrEqual(220);
  });
  it("width below the smallest that fits is an issue that says width", () => {
    const min = sliderMin(styleId, desk, style.defaults, "width");
    // At least the screen on the flat of the head's front.
    expect(min).toBeGreaterThanOrEqual(70 + 2 * CLEAR + 2 * style.defaults.cornerRadius);
    expect(checkFit(desk, styleId, { ...style.defaults, width: min })).toEqual([]);
    const issues = checkFit(desk, styleId, { ...style.defaults, width: min - 1 });
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.every((i) => i.code === "too-small")).toBe(true);
    expect(issues[0].message).toMatch(/width/i);
  });
  it("a legacy design's width below its minimum names the slider and the minimum", () => {
    const min = legacyMinimums(styleId, desk).width!;
    expect(min).toBeGreaterThanOrEqual(35.4 + 2 * WALL + 2 * CLEAR);
    const issues = checkFit(desk, styleId, { ...style.defaults, width: min - 1 }, "legacy");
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

const SCREEN = getPart("ips-2.4-st7789");
const [BW, BH, BT] = SCREEN.size;
const VIS = SCREEN.extra!;
const centre = (b: { min: number[]; max: number[] }) => [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2);

describe("minimums", () => {
  it("head needs room for the 2.4-inch screen", () => {
    const m = minimums("rounded-cube", selectParts(["clock"]));
    const r = STYLES["rounded-cube"].defaults.cornerRadius;
    expect(m.width).toBeCloseTo(BW + 2 * CLEAR + 2 * Math.max(r, WALL), 5);
    expect(m.headHeight).toBeCloseTo(BH + 2 * WALL + 2 * CLEAR + 6, 5);
    // The board, then a 14 mm Dupont plug on its header, in front of the neck beam.
    expect(m.depth).toBeGreaterThanOrEqual(2 * (WALL + CLEAR + BT + 14 + CLEAR + NECK.halfY));
  });
  it("a bigger corner radius needs a wider head, and checkFit says so", () => {
    const parts = selectParts(["clock"]);
    expect(minimums("rounded-cube", parts, 12).width).toBeCloseTo(BW + 2 * CLEAR + 24, 5);
    const d = STYLES["rounded-cube"].defaults;
    // At the old 84 mm width: the grown default (109) is already wide enough for a 12 mm corner.
    const w = checkFit(parts, "rounded-cube", { ...d, width: 84, cornerRadius: 12 }).find((i) => i.param === "width");
    expect(w?.code).toBe("too-small");
    expect(w?.min).toBeCloseTo(BW + 2 * CLEAR + 24, 1);
    expect(checkFit(parts, "rounded-cube", { ...d, width: 84, cornerRadius: 12 }, "legacy").find((i) => i.param === "width")?.code).toBe("too-small");
  });
  it("the wider neck still keeps the servo cradle inside the body at the minimum width", () => {
    const m = minimums("rounded-cube", desk, WALL);
    expect(m.width! / 2).toBeGreaterThanOrEqual(NECK.halfX + SERVO.hornGap + SERVO.H + CLEAR + 2 - 1e-9);
    // An old 80 mm design with a servo still fits.
    const old = desk.map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: "oled-1.3-sh1106" as const } : l));
    expect(minimums("rounded-cube", old, 12).width).toBeLessThanOrEqual(80);
  });
  it("an old design with the OLED keeps its old minimums", () => {
    const parts = selectParts(["clock"]).map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: "oled-1.3-sh1106" as const } : l));
    const m = minimums("rounded-cube", parts);
    expect(m.width).toBeCloseTo(35.4 + 2 * WALL + 2 * CLEAR, 1);
    expect(m.headHeight).toBeCloseTo(33.5 + 2 * CLEAR + WALL + 2, 5);
  });
});

const toOled = (parts: ReturnType<typeof selectParts>) => parts.map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: "oled-1.3-sh1106" as const } : l));

describe("old OLED bots keep their neck", () => {
  it("the OLED design gets the pre-2.4-inch neck, the 2.4-inch design the wide one", () => {
    expect(LEGACY_NECK).toEqual({ halfX: 8, halfY: 10, belowPivot: 8, channelX: -1.5, channelY: 6, channelR: 3 });
    expect(neckFor(toOled(desk))).toBe(LEGACY_NECK);
    expect(neckFor(desk)).toBe(NECK);
  });
  it.each(NODDING_STYLES)("%s places an OLED bot's servo where it always was", (id) => {
    // An OLED bot is a built ("legacy") design; a 2.4-inch one is placed by zones.
    const servo = (parts: ReturnType<typeof selectParts>, layout: "legacy" | "zones") =>
      placementsIn(id, parts, STYLES[id].defaults, layout).find((x) => x.partId === "servo-sg90")!.box;
    expect(servo(toOled(desk), "legacy").max[0]).toBeCloseTo(-(8 + SERVO.hornGap), 5);
    expect(servo(desk, "zones").max[0]).toBeCloseTo(-(NECK.halfX + SERVO.hornGap), 5);
    expect(servo(desk, "legacy").max[0]).toBeCloseTo(-(NECK.halfX + SERVO.hornGap), 5);
  });
});

describe("pod screen corners", () => {
  const parts = selectParts(["face", "clock"], "pod");
  it("reports a pod whose rounded front corners would cut the screen", () => {
    const issues = checkFit(parts, "pod", { ...STYLES.pod.defaults, width: 80, height: 60 });
    const w = issues.find((i) => i.param === "width");
    expect(w?.code).toBe("too-small");
    expect(w!.min!).toBeGreaterThan(80);
    expect(w?.message).toMatch(/corner/i);
    // At the width it asks for, the corners clear.
    expect(checkFit(parts, "pod", { ...STYLES.pod.defaults, width: w!.min! + 0.1, height: 60 }).filter((i) => i.param === "width")).toEqual([]);
  });
  it("a smaller corner radius clears it too", () => {
    expect(checkFit(parts, "pod", { ...STYLES.pod.defaults, width: 80, height: 60, cornerRadius: 4 }).filter((i) => i.param === "width")).toEqual([]);
  });
  it("the pod defaults still fit", () => expect(checkFit(parts, "pod", STYLES.pod.defaults)).toEqual([]));
});

describe("the 2.4-inch screen", () => {
  it.each(STYLE_IDS)("%s defaults fit the 2.4-inch screen with no issues", (id) => {
    const parts = selectParts(["face", "clock", "nod"], id); // nod is dropped for the pod
    expect(checkFit(parts, id, STYLES[id].defaults)).toEqual([]);
  });
  it("Classic stays at or under 120 mm wide, and is lower than it is wide or deep", () => {
    // The soft finish: 20 mm corners need a wider head for the same screen, and the wider base lets the body be lower.
    const d = STYLES["rounded-cube"].defaults;
    expect(d.width).toBeLessThanOrEqual(120);
    expect(d.cornerRadius).toBe(20);
    expect(STYLES["rounded-cube"].topZ(d)).toBeLessThanOrEqual(170);
  });
  it.each(STYLE_IDS)("%s head window matches the screen's visible area and follows its offset", (id) => {
    const s = STYLES[id];
    const d = s.defaults;
    const parts = selectParts(["face", "clock"], id);
    const placed = placementsIn(id, parts, d, "zones").find((x) => x.partId === "ips-2.4-st7789")!.box;
    const win = screenWindow(id, d, SCREEN);
    expect(win.board).toEqual(placed);
    const [bx, , bz] = centre(placed);
    expect(win.cx).toBeCloseTo(bx + VIS.visOffX, 5);
    expect(win.cz).toBeCloseTo(bz + VIS.visOffY, 5);
    expect(win.w).toBeGreaterThanOrEqual(VIS.visW);
    expect(win.h).toBeGreaterThanOrEqual(VIS.visH);
    expect(win.recessW).toBeGreaterThanOrEqual(win.w);
    expect(win.recessH).toBeGreaterThanOrEqual(win.h);
    // A module whose visible area sits off the board centre: the window moves with it, the board doesn't.
    const off = { ...SCREEN, extra: { ...VIS, visOffX: 4, visOffY: -3 } };
    const w2 = screenWindow(id, d, off);
    const [bx2, , bz2] = centre(w2.board);
    expect(w2.cx).toBeCloseTo(bx2 + 4, 5);
    expect(w2.cz).toBeCloseTo(bz2 - 3, 5);
    expect(w2.w).toBeGreaterThanOrEqual(VIS.visW);
    if (s.nods) expect(w2.board).toEqual(win.board);
    else expect(w2.cz).toBeCloseTo(win.cz, 5); // the Pod keeps its window at windowAt
  });
  it.each(NODDING_STYLES)("%s face recess never shrinks the window below the visible area", (id) => {
    const d = { ...STYLES[id].defaults, faceScale: 0.5 };
    const win = screenWindow(id, d, SCREEN);
    expect(win.recessW).toBeGreaterThanOrEqual(VIS.visW);
    expect(win.recessH).toBeGreaterThanOrEqual(VIS.visH);
  });
  it.each(NODDING_STYLES)("%s window and recess stay on the flat of the head's front", (id) => {
    const s = STYLES[id];
    const d = s.defaults;
    const win = screenWindow(id, d, SCREEN);
    const flat = d.width / 2 - Math.max(d.cornerRadius, WALL);
    expect(Math.abs(win.cx) + win.recessW / 2).toBeLessThanOrEqual(flat);
    const z0 = s.headBottomZ(d);
    expect(win.board.min[2]).toBeGreaterThanOrEqual(z0 + WALL + CLEAR);
    expect(win.board.max[2]).toBeLessThanOrEqual(z0 + d.headHeight - WALL - CLEAR);
  });
  it("neck channel fits ten wires and stays inside the neck, clear of the horn pocket and pin hole", () => {
    const { channelX: x, channelY: y, channelR: r } = NECK;
    expect(r).toBeGreaterThanOrEqual(4);
    expect(Math.abs(x) + r).toBeLessThanOrEqual(NECK.halfX - 1.2);
    expect(Math.abs(y) + r).toBeLessThanOrEqual(NECK.halfY - 1.2);
    // Distance from the channel circle to a rectangle (x0..x1, |y| <= hy) must be at least 1 mm.
    const gap = (x0: number, x1: number, hy: number) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(Math.abs(y) - hy, 0)) - r;
    expect(gap(-NECK.halfX, -NECK.halfX + SERVO.hornGap, 3.75)).toBeGreaterThanOrEqual(1);
    expect(gap(2, NECK.halfX, HINGE.holeD / 2)).toBeGreaterThanOrEqual(1);
  });
});

const podParts = (f: FeatureId[]) => selectParts(f, "pod");
const POD_FULL = podParts(withDependencies(["clock", "face", "reminders", "speech", "voice"]));
describe("pod", () => {
  const s = STYLES.pod;
  it("defaults fit a fully loaded pod with no issues", () => expect(checkFit(POD_FULL, "pod", s.defaults)).toEqual([]));
  it("is 124 × 110.5 × 127 on 6 mm feet, with only body, back and screen frame", () => {
    expect(s.pieces).toEqual(["body", "back", "frame"]);
    expect(s.nods).toBe(false);
    expect(s.display).toBe("ips-2.4-ili9341");
    const b = s.pieceBoxes(s.defaults).body!;
    expect([b.max[0] - b.min[0], b.max[1] - b.min[1]]).toEqual([124, 110.5]);
    expect(b.min[2]).toBe(0);
    expect(s.topZ(s.defaults)).toBeCloseTo(6 + 127 + 8, 5);
  });
  it("puts the screen's centre at 58% of the body height", () => {
    const scr = placementsIn("pod", POD_FULL, s.defaults, "zones").find((p) => p.partId === "ips-2.4-st7789")!.box;
    expect((scr.min[2] + scr.max[2]) / 2).toBeCloseTo(6 + 0.58 * s.defaults.height, 1);
    expect((scr.min[0] + scr.max[0]) / 2).toBeCloseTo(0, 5);
  });
  it("speaker and microphone sit against the right wall, with no overlaps", () => {
    const pl = placementsIn("pod", POD_FULL, s.defaults, "zones");
    for (const id of ["speaker-28mm", "mic-inmp441", "amp-max98357a"]) expect(pl.find((p) => p.partId === id)!.box.max[0]).toBeCloseTo(s.defaults.width / 2 - WALL - CLEAR, 5);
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
  it("a body too short for the screen says so, and names the height", () => {
    const i = checkFit(POD_FULL, "pod", { ...s.defaults, height: 40 }).find((x) => x.message.includes(getPart("ips-2.4-st7789").name));
    expect(i?.code).toBe("too-small");
    expect(i?.message).toMatch(/height/);
  });
  it("a legacy Pod too short for the screen names the height slider", () => {
    const i = checkFit(POD_FULL, "pod", { ...s.defaults, height: 40 }, "legacy").find((x) => x.param === "height");
    expect(i?.code).toBe("too-small");
  });
  it("places the buzzer when the pod has an alarm but no speaker", () => {
    const parts = podParts(withDependencies(["clock", "face", "reminders"]));
    expect(parts.map((p) => p.partId)).toContain("buzzer-passive-12mm");
    const pl = placementsIn("pod", parts, s.defaults, "zones");
    // Every part but the wires, screws and the adapter, which have no spot.
    expect(pl.map((p) => p.partId).sort()).toEqual(parts.map((p) => p.partId).filter((id) => !["wires-dupont-ff-20", "screws-m2x8", "adapter-usbc-5v3a"].includes(id)).sort());
    for (let i = 0; i < pl.length; i++) for (let j = i + 1; j < pl.length; j++) expect(aabbOverlap(pl[i].box, pl[j].box, CLEAR), `${pl[i].partId} vs ${pl[j].partId}`).toBe(false);
    expect(checkFit(parts, "pod", s.defaults)).toEqual([]);
  });
  it("gives the pod no head-height minimum", () => {
    expect(Object.keys(minimums("pod", POD_FULL)).sort()).toEqual(["depth", "height", "width"]);
    expect(Object.keys(minimumsFor("pod", POD_FULL, s.defaults, "zones")).sort()).toEqual(["depth", "height", "width"]);
  });
});
it.each(NODDING_STYLES)("%s fits the speaker and microphone with the full desk bot", (id) => {
  const parts = selectParts(withDependencies(["clock", "face", "nod", "voice"]));
  expect(checkFit(parts, id, STYLES[id].defaults)).toEqual([]);
  const pl = placementsIn(id, parts, STYLES[id].defaults, "zones");
  for (const pid of ["speaker-28mm", "mic-inmp441", "amp-max98357a"]) {
    const b = pl.find((p) => p.partId === pid)!.box;
    expect(b.max[0]).toBeCloseTo(STYLES[id].defaults.width / 2 - WALL - CLEAR, 5);
    expect(b.min[0]).toBeGreaterThan(20); // clear of the hinge post
  }
  for (let i = 0; i < pl.length; i++) for (let j = i + 1; j < pl.length; j++) if (pl[i].piece === pl[j].piece) expect(aabbOverlap(pl[i].box, pl[j].box, CLEAR), `${pl[i].partId} vs ${pl[j].partId}`).toBe(false);
});
