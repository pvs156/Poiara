import { describe, it, expect } from "vitest";
import { wireEnds } from "@/ui/wireEnds";
import { heroProject } from "@/landing/meshData";
import { olderWith } from "../v1/_kit/docs";
import { placementsIn } from "@/geometry/fit";

const hero = heroProject("rounded-cube");
/** Today's parts, on the landing page, and the older ones built bots have. */
describe.each([["today's parts", hero], ["older parts", olderWith(hero.features.map((f) => f.id))]])("wireEnds, %s", (_what, p) => {
  const placements = placementsIn("rounded-cube", p.parts, p.shell.params, "zones");
  const board = placements.find((x) => x.partId === "esp32s3-waveshare" || x.partId === "esp32s3-devkitc1")!.box;
  const ends = wireEnds(p.pins, placements);
  it("gives one wire per pin assignment, in its colour", () => {
    expect(ends).toHaveLength(p.pins.length);
    ends.forEach((e, i) => expect(e.color).toBe(p.pins[i].color));
  });
  const within = (v: number[], box: { min: number[]; max: number[] }, tol: number) => [0, 1, 2].every((k) => v[k] >= box.min[k] - tol && v[k] <= box.max[k] + tol);
  const hub = placements.find((x) => x.partId === "power-hub")?.box;
  it("lands every wire on the board or, for HUB-* pins, on the power hub", () => {
    ends.forEach((e, i) => {
      if (p.pins[i].boardPin.startsWith("HUB-")) expect(within(e.to, hub!, 2), `${p.pins[i].partId} ${p.pins[i].partPin}`).toBe(true);
      else expect(within(e.to, board, 2), `${p.pins[i].partId} ${p.pins[i].partPin}`).toBe(true);
    });
  });
  it("puts no power or ground wire on the board's signal rows", () => {
    const hubEnds = ends.filter((_, i) => p.pins[i].boardPin.startsWith("HUB-"));
    expect(hubEnds.length > 0).toBe(Boolean(hub));
    for (const e of hubEnds) expect(within(e.to, board, 0)).toBe(false);
  });
  it("never puts two wires on the same header pin", () => {
    const keys = new Set(ends.map((e) => e.to.map((v) => v.toFixed(2)).join(",")));
    expect(keys.size).toBe(ends.length);
  });
  it("starts each wire on its own part", () => {
    // The placer gives every part with wires a spot.
    for (const e of ends) {
      expect(placements.some((x) => x.partId === e.partId), e.partId).toBe(true);
      const box = placements.find((x) => x.partId === e.partId)!.box;
      for (let k = 0; k < 3; k++) {
        // A socket or a leg may stand a few millimetres out of the part itself.
        const out = hub ? 1e-6 : 5;
        expect(e.from[k]).toBeGreaterThanOrEqual(box.min[k] - out);
        expect(e.from[k]).toBeLessThanOrEqual(box.max[k] + out);
      }
    }
  });
});
