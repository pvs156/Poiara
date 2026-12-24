/** Both ends of every wire of a bot made from the current parts, read off where its parts sit: for the wire planner and the 3D views. Pure. */
import { socketsFor } from "@/catalog/boardPins";
import type { PartId } from "@/model/ids";
import type { PinAssignment } from "@/model/project";
import type { AABB, Placement, Vec3 } from "../types";
import { BOARD, BUTTON, KIT_BOARD, KIT_BUTTON, KIT_BUZZER, KIT_SCREEN, PLUG, SCREEN } from "./layout";

/** Where the wire meets the pin, the way its plug points, and how far the plug reaches (0: soldered or screwed). */
export type End = { pin: Vec3; out: Vec3; plug: number; partId: PartId };

export const isKitPlaced = (placements: Placement[]): boolean => placements.some((p) => p.partId === KIT_BOARD);

export function kitSockets(pins: PinAssignment[], placements: Placement[]): { from: End; to: End }[] {
  const at = new Map(placements.map((p) => [p.partId, p.box]));
  const board = at.get(KIT_BOARD)!;
  const head = placements.some((p) => p.piece === "head");
  // A motor is only drawn (src/catalog/nodding.ts): its wires take what is left, or lie on the first pin of their kind.
  const order = [...pins.keys()].sort((a, b) => Number(pins[a].partId === "servo-sg90") - Number(pins[b].partId === "servo-sg90"));
  const sockets = socketsFor(order.map((i) => pins[i].boardPin));
  return pins.map((a, i) => {
    const s = sockets[order.indexOf(i)] ?? socketsFor([a.boardPin])[0] ?? { row: "GG" as const, n: 0 };
    const all = pins.filter((p) => p.partId === a.partId);
    return {
      from: partEnd(a.partId, all.indexOf(a), all.length, at.get(a.partId) ?? board, head),
      to: { pin: [(s.row === "5V" ? -1 : 1) * BOARD.row, board.max[1] - BOARD.first - s.n * BOARD.pitch, board.max[2] - BOARD.pins + PLUG.from], out: [0, 0, 1], plug: PLUG.length, partId: KIT_BOARD },
    };
  });
}

function partEnd(partId: PartId, i: number, n: number, b: AABB, head: boolean): End {
  const [cx, cy, cz] = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2);
  const off = (pitch: number) => (i - (n - 1) / 2) * pitch;
  switch (partId) {
    // Its socket is on the back, near the right edge, and its pins run from the top down.
    case KIT_SCREEN: return { pin: [cx + SCREEN.socketX[1], b.max[1] + SCREEN.behind / 2, cz - off(2)], out: [1, 0, 0], plug: SCREEN.plugX - SCREEN.socketX[1], partId };
    case KIT_BUTTON: return { pin: [cx + off(2), b.max[1], b.min[2] + BUTTON.pcb + 2.4], out: [0, 1, 0], plug: BUTTON.plug, partId };
    // Its legs stand off the wall.
    case KIT_BUZZER: return { pin: [b.max[0] + 1, cy + (head ? off(5) : 0), cz + (head ? 0 : off(5))], out: [1, 0, 0], plug: PLUG.length, partId };
    // Two rows of three. The board stands on its edge: its thin side says which way the pins point.
    case "mic-inmp441": {
      const row = i < 3 ? -3.75 : 3.75, along = ((i % 3) - 1) * 2.54;
      return b.max[1] - b.min[1] < 5
        ? { pin: [cx + row, b.max[1] + PLUG.from, cz + along], out: [0, 1, 0], plug: PLUG.length, partId }
        : { pin: [cx + row, cy + along, b.max[2] + PLUG.from], out: [0, 0, 1], plug: PLUG.length, partId };
    }
    // Its pins are at the end away from the back plate.
    case "amp-max98357a": return { pin: [cx + off(2.54), b.min[1] - 0.5, b.max[2] + 0.5], out: [0, -1, 0], plug: PLUG.length + 2, partId };
    case "servo-sg90": return { pin: [b.min[0] + 5 + off(2.54) / 2, b.max[1], cz], out: [0, 1, 0], plug: 0, partId };
    default: return { pin: [cx, cy, b.max[2]], out: [0, 0, 1], plug: 0, partId };
  }
}
