import type { Placement, Vec3 } from "@/geometry/types";
import type { PinAssignment } from "@/model/project";
import { isKitPlaced, kitSockets } from "@/geometry/kit/sockets";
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
  if (isKitPlaced(placements)) return kitSockets(pins, placements).map((w, i) => ({ from: w.from.pin, to: w.to.pin, color: pins[i].color, key: `${pins[i].partId}-${pins[i].partPin}-${i}`, partId: pins[i].partId }));
  const board = placements.find((p) => p.partId === "esp32s3-devkitc1");
  if (!board) return [];
  const b = board.box;
  const centre: Vec3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
  const hub = placements.find((p) => p.partId === "power-hub")?.box;
  const RAIL_ROW: Record<string, number> = { "5V": 0, "3V3": 1, GND: 2 };
  const hubSlot: Record<string, number> = {};
  let left = 0;
  let right = 0;
  return pins.map((a, i) => {
    const part = placements.find((p) => p.partId === a.partId);
    const box = part ? part.box : b;
    const from = [0, 1, 2].map((k) => Math.min(box.max[k], Math.max(box.min[k], centre[k]))) as Vec3;
    // Power and ground for the parts: the hub's header row for that rail, one pin per wire (screw-terminal inputs at the far end).
    if (hub && a.boardPin.startsWith("HUB-")) {
      const input = a.boardPin.endsWith("_IN");
      const rail = a.boardPin.slice(4).replace("_IN", "");
      const n = (hubSlot[a.boardPin] = (hubSlot[a.boardPin] ?? -1) + 1);
      const x = input ? hub.max[0] - 3 : hub.min[0] + 3 + n * PITCH;
      const y = hub.min[1] + ((RAIL_ROW[rail] ?? 0) + 1) * ((hub.max[1] - hub.min[1]) / 4);
      const to: Vec3 = [Math.min(hub.max[0], x), y, hub.max[2]];
      return { from, to, color: a.color, key: `${a.partId}-${a.partPin}-${i}`, partId: a.partId };
    }
    const power = a.boardPin === "3V3" || a.boardPin === "5V" || a.boardPin === "GND";
    const slot = power ? left++ : right++;
    const to: Vec3 = [power ? b.min[0] + ROW_INSET : b.max[0] - ROW_INSET, b.min[1] + 6 + slot * PITCH, b.min[2]];
    return { from, to, color: a.color, key: `${a.partId}-${a.partPin}-${i}`, partId: a.partId };
  });
}
