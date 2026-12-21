import type { Placement, Vec3 } from "@/geometry/types";
import type { PinAssignment } from "@/model/project";
import type { PartId } from "@/model/ids";

export type WireEnd = { from: Vec3; to: Vec3; color: string; key: string; partId: PartId };

const PITCH = 2.54;
/** DevKitC-1 header rows sit 1.3 mm in from each long edge; pin tips point down. */
const ROW_INSET = 1.3;

/**
 * Where each wire starts (on its part, the point nearest the board) and ends (its own header pin
 * under the board). Power and ground use the left row, signals the right row, one pin per wire.
 */
export function wireEnds(pins: PinAssignment[], placements: Placement[]): WireEnd[] {
  const board = placements.find((p) => p.partId === "esp32s3-devkitc1");
  if (!board) return [];
  const b = board.box;
  const centre: Vec3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
  const hub = placements.find((p) => p.partId === "power-hub");
  let left = 0;
  let right = 0;
  let hubSlot = 0;
  return pins.map((a, i) => {
    const part = placements.find((p) => p.partId === a.partId);
    const box = part ? part.box : b;
    const from = [0, 1, 2].map((k) => Math.min(box.max[k], Math.max(box.min[k], centre[k]))) as Vec3;
    // Wires to the hub end on its header pins, spread along it, one slot each.
    if (hub && a.boardPin.startsWith("HUB-") && a.partId !== "power-hub") {
      const h = hub.box;
      const along = Math.min(h.max[1], h.min[1] + 3 + hubSlot++ * PITCH);
      const to: Vec3 = [Math.min(h.max[0], Math.max(h.min[0], from[0])), along, h.max[2]];
      return { from, to, color: a.color, key: `${a.partId}-${a.partPin}-${i}`, partId: a.partId };
    }
    // The hub's own wires start at the hub and end on the board's power row.
    const power = a.boardPin === "3V3" || a.boardPin === "5V" || a.boardPin === "GND";
    const slot = power ? left++ : right++;
    const to: Vec3 = [power ? b.min[0] + ROW_INSET : b.max[0] - ROW_INSET, b.min[1] + 6 + slot * PITCH, b.min[2]];
    return { from, to, color: a.color, key: `${a.partId}-${a.partPin}-${i}`, partId: a.partId };
  });
}
