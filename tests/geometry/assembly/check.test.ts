/** The assembly check itself, on solids simple enough to work out by hand. */
import { describe, expect, it } from "vitest";
import { box, rodShell, type Thing } from "@/geometry/assembly/shape";
import { checkAssembly, type Plan, type Step } from "@/geometry/assembly/check";
import type { Vec3 } from "@/geometry/types";

const thing = (id: string, ...shells: Thing["shells"]): Thing => ({ id, name: id, kind: "part", shells });
/** A tray, open at the top: 20 × 20 inside, walls 2 thick and 10 high. */
const tray = thing("tray", box([-12, -12, 0], [12, 12, 2]), box([-12, -12, 0], [-10, 12, 10]), box([10, -12, 0], [12, 12, 10]), box([-12, -12, 0], [12, -10, 10]), box([-12, 10, 0], [12, 12, 10]));
const block = (id = "block") => thing(id, box([-9.7, -9.7, 2], [9.7, 9.7, 8]));
const put = (path: Vec3[], extra: Partial<Step> = {}): Step => ({ id: "put", what: "The block", move: "block", to: "tray", path, held: "glue", ...extra });
const codes = (p: Plan) => checkAssembly(p).map((i) => i.code);

describe("the assembly check", () => {
  it("passes a block dropped into a tray and glued", () => expect(checkAssembly({ things: [tray, block()], steps: [put([[0, 0, 40], [0, 0, 0]])] })).toEqual([]));
  it("sees a block pushed through the tray's wall", () => expect(codes({ things: [tray, block()], steps: [put([[40, 0, 0], [0, 0, 0]])] })).toContain("hits"));
  it("sees it on the second leg of its way too", () => {
    const steps = [put([[40, 0, 40], [40, 0, 0], [0, 0, 0]])];
    expect(codes({ things: [tray, block()], steps })).toContain("hits");
    expect(codes({ things: [tray, block()], steps: [put([[40, 0, 40], [0, 0, 40], [0, 0, 0]])] })).toEqual([]);
  });
  it("sees a block that is too wide", () => expect(codes({ things: [tray, thing("block", box([-10.8, -9, 2], [10.8, 9, 8]))], steps: [put([[0, 0, 40], [0, 0, 0]])] })).toEqual(expect.arrayContaining(["hits", "overlaps"])));
  it("says which way a part with nothing to hold it can fall", () => {
    const issues = checkAssembly({ things: [tray, block()], steps: [put([[0, 0, 40], [0, 0, 0]], { held: "shape" })] });
    expect(issues.map((i) => i.message)).toEqual(["The block: nothing stops it from moving up."]);
  });
  it("knows a part no step puts in", () => expect(codes({ things: [tray, block()], steps: [] })).toContain("never-joined"));
  it("keeps what is joined in the way of the next part", () => {
    const steps = [put([[0, 0, 40], [0, 0, 0]]), { ...put([[0, 0, 40], [0, 0, 0]]), id: "second", move: "second" }];
    expect(checkAssembly({ things: [tray, block(), block("second")], steps }).filter((i) => i.step === "second").map((i) => i.code)).toContain("hits");
  });
});

describe("a screw", () => {
  // A 3 mm lid with two 2.4 mm holes on a 10 mm block with two pilot holes: solids made of boxes round square holes.
  const holed = (id: string, z0: number, z1: number, half: number): Thing =>
    thing(id, box([-20, -6, z0], [-10 - half, 6, z1]), box([-10 + half, -6, z0], [10 - half, 6, z1]), box([10 + half, -6, z0], [20, 6, z1]), ...[-10, 10].flatMap((x) => [box([x - half, -6, z0], [x + half, -half, z1]), box([x - half, half, z0], [x + half, 6, z1])]));
  const base = holed("base", 0, 10, 0.9), lid = holed("lid", 10, 13, 1.2);
  const step = (screws: Step["screws"]): Step => ({ id: "lid", what: "The lid", move: "lid", to: "base", path: [[0, 0, 30], [0, 0, 0]], held: "screws", screws });
  const at = (x: number, z = 13) => ({ through: "lid", into: "base", seat: [x, 0, z] as Vec3, dir: [0, 0, -1] as Vec3 });
  it("holds when it goes through one piece and bites in the other", () => expect(checkAssembly({ things: [base, lid], steps: [step([at(-10), at(10)])] })).toEqual([]));
  it("needs a hole", () => expect(codes({ things: [base, lid], steps: [step([at(-5), at(10)])] })).toEqual(expect.arrayContaining(["screw-no-seat", "screw-no-bite"])));
  it("needs enough plastic", () => expect(codes({ things: [holed("base", 7.5, 10, 0.9), lid], steps: [step([at(-10), at(10)])] })).toContain("screw-no-bite"));
  it("needs room for the screwdriver", () => {
    const shelf = thing("shelf", box([-20, -20, 40], [0, 20, 42]), box([-24, -20, 0], [-21, 20, 42]));
    const issues = codes({ things: [base, lid, shelf], steps: [{ ...step([]), move: "shelf", id: "shelf", path: [[-80, 0, 0], [0, 0, 0]], held: "later" }, { ...step([at(-10), at(10)]), path: [[0, 30, 0], [0, 0, 0]] }] });
    expect(issues).toContain("no-screwdriver");
  });
});

describe("a plug and its wire", () => {
  const pin = thing("board", box([-10, -10, 0], [10, 10, 2]));
  const wall = thing("wall", box([-10, 12, 0], [10, 14, 40]));
  const steps: Step[] = [{ id: "wire", what: "The board", move: "board", to: "wall", path: [[0, 0, 60], [0, 0, 0]], held: "later" }];
  const plug = (y: number, pose: Vec3 = [0, 0, 0]) => ({ step: "wire", name: "VCC", on: "board", from: "wall", at: [0, y, 2] as Vec3, out: [0, 0, 1] as Vec3, pose });
  const only = (p: Plan) => codes(p).filter((c) => c === "no-hand" || c === "short-wire");
  it("needs room for a hand", () => {
    expect(only({ things: [pin, wall], steps, plugs: [plug(9)] })).toEqual(["no-hand"]);
    expect(only({ things: [pin, wall], steps, plugs: [plug(-5)] })).toEqual([]);
    expect(only({ things: [pin, wall], steps, plugs: [plug(9, [0, -30, 0])] })).toEqual([]);
  });
  it("must reach", () => {
    const wire = (length: number) => ({ step: "wire", name: "VCC", from: { on: "wall", at: [0, 12, 30] as Vec3 }, to: { on: "board", at: [0, 0, 2] as Vec3 }, pose: [0, -100, 0] as Vec3, length });
    expect(only({ things: [pin, wall], steps, wires: [wire(200)] })).toEqual([]);
    expect(only({ things: [pin, wall], steps, wires: [wire(120)] })).toEqual(["short-wire"]);
  });
});

it("a rod is as thick as it says", () => {
  const rod = thing("rod", rodShell(2, [0, 0], 5, 0, 10));
  const issues = codes({ things: [rod, thing("side", box([4.6, -3, 0], [8, 3, 10]))], steps: [{ id: "a", what: "a", move: "rod", to: "side", path: [[0, 0, 0]], held: "later" }] });
  expect(issues).toContain("overlaps");
});
