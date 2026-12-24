/**
 * Everything a message says that must not get lost, read the same way whichever planner answers it: what is ruled out,
 * what is scheduled, the printer and the answers about the builder. Pure.
 */
import { resolveFeatures } from "@/derive/resolve";
import type { Edit } from "@/chat/edits";
import type { FeatureId } from "@/model/ids";
import type { Action } from "@/model/v1/behavior";
import type { ExclusionId, Origin } from "@/model/v1/brief";
import { plainTimes } from "./clock";
import { statedExclusions, type Exclusion } from "./exclude";
import { statedAnswers, type Answers } from "./extract";
import { readName } from "./name";
import { readQuiet, type SaidQuiet } from "./quiet";
import { fixSpelling } from "./spelling";
import { statedPrinter, type SaidPrinter } from "./printer";
import { statedSchedules, type SaidSchedule } from "./when";

export type SaidBrief = {
  exclude: Exclusion[];
  allow: ExclusionId[];
  schedules: SaidSchedule[];
  /** Things to be reminded of that came without a time. */
  untimed: string[];
  printer: SaidPrinter | null;
  answers: Answers;
  /** It should stay on the screen until someone presses the button. */
  untilDismissed: boolean;
  /** Hours in which it makes no sound. */
  quiet: SaidQuiet | null;
  /** What the robot is to be called. */
  name: string | null;
  /** What is left to read for features. */
  rest: string;
};

const DISMISS = /\b(?:until|till)\s+(?:i|it'?s|it\s+is|someone)\s+(?:(?:dismiss|press|tap|acknowledge|clear|confirm)\w*)(?:\s+(?:it|the\s+button))?/i;

/** The person's own sentence for one that had words cut out of it. */
function fullSentence(cut: string, sentences: string[]): string {
  const words = new Set(cut.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const score = (s: string) => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => words.has(w)).length;
  return [...sentences].sort((a, b) => score(b) - score(a))[0]?.trim() ?? cut;
}

export function readBrief(message: string): SaidBrief {
  const called = readName(message);
  const { quiet, rest: hours } = readQuiet(fixSpelling(called.rest));
  const { exclude, allow, rest: a } = statedExclusions(plainTimes(hours));
  const { printer, rest: b } = statedPrinter(a);
  const { answers, rest: c } = statedAnswers(b);
  const untilDismissed = DISMISS.test(c);
  const { schedules, untimed, rest: d } = statedSchedules(c.replace(DISMISS, " "));
  const sentences = message.split(/(?<=[.!?;])\s+|\n+/).filter((s) => s.trim());
  for (const s of schedules) s.said = fullSentence(s.said, sentences);
  return { exclude, allow, schedules, untimed, printer, answers: printer && !answers.printerAccess ? { ...answers, printerAccess: "own" } : answers, untilDismissed, quiet, name: called.name, rest: d };
}

/** Whether there is anything here a planner could lose. */
export const saysMore = (b: SaidBrief): boolean => Boolean(b.exclude.length || b.allow.length || b.schedules.length || b.printer?.presetId || b.quiet || b.name);

/**
 * What a scheduled message needs. Silent, it is a message on the screen and needs only the clock; the button comes
 * when it has to stay until dismissed. With sound, the alarm and the button that stops it come too.
 */
export function scheduleNeeds(b: Pick<SaidBrief, "schedules" | "untilDismissed">, excluded: readonly ExclusionId[]): FeatureId[] {
  if (!b.schedules.length) return [];
  const loud = !excluded.includes("sound") && !excluded.includes("buzzer");
  return ["clock", ...(loud ? (["alarm-sound", "dismiss-button"] as const) : b.untilDismissed ? (["dismiss-button"] as const) : [])];
}

/**
 * The features a first description asks for, given the ones its words name. A reminder with a time is a rule, so a
 * silent one doesn't bring the Reminders feature, its button and its alarm.
 */
export function wantedFeatures(named: FeatureId[], b: SaidBrief): { features: FeatureId[]; blocked: FeatureId[] } {
  const excluded = b.exclude.map((e) => e.what);
  const set = new Set([...named, ...scheduleNeeds(b, excluded)]);
  if (b.schedules.length && (excluded.includes("sound") || excluded.includes("buzzer") || excluded.includes("button"))) set.delete("reminders");
  const { features, dropped } = resolveFeatures([...set], excluded);
  return { features, blocked: dropped.map((d) => d.id) };
}

/** The changes a message asks for beyond its features, in the order they must be made: what is ruled out comes first. */
export function briefEdits(b: SaidBrief, excluded: readonly ExclusionId[], origin: Origin): Edit[] {
  const now = [...new Set([...excluded.filter((x) => !b.allow.includes(x)), ...b.exclude.map((e) => e.what)])];
  const quiet = now.includes("sound") || now.includes("buzzer");
  const edits: Edit[] = [];
  if (b.exclude.length || b.allow.length) edits.push({ kind: "set_exclusions", add: b.exclude, remove: b.allow, origin });
  if (b.quiet) edits.push({ kind: "set_quiet_hours", from: b.quiet.from, to: b.quiet.to });
  for (const s of b.schedules) {
    const also = s.also ?? [];
    const loud = also.find((a) => a.kind === "sound") ?? { kind: "sound" as const, sound: "alarm" as const };
    const actions: Action[] = [{ kind: "message", text: s.message }, ...(quiet ? [] : [loud]), ...also.filter((a) => a.kind === "nod" || a.kind === "happy")];
    edits.push({ kind: "set_rule", on: !s.unclear, when: s.when, do: actions, said: s.said.slice(0, 300), origin });
  }
  if (b.untilDismissed && b.schedules.length && !now.includes("button")) edits.push({ kind: "set_features", add: ["dismiss-button"], remove: [] });
  if (b.printer?.presetId) edits.push({ kind: "set_printer", presetId: b.printer.presetId });
  else if (b.printer) edits.push({ kind: "name_printer", name: b.printer.name.slice(0, 80) });
  return edits;
}
