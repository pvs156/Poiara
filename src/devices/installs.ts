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
import type { DeviceRecord } from "./types";

export { sameHardware };

export type ProjectInstall = {
  record: DeviceRecord;
  /** What was last installed from this browser. Null when it was installed somewhere else. */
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

/** Every device this project is on, the latest install first. */
export function installsOf(design: LocalDesign, devices: DeviceRecord[], timeZone: string): ProjectInstall[] {
  return devices
    .filter((d) => d.designId === design.id)
    .map((record): ProjectInstall => {
      const { installed } = record;
      if (!installed) return { record, revision: null, at: null, changes: [], hardwareSame: false, summary: "Installed version not known in this browser" };
      const changes = changesFor(design.doc, record, { name: displayName(design), timeZone });
      const hardwareSame = sameHardware(installed.snapshot, design.doc);
      return { record, revision: installed.revision, at: installed.at, changes, hardwareSame, summary: summaryOf(changes, hardwareSame) };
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
