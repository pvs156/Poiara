/** The physical bots this browser has installed, and an install that did not finish. Owner: stream I. */
import { createLocalStore } from "./kit";
import { DevicesStateSchema, EMPTY_DEVICES, type DevicesState } from "@/devices/types";

export const DEVICES_KEY = "poiara.devices.v1";
export const useDevices = createLocalStore<DevicesState>({ key: DEVICES_KEY, schema: DevicesStateSchema, initial: EMPTY_DEVICES });

/** The design's id changed: the robots installed with it, and an install of it that did not finish, follow. */
export function moveDevices(from: string, to: string): void {
  const { data, setData } = useDevices.getState();
  const { devices, pending } = data;
  if (pending?.designId !== from && !devices.some((d) => d.designId === from)) return;
  setData({
    devices: devices.map((d) => (d.designId === from ? { ...d, designId: to } : d)),
    pending: pending?.designId === from ? { ...pending, designId: to } : pending,
  });
}
