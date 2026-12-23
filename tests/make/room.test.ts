import { describe, expect, it } from "vitest";
import { roomOf } from "@/ui/make/room";
import { PLASTICS } from "@/model/plastics";

const lum = (c: string) => c.match(/\d+/g)!.map(Number).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
describe("the room behind the robot", () => {
  it("is pale for every plastic, so the robot stands out and words can be read", () => {
    for (const hex of Object.values(PLASTICS)) expect(lum(roomOf(hex).room), hex).toBeGreaterThan(205);
  });
  it("a white robot gets a room darker than itself and a dark button", () => {
    const r = roomOf(PLASTICS.white);
    expect(lum(r.room)).toBeLessThan(225);
    expect(r).toMatchObject({ tone: "#4a3f2b", toneInk: "#fff" });
  });
});
