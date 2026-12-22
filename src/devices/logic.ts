/**
 * Robot records: what happens to them on an install, a USB check, a change and a removal, and what may be said about
 * them. Pure. Every function returns a new list and never changes a record in place.
 */
import type { BotSettings } from "@/firmware/settings";
import type { DesignSnapshot } from "@/model/v1/revision";
import { EDITABLE_FIELDS, editableDiff, editableOf, fitChanges, fitName, sameValue, type Editable, type FieldChange } from "./fields";
import type { DeviceOverrides, DeviceRecord, StoredSettings } from "./types";

export { fitName };

/** The last four characters of the MAC: also on the robot's screen, its page and in its address. */
export const suffixOf = (mac: string): string => mac.slice(-4);
/** The robot's own address on the network, or null when its firmware does not have one. */
export const addressOf = (r: DeviceRecord): string | null => (r.ownAddress ? `poiara-${suffixOf(r.mac).toLowerCase()}.local` : null);

export const CONNECTED = "Connected over USB right now.";
export const NOT_CONNECTED = "Not connected. Showing what was last installed or read.";
/** `liveMac` is the robot that answered on the open USB link, or null. A connection is never inferred from anything else. */
export const statusText = (r: DeviceRecord, liveMac: string | null): string => (liveMac === r.mac ? CONNECTED : NOT_CONNECTED);

/** The robot's own word when it has given it since the last install, else what was installed from here. */
export function firmwareOf(r: DeviceRecord): { version: string; source: "robot" | "install" } | null {
  if (r.reportedFirmware) return { version: r.reportedFirmware, source: "robot" };
  return r.installed ? { version: r.installed.firmwareVersion, source: "install" } : null;
}

export const UNKNOWN_VERSION = "unknown or custom build";
/** The version the robot runs, and who says so. `said` is what it answered just now over USB, or null. */
export function installedVersion(r: DeviceRecord, said: string | null): string {
  if (said) return `${said} (the robot said so)`;
  const known = firmwareOf(r);
  return known ? `${known.version} (from this browser's record)` : UNKNOWN_VERSION;
}

/** Settings as they may be kept in the browser: without the device key and the server. */
export function storedSettings(s: BotSettings | StoredSettings): StoredSettings {
  const out: Record<string, unknown> = { ...s };
  delete out.device;
  delete out.server;
  return out as StoredSettings;
}

export const findDevice = (list: DeviceRecord[], mac: string): DeviceRecord | null => list.find((d) => d.mac === mac) ?? null;
/** The robot that is plugged in is not the one that was meant. `meant` is that one's name and suffix. */
export function wrongRobot(list: DeviceRecord[], mac: string, meant: string): string {
  const known = findDevice(list, mac);
  return known ? `The robot plugged in is ${known.nickname} (${suffixOf(mac)}), not ${meant}.` : `The robot plugged in (${suffixOf(mac)}) is not ${meant}.`;
}
/** The robot that is plugged in was last installed with another design than `designName`, which would replace it. */
export const otherDesign = (r: DeviceRecord, designName: string): string =>
  `The robot plugged in is ${r.nickname} (${suffixOf(r.mac)}). ${r.installed ? "This browser last installed another design on it" : "It is linked to another project in this browser"}${r.designName ? `: ${r.designName}` : ""}. Installing ${designName} replaces that design, and it only works if the robot is wired for ${designName}. If you meant another robot, plug that one in and install again.`;
/** Replaces the record with this MAC where it is, or puts a new one first. */
export const upsertDevice = (list: DeviceRecord[], r: DeviceRecord): DeviceRecord[] => (findDevice(list, r.mac) ? list.map((d) => (d.mac === r.mac ? r : d)) : [r, ...list]);
export const removeDevice = (list: DeviceRecord[], mac: string): DeviceRecord[] => list.filter((d) => d.mac !== mac);
const update = (list: DeviceRecord[], mac: string, fn: (r: DeviceRecord) => DeviceRecord): DeviceRecord[] => list.map((d) => (d.mac === mac ? fn(d) : d));

const blank = (mac: string): DeviceRecord => ({ mac, nickname: `Robot ${suffixOf(mac)}`, designId: null, installed: null, overrides: {}, backup: null, lastContactAt: null, lastRead: null });

export type InstallFacts = {
  mac: string;
  designId: string;
  designName: string;
  revision: string;
  /** The design as it was when Install was pressed. */
  snapshot: DesignSnapshot;
  settings: BotSettings | StoredSettings;
  firmwareVersion: string;
  at: string;
  /** The zone the settings' rule came from (IANA). */
  timeZone?: string;
  ownAddress: boolean;
  /** Which of name, time zone, blink and nod are the robot's own from now on. Without it: the ones it had. */
  own?: DeviceOverrides;
  /** The settings found on it before the write. Null: none were found, and an older backup stays. */
  backup?: StoredSettings | null;
};

/** After an install that succeeded. What the robot was read as before no longer holds, so it is dropped. */
export function recordInstall(list: DeviceRecord[], i: InstallFacts): DeviceRecord[] {
  const before = findDevice(list, i.mac) ?? blank(i.mac);
  const settings = storedSettings(i.settings);
  const overrides = i.own ?? before.overrides;
  const was = before.installed;
  const previous = before.designId !== i.designId ? undefined : was && was.revision !== i.revision ? was : before.previous;
  return upsertDevice(list, {
    ...before,
    previous,
    overrides,
    backup: i.backup ? { settings: i.backup, at: i.at } : before.backup,
    nickname: settings.name,
    designId: i.designId,
    designName: i.designName,
    installed: { revision: i.revision, snapshot: i.snapshot, settings, firmwareVersion: i.firmwareVersion, at: i.at },
    lastContactAt: i.at,
    lastRead: null,
    // The robot's own zone keeps its label; otherwise the rule came from this one.
    zone: overrides.tz ? before.zone : i.timeZone,
    ownAddress: i.ownAddress,
    reportedFirmware: undefined,
  });
}

/** What a robot said over USB. `settings` is null when it answered hello but could not give its settings. */
export type Contact = { mac: string; at: string; fw: string; settings: BotSettings | StoredSettings | null };

const contacted = (r: DeviceRecord, c: Contact): DeviceRecord => {
  const settings = c.settings && storedSettings(c.settings);
  return {
    ...r,
    // With nothing installed from here and no name given here, the robot's own name is the only one there is.
    nickname: settings && !r.installed && !r.overrides.name ? settings.name : r.nickname,
    lastContactAt: c.at,
    lastRead: settings ? { settings, at: c.at } : r.lastRead,
    reportedFirmware: c.fw,
    // The same firmware brought settings.get and the robot's own address.
    ownAddress: settings ? true : r.ownAddress,
  };
};

/** After a USB check of a robot in the list. A robot that is not in the list is never added by this. */
export const recordContact = (list: DeviceRecord[], c: Contact): DeviceRecord[] => update(list, c.mac, (r) => contacted(r, c));
/** "Add it to Devices": a robot installed elsewhere. Nothing is claimed about what is installed on it. */
export const addRobot = (list: DeviceRecord[], c: Contact): DeviceRecord[] => (findDevice(list, c.mac) ? recordContact(list, c) : upsertDevice(list, contacted(blank(c.mac), c)));

/**
 * The person says which project a device from another browser belongs to. Nothing is claimed about the version on it,
 * and a device installed from here keeps the project it was installed with.
 */
export const linkDevice = (list: DeviceRecord[], mac: string, designId: string, designName: string): DeviceRecord[] => update(list, mac, (r) => (r.installed ? r : { ...r, designId, designName }));

/** What the robot should hold as far as this browser knows: what was installed, with its own values on top. */
export function expectedSettings(r: DeviceRecord): Editable | null {
  if (!r.installed) return null;
  const { name, tz, blink, nod } = r.overrides;
  const base = editableOf(r.installed.settings);
  return { name: name ?? base.name, tz: tz ?? base.tz, blink: blink ?? base.blink, nod: nod ?? base.nod };
}

/** "Changed on the robot since install": the last reading against what this browser put there, field by field. */
export function changedOnRobot(r: DeviceRecord): FieldChange[] {
  const expected = expectedSettings(r);
  return expected && r.lastRead ? editableDiff(expected, editableOf(r.lastRead.settings), { from: r.zone, to: r.zone }) : [];
}

const pick = (from: Editable, fields: string[]): Partial<Editable> => Object.fromEntries(EDITABLE_FIELDS.filter((f) => fields.includes(f)).map((f) => [f, from[f]]));

/** The robot's own values, which an install that keeps them leaves alone: those kept here before, and those the last reading shows were changed on it. */
export function ownOf(r: DeviceRecord): DeviceOverrides {
  return { ...r.overrides, ...(r.lastRead && pick(editableOf(r.lastRead.settings), changedOnRobot(r).map((c) => c.field))) };
}

/** "Keep the robot's values": they become its own, so the next install keeps them. Nothing is sent. */
export function keepRobotValues(r: DeviceRecord): DeviceRecord {
  if (!r.lastRead) return r;
  const kept = pick(editableOf(r.lastRead.settings), changedOnRobot(r).map((c) => c.field));
  return { ...r, overrides: { ...r.overrides, ...kept }, nickname: kept.name ?? r.nickname };
}

/** "Replace them": what to send to the robot to undo its changes. */
export function replaceValues(r: DeviceRecord): Partial<Editable> {
  const expected = expectedSettings(r);
  return expected ? pick(expected, changedOnRobot(r).map((c) => c.field)) : {};
}

/** After the robot confirmed new settings. They are its own from now on; what was installed stays as it was. */
export function recordApplied(list: DeviceRecord[], mac: string, values: Partial<Editable>, at: string, zone?: string): DeviceRecord[] {
  return update(list, mac, (r) => {
    const v = fitChanges(values);
    const overrides: Partial<Editable> = { ...r.overrides };
    const base = r.installed && editableOf(r.installed.settings);
    for (const f of EDITABLE_FIELDS) {
      const value = v[f];
      if (value === undefined) continue;
      // Putting an installed value back is not a choice to pin, unless this field was already the robot's own.
      if (r.overrides[f] === undefined && base && sameValue(f, value, base[f])) continue;
      Object.assign(overrides, { [f]: value });
    }
    return {
      ...r,
      overrides,
      nickname: v.name ?? r.nickname,
      zone: v.tz !== undefined && zone ? zone : r.zone,
      lastContactAt: at,
      lastRead: r.lastRead ? { settings: { ...r.lastRead.settings, ...v }, at } : null,
    };
  });
}
