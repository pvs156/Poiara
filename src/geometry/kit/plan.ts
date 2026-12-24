/**
 * How a bot made from the current parts goes together, step by step, in the order of the guide (src/guide/kitSteps.ts has the
 * words; a test holds the two to the same order). `checkAssembly` (../assembly/check.ts) tries it on the real solids.
 */
import type { PieceName, PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import type { Plan, Screw, Step } from "../assembly/check";
import type { Thing } from "../assembly/shape";
import { bossPositions, piecesOf } from "../styles";
import type { Vec3 } from "../types";
import { at, BUTTON, CLAMP, clampFrame, DRAWER, HOLDER, KIT_BOARD, KIT_BUTTON, KIT_BUZZER, KIT_SCREEN, kitLayout, MIC, NECKED, neckScrews, SCREW_Z, SIDE_SCREWS } from "./layout";
import { kitThings, type Build } from "./things";
import { kitWires } from "./wires";

/** The steps that put something together, in the guide's order. */
export type KitStepId = "sound" | "screen" | "button" | "head-on" | "neck-on" | "board" | "wires" | "close";

const NAMES: Record<PieceName, string> = { body: "body", head: "head", neck: "neck piece", back: "back plate", pin: "pin", frame: "screen frame", "board-clamp": "board clamp", "screen-clamp": "screen clamp", "button-holder": "button holder" };

export function kitPlan(doc: ProjectDoc, pieces: Partial<Record<PieceName, ArrayLike<number>>>, build: Build & { wire?: number } = {}): Plan {
  const { styleId, params: p } = doc.shell;
  const k = kitLayout(styleId, doc.parts, p);
  const names = piecesOf(doc).filter((n) => n !== "frame");
  const things: Thing[] = [
    ...names.map((n): Thing => ({ id: n, name: NAMES[n], kind: "piece", shells: [pieces[n]!] })),
    ...kitThings(k, doc.pins, build),
  ];
  const steps: Step[] = [];
  const add = (s: Omit<Step, "id"> & { id: KitStepId }) => steps.push(s);
  /** Plugged in on the table, before the part goes anywhere. */
  const plugged = (id: KitStepId, plug: string, to: string) => add({ id, what: "The cable", move: plug, to, path: [[0, 0, 0]], held: "plug" });
  const clamp = (which: "board" | "screen"): Pick<Step, "held" | "screws"> => {
    const f = clampFrame(k, which);
    return { held: "screws", screws: [-CLAMP.x, CLAMP.x].map((x) => ({ through: `${which}-clamp`, into: which === "board" ? "back" : "body", seat: at(f, x, CLAMP.off, CLAMP.thick), dir: f.u.map((v) => -v || 0) as Vec3 })) };
  };
  const out = 60;

  // The sound parts and the microphone, each with its wires on, into their holders in the body.
  const holders: [PartId, string, string[], typeof k.speaker][] = [["speaker-28mm", "The speaker", [], k.speaker], [KIT_BUZZER, "The buzzer", ["buzzer-plug"], k.buzzer], ["mic-inmp441", "The microphone", ["mic-plug"], k.mic]];
  for (const [id, what, plugs, f] of holders) {
    if (!f) continue;
    for (const plug of plugs) plugged("sound", plug, id);
    const lift = id === "speaker-28mm" ? 11 : id === KIT_BUZZER ? 8.5 : 10;
    // In through the back, which is narrower than the room behind it where the body's corners are round; then to the wall.
    const mic = id === "mic-inmp441", side = Math.sign(f.o[0]);
    const dx = -side * Math.max(mic ? 2 * MIC.r + 5 : 10, Math.abs(f.o[0]) + (mic ? MIC.r : 0) - k.entry + 0.3);
    const far = 2 * k.hd + 40, low = 4.5;
    const path: Vec3[] = k.head ? [[dx, far, low], [dx, 0, low], [dx, 0, lift], [0, 0, lift], [0, 0, 0]] : [[dx, far, 0], [dx, lift, 0], [0, lift, 0], [0, 0, 0]];
    add({ id: "sound", what, move: id, to: "body", path, held: "glue" });
  }

  const b = k.button;
  const buttonScrews = (into: string): Screw[] => [-1, 1].map((s) => ({ through: KIT_BUTTON, into, seat: [b!.x + s * BUTTON.holeX, b!.y + BUTTON.holeY, b!.z + BUTTON.pcb], dir: [0, 0, -1] }));
  if (k.head) {
    if (k.button) plugged("button", "button-plug", KIT_BUTTON);
    if (k.button) add({ id: "button", what: "The button", move: KIT_BUTTON, to: "neck", path: [[0, 0, out], [0, 0, 0]], held: "screws", screws: buttonScrews("neck") });
    if (k.screen) plugged("screen", "screen-plug", KIT_SCREEN);
    if (k.screen) add({ id: "screen", what: "The screen", move: KIT_SCREEN, to: "neck", path: [[0, -out, 0], [0, 0, 0]], held: "later" });
    // The head is slid down over the neck piece, which stands in for it moving up.
    add({ id: "head-on", what: "The head", move: "head", to: "neck", path: [[0, 0, p.headHeight + 60], [0, 0, 0]], held: "screws", screws: [-1, 1].flatMap((s) => SIDE_SCREWS.map((y): Screw => ({ through: "head", into: "neck", seat: [s * k.hw, y, k.headZ[0] + SCREW_Z.neckTab], dir: [-s, 0, 0] }))) });
    add({ id: "neck-on", what: "The head on the body", move: "neck", to: "body", path: [[0, 0, out], [0, 0, 0]], held: "screws", screws: [-1, 1].map((s) => ({ through: "neck", into: "body", seat: [s * NECKED.screwX, NECKED.deep, k.top - 2 - neckScrews(p).down], dir: [0, -1, 0] })) });
  } else {
    const deep = 2 * k.hd + 40;
    if (k.screen) {
      plugged("screen", "screen-plug", KIT_SCREEN);
      add({ id: "screen", what: "The screen", move: KIT_SCREEN, to: "body", path: [[0, deep, 2.3], [0, 0, 2.3], [0, 0, 0]], held: "later" });
      add({ id: "screen", what: "The screen's clamp", move: "screen-clamp", to: "body", path: [[0, deep, 0], [0, 0, 0]], ...clamp("screen") });
    }
    if (k.button) {
      plugged("button", "button-plug", KIT_BUTTON);
      add({ id: "button", what: "The button", move: KIT_BUTTON, to: "button-holder", path: [[0, 0, out], [0, 0, 0]], held: "screws", screws: buttonScrews("button-holder") });
      add({ id: "button", what: "The button on its holder", move: "button-holder", to: "body", path: [[0, deep, -17], [0, 0, -17], [0, 0, 0]], held: "screws", screws: [-1, 1].map((s) => ({ through: "button-holder", into: "body", seat: [s * HOLDER.screwX, b!.y + HOLDER.earY[1], b!.z - HOLDER.screwDown], dir: [0, -1, 0] })) });
    }
  }

  add({ id: "board", what: "The board", move: KIT_BOARD, to: "back", path: [[0, -DRAWER.slide, 50], [0, -DRAWER.slide, 0], [0, 0, 0]], held: "later" });
  add({ id: "board", what: "The board's clamp", move: "board-clamp", to: "back", path: [[0, 0, 50], [0, 0, 0]], ...clamp("board") });
  if (things.some((t) => t.id === "plugs")) plugged("wires", "plugs", KIT_BOARD);
  if (k.amp) {
    plugged("board", "amp-plug", "amp-max98357a");
    add({ id: "wires", what: "The amplifier", move: "amp-max98357a", to: "back", path: [[0, -14, 60], [0, -14, 0], [0, 0, 0]], held: "glue" });
  }
  add({ id: "close", what: "The back plate", move: "back", to: "body", path: [[0, 120, 0], [0, 0, 0]], held: "screws", screws: bossPositions(p, false).map(([x, z]) => ({ through: "back", into: "body", seat: [x, k.hd, z + (k.head ? 0 : k.floor - 2)], dir: [0, -1, 0] })) });

  return { things, steps, ...kitWires(k, doc.pins, build.wire) };
}
