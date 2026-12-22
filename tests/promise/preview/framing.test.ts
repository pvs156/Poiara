import { expect, it } from "vitest";
import { roomFor } from "@/ui/Viewer";

it("stands back when the controls over the model leave it little room, and never comes closer", () => {
  expect(roomFor(744, 0)).toBe(1);
  expect(roomFor(1200, 240)).toBe(1);
  expect(roomFor(744, 240)).toBeCloseTo(1.06, 1);
  expect(roomFor(540, 240)).toBeCloseTo(1.3, 1);
  expect(roomFor(200, 240)).toBe(1.8);
});
