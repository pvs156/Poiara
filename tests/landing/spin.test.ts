import { expect, it } from "vitest";
import { spun } from "@/landing/stage/util";

/** Lets go of a robot turning at `speed` and runs `seconds` at `fps`. */
function after(fps: number, seconds: number, speed = 0.05) {
  let s = { turn: 0, speed };
  for (let i = 0; i < fps * seconds; i++) s = spun(s.turn, s.speed, 1 / fps);
  return s;
}
it("a robot that is let go turns as far, and stops as soon, on a slow computer", () => {
  for (const seconds of [0.4, 1, 2]) {
    expect(after(5, seconds, 0.05).speed).toBeCloseTo(after(60, seconds).speed, 6);
    expect(Math.abs(after(5, seconds).turn - after(60, seconds).turn)).toBeLessThan(0.12);
  }
  expect(after(5, 2).speed).toBeLessThan(1e-4);
});
