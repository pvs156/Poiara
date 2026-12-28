/** "Move it to 4 PM", "only on Mondays", "remove the stretch reminder": changes to rules the design already has. Pure. */
import { sayRule, sayWhen } from "@/behavior/say";
import { DAY_MINUTES, toHhMm, toMinutes } from "@/behavior/schedule";
import { plainTimes } from "@/intake/clock";
import { ALL_DAYS, daysFrom, dropOldTimes, messageFrom, readDays, readTime } from "@/intake/when";
import type { Rule } from "@/model/v1/behavior";
import type { Edit } from "./edits";
import { named, readKept, type Kept } from "./kept";

/** Words for the reminders that are left when some are kept. */
const OTHER_ONE = /\b(?:reminders?|messages?|rules?|alerts?|ones?|both)\b|\b(?:everything|all)\b(?=\s*(?:$|[.,;!?])|\s+(?:to|at|by|an?|off|on)\b)/i;
const MOVE = /\b(?:move|change|shift|set|make|reschedule|push|switch|update|bring|run|instead|rather|actually|wait|only|sorry)\b/i;
const NOUN = /\b(?:reminders?|messages?|rules?|schedules?|alerts?|it|that|this|them)\b/i;
/** "A water drop" is a thing, "drop the reminder" an order. */
const REMOVE = /\b(?:remove|delete|(?<!\b(?:water|rain|tear|eye|a|an|the|one|every)\s)drop|cancel|get\s+rid\s+of|stop|forget|no\s+longer|any\s*more|(?:do\s+not|don't|never)\s+(?:remind|show|tell|alert|nudge|wake))\b/i;
const ALSO = /\b(?:also|too|as\s+well|add)\b/i;
/** "From 3 pm to 4 pm", "the 3 pm reminder to 4 pm": the first time is the one it has now. */
const FROM_TO = /\bfrom\s+(\d[\d:]*\s*(?:[ap]m\b)?|noon|midday|midnight)\s+to\s+(?=\d|noon|midday|midnight)/i;
const OLD_FIRST = /\b(?:the|my|that)\s+(\d[\d:]*\s*(?:[ap]m\b|o'?clock\b)?|noon|midday|midnight)\s+(?=(?:\w+\s+){0,3}(?:reminder|message|alert|rule|one)\b)/i;

/** "Make it 5": a number alone is a time here. */
const BARE = /\b((?:make|set|move|change|push|shift|bring)\s+(?:it|that|this)(?:\s+(?:back|up))?(?:\s+to)?)\s+((?:[01]?\d|2[0-3])(?::[0-5]\d)?)(?=\s*(?:instead|please|then)?\s*[.!?]*\s*$)/i;

/** What stands before the words to be reminded of: "cancel the reminder to …" is about a rule, "remind me to cancel …" isn't. */
const LEAD = /^([\s\S]*?)(?:\bremind(?:s|ing)?\s+(?:me|us)\b|\breminders?\s+(?:to|about|for|of)\b|$)/i;
/** Is this about a reminder there is, though it is worded like a new one? */
export function changesRule(message: string): boolean {
  const text = message.replace(/’/g, "'");
  const before = LEAD.exec(text)?.[1] ?? "";
  return /\b(?:move|change|shift|reschedule|push|switch|update|cancel|remove|delete|drop|stop|forget|don't|do\s+not|never|no\s+longer|get\s+rid\s+of)\b/i.test(before) || /\b(?:instead|rather\s+than|any\s*more|no\s+longer)\b/i.test(text);
}
const OFF = /\b(?:turn|switch)\s+(?:\w+\s+){0,4}?off\b|\b(?:pause|disable|mute)\b/i;
const ON = /\b(?:turn|switch)\s+(?:\w+\s+){0,4}?on\b|\b(?:enable|resume|unpause)\b/i;
/** With one rule there is, "it" is that rule. */
const IT = /^\W*(?:please\s+|and\s+|then\s+)*(?:pause|resume|unpause|disable|enable|turn|switch)\s+(?:it|that|this)\b/i;
const RENAME = /\brename\s+(?:the|my)\s+(?:message|text|words?|reminder)\s+(?:to|as)\s+["']?([^"']+?)["']?\s*[.!]?$/i;
const RETEXT = /\b(?:make|change|set)\s+(?:the|its)\s+(?:message|text|words?)\s+(?:to\s+)?(?=["'])["']([^"]+?)["']\s*[.!]?$/i;
const SHOULD_SAY = /\b(?:the\s+(?:message|text|words?|reminder)|it)\s+(?:should|must|needs?\s+to|has\s+to)\s+(?:say|read|show)\s+["']?([^"']+?)["']?\s*[.!]?$/i;
const RETEXT_SAY = /\b(?:make|change|have|let|set)\s+(?:it|the\s+(?:message|text|words?|reminder))\s+(?:to\s+)?(?:say|read|show|to)\s+["']?([^"']+?)["']?\s*[.!]?$/i;
const SMALL = new Set("a an the to my your our of for and on in at up out take go do".split(" "));

const wordsOf = (s: string): string[] => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 2 && !SMALL.has(w));
const textOf = (r: Rule): string => r.do.flatMap((a) => (a.kind === "message" ? [a.text] : [])).join(" ");

/** "An hour earlier", "15 minutes later", "half an hour sooner". */
const SHIFT = /\b(?:(half\s+an|an?|\d+|one|two|three|five|ten|fifteen|twenty|thirty)\s+(hours?|minutes?|mins?))\s+(earlier|sooner|later)\b/i;
const COUNT: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30 };
/** "Say it out loud" is about the voice, not the words. */
const ALOUD = /\b(?:out\s+loud|aloud)\b/i;

export type RuleChange = { edits: Edit[] } | { /** More than one rule fits. */ which: string };

/** "Which one: “Stretch” at 3 PM, every day; “Lunch” at noon, every day?" */
export const askWhichRule = (from: Rule[]): { which: string } => ({ which: `Which one: ${from.map((r) => `${sayRule(r)} ${sayWhen(r.when)}`).join("; ")}?` });

/** The change this message asks for, or null when it is about something else. A rule it says to leave alone is never the one. */
export function ruleChange(said: string, all: Rule[]): RuleChange | null {
  const read = readKept(said, all);
  return read.unsure ? askWhichRule(all) : changeIn(read.orders, all, read);
}

/** The same for a message whose words about what stays were read already (./kept). */
export function changeIn(message: string, all: Rule[], { kept, it }: Pick<Kept, "kept" | "it">): RuleChange | null {
  const rules = all.filter((r) => r === it || !kept.includes(r));
  if (!rules.length || !message) return null;
  const dropped = dropOldTimes(plainTimes(message).replace(BARE, "$1 at $2"));
  const old = [...dropped.old];
  let text = dropped.text;
  for (const re of [FROM_TO, OLD_FIRST]) text = text.replace(re, (all, t: string) => {
    const was = readTime(`at ${t}`).moment?.when([]);
    if (was?.kind !== "at") return all;
    old.push(was.time);
    return re === FROM_TO ? "to " : all.replace(t, "");
  });
  const at = (time: string) => (r: Rule) => r.when.kind === "at" && r.when.time === time;
  const byOld = rules.filter((r) => old.some((t) => at(t)(r)));
  const names = named(all, text);
  const byText = it && !names.length ? [it] : names.filter((r) => !kept.includes(r));
  // "Move lunch to 1, but leave lunch alone": both can't be meant. And after "leave lunch alone", "it" is not just any other one.
  const clash = names.length ? !byText.length : kept.length > 0 && !it && !old.length && !OTHER_ONE.test(text);
  // Both the words and the old time say which one is meant.
  const hits = byText.length && byOld.length ? byText.filter((r) => byOld.includes(r)) : byText.length ? byText : byOld;
  const refers = hits.length > 0 || NOUN.test(text);
  const one = (from: Rule[], act: (r: Rule) => Edit): RuleChange => {
    if (clash) return askWhichRule(all);
    const pool = hits.length ? hits.filter((r) => from.includes(r)) : from;
    if (pool.length === 1) return { edits: [act(pool[0])] };
    return askWhichRule(pool.length ? pool : from);
  };
  const again = (r: Rule, patch: Partial<Rule>): Edit => ({ kind: "set_rule", id: r.id, on: r.on, when: r.when, do: r.do, ...patch });

  const said = readDays(text);
  const { days, off } = said;
  const { moment } = readTime(said.rest);
  if (REMOVE.test(text) && !off.length && (hits.length || NOUN.test(text)) && (moment || old.length || names.length || it)) {
    if (clash) return askWhichRule(all);
    // "cancel the reminder at 4 pm" when the only one is at 3: that one isn't meant
    const when = moment?.when([]);
    const meant = when?.kind === "at" && !/\binstead\b/i.test(text) ? (hits.length ? hits : rules).filter(at(when.time)) : old.length && !byOld.length ? [] : hits;
    if (meant.length === 1) return { edits: [{ kind: "remove_rule", id: meant[0].id }] };
    return askWhichRule(meant.length ? meant : rules);
  }
  const shift = text.match(SHIFT);
  if (shift && !moment) {
    const count = /half/i.test(shift[1]) ? 0.5 : (COUNT[shift[1].toLowerCase()] ?? Number(shift[1]));
    const by = count * (/^h/i.test(shift[2]) ? 60 : 1) * (/later/i.test(shift[3]) ? 1 : -1);
    const fixed = rules.filter((r) => r.when.kind === "at");
    if (fixed.length) return one(fixed, (r) => (r.when.kind === "at" ? again(r, { when: { ...r.when, time: toHhMm((toMinutes(r.when.time) + by + DAY_MINUTES) % DAY_MINUTES) } }) : again(r, {})));
  }
  const say = ALOUD.test(text) ? null : text.match(SHOULD_SAY) ?? text.match(RETEXT) ?? text.match(RETEXT_SAY) ?? text.match(RENAME);
  if (moment || days || off.length) {
    const timed = rules.filter((r) => r.when.kind === "at" || r.when.kind === "every");
    // "on Monday" alone says nothing about a rule; a time does when there is a rule it can be about
    if (!timed.length || (!off.length && !old.length && !MOVE.test(text) && !(days && ALSO.test(text) && !moment) && !(moment && wordsOf(text).length <= 4))) return null;
    if (REMOVE.test(text) && !moment) return null;
    // "at 10 not 3": the old time only says which one is meant
    return one(timed, (r) => {
      const had = r.when.kind === "at" || r.when.kind === "every" ? r.when.days : [];
      const set = daysFrom(said, had) ?? had;
      const next = ALSO.test(text) && days ? ALL_DAYS.filter((x) => had.includes(x) || set.includes(x)) : set;
      const when = moment ? moment.when(next) : { ...(r.when as Extract<Rule["when"], { kind: "at" }>), days: next };
      const words = say && messageFrom(readTime(readDays(say[1]).rest).rest);
      return again(r, { when, ...(words ? { do: r.do.map((a) => (a.kind === "message" ? { ...a, text: words } : a)) } : {}), ...(moment?.unclear ? { on: false } : {}) });
    });
  }
  if (say && messageFrom(say[1])) {
    const words = messageFrom(say[1]) + (/!["']?$/.test(text.trim()) ? "!" : "");
    const shown = rules.filter((r) => textOf(r));
    if (shown.length) return one(shown, (r) => again(r, { do: r.do.map((a) => (a.kind === "message" ? { ...a, text: words } : a)) }));
  }
  // A message that names none of them may be about a part or a feature.
  if (!refers || (!hits.length && !(rules.length === 1 && IT.test(text)) && !/\b(?:reminders?|messages?|rules?|schedules?|alerts?)\b/i.test(text))) return null;
  // "Pause everything except lunch": the ones that are left.
  const allLeft = kept.length > 0 && !hits.length && /\ball\s+the\s+reminders\b/i.test(text);
  if (OFF.test(text)) return allLeft ? { edits: rules.map((r) => again(r, { on: false })) } : one(rules, (r) => again(r, { on: false }));
  if (ON.test(text)) return allLeft ? { edits: rules.map((r) => again(r, { on: true })) } : one(rules, (r) => again(r, { on: true }));
  if (REMOVE.test(text)) {
    if (!hits.length && /\b(?:all|every|both)\b|\b(?:reminders|messages|rules|alerts)\b/i.test(text)) return { edits: rules.map((r) => ({ kind: "remove_rule", id: r.id })) };
    return one(rules, (r) => ({ kind: "remove_rule", id: r.id }));
  }
  return null;
}
