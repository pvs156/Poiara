/** How much of a wire is drawn at a moment of the step's animation (src/ui/Viewer.tsx draws it). */
import { describe, it, expect } from "vitest";
import { drawnAt } from "@/ui/guide/wireDraw";

describe("drawnAt", () => {
  const spec = { kind: "wire" as const, from: 400, ms: 700 };
  it("nothing before its turn, part of it during, all of it after", () => {
    expect(drawnAt(spec, 0)).toBe(0);
    expect(drawnAt(spec, 400)).toBe(0);
    expect(drawnAt(spec, 750)).toBeCloseTo(0.5);
    expect(drawnAt(spec, 1100)).toBe(1);
    expect(drawnAt(spec, 9000)).toBe(1);
  });
  it("a wire with no animation is simply there", () => {
    expect(drawnAt(undefined, 0)).toBe(1);
  });
});
