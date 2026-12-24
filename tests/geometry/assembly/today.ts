/**
 * The design as it was before the assembly check: the parts of the old list, in the old bodies, in the order and along the
 * paths of the old guide. Kept so that the check is known to find what was wrong with it.
 */
import { box, rodShell, type Thing } from "@/geometry/assembly/shape";
import type { Plan, Step } from "@/geometry/assembly/check";
import { buildSolids, toMesh } from "@/geometry/build";
import { placementsFor } from "@/geometry/fit";
import { bossPositions, POD, piecesOf, STYLES } from "@/geometry/styles";
import { newProject, type ProjectDoc } from "@/model/project";
import type { AABB } from "@/geometry/types";
import type { PartId, StyleId } from "@/model/ids";

const OLD: PartId[] = ["esp32s3-devkitc1", "ips-2.4-st7789", "buzzer-passive-12mm", "button-tact-12mm", "wires-dupont-ff-20", "screws-m2x8"];

export function oldDesign(styleId: StyleId): ProjectDoc {
  const p = newProject("a clock with an alarm");
  p.features = (["clock", "reminders", "alarm-sound", "dismiss-button"] as const).map((id) => ({ id, enabled: true }));
  p.parts = OLD.map((partId) => ({ partId, qty: 1, role: "" }));
  p.shell = { styleId, params: { ...STYLES[styleId].defaults } };
  return p;
}

const SHAPES: Partial<Record<PartId, (b: AABB) => Thing["shells"]>> = {
  // The board: its plate, what stands on it, and two rows of pins under it.
  "esp32s3-devkitc1": ({ min: a, max: b }) => {
    const z = a[2] + 8.5;
    return [box([a[0], a[1], z], [b[0], b[1], z + 1.6]), box([a[0] + 3, a[1] + 1, z + 1.6], [b[0] - 3, b[1], z + 4.8]), box([a[0] + 1, a[1] + 3, a[2]], [a[0] + 1.7, b[1] - 3, z]), box([b[0] - 1.7, a[1] + 3, a[2]], [b[0] - 1, b[1] - 3, z])];
  },
  // The screen, and the eight pins on its left edge pointing backwards.
  "ips-2.4-st7789": ({ min: a, max: b }) => [box(a, b), box([a[0] + 0.3, b[1], (a[2] + b[2]) / 2 - 10], [a[0] + 2.8, b[1] + 11, (a[2] + b[2]) / 2 + 10])],
  // The switch, and its round cap standing 5 mm over it.
  "button-tact-12mm": ({ min: a, max: b }) => [box(a, b), rodShell(2, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], 6, b[2] - 1, b[2] + 5)],
};

export function oldPlan(doc: ProjectDoc): Plan {
  const { styleId, params: p } = doc.shell;
  const s = STYLES[styleId];
  const solids = buildSolids(doc);
  const placements = placementsFor(doc);
  const things: Thing[] = [
    ...piecesOf(doc).filter((n) => n !== "frame").map((n): Thing => ({ id: n, name: n, kind: "piece", shells: [toMesh(solids[n]!).positions] })),
    ...placements.map((x): Thing => ({ id: x.partId, name: x.partId, kind: "part", shells: SHAPES[x.partId]?.(x.box) ?? [box(x.box.min, x.box.max)] })),
  ];
  const lid = s.nods ? 0 : POD.foot, hd = p.depth / 2;
  const holder = (id: PartId) => placements.find((x) => x.partId === id)!.piece;
  const steps: Step[] = [
    ...(s.nods ? [{ id: "prep", what: "The neck", move: "neck", to: "head", path: [[0, 0, -60], [0, 0, 0]], held: "screws", screws: [-1, 1].map((x) => ({ through: "head", into: "neck", seat: [(x * p.width) / 2, 0, s.headBottomZ(p) + 8], dir: [-x, 0, 0] })) } as Step] : []),
    { id: "board", what: "The board", move: "esp32s3-devkitc1", to: "body", path: [[0, 90, 0], [0, 0, 0]], held: "later" },
    { id: "display", what: "The screen", move: "ips-2.4-st7789", to: holder("ips-2.4-st7789"), path: s.nods ? [[0, 0, -90], [0, 0, 0]] : [[0, 130, 0], [0, 0, 0]], held: "shape" },
    { id: "buzzer", what: "The buzzer", move: "buzzer-passive-12mm", to: "body", path: [[20, 130, 0], [20, 0, 0], [0, 0, 0]], held: "glue" },
    { id: "button", what: "The button", move: "button-tact-12mm", to: holder("button-tact-12mm"), path: holder("button-tact-12mm") === "head" ? [[0, 0, -90], [0, 0, 0]] : [[0, 130, -20], [0, 0, -20], [0, 0, 0]], held: "shape" },
    ...(s.nods ? [{ id: "fixed-head", what: "The head", move: "neck", to: "body", path: [[0, 0, 60], [0, 0, 0]], held: "shape" } as Step] : []),
    { id: "close", what: "The back", move: "back", to: "body", path: [[0, 60, 0], [0, 0, 0]], held: "screws", screws: bossPositions(p, false).map(([x, z]) => ({ through: "back", into: "body", seat: [x, hd, z + lid], dir: [0, -1, 0] })) },
  ];
  return { things, steps };
}
