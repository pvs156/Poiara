/** Robots and settings for stream I's tests. */
import { fitName, recordInstall, storedSettings } from "@/devices/logic";
import type { DeviceRecord, StoredSettings } from "@/devices/types";
import { settingsFor } from "@/firmware/settings";
import { designSnapshot, revisionOf } from "@/model/v1/revision";
import type { ProjectDoc } from "@/model/project";
import { designWith } from "../_kit/docs";

export const MAC_A = "A0B1C2D3E4F5";
export const MAC_B = "A0B1C2D30A1B";
export const AT = "2026-12-21T10:00:00.000Z";
export const LATER = "2026-12-22T10:00:00.000Z";
export const NYC = "EST5EDT,M3.2.0,M11.1.0";
export const LONDON = "GMT0BST,M3.5.0/1,M10.5.0";
export const KEY = "K".repeat(43);

export const POD: ProjectDoc = { ...designWith(["clock", "face"], "pod", "a pod clock"), layout: "zones" };
export const NODDER: ProjectDoc = { ...designWith(["clock", "face", "nod"], "rounded-cube", "a nodding bot"), layout: "zones" };

/** What an install of `doc` leaves on a robot, as the browser keeps it. */
export const settingsOf = (doc: ProjectDoc, name = "Clocky", tz = NYC): StoredSettings => storedSettings(settingsFor(doc, { name: fitName(name), tz }));

/** A robot installed with `doc`. */
export function robot(mac = MAC_A, doc: ProjectDoc = POD, over: Partial<DeviceRecord> = {}): DeviceRecord {
  const name = over.nickname ?? "Clocky";
  const [r] = recordInstall([], { mac, designId: "d-1", designName: name, revision: revisionOf(doc), snapshot: designSnapshot(doc), settings: settingsOf(doc, name), firmwareVersion: "abc1234", at: AT, timeZone: "America/New_York", ownAddress: true });
  return { ...r, ...over };
}
