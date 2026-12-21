import { describe, it, expect } from "vitest";
import { pieceCountPrefix, modelIsCurrent } from "@/ui/state";

const pieces = [{}, {}, {}, {}, {}] as never;
const ready = { status: "ready" as const, pieces, builtKey: "k1" };

describe("pieceCountPrefix", () => {
  it("gives the count when the model is ready and built from this design", () => {
    expect(pieceCountPrefix(ready, "k1", 0)).toBe("5 ");
  });
  it("gives no number while a new model builds, even with the last build's pieces kept", () => {
    expect(pieceCountPrefix({ ...ready, status: "building" }, "k1", 0)).toBe("");
  });
  it("gives no number after a failed build", () => {
    expect(pieceCountPrefix({ ...ready, status: "error" }, "k1", 0)).toBe("");
  });
  it("gives no number when nothing is built", () => {
    expect(pieceCountPrefix({ status: "idle", pieces: null }, "k1", 0)).toBe("");
    expect(pieceCountPrefix({ status: "ready", pieces: null, builtKey: "k1" }, "k1", 0)).toBe("");
  });
  it("gives no number when ready but built from a different design", () => {
    expect(pieceCountPrefix(ready, "k2", 0)).toBe("");
    expect(modelIsCurrent(ready, "k2", 0)).toBe(false);
  });
  it("gives no number when ready but the design has fit issues", () => {
    expect(pieceCountPrefix(ready, "k1", 2)).toBe("");
    expect(modelIsCurrent(ready, "k1", 2)).toBe(false);
  });
});
