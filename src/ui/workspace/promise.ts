/** What the promise panel says, worked out from the design. Pure. */
import { ruleErrors } from "@/behavior/rules";
import { hour12, messageOf, sayWhen } from "@/behavior/say";
import { DAY_MINUTES, ruleMoments, WEEK_MINUTES } from "@/behavior/schedule";
import type { FeatureId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import type { Rule, When } from "@/model/v1/behavior";
import { cantDo, cantWhen } from "../behavior/exclusions";

const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function shortDays(days: number[]): string {
  const on = [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d));
  if (on.length === 7) return "Every day";
  return on.join() === "1,2,3,4,5" ? "Mon–Fri" : on.map((d) => SHORT[d]).join(", ") || "No day";
}
const EVERY: Record<number, string> = { 30: "half hour", 60: "hour" };

/** "Mon–Fri 3 PM" */
export function shortWhen(when: When): string {
  if (when.kind === "at") return `${shortDays(when.days)} ${hour12(when.time)}`;
  if (when.kind === "every") return `${shortDays(when.days)} every ${EVERY[when.everyMin] ?? (when.everyMin % 60 ? `${when.everyMin} minutes` : `${when.everyMin / 60} hours`)}, ${hour12(when.from)} to ${hour12(when.to)}`;
  const said = sayWhen(when);
  return said[0].toUpperCase() + said.slice(1);
}

/** The rule that runs next, on a bot that keeps this computer's time: rules without a time come after those with one. */
export function nextRule(doc: ProjectDoc, now: Date): Rule | null {
  const wrong = new Set(ruleErrors(doc).map((e) => e.ruleId));
  const at = now.getDay() * DAY_MINUTES + now.getHours() * 60 + now.getMinutes();
  const wait = (r: Rule) => Math.min(Infinity, ...[...ruleMoments(r.when, doc.behavior?.quietHours)].map((m) => (m - at + WEEK_MINUTES) % WEEK_MINUTES));
  const ready = (doc.behavior?.rules ?? []).filter((r) => r.on && !wrong.has(r.id)).map((rule) => ({ rule, wait: wait(rule) }));
  return ready.reduce<(typeof ready)[number] | null>((best, x) => (!best || x.wait < best.wait ? x : best), null)?.rule ?? null;
}

/** "empty": no parts yet. "event": a rule that will run. "fix"/"draft": a rule that needs a person first. "plain": no rules. */
export type Doing = { kind: "empty" } | { kind: "event"; rule: Rule; others: number; waiting: Rule | null } | { kind: "fix"; rule: Rule; why: string } | { kind: "draft"; rule: Rule } | { kind: "plain"; canAdd: boolean };

export function doingOf(doc: ProjectDoc, now: Date): Doing {
  if (!doc.parts.length) return { kind: "empty" };
  const rules = doc.behavior?.rules ?? [];
  const errors = ruleErrors(doc);
  const broken = rules.find((r) => errors.some((e) => e.ruleId === r.id));
  const draft = rules.find((r) => !r.on);
  const next = nextRule(doc, now);
  if (next) return { kind: "event", rule: next, others: rules.length - 1, waiting: broken ?? draft ?? null };
  if (broken) return { kind: "fix", rule: broken, why: errors.find((e) => e.ruleId === broken.id)!.message };
  if (draft) return { kind: "draft", rule: draft };
  return { kind: "plain", canAdd: !cantWhen(doc, "at") && !cantDo(doc, "message") };
}

const DOES: Partial<Record<FeatureId, string>> = {
  clock: "shows the time",
  face: "has an animated face",
  reminders: "shows reminders you add on its own page",
  nod: "nods",
  speech: "speaks",
  voice: "takes voice commands",
};
/** "It shows the time and has an animated face." */
export function doesText(doc: ProjectDoc): string {
  const does = doc.features.flatMap((f) => (f.enabled && DOES[f.id] ? [DOES[f.id]!] : []));
  return does.length ? `It ${does.length < 2 ? does[0] : `${does.slice(0, -1).join(", ")} and ${does.at(-1)}`}.` : "It has no job yet.";
}

/** The design with this rule saying something else, or as it is when there is nothing to say. */
export function withMessage(doc: ProjectDoc, rule: Rule, text: string): ProjectDoc {
  if (!text.trim() || text === messageOf(rule)) return doc;
  return { ...doc, behavior: { ...doc.behavior, rules: doc.behavior!.rules.map((r) => (r.id === rule.id ? sayingInstead(r, text) : r)) } };
}
/** Only its first message changes. */
export function sayingInstead(rule: Rule, text: string): Rule {
  const first = rule.do.findIndex((a) => a.kind === "message");
  return { ...rule, do: rule.do.map((a, i) => (i === first ? { kind: "message", text } : a)) };
}
