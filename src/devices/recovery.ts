/**
 * An install as the browser remembers it: pending from the first write until it succeeds, so an interrupted one can
 * be finished after a reload. Also what "Update or reinstall" and "Retry" install. Pure.
 */
import { designTimeZone } from "@/behavior/settings";
import { newProject, type ProjectDoc } from "@/model/project";
import type { DesignSnapshot } from "@/model/v1/revision";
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
  /** Whether the bot keeps its own name, time zone, blink and nod. Null: a robot in My robots does. */
  keep: boolean | null;
  /** The firmware version that was shown and confirmed. */
  version?: string;
};

/** A design to install from a stored copy of its design fields. */
export const docOf = (s: DesignSnapshot): ProjectDoc => ({ ...newProject(s.prompt), ...s, layout: s.layout ?? "zones" });

/** The design this robot already has, as it was installed: a newer draft could need other parts or wires. */
export function reinstallOf(r: DeviceRecord, browserZone: string): InstallTarget | null {
  if (!r.installed) return null;
  const doc = docOf(r.installed.snapshot);
  // With a time zone of the robot's own, `zone` names that one, not the design's.
  const zone = (r.overrides.tz ? undefined : r.zone) ?? browserZone;
  return { doc, designId: r.designId ?? "", designName: r.designName ?? r.nickname, timeZone: designTimeZone(doc, zone), mac: r.mac, keep: true };
}

/** The install that did not finish, again. Null when the design was not kept with it. */
export function retryOf(p: PendingInstall, browserZone: string): InstallTarget | null {
  if (!p.snapshot || !p.designId) return null;
  const doc = docOf(p.snapshot);
  return { doc, designId: p.designId, designName: p.designName ?? doc.prompt, timeZone: p.timeZone ?? designTimeZone(doc, browserZone), ...(p.mac && { mac: p.mac }), keep: p.keep ?? null };
}
