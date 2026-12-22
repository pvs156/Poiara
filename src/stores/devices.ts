/** The physical bots this browser has installed, and an install that did not finish. Owner: stream I. */
import { createLocalStore } from "./kit";
import { DevicesStateSchema, EMPTY_DEVICES, type DevicesState } from "@/devices/types";

export const DEVICES_KEY = "poiara.devices.v1";
export const useDevices = createLocalStore<DevicesState>({ key: DEVICES_KEY, schema: DevicesStateSchema, initial: EMPTY_DEVICES });
