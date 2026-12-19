import { describe, it, expect } from "vitest";
import { STYLES, minimums } from "@/geometry/styles";
import { checkFit, aabbOverlap, WALL, CLEAR } from "@/geometry/checks";
import { selectParts } from "@/derive/selectParts";
import { STYLE_IDS } from "@/model/ids";

const desk = selectParts(["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"]);

describe.each(STYLE_IDS)("style %s", (styleId) => {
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
