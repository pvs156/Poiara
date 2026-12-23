/**
 * "Run my rule": a short run around one rule's first moment, so nobody has to play the bot's start and the hours before
 * it. The bot is switched on a few minutes earlier, so it has Wi-Fi and its clock by then, as on a real day. Pure.
 */
import { DAY_NAMES, ruleErrors } from "@/behavior/rules";
import { firstMoment, hour12 } from "@/behavior/say";
import { DAY_MINUTES, ruleMoments, toHhMm, toMinutes, WEEK_MINUTES } from "@/behavior/schedule";
import { settingsFor } from "@/firmware/settings";
import type { ProjectDoc } from "@/model/project";
import type { Rule } from "@/model/v1/behavior";
import type { Sim, SimEvent } from "@/model/v1/sim";
import { BOOT_MS, MINUTE_MS, PRESS_MS, ringingAt, simulate, stateAt, viewAt } from "./engine";
import { describeView } from "./screen";
import { withAdvance } from "./script";
import type { SimStart, Timeline } from "./types";

export type RuleRun = { ruleId: string; start: SimStart; script: SimEvent[]; /** When the rule runs, in virtual milliseconds. */ at: number; /** "Monday at 3 PM" */ label: string };

/** Longer than the start and a start-up rule's minute on the screen. */
const LEAD_MIN = 3;
const ON: SimEvent = { at: 0, type: "power-on" };
const MORNING: SimStart = { day: 1, time: "09:00" };

/** The minute of the week it first runs, Monday first. Quiet hours can hold the very first one back. */
function firstMinute({ when }: Rule, doc: ProjectDoc): number | null {
  const moments = ruleMoments(when, doc.behavior?.quietHours);
  const first = firstMoment(when);
  const wanted = first && first.day * DAY_MINUTES + toMinutes(first.time);
  if (wanted !== null && moments.has(wanted)) return wanted;
  const fromMonday = (m: number) => (m - DAY_MINUTES + WEEK_MINUTES) % WEEK_MINUTES;
  return [...moments].sort((a, b) => fromMonday(a) - fromMonday(b))[0] ?? null;
}

export function planRuleRun(doc: ProjectDoc, ruleId: string): RuleRun | { why: string } {
  const rule = doc.behavior?.rules.find((r) => r.id === ruleId);
  if (!rule) return { why: "That rule isn't in this design any more." };
  if (!rule.on) return { why: "This rule is off, so your bot won't do it yet." };
  const wrong = ruleErrors(doc).find((e) => e.ruleId === ruleId);
  if (wrong) return { why: wrong.message };
  const lead = LEAD_MIN * MINUTE_MS;
  switch (rule.when.kind) {
    case "startup":
      return { ruleId, start: MORNING, script: [ON], at: BOOT_MS, label: "when the bot starts" };
    case "button":
      return { ruleId, start: MORNING, script: [ON, { at: lead / 1000, type: "button", ms: PRESS_MS }], at: lead + PRESS_MS, label: "when the button is pressed" };
    case "reminder":
      return { ruleId, start: MORNING, script: [ON, { at: 60, type: "reminder-add", time: toHhMm(toMinutes(MORNING.time) + LEAD_MIN), text: "A reminder" }], at: lead, label: "when a reminder goes off" };
  }
  const minute = firstMinute(rule, doc);
  if (minute === null) return { why: "This rule never runs." };
  const from = (minute - LEAD_MIN + WEEK_MINUTES) % WEEK_MINUTES;
  return {
    ruleId,
    start: { day: Math.floor(from / DAY_MINUTES), time: toHhMm(from % DAY_MINUTES) },
    script: [ON],
    at: lead,
    label: `${DAY_NAMES[Math.floor(minute / DAY_MINUTES)]} at ${hour12(toHhMm(minute % DAY_MINUTES))}`,
  };
}

/** The run, worked out for as long as its message can be on the screen. */
export const runTimeline = (doc: ProjectDoc, run: Pick<RuleRun, "start" | "script" | "at">, until = run.at + 2 * MINUTE_MS): Timeline =>
  simulate(settingsFor(doc, { timeZone: "UTC" }), doc.behavior, run.script, { start: run.start, until });

/** The run as a saved script: it ends once the message has had its minute. */
export const scriptOfRun = (run: RuleRun): Sim => ({ start: run.start, script: withAdvance(run.script, run.start, run.at + 2 * MINUTE_MS) });

/** When the rule's alert is on the screen: at once, or for a start-up rule after the Wi-Fi message. */
export function shownAt(t: Timeline, at: number): number {
  for (let ms = at; ms <= at + 10_000; ms += 250) if (["alert", "smile"].includes(viewAt(t, ms).kind)) return ms;
  return at;
}

export type RuleFacts = { screen: string; sound: string; motion: string; /** How the message goes away, or null without one. */ stays: string | null };
/** What someone in the room would see and hear when the rule runs. */
export function factsOf(t: Timeline, at: number): RuleFacts {
  const seen = shownAt(t, at);
  const fx = t.entries.flatMap((e) => (e.fx && e.ms >= at && e.ms <= at + 1000 ? [e.fx] : []));
  const chime = fx.some((f) => f === "chime" || f === "beeps");
  const spoken = t.entries.some((e) => e.speech && e.ms >= at && e.ms <= at + 1000);
  const rings = ringingAt(t, at);
  return {
    screen: describeView(viewAt(t, seen)),
    sound: spoken ? `Says it out loud${rings ? ", and the alarm beeps for up to a minute" : ""}` : rings ? "The alarm beeps for up to a minute" : chime ? "A short chime" : "Silent",
    motion: fx.includes("nod") ? "The head nods" : fx.includes("smile") ? "The face smiles" : "No motion",
    stays: !stateAt(t, seen).alert || !t.kit.screen ? null : t.kit.button ? "Stays until the button is pressed" : "Leaves the screen after a minute",
  };
}
