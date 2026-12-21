import { describe, it, expect } from "vitest";
import { pieceCountPrefix } from "@/ui/state";

const pieces = [{}, {}, {}, {}, {}] as never;

describe("pieceCountPrefix", () => {
  it("gives the count when the model is ready", () => {
    expect(pieceCountPrefix({ status: "ready", pieces })).toBe("5 ");
  });
  it("gives no number while a new model builds, even with the last build's pieces kept", () => {
    expect(pieceCountPrefix({ status: "building", pieces })).toBe("");
  });
  it("gives no number after a failed build", () => {
    expect(pieceCountPrefix({ status: "error", pieces })).toBe("");
  });
  it("gives no number when nothing is built", () => {
    expect(pieceCountPrefix({ status: "idle", pieces: null })).toBe("");
    expect(pieceCountPrefix({ status: "ready", pieces: null })).toBe("");
  });
});
