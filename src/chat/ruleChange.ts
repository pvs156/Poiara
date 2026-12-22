/** "Move it to 4 PM", "only on Mondays", "remove the stretch reminder": changes to rules the design already has. Pure. */
import { sayRule, sayWhen } from "@/behavior/say";
import { messageFrom, readDays, readTime } from "@/intake/when";
import type { Rule } from "@/model/v1/behavior";
import type { Edit } from "./edits";

const MOVE = /\b(?:move|change|shift|set|make|reschedule|push|switch|update|bring|run|instead|rather|actually|wait|only|sorry)\b/i;
const NOUN = /\b(?:reminders?|messages?|rules?|schedules?|alerts?|it|that|this|them)\b/i;
const REMOVE = /\b(?:remove|delete|drop|cancel|get\s+rid\s+of|stop|forget)\b/i;
const OFF = /\b(?:turn|switch)\s+(?:\w+\s+){0,4}?off\b|\b(?:pause|disable|mute)\b/i;
const ON = /\b(?:turn|switch)\s+(?:\w+\s+){0,4}?on\b|\b(?:enable|resume|unpause)\b/i;
const RETEXT = /\b(?:make|change|have|let|set)\s+(?:it|the\s+(?:message|text|words?|reminder))\s+(?:to\s+)?(?:say|read|show|to)\s+["']?([^"']+?)["']?\s*[.!]?$/i;
const SMALL = new Set("a an the to my your our of for and on in at up out take go do".split(" "));

const wordsOf = (s: string): string[] => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 2 && !SMALL.has(w));
const textOf = (r: Rule): string => r.do.flatMap((a) => (a.kind === "message" ? [a.text] : [])).join(" ");
const stem = (w: string) => w.replace(/(?:ing|es|s)$/, "");

/** The rules whose message the text names. */
function named(rules: Rule[], text: string): Rule[] {
  const said = new Set(wordsOf(text).map(stem));
  const scored = rules.map((r) => ({ r, n: wordsOf(textOf(r)).filter((w) => said.has(stem(w))).length })).filter((x) => x.n);
  const best = Math.max(0, ...scored.map((x) => x.n));
  return scored.filter((x) => x.n === best).map((x) => x.r);
}

export type RuleChange = { edits: Edit[] } | { /** More than one rule fits. */ which: string };

/** The change this message asks for, or null when it is about something else. */
export function ruleChange(message: string, rules: Rule[]): RuleChange | null {
  if (!rules.length) return null;
  const text = message.replace(/’/g, "'").replace(/\b([ap])\.m\b\.?/gi, "$1m");
  const hits = named(rules, text);
  const refers = hits.length > 0 || NOUN.test(text);
  const one = (from: Rule[], act: (r: Rule) => Edit): RuleChange => {
    const pool = hits.length ? hits.filter((r) => from.includes(r)) : from;
    if (pool.length === 1) return { edits: [act(pool[0])] };
    return { which: `Which one: ${(pool.length ? pool : from).map((r) => `${sayRule(r)} ${sayWhen(r.when)}`).join("; ")}?` };
  };
  const again = (r: Rule, patch: Partial<Rule>): Edit => ({ kind: "set_rule", id: r.id, on: r.on, when: r.when, do: r.do, ...patch });

  const { days, rest } = readDays(text);
  const { moment } = readTime(rest);
  if (moment || days) {
    const timed = rules.filter((r) => r.when.kind === "at" || r.when.kind === "every");
    // "on Monday" alone says nothing about a rule; a time does when there is a rule it can be about
    if (!timed.length || (!MOVE.test(text) && !(moment && wordsOf(text).length <= 4))) return null;
    if (REMOVE.test(text) && !moment) return null;
    // "at 10 not 3": the old time only says which one is meant
    return one(timed, (r) => {
      const had = r.when.kind === "at" || r.when.kind === "every" ? r.when.days : [];
      const when = moment ? moment.when(days ?? had) : { ...(r.when as Extract<Rule["when"], { kind: "at" }>), days: days! };
      return again(r, { when, ...(moment?.unclear ? { on: false } : {}) });
    });
  }
  const say = text.match(RETEXT);
  if (say && messageFrom(say[1])) {
    const shown = rules.filter((r) => textOf(r));
    if (shown.length) return one(shown, (r) => again(r, { do: r.do.map((a) => (a.kind === "message" ? { ...a, text: messageFrom(say[1]) } : a)) }));
  }
  // A message that names none of them may be about a part or a feature.
  if (!refers || (!hits.length && !/\b(?:reminders?|messages?|rules?|schedules?|alerts?)\b/i.test(text))) return null;
  if (OFF.test(text)) return one(rules, (r) => again(r, { on: false }));
  if (ON.test(text)) return one(rules, (r) => again(r, { on: true }));
  if (REMOVE.test(text)) {
    if (!hits.length && /\b(?:all|every|both)\b|\b(?:reminders|messages|rules|alerts)\b/i.test(text)) return { edits: rules.map((r) => ({ kind: "remove_rule", id: r.id })) };
    return one(rules, (r) => ({ kind: "remove_rule", id: r.id }));
  }
  return null;
}
