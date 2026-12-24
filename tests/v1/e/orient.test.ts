import { describe, it, expect } from "vitest";
import { TURNS, layText, orient, sizeOnBed, turnFor } from "@/print/orient";
import { readStl, writeStl } from "@/print/stl";
import { STYLES } from "@/geometry/styles";
import { STYLE_IDS } from "@/model/ids";
import { boundsOf, boxMesh, enclosed, meshFaults } from "./mesh";

const block = boxMesh([-10, -20, 5], [10, 30, 12]);

describe("the fixed print turns", () => {
  it("every turn is a pure rotation, so no piece is ever mirrored", () => {
    for (const [name, t] of Object.entries(TURNS)) {
      const det = t[0] * (t[4] * t[8] - t[5] * t[7]) - t[1] * (t[3] * t[8] - t[5] * t[6]) + t[2] * (t[3] * t[7] - t[4] * t[6]);
      expect(det, name).toBe(1);
      const o = orient(block, t);
      expect(enclosed(o.positions), name).toBeCloseTo(20 * 50 * 7, 1);
      expect(meshFaults(o.positions), name).toEqual({ openEdges: 0, collapsed: 0 });
    }
  });
  it("drops the piece on the bed with its corner at the origin", () => {
    for (const t of Object.values(TURNS)) {
      const o = orient(block, t);
      expect(boundsOf(o.positions).min).toEqual([0, 0, 0]);
      expect(boundsOf(o.positions).max).toEqual(o.size);
      expect(sizeOnBed(block, t)).toEqual(o.size);
    }
  });
  it("puts the named side down", () => {
    // One corner of the block that is on the side that goes down, and one that is not.
    const heightOf = (t: (typeof TURNS)[keyof typeof TURNS], p: number[]) => orient(new Float32Array([...block, ...p, ...p, ...p]), t).positions[block.length + 2];
    expect(heightOf(TURNS.upright, [0, 0, 5])).toBe(0);
    expect(heightOf(TURNS.frontDown, [0, -20, 8])).toBe(0);
    expect(heightOf(TURNS.frontDown, [0, 30, 8])).toBe(50);
    expect(heightOf(TURNS.backDown, [0, 30, 8])).toBe(0);
    expect(heightOf(TURNS.capDown, [10, 0, 8])).toBe(0);
    expect(heightOf(TURNS.topDown, [0, 0, 12])).toBe(0);
  });
  it("body and head of a nodding bot stand up; neck lies on a flat face, back on its outside, pin on its cap; the Pod's body is face down", () => {
    for (const id of STYLE_IDS.filter((s) => STYLES[s].nods)) {
      expect(turnFor(id, "body", false)).toBe(TURNS.upright);
      expect(turnFor(id, "head", false)).toBe(TURNS.upright);
      expect(turnFor(id, "neck", false)).toBe(TURNS.frontDown);
      expect(turnFor(id, "back", false)).toBe(TURNS.backDown);
      expect(turnFor(id, "pin", false)).toBe(TURNS.capDown);
    }
    expect(turnFor("pod", "body", false)).toBe(TURNS.frontDown);
    expect(turnFor("pod", "back", false)).toBe(TURNS.backDown);
    expect(layText("pod", "body", false)).toMatch(/front face on the bed/);
  });
  it("a bot of the current parts: its neck lies on its back, its clamps and the button's holder on a flat side", () => {
    for (const id of STYLE_IDS.filter((s) => STYLES[s].nods)) expect(turnFor(id, "neck", true)).toBe(TURNS.backDown);
    for (const id of STYLE_IDS) expect(turnFor(id, "body", true)).toBe(turnFor(id, "body", false));
    expect(turnFor("pod", "button-holder", true)).toBe(TURNS.topDown);
  });
  it("takes an empty mesh", () => {
    expect(orient(new Float32Array(0), TURNS.upright)).toEqual({ positions: new Float32Array(0), size: [0, 0, 0] });
  });
});

describe("binary STL", () => {
  it("writes what it reads back, one record a triangle, with outward unit normals", () => {
    const bytes = writeStl(block, "body");
    expect(bytes.byteLength).toBe(84 + 12 * 50);
    expect(new DataView(bytes.buffer).getUint32(80, true)).toBe(12);
    expect(readStl(bytes)).toEqual(block);
    expect(new TextDecoder().decode(bytes.slice(0, 80))).not.toMatch(/^solid/i);
    // the first two triangles are the block's bottom
    const v = new DataView(bytes.buffer);
    expect([0, 4, 8].map((o) => v.getFloat32(84 + o, true) + 0)).toEqual([0, 0, -1]);
  });
  it("reads nothing from a file with no triangles, or one cut short", () => {
    expect(readStl(new Uint8Array(84 + 50))).toHaveLength(0);
    expect(readStl(new Uint8Array(10))).toHaveLength(0);
    expect(readStl(writeStl(block, "x").slice(0, 200))).toHaveLength(0);
  });
});
