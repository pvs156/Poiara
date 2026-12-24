/** A person's own design cut open, with its wires planned: any body, any parts, any size they can choose. */
import { beforeAll, describe, expect, it } from "vitest";
import { buildSolids } from "@/geometry/build";
import { cutOpen, CUT_X } from "@/geometry/inside";
import { wireToBuy } from "@/geometry/wiring";
import { unpackPiece } from "@/landing/meshData";
import type { FeatureId, StyleId } from "@/model/ids";
import { designWith } from "../v1/_kit/docs";
import { bot, grown, loadCad } from "../v1/e/mesh";

beforeAll(loadCad, 60000);

/** The body, its parts, how much bigger than usual, and the jumper wires it needs. */
const DESIGNS: [string, StyleId, FeatureId[], number, number][] = [
  ["a cube that only tells the time", "rounded-cube", ["clock"], 1, 200],
  ["a bigger TV with a button", "retro-tv", ["clock", "face", "dismiss-button", "alarm-sound"], 1.15, 300],
  ["a bigger pod", "pod", ["clock", "face"], 1.15, 200],
];
it("the screen's and the button's own 20 cm cables don't make the jumper wires longer", () => {
  const cable = { partId: "ips-2.4-ili9341" as const, length: 195 };
  expect(wireToBuy([cable, { partId: "amp-max98357a", length: 105 }])).toBe(200);
  expect(wireToBuy([{ ...cable, length: 201 }])).toBeNull();
  expect(wireToBuy([cable, { partId: "amp-max98357a", length: 190 }])).toBe(300);
});

describe.each(DESIGNS)("%s, cut open", (_name, styleId, features, size, wire) => {
  const doc = grown(bot(styleId, features), size);
  let made: ReturnType<typeof cutOpen>;
  beforeAll(() => {
    made = cutOpen(doc, buildSolids(doc));
  }, 120000);

  it("has a way for every wire of the design, and says how long they have to be", () => {
    expect(made.issues.filter((i) => i.code !== "too-long")).toEqual([]);
    expect(wireToBuy(made.inside.routes)).toBe(wire);
    expect(made.inside.routes.map((r) => `${r.partId}-${r.partPin}`).sort()).toEqual(doc.pins.map((p) => `${p.partId}-${p.partPin}`).sort());
  });
  it("has the near side of the body taken off, and the far side left", () => {
    const { positions } = unpackPiece(made.inside.pieces.body!);
    const tall = Array.from({ length: positions.length / 3 }, (_, i) => i * 3).filter((i) => positions[i + 2] > 20);
    expect(Math.max(...tall.map((i) => positions[i]))).toBeLessThanOrEqual(CUT_X + 0.05);
    expect(Math.min(...tall.map((i) => positions[i]))).toBeLessThan(-30);
  });
  it("leaves the screen's frame whole", () => expect(made.inside.pieces.frame).toBeUndefined());
});

it("shows what holds the parts in a new Pod: the two clamps and the button's holder", () => {
  const doc = designWith(["clock", "face", "alarm-sound", "dismiss-button"], "pod");
  expect(Object.keys(cutOpen(doc, buildSolids(doc)).inside.pieces).sort()).toEqual(["back", "board-clamp", "body", "button-holder", "screen-clamp"]);
}, 120000);
