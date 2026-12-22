/** Looking up robots. Pure. Owner: stream I. This first version knows none. */
import type { DeviceRecord } from "./types";

/** The robot this design was last installed on, or null. */
export const deviceForDesign: (devices: DeviceRecord[], designId: string) => DeviceRecord | null = () => null;
