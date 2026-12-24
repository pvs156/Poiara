import { describe, expect, it } from "vitest";
import { checkFit } from "@/geometry/checks";
import { fitScale } from "@/geometry/fit";
import { STYLES } from "@/geometry/styles";
import { selectParts } from "@/derive/selectParts";
import type { FeatureId, StyleId } from "@/model/ids";

const ALL: FeatureId[] = ["clock", "face", "reminders", "alarm-sound", "dismiss-button", "speech", "voice"];
/** As small as a cube could be made before the bodies were redesigned: people have saved robots like it. */
const SMALL = { width: 104, depth: 74, height: 54.5, headHeight: 48 };

describe("a robot saved smaller than today's bodies can be", () => {
  it.each(["rounded-cube", "retro-tv", "pod"] as StyleId[])("%s grows to a size that fits everything", (style) => {
    const parts = selectParts(ALL, style);
    const saved = { ...STYLES[style].defaults, ...SMALL };
    const { params, issues, scale } = fitScale(style, parts, saved);
    expect(issues).toEqual([]);
    expect(scale).toBeGreaterThan(1);
    expect(checkFit(parts, style, params)).toEqual([]);
    for (const k of ["width", "depth", "height"] as const) expect(params[k]).toBeGreaterThanOrEqual(saved[k]);
  });
});
