import { describe, it, expect } from "vitest";
import { checkNodSweep, requiredNeckGap, NOD_RANGE, checkFit } from "@/geometry/checks";
import { STYLES } from "@/geometry/styles";
import { STYLE_IDS } from "@/model/ids";
import { selectParts } from "@/derive/selectParts";

const desk = selectParts(["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"]);

describe.each(STYLE_IDS)("nod sweep %s", (styleId) => {
  const d = STYLES[styleId].defaults;
  it("nods ±20°", () => expect(NOD_RANGE).toEqual({ min: -20, max: 20 }));
  it("defaults pass the sweep", () => expect(checkNodSweep(styleId, d)).toEqual([]));
  it("a 1 mm neck gap collides at the extremes and says what to change", () => {
    const issues = checkNodSweep(styleId, { ...d, neckGap: 1 });
    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0].code).toBe("collision");
    expect(issues[0].param).toBe("neckGap");
    expect(issues[0].message).toMatch(/20°/);
    expect(issues[0].min).toBeCloseTo(requiredNeckGap(styleId, d), 1);
  });
  it("the required gap is exactly enough", () => {
    const g = requiredNeckGap(styleId, d);
    expect(checkNodSweep(styleId, { ...d, neckGap: g + 0.05 })).toEqual([]);
    expect(checkNodSweep(styleId, { ...d, neckGap: g - 0.5 }).length).toBeGreaterThan(0);
  });
  it("checkFit includes the sweep only when there is a servo", () => {
    expect(checkFit(desk, styleId, { ...d, neckGap: 1 }).some((i) => i.param === "neckGap")).toBe(true);
    expect(checkFit(selectParts(["clock", "face"]), styleId, { ...d, neckGap: 1 }).some((i) => i.param === "neckGap")).toBe(false);
  });
});
