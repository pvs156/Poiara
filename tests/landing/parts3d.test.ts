import { describe, it, expect } from "vitest";
import { wireEnds } from "@/ui/wireEnds";
import { heroProject, HERO_PARAMS } from "@/landing/meshData";
import { STYLES } from "@/geometry/styles";

const p = heroProject("rounded-cube");
const placements = STYLES["rounded-cube"].layout(p.parts, HERO_PARAMS);
const board = placements.find((x) => x.partId === "esp32s3-devkitc1")!.box;
const ends = wireEnds(p.pins, placements);

describe("wireEnds", () => {
  it("gives one wire per pin assignment, in its colour", () => {
    expect(ends).toHaveLength(p.pins.length);
    ends.forEach((e, i) => expect(e.color).toBe(p.pins[i].color));
  });
  it("lands every wire on the board", () => {
    for (const e of ends)
      for (let k = 0; k < 3; k++) {
        expect(e.to[k]).toBeGreaterThanOrEqual(board.min[k] - 2);
        expect(e.to[k]).toBeLessThanOrEqual(board.max[k] + 2);
      }
  });
  it("never puts two wires on the same header pin", () => {
    const keys = new Set(ends.map((e) => e.to.map((v) => v.toFixed(2)).join(",")));
    expect(keys.size).toBe(ends.length);
  });
  // Task 1 changed the screen; Task 5 rewrites this and removes the todo.
  it.todo("starts each wire on its own part");
});
