/** The pictures of the assembly steps: what is in hand stands apart from the body, is off its place, and nothing comes early. */
import { describe, expect, it } from "vitest";
import { handColour, looks } from "@/ui/guide/planLooks";
import type { Plan } from "@/geometry/assembly/check";

const box = (x: number) => [Float32Array.from([x, 0, 0, x + 10, 0, 0, x, 10, 10])];
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const apart = (a: string, b: string) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
const plan = {
  things: [["body", "piece"], ["buzzer", "part"], ["screen", "part"], ["back", "piece"], ["esp32s3-waveshare", "part"]].map(([id, kind], i) => ({ id, kind, shells: box(i * 20) })),
  steps: [
    { id: "sound", what: "", move: "buzzer", to: "body", path: [[0, 60, 0], [0, 0, 0]], held: "", screws: [] },
    { id: "screen", what: "", move: "screen", to: "body", path: [[0, 80, 0], [0, 0, 0]], held: "", screws: [] },
    { id: "board", what: "", move: "esp32s3-waveshare", to: "back", path: [[0, 0, 40], [0, 0, 0]], held: "", screws: [] },
  ],
} as unknown as Plan;

describe("the step pictures", () => {
  const all = looks(plan, true);
  const of = (id: string) => all.find((l) => l.step === id)!;
  it("lifts what is in hand off its place, and leaves out what comes later", () => {
    expect(of("sound").things.map((t) => t.id).sort()).toEqual(["body", "buzzer"]);
    expect(of("sound").things.find((t) => t.id === "buzzer")).toMatchObject({ hand: true, off: [0, 55, 0] });
    expect(of("screen").things.find((t) => t.id === "buzzer")).toMatchObject({ hand: false, off: [0, 0, 0] });
    expect(of("screen").arrows).toEqual([expect.objectContaining({ dir: [0, -1, 0] })]);
  });
  it("the software goes on the board alone, before it is on its shelf", () => {
    expect(of("flash").things.map((t) => t.id)).toEqual(["esp32s3-waveshare"]);
  });
  it("what is in hand can be told from a body of any colour", () => {
    for (const c of ["#e9603f", "#f4efe6", "#ffb000", "#4e8a5b", "#1d4f91", "#22252b", "#8fc7c1"]) expect(apart(handColour(c), c), c).toBeGreaterThan(120);
  });
});
