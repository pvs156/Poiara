/**
 * An install as the browser remembers it: pending from the first write until it succeeds, so an interrupted one can
 * be finished after a reload. Also what "Update or reinstall" and "Retry" install. Pure.
 */
import { designTimeZone } from "@/behavior/settings";
import { displayName, type LocalDesign } from "@/model/designs";
import type { ProjectDoc } from "@/model/project";
import { docOf, sameHardware } from "./hardware";
import type { DeviceRecord, DevicesState, PendingInstall } from "./types";

/** Before the first write. The backup also goes on the robot's record, if it has one: an unfinished install adds no robot. */
export function startInstall(s: DevicesState, pending: PendingInstall): DevicesState {
  const { mac, backup } = pending;
  return { devices: backup ? s.devices.map((d) => (d.mac === mac ? { ...d, backup } : d)) : s.devices, pending };
}

/**
 * What is still pending after an install on `mac` succeeded, given what was pending before it began: another robot's
 * unfinished install stays. One on a robot that could not be told apart (mac "") ends with any success.
 */
export const finishInstall = (before: PendingInstall | null, mac: string | null): PendingInstall | null => (before && before.mac && before.mac !== mac ? before : null);

export type InstallTarget = {
  doc: ProjectDoc;
  designId: string;
  designName: string;
  /** IANA zone for the design's settings. */
  timeZone: string;
  /** Only this robot. Without it: whichever is plugged in, unless that one has another design. */
  mac?: string;
  /** Whether the bot keeps its own name, time zone, blink and nod. Null: a robot in Devices does. */
  keep: boolean | null;
  /** The firmware version that was shown and confirmed. */
  version?: string;
};

export { docOf };

/** The design this robot already has, as it was installed: a newer draft could need other parts or wires. */
export function reinstallOf(r: DeviceRecord, browserZone: string): InstallTarget | null {
  if (!r.installed) return null;
  // Installed already: what stops a new build does not stop putting back what this robot runs.
  const doc = { ...docOf(r.installed.snapshot), installedAt: r.installed.at };
  // With a time zone of the robot's own, `zone` names that one, not the design's.
  const zone = (r.overrides.tz ? undefined : r.zone) ?? browserZone;
  return { doc, designId: r.designId ?? "", designName: r.designName ?? r.nickname, timeZone: designTimeZone(doc, zone), mac: r.mac, keep: true };
}

/** The version this device had before, or null: none is known, or it needs other parts, wires or prints. */
export function earlierOf(r: DeviceRecord, browserZone: string): InstallTarget | null {
  if (!r.installed || !r.previous || !sameHardware(r.previous.snapshot, r.installed.snapshot)) return null;
  return reinstallOf({ ...r, installed: r.previous }, browserZone);
}

/** The project as it is now, on this device. Null when that needs other parts, wires or prints: the build guide does those. */
export function currentOf(design: LocalDesign, r: DeviceRecord, browserZone: string): InstallTarget | null {
  if (!r.installed || !sameHardware(r.installed.snapshot, design.doc)) return null;
  return { doc: design.doc, designId: design.id, designName: displayName(design), timeZone: designTimeZone(design.doc, browserZone), mac: r.mac, keep: true };
}

/** The install that did not finish, again. Null when the design was not kept with it. */
export function retryOf(p: PendingInstall, browserZone: string): InstallTarget | null {
  if (!p.snapshot || !p.designId) return null;
  const doc = { ...docOf(p.snapshot), installedAt: p.startedAt }; // it was let through once
  return { doc, designId: p.designId, designName: p.designName ?? doc.prompt, timeZone: p.timeZone ?? designTimeZone(doc, browserZone), ...(p.mac && { mac: p.mac }), keep: p.keep ?? null };
}
