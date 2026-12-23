import { beforeAll, describe, expect, it } from "vitest";
import { checkAssembly } from "@/geometry/assembly/check";
import { loadCad } from "../../v1/e/mesh";
import { oldDesign, oldPlan } from "./today";

beforeAll(loadCad, 60000);

/** Why nobody could have put the old design together. */
describe("the design before the assembly check can't be put together", () => {
  it.each(["rounded-cube", "retro-tv", "pod"] as const)("%s", (s) => {
    const issues = checkAssembly(oldPlan(oldDesign(s)));
    const of = (step: string, code: string) => issues.filter((i) => i.step === step && i.code === code);
    // The stops behind the screen are in the way of the screen; the button drops out; nothing holds the board down.
    expect(of("display", "hits").length).toBeGreaterThan(0);
    expect(of("button", "loose").map((i) => i.message)).toContain("The button: nothing stops it from moving down.");
    expect(of("board", "loose").map((i) => i.message)).toContain("The board: in the finished bot nothing stops it from moving up.");
    // The neck only hangs in its opening.
    if (s !== "pod") expect(of("fixed-head", "loose").length).toBeGreaterThanOrEqual(4);
  }, 120000);
});
