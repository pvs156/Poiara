import { expect, it } from "vitest";
import { coasting } from "@/ui/Viewer";

it("a drag coasts for the same time on a fast and on a slow computer", () => {
  const left = (fps: number, seconds: number) => Math.pow(1 - coasting(1 / fps), fps * seconds);
  expect(coasting(1 / 60)).toBeCloseTo(0.05, 5);
  expect(left(60, 1)).toBeCloseTo(left(5, 1), 5);
  expect(left(5, 2)).toBeLessThan(0.005);
  expect(coasting(30)).toBeLessThan(1);
});
