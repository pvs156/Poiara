/** The mesh checker itself: it must see a hole, a doubled face and a flipped one, or the tests that use it prove nothing. */
import { describe, it, expect } from "vitest";
import { areaOnBed, boxMesh, enclosed, meshFaults, solidCount } from "./mesh";

const box = boxMesh([0, 0, 0], [10, 20, 30]);
describe("the mesh checker", () => {
  it("passes a closed box", () => {
    expect(meshFaults(box)).toEqual({ openEdges: 0, collapsed: 0 });
    expect(enclosed(box)).toBeCloseTo(6000);
    expect(solidCount(box)).toBe(1);
    expect(areaOnBed(box)).toBeCloseTo(200);
  });
  it("fails a hole, a doubled triangle, a flipped triangle and a collapsed one", () => {
    expect(meshFaults(box.slice(9)).openEdges).toBeGreaterThan(0);
    expect(meshFaults([...box, ...box.slice(0, 9)]).openEdges).toBeGreaterThan(0);
    const flipped = [...box];
    flipped.splice(3, 6, ...box.slice(6, 9), ...box.slice(3, 6));
    expect(meshFaults(flipped).openEdges).toBeGreaterThan(0);
    expect(meshFaults([...box, 0, 0, 0, 0, 0, 0, 1, 1, 1]).collapsed).toBe(1);
  });
  it("counts separate solids", () => expect(solidCount([...box, ...boxMesh([50, 0, 0], [60, 5, 5])])).toBe(2));
});
