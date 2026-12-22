/** A project and the devices it is on: the exact revision on each, and what the project has that it does not. Pure. */
import { behaviorHash } from "@/behavior/image";
import { describeAction } from "@/behavior/describe";
import { sayRule, sayWhen } from "@/behavior/say";
import { settingsFor } from "@/firmware/settings";
import { diffVersions } from "@/history/diff";
import { canonical } from "@/history/version";
import { displayName, type LocalDesign } from "@/model/designs";
import type { ProjectDoc } from "@/model/project";
import type { Rule } from "@/model/v1/behavior";
import { designSnapshot } from "@/model/v1/revision";
import { sameHardware } from "./hardware";
import { pendingFor, type PendingChange } from "./pending";
import type { DeviceRecord, PendingInstall, StoredSettings } from "./types";

export { sameHardware };

/**
 * What may be said about the version on a device. installed: the one this browser put there. unfinished: the last
 * install broke, so nobody knows. other: the device's own reading says it is not the recorded one. unknown: nothing
 * was installed from here.
 */
export type InstallState = "installed" | "unfinished" | "other" | "unknown";
export type ProjectInstall = {
  record: DeviceRecord;
  state: InstallState;
  /** What was last installed from this browser. Null unless `state` is "installed". */
  revision: string | null;
  at: string | null;
  changes: PendingChange[];
  /** Installing the project needs no new parts, wires or prints. False when that is not known. */
  hardwareSame: boolean;
  /** "1 change to install, hardware unchanged". */
  summary: string;
};

const doing = (r: Rule) => r.do.map(describeAction).join(", ");

/** What changed in one rule: the one thing that did, or the whole rule when several did. */
function ruleLine(was: Rule, now: Rule): Omit<PendingChange, "field" | "kind"> {
  const when = [sayWhen(was.when), sayWhen(now.when)];
  const does = [doing(was), doing(now)];
  const on = (r: Rule) => (r.on ? "on" : "off");
  const differs = [was.on !== now.on, when[0] !== when[1], does[0] !== does[1]];
  if (differs.filter(Boolean).length === 1) {
    if (differs[0]) return { label: sayRule(now), from: on(was), to: on(now) };
    if (differs[1]) return { label: sayRule(now), from: when[0], to: when[1] };
    const said = [sayRule(was), sayRule(now)];
    return { label: `Rule ${when[0]}`, ...(said[0] === said[1] ? { from: does[0], to: does[1] } : { from: said[0], to: said[1] }) };
  }
  const all = (r: Rule) => `${sayRule(r)} ${sayWhen(r.when)} (${on(r)})`;
  return { label: "Rule", from: all(was), to: all(now) };
}

/** pendingFor, with the changed rules one by one: "2 rules, edited" does not say what the bot will do. */
export function changesFor(draft: ProjectDoc, record: DeviceRecord, here: { name?: string; timeZone?: string }): PendingChange[] {
  const pending = pendingFor(draft, record, here);
  const was = record.installed?.snapshot;
  // Only the design is compared here, so the prices saved with a version don't matter.
  if (!was || !diffVersions({ snapshot: was, partsCents: 0 }, { snapshot: designSnapshot(draft), partsCents: 0 }).behavior) return pending;
  const before = new Map((was.behavior?.rules ?? []).map((r) => [r.id, r]));
  const now = draft.behavior?.rules ?? [];
  const rules: PendingChange[] = [];
  for (const r of now) {
    const old = before.get(r.id);
    const line = !old ? { label: sayRule(r), from: "not on it", to: sayWhen(r.when) } : canonical(old) !== canonical(r) ? ruleLine(old, r) : null;
    if (line) rules.push({ field: `rule.${r.id}`, ...line, kind: "install" });
  }
  for (const r of before.values()) if (!now.some((x) => x.id === r.id)) rules.push({ field: `rule.${r.id}`, label: sayRule(r), from: sayWhen(r.when), to: "removed", kind: "install" });
  return rules.length ? pending.flatMap((c) => (c.field === "behavior.rules" ? rules : [c])) : pending;
}

function summaryOf(changes: PendingChange[], hardwareSame: boolean): string {
  if (!changes.length) return "Nothing to install";
  const n = `${changes.length} ${changes.length === 1 ? "change" : "changes"} to install`;
  if (hardwareSame) return `${n}, hardware unchanged`;
  const k = changes.filter((c) => c.kind === "rebuild").length;
  return k ? `${n}, ${k} ${k === 1 ? "needs" : "need"} rewiring or reprinting` : `${n}, check the build guide first`;
}

export type Differing = "features" | "pins" | "screen settings" | "rules";
type Compared = Pick<StoredSettings, "features" | "pins" | "display" | "beh">;
/** The pins of what is fitted: the bot leaves out a screen, amplifier or microphone without pins. */
const fittedPins = ({ tft, amp, mic, ...pins }: StoredSettings["pins"]) => canonical({ ...pins, ...(tft && tft.sck >= 0 && { tft }), ...(amp && amp.bclk >= 0 && { amp }), ...(mic && mic.sck >= 0 && { mic }) });

/**
 * What a device's own reading has different from the settings it should have. The first firmware that could be read
 * did not report rules, so without any in the reading they are not compared; nor is a screen that isn't named.
 */
export function readingDiffers(wants: Compared, has: Compared): Differing[] {
  const out: Differing[] = [];
  if (canonical([...wants.features].sort()) !== canonical([...has.features].sort())) out.push("features");
  if (fittedPins(wants.pins) !== fittedPins(has.pins)) out.push("pins");
  if (wants.display && has.display && wants.display !== has.display) out.push("screen settings");
  if (has.beh && behaviorHash(wants.beh) !== behaviorHash(has.beh)) out.push("rules");
  return out;
}

/** What the last reading contradicts in the install recorded here. A reading from before that install says nothing about it. */
export function contradicted({ installed, lastRead }: DeviceRecord): Differing[] {
  return installed && lastRead && lastRead.at >= installed.at ? readingDiffers(installed.settings, lastRead.settings) : [];
}

/** `pending`: the install that did not finish, if any. With mac "" it could have been on any device. */
export function stateOf(record: DeviceRecord, pending: PendingInstall | null): InstallState {
  if (pending && (!pending.mac || pending.mac === record.mac)) return "unfinished";
  if (!record.installed) return "unknown";
  return contradicted(record).length ? "other" : "installed";
}

export const STATE_TEXT: Record<Exclude<InstallState, "installed">, string> = {
  unfinished: "Last install did not finish. What is on it is not known",
  other: "It has another version than the one this browser installed",
  unknown: "Installed version not known in this browser",
};

/** Every device this project is on, the latest install first. `unfinished`: the install that did not finish, if any. */
export function installsOf(design: LocalDesign, devices: DeviceRecord[], timeZone: string, unfinished: PendingInstall | null = null): ProjectInstall[] {
  return devices
    .filter((d) => d.designId === design.id)
    .map((record): ProjectInstall => {
      const { installed } = record;
      const state = stateOf(record, unfinished);
      if (state !== "installed" || !installed) return { record, state, revision: null, at: null, changes: [], hardwareSame: false, summary: STATE_TEXT[state === "installed" ? "unknown" : state] };
      const changes = changesFor(design.doc, record, { name: displayName(design), timeZone });
      const hardwareSame = sameHardware(installed.snapshot, design.doc);
      return { record, state, revision: installed.revision, at: installed.at, changes, hardwareSame, summary: summaryOf(changes, hardwareSame) };
    })
    .sort((a, b) => ((a.at ?? "") < (b.at ?? "") ? 1 : -1));
}

/**
 * Does the device, as last read over USB, run what this project would install? Its features, pins and rules are
 * compared. It can't say its body sizes, so this is a hint for the person who links the two, never a revision.
 */
export function matchesDevice(doc: ProjectDoc, record: DeviceRecord): boolean {
  const has = record.lastRead?.settings;
  if (!has) return false;
  const wants = settingsFor(doc, { name: has.name, tz: has.tz });
  const facts = (s: Pick<typeof wants, "features" | "pins" | "display" | "beh">) => canonical([[...s.features].sort(), s.pins, s.display, behaviorHash(s.beh)]);
  return facts(wants) === facts(has);
}

/** What the last reading shows the device has different from this project. Empty when it was never read. */
export function differsFromProject(doc: ProjectDoc, record: DeviceRecord): Differing[] {
  const has = record.lastRead?.settings;
  return has ? readingDiffers(settingsFor(doc, { name: has.name, tz: has.tz }), has) : [];
}

/** "features and rules" */
export const listOf = (d: Differing[]): string => (d.length < 2 ? d.join("") : `${d.slice(0, -1).join(", ")} and ${d[d.length - 1]}`);
