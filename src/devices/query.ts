/** Looking up robots. Pure. Owner: stream I. */
import type { DeviceRecord } from "./types";

/** The robot this design was last installed on, or null. Two robots can hold the same design: the latest install wins. */
export function deviceForDesign(devices: DeviceRecord[], designId: string): DeviceRecord | null {
  let best: DeviceRecord | null = null;
  for (const d of devices) if (d.designId === designId && (!best || (d.installed?.at ?? "") > (best.installed?.at ?? ""))) best = d;
  return best;
}
