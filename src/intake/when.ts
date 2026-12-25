/**
 * Scheduled messages in a sentence: "reminds me to stretch at 3 pm on weekdays" → the rule that does it. Pure.
 * What had to be guessed is listed, so the reply can say so; a time that can't be told is a draft, never a guess that runs.
 */
import { cutText, screenText } from "@/emoji/text";
import { hour12 } from "@/behavior/say";
import { toHhMm } from "@/behavior/schedule";
import type { Action, When } from "@/model/v1/behavior";
import { plainTimes } from "./clock";
import { featuresNamed, namesThing, startsAnew } from "./words";

type Timed = Extract<When, { kind: "at" | "every" }>;
export type SaidSchedule = {
  when: Timed;
  message: string;
  /** The person's words. */
  said: string;
  /** What the sentence left open and was filled in: "3 as 3 PM", "every day". */
  assumed: string[];
  /** Set when the time itself is not known: the rule is a draft that is off, and this says what to settle. */
  unclear?: string;
  /** Why no better reading of the time can settle it: a rule can't run once, monthly or in another time zone. */
  firm?: "date" | "rhythm" | "zone";
  /** The time zone the person named, in their words. */
  zone?: string;
  /** What else it does when it runs, as a model proposed it. */
  also?: Action[];
};

export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WORKDAYS = [1, 2, 3, 4, 5];
const DAY_RE: RegExp[] = [/^sun/i, /^mon/i, /^tue/i, /^wed/i, /^thu/i, /^fri/i, /^sat/i];
const DAY = String.raw`(?:sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?)s?`;
const dayOf = (w: string): number => DAY_RE.findIndex((re) => re.test(w));
const DAY_RANGE = new RegExp(String.raw`\b(?:from\s+|on\s+)?(${DAY})\s*(?:-|–|to|through|thru|till|until)\s*(${DAY})\b`, "i");
const DAY_NAMES = new RegExp(String.raw`\b(?:(?:on|every|each)\s+)?(${DAY})\b`, "gi");
const DAY_WORDS: [RegExp, number[]][] = [
  [/\b(?:(?:on|every|each)\s+)?(?:weekdays?|work(?:ing)?\s*days?|school\s*days?)\b/i, WORKDAYS],
  [/\b(?:(?:on|at|every|each)\s+)?(?:the\s+)?weekends?\b/i, [0, 6]],
  [/\b(?:every\s*day|daily|each\s+day|every\s+single\s+day|all\s+week|seven\s+days\s+a\s+week)\b/i, ALL_DAYS],
];
const DAY_LIST = String.raw`(?:${DAY}|weekends?|weekdays?)(?:\s*(?:,\s*(?:and|or)|,|and|or|&)\s*(?:on\s+)?(?:${DAY}|weekends?))*`;
const DAY_PART = new RegExp(String.raw`\b(${DAY}|weekdays?|weekends?|every\s+day)\s+(morning|afternoon|evening|night)s?\b`, "gi");
const NOT = String.raw`(?:do|does|should|must|can|may|will|is)\s*(?:n't|not|\s+not)|can't|won't|never`;
/** Days it must not run: "except Fridays", "unless it's a Friday", "should not run on Fridays", "no reminders on weekends". */
const EXCEPT = new RegExp(
  String.raw`\b(?:(?:except(?:ing)?|excluding|but\s+not|not|apart\s+from|other\s+than|leave\s+out|skip(?:s|ping)?|unless\s+(?:it'?s|it\s+is|today\s+is)(?:\s+an?)?|no\s+(?:reminders?|messages?|alerts?|alarms?)|(?:${NOT})\s+(?:\w+\s+){0,3}?)\s*(?:(?:it|that|this|me|them)\s+)?(?:(?:on|for|at)\s+)?(?:the\s+|any\s+)?)(${DAY_LIST})\b(?:\s+off\b)?`,
  "i",
);
/** "Without missing Friday" rules nothing out. */
const NOT_MISSING = new RegExp(String.raw`\b(?:without|never|don't)\s+(?:missing|miss|skipping|skip)\s+(?:a\s+|any\s+)?(?:${DAY_LIST}|day)\b`, "gi");

const MER = String.raw`(?:a\.?m\b\.?|p\.?m\b\.?)`;
export const CLOCK = String.raw`(?:\d{1,2}(?::\d{2})?\s*${MER}|\d{1,2}:\d{2}|\d{1,2}(?:\s*o'?clock)?|noon|midday|midnight)`;
const PART = String.raw`(?:\s+(?:in\s+the\s+(?:morning|afternoon|evening)|at\s+night))?`;
/** A time on its own needs "at" (or am/pm, or minutes), so "2 minutes" and "$45" are no times. */
const AT = new RegExp(String.raw`\b(?:(?:at|for|by|around|to)\s+)?(\d{1,2}(?::\d{2})?\s*${MER}|(?<![:\d])\d{1,2}:\d{2}(?!\d)|\d{1,2}\s*o'?clock|noon|midday|midnight)${PART}|\b(?:at|around)\s+(\d{1,2})(?!\s*(?:%|minutes?|mins?|hours?|times|dollars|mm|cm))\b${PART}`, "i");
const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, other: 2, two: 2, couple: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, fifteen: 15, twenty: 20, thirty: 30, "forty-five": 45, ninety: 90 };
const EVERY = /\b(?:(?:every|each|once\s+an?)\s+(?:(\d+|a|an|one|other|two|three|four|five|six|ten|fifteen|twenty|thirty|forty-five|ninety|couple\s+of)\s+)?(hours?|minutes?|mins?)|hourly|every\s+half(?:\s+an)?[\s-]+hour)\b/i;
const WINDOW = new RegExp(String.raw`\b(?:from|between)\s+(${CLOCK})\s*(?:-|–|to|and|until|till)\s*(${CLOCK})|\b(${CLOCK})\s*(?:-|–|to|until|till)\s*(${CLOCK})`, "i");

const VAGUE: [RegExp, string][] = [
  [/\bafter\s+lunch\b/i, "13:00"],
  [/\b(?:at|before|around)\s+lunch(?:time)?\b/i, "12:00"],
  [/\bafter\s+work\b/i, "17:30"],
  [/\b(?:before|at)\s+bed(?:time)?\b|\b(?:every|at|each)\s+night\b/i, "21:00"],
  [/\b(?:in\s+the|every|each|this)\s+mornings?\b|\bafter\s+breakfast\b/i, "09:00"],
  [/\b(?:in\s+the|every|each|this)\s+afternoons?\b/i, "15:00"],
  [/\b(?:in\s+the|every|each|this)\s+evenings?\b|\bafter\s+(?:dinner|school)\b/i, "18:00"],
];
/** Rhythms a weekly rule can't keep. */
const ODD = new RegExp(String.raw`\b(?:every\s+(?:other|second|third|two|three|four|\d+)\s+(?:days?|weeks?|months?|${DAY})|every\s+(?:month|year)|alternate\s+\w+|(?:once|twice|\w+\s+times)\s+(?:a|per|each)\s+(?:week|month|year)|(?:bi-?)?monthly|biweekly|fortnightly|yearly|(?:first|second|third|last)\s+${DAY}\s+of\s+(?:the|each|every)\s+month)\b`, "i");
const PER_DAY = /\b(?:once|twice|(?:two|three|four|five|six|\d+)\s+times)\s+(?:a|per|each|every)\s*day\b|\b(?:once|twice|(?:two|three|four|five|six|\d+)\s+times)\s+daily\b/i;
const ONCE = /\b(?:tomorrow|tonight|today|next\s+(?:week|month|year|\w+day)|on\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)\b(?:\s+\d+)?|on\s+the\s+\d+(?:st|nd|rd|th))\b/i;

const MONTH = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`;
const DATE = new RegExp(String.raw`\b(?:on\s+)?(?:the\s+)?(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?${MONTH}|${MONTH}\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?)\b(?!\s*(?::|[ap]\.?m))`, "i");
const ZONE_WORD = String.raw`(?:[Pp]acific|[Ee]astern|[Cc]entral|[Mm]ountain|[Aa]tlantic)(?:\s+(?:standard\s+|daylight\s+)?time)?|(?:GMT|UTC|BST|CET|CEST|IST|JST|AEST|[ECMP][SD]?T)(?:\s+time)?|(?:London|Paris|Berlin|Tokyo|Sydney|India|Indian|California|New\s+York|UK|US|[A-Z][a-z]+)\s+time`;
/** Straight after a time, so "ET" in a film title and "Lunch time" are none. */
const ZONE = new RegExp(String.raw`(?<=\d\s*(?:[ap]\.?m\.?)?\s*(?:in\s+)?)\b(${ZONE_WORD})(?![\w])`);

/** "3 pm" → 15:00. `hint`: the words around it, for "8 at night". `later`: a time it must come after, for "9 to 5". */
export function readClock(raw: string, hint = "", later?: string): { time: string; assumed?: string } | null {
  const t = raw.trim().toLowerCase();
  if (/noon|midday/.test(t)) return { time: "12:00" };
  if (/midnight/.test(t)) return { time: "00:00" };
  const m = t.match(/^(\d{1,2})(?::(\d{2}))?/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return null;
  const mer = /p\.?m/.test(t) || /afternoon|evening|at\s+night/i.test(hint) ? "pm" : /a\.?m/.test(t) || /morning/i.test(hint) ? "am" : null;
  if (mer) {
    if (h > 12) return { time: toHhMm(h * 60 + min) };
    h = (h % 12) + (mer === "pm" ? 12 : 0);
    return { time: toHhMm(h * 60 + min) };
  }
  if (h > 12 || h === 0 || /^0\d:/.test(t)) return { time: toHhMm(h * 60 + min) };
  const after = later ? Number(later.slice(0, 2)) * 60 + Number(later.slice(3)) : null;
  const pm = after !== null ? h * 60 + min <= after : h <= 6 || h === 12;
  const time = toHhMm(((h % 12) + (pm ? 12 : 0)) * 60 + min);
  return { time, assumed: `${m[0]} as ${hour12(time)}` };
}

/** "Between 2 and 3 pm": the first takes its half of the day from the second when it must. */
export function readWindow(a: string, b: string): [string, string] | null {
  const mer = b.match(new RegExp(MER, "i"))?.[0];
  const near = mer && !new RegExp(`${MER}|noon|midday|midnight`, "i").test(a) ? readClock(`${a} ${mer}`) : null;
  const to = mer ? readClock(b) : null;
  if (near && to && near.time < to.time) return [near.time, to.time];
  const from = readClock(a);
  const end = from && readClock(b, "", from.time);
  return from && end ? [from.time, end.time] : null;
}

export type SaidDays = { days: number[] | null; /** Days it must not run. */ off: number[]; rest: string };
/** The days that come out of it, given the ones there were. Null when it says nothing about days. */
export const daysFrom = (d: SaidDays, had: number[]): number[] | null => (d.days ? d.days : d.off.length ? had.filter((x) => !d.off.includes(x)) : null);

/** The days a piece of text names, or null, and the text without them. */
export function readDays(said: string): SaidDays {
  // "every weekday morning": the part of the day goes with the time
  const text = said.replace(NOT_MISSING, " ").replace(DAY_PART, "$1 in the $2 ");
  let rest = text;
  let days: Set<number> | null = null;
  const cutOut = (m: RegExpMatchArray) => (rest = `${rest.slice(0, m.index)} ${rest.slice(m.index! + m[0].length)}`);
  const off = new Set<number>();
  for (let not = rest.match(EXCEPT); not; not = rest.match(EXCEPT)) {
    if (/weekend/i.test(not[1])) [0, 6].forEach((d) => off.add(d));
    if (/weekday/i.test(not[1])) WORKDAYS.forEach((d) => off.add(d));
    for (const w of not[1].match(new RegExp(DAY, "gi")) ?? []) if (dayOf(w) >= 0) off.add(dayOf(w));
    cutOut(not);
  }
  const range = rest.match(DAY_RANGE);
  if (range) {
    days = new Set();
    for (let d = dayOf(range[1]); ; d = (d + 1) % 7) {
      days.add(d);
      if (d === dayOf(range[2])) break;
    }
    cutOut(range);
  }
  for (const [re, list] of DAY_WORDS) {
    const m = rest.match(re);
    if (!m) continue;
    days = new Set([...(days ?? []), ...list]);
    cutOut(m);
  }
  const names = [...rest.matchAll(DAY_NAMES)].filter((m) => !/^(?:sun|sat|wed|mon)$/i.test(m[1]) || /^(?:on|every|each)/i.test(m[0]) || /^[A-Z]/.test(m[1]));
  if (names.length) {
    days = new Set([...(days ?? []), ...names.map((m) => dayOf(m[1]))]);
    for (const m of names.reverse()) cutOut(m);
  }
  if (days) for (const d of off) days.delete(d);
  return { days: days && [...days].sort((a, b) => a - b), off: [...off], rest };
}

type Moment = { when: (days: number[]) => Timed; assumed: string[] } & Pick<SaidSchedule, "unclear" | "firm" | "zone">;

/** The time a piece of text names, or null, and the text without it. */
export function readTime(text: string): { moment: Moment | null; rest: string } {
  const cutOut = (s: string, m: RegExpMatchArray) => `${s.slice(0, m.index)} ${s.slice(m.index! + m[0].length)}`;
  const every = text.match(EVERY);
  if (every) {
    let rest = cutOut(text, every);
    const word = (every[1] ?? "").toLowerCase().replace(/\s+of$/, "");
    const n = word ? (NUMBERS[word] ?? Number(word)) : 1;
    const min = /half/i.test(every[0]) ? 30 : /min/i.test(every[2] ?? "") ? n : n * 60;
    const w = rest.match(WINDOW);
    const assumed: string[] = [];
    let from = "09:00";
    let to = "17:00";
    if (w) {
      // "9 to 5" is a working day; "from 9 to 11" stays in the morning
      const both = readWindow(w[1] ?? w[3], w[2] ?? w[4]);
      if (both) [from, to] = both;
      rest = cutOut(rest, w);
    } else assumed.push(`${hour12(from)} to ${hour12(to)}`);
    const everyMin = Math.min(240, Math.max(15, min));
    return { moment: { when: (days) => ({ kind: "every", everyMin, from, to, days }), assumed, ...(everyMin === min ? {} : { firm: "rhythm" as const, unclear: `The bot can repeat a message every 15 minutes to 4 hours, not every ${min < 60 ? `${min} minutes` : `${min / 60} hours`}.` }) }, rest };
  }
  const span = text.match(WINDOW);
  const both = span && readWindow(span[1] ?? span[3], span[2] ?? span[4]);
  if (span && both) {
    return { moment: { when: (days) => ({ kind: "at", time: both[0], days }), assumed: [], unclear: `Which time between ${hour12(both[0])} and ${hour12(both[1])}?` }, rest: cutOut(text, span) };
  }
  const at = text.match(AT);
  if (at) {
    const read = readClock(at[1] ?? at[2], at[0] + (/\b(?:morning|evening|night|afternoon)s?\b/i.exec(text)?.[0].replace(/^night$/i, "at night") ?? ""));
    if (read) {
      const rest = cutOut(text, at).replace(/\b(?:every|each|in\s+the)\s+(?:morning|afternoon|evening|night)s?\b/gi, " ");
      const once = text.match(DATE) ?? text.match(ONCE);
      const zone = text.match(ZONE)?.[1];
      const fixed = { when: (days: number[]) => ({ kind: "at" as const, time: read.time, days }), assumed: read.assumed ? [read.assumed] : [] };
      if (zone) return { moment: { ...fixed, unclear: `The bot goes by your local time. What is ${hour12(read.time)} ${zone} for you?`, firm: "zone", zone }, rest: rest.replace(zone, " ") };
      return { moment: { ...fixed, ...(once ? { unclear: `The bot can't keep a single date: a message repeats every week, so it can't be only for "${once[0].trim()}".`, firm: "date" as const } : {}) }, rest: once ? rest.replace(once[0], " ") : rest };
    }
  }
  for (const [re, time] of VAGUE) {
    const m = text.match(re);
    if (m) return { moment: { when: (days) => ({ kind: "at", time, days }), assumed: [], unclear: `What time is "${m[0].trim()}"?` }, rest: cutOut(text, m) };
  }
  return { moment: null, rest: text };
}

const CUE = /\b(?:greet(?:s|ing)?|yell(?:s|ing)?\s+at|shout(?:s|ing)?\s+at|nag(?:s|ging)?)\s+(?:me|us)(?:\s+(?:to|about))?\b|\breminders?(?:\s+\w+)?\s*:|\balarms?(?:\s+(?:that\s+|which\s+)?(?:goes\s+off|go\s+off|rings?|sounds?))?(?=\s+(?:at|for|set\s+(?:at|for))\s+(?:\d|noon|midday|midnight))|\bwak(?:e|es|ing)\s+(?:me|us)(?:\s+up)?\b|\breminders?(?=\s+(?:at|every|on)\b)|\b(?:remind(?:s|ing)?|nudg(?:e|es|ing)|tell(?:s|ing)?|prompt(?:s|ing)?|alert(?:s|ing)?|ping(?:s|ing)?|notif(?:y|ies|ying)|pok(?:e|es|ing))\s+(?:me|us|him|her|them|my\s+\w+)\s*(?:to|about|of|that|when\s+it'?s\s+time\s+to|it'?s\s+time\s+to)?\b|\breminders?\s+(?:to|about|for|of)\b/i;
const SHOW = /\b(?:show(?:s|ing)?|say(?:s|ing)?|display(?:s|ing)?|flash(?:es|ing)?)\b(?:\s+(?:a\s+|the\s+)?(?:message|words?|text))?\s*(?:saying\s+|that\s+says\s+)?["“']([^"”]{1,80}?)["”']/i;
/** "Says good morning at 8": words without quotes, when a time comes with them. */
const SAYS = /\b(?:says?|shows?|displays?)\s+(?!(?:me|my|it|that|the\s+(?:time|date|weather|hour|temperature)|time|a\s+(?:clock|face)|reminders?|when|if)\b)/i;
const MESSAGE_MAX = 47;
/** Nothing but words that join: what is left of "and 5 pm on Fridays". */
const JOINERS = /^(?:(?:and|but|or|then|also|again|to|at|on|by|for|from|the|every|each|in|of|a|an|it|only|just|as|well|too)\b[\s,&]*)*$/i;

/** What the screen shows: plain characters, a capital first, cut at a word. */
export function messageFrom(words: string): string {
  let s = words
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7e]+/g, screenText)
    .replace(/^[\s,;:."-]+|[\s,;:."-]+$/g, "")
    .replace(/\s+/g, " ")
    .replace(/^(?:to|about|of|that|with|and|then|please|i\s+(?:should|need\s+to|have\s+to))\s+/i, "")
    .replace(/\s+(?:at|on|from|every|each|and|or|by|for|in|too|as\s+well|please|silently|starting)$/i, "")
    .trim()
    .replace(/^not\s+to\s+/i, "don't ");
  if (JOINERS.test(s)) return "";
  if (s.length > MESSAGE_MAX) s = cutText(cutText(s, MESSAGE_MAX + 1).replace(/\s+\S*$/, ""), MESSAGE_MAX);
  return s.replace(/^((?:\p{Extended_Pictographic}\ufe0f?|\s)*)([a-z])/u, (_, before: string, c: string) => before + c.toUpperCase());
}

/** "Wake me at 6 with a loud alarm": how, not what. */
const WITH_NOISE = /\bwith\s+(?:(?:a|an|the|some|its|loud|soft|gentle|nice)\s+)*(?:alarms?|sounds?|beeps?|chimes?|buzzers?|noises?|voices?|music|faces?)\b/i;
/** "Stand up", "Stretch" → "Stand up and stretch". */
const joined = (xs: string[]): string => messageFrom(xs.filter(Boolean).map((x, i) => (i && !/^[A-Z](?:[A-Z]|\b)/.test(x) ? x[0].toLowerCase() + x.slice(1) : x)).join(" and "));
const sentencesOf = (text: string): string[] => text.replace(/\b([ap])\.m\b\.?/gi, "$1m").split(/[.!?;\n]+(?=\s|$)/).map((s) => s.trim()).filter(Boolean);
/** "between 9 and 5", "Monday, Wednesday and Friday" and "9 to 5" hold together when the list is taken apart. */
function pieces(text: string): string[] {
  const held: string[] = [];
  const hold = (s: string) => `\u0001${held.push(s) - 1}\u0002`;
  const days = new RegExp(String.raw`\b(?:(?:on|every)\s+)?${DAY}(?:\s*(?:,\s*and|,|and|&)\s*(?:on\s+)?${DAY})+\b`, "gi");
  const kept = text.replace(new RegExp(WINDOW.source, "gi"), hold).replace(new RegExp(EXCEPT.source, "gi"), hold).replace(days, hold);
  const back = (s: string): string => s.replace(/\u0001(\d+)\u0002/g, (_, i) => back(held[Number(i)]));
  return kept.split(/\s*(?:,\s*(?:and\s+)?(?:then\s+)?|\band\b(?:\s+then\b)?|\bbut\b(?=\s+(?:at|on)\b))\s*/i).map(back).filter((s) => s.trim());
}
/** Whom or which room it is for. */
const WHOSE = /\bfor\s+(?:my|our|the|his|her|their)\s+[\w']+(?:\s+(?:room|bedroom|office|desk|kitchen|study|house|home))?/gi;
/** A piece that starts something else than the next thing to be reminded of. */
const ANOTHER = /^(?:it|has|with|that|which|a|an|no|i|i'm|my|shows?|plays?|also|under|for\s+under|budget|please)\b/i;

/** "At 3 pm, no wait, 4 pm": the first time was a slip. */
const SLIP = new RegExp(String.raw`(?:\b(?:at|around)\s+)?\b${CLOCK}\s*[,.;–-]*\s*\b(?:(?:no|wait|actually|sorry|rather|or\s+rather|i\s+mean|make\s+(?:that|it)|scratch\s+that|oops)\b[\s,.]*)+(?:at\s+)?(?=${CLOCK})`, "gi");

/** "At 1 pm but at 2 pm" after a "not", "2 pm instead of 1 pm", "2 pm, not 1 pm": the time that no longer holds. */
const NOT_BUT = new RegExp(String.raw`\b(?:not|\w+n't)\b([^.;!?]*?)\bat\s+${CLOCK}\s*,?\s*but\s+(?:rather\s+)?at\s+(?=${CLOCK})`, "gi");
const INSTEAD = new RegExp(String.raw`\s*,?\s*\b(?:instead\s+of|rather\s+than|and\s+not|not|no\s+longer)\s+(?:at\s+)?(${CLOCK})(?!\w)`, "gi");

/** The text without times that were taken back, and those times. */
export function dropOldTimes(text: string): { text: string; old: string[] } {
  const old: string[] = [];
  const out = text
    .replace(SLIP, "at ")
    .replace(NOT_BUT, "$1at ")
    .replace(INSTEAD, (_, t: string) => {
      const read = readClock(t);
      if (read) old.push(read.time);
      return " ";
    });
  return { text: out, old };
}

/** "10 minutes before 9 am" → "at 8:50 am". */
const AROUND = new RegExp(String.raw`\b(?:at\s+)?(\d{1,2}|an?|half\s+an|five|ten|fifteen|twenty|thirty|two|three)\s+(minutes?|mins?|hours?)\s+(before|after)\s+(?:my\s+|our\s+|the\s+)?(${CLOCK})(?!\w)`, "gi");
const shiftTimes = (text: string): string =>
  text.replace(AROUND, (all, n: string, unit: string, dir: string, t: string) => {
    const base = readClock(t);
    const count = /^\d+$/.test(n) ? Number(n) : /half/i.test(n) ? 0.5 : NUMBERS[n.toLowerCase()];
    if (!base || !count) return all;
    const by = count * (/^h/i.test(unit) ? 60 : 1) * (/before/i.test(dir) ? -1 : 1);
    const m = (Number(base.time.slice(0, 2)) * 60 + Number(base.time.slice(3)) + by + 1440) % 1440;
    return `at ${hour12(toHhMm(m)).toLowerCase()}`;
  });

/** Why, not what: "because at weekends I'm away". */
const REASON = /^\W*(?:because|since|as|so\s+that|cause|cos|otherwise|if|when|while|before|after)\b/i;
const WHAT_AT = /^(?:my\s+)?((?!(?:it|and|but|also|meet|be|is|are|goes|only|not|please|make|move|change|set|add)\b)[a-z]+(?:\s+(?!at\b)[a-z]+)?)\s+at\s+(?=\d{1,2}(?::\d\d)?(?:\s*[ap]m)?\s*(?:,|and\b|&|every\b|daily\b|on\b|$))/i;
const NEVER_REMINDS = /\b(?:that|which|it)\s+(?:never|doesn't|does\s+not)\s+(?:remind|alert|nudge)s?\s+(?:me|us)(?:\s+(?:of|about)\s+\w+)?/i;
/** A "no" said of the reminder itself: "don't remind me at 3 pm" asks for none. */
const NONE = /\b(?:not|never|\w+n't|no|without|stop|cancel|remove|delete|no\s+longer)\s+(?:\w+\s+){0,1}$/i;
const BARE_TIME = /^\d{1,2}(?::\d{2})?(?=$|\s*(?:o'?clock|[ap]m\b|at\b|in\b|to\b|on\b|every\b|each\b|\u0001|and\b))/i;
const AND_CUE = /,?\s+and\s+((?:reminds?|tells?|wakes?|greets?|nudges?|alerts?|prompts?|shouts?\s+at|yells?\s+at)\s+(?:me|us|him|her|them)\b(?=[^.!?;\n]*\d))/gi;
const TIMES_ONLY = /\d|\b(?:noon|midday|midnight|o'?clock)\b/i;

export type SaidSchedules = {
  schedules: SaidSchedule[];
  rest: string;
  /** Things to be reminded of that came without a time, after ones that had one. */
  untimed: string[];
};

/** Each "and tells me …" that follows a time of its own starts a new sentence. What comes before it is looked up, not matched: that took too long. */
export function splitCues(text: string): string {
  let from = 0;
  return text.replace(AND_CUE, (all: string, cue: string, at: number) => {
    const lead = text.slice(from, at).split(/[.!?;\n]/).at(-1)!;
    from = at + all.length;
    return TIMES_ONLY.test(lead) ? `. ${cue}` : all;
  });
}

/** Every scheduled message in the text, and the text without the ones that only show words. */
export function statedSchedules(text: string): SaidSchedules {
  const out: SaidSchedule[] = [];
  const untimed: string[] = [];
  const never = new Set<number>();
  const left: string[] = [];
  let cut = false;
  const whole = shiftTimes(dropOldTimes(plainTimes(text)).text).replace(NOT_MISSING, " ");
  // "Greets me at 7:15 and tells me to go to bed at 11 pm": two of them, each with its own cue and time
  const apart = splitCues(whole);
  for (const full of sentencesOf(apart)) {
    const odd = full.match(ODD);
    const perDay = full.match(PER_DAY);
    const sentence = full.replace(ODD, (m) => ` ${new RegExp(String.raw`^every\s+other\s+(${DAY})$`, "i").exec(m)?.[1] ?? ""} `).replace(PER_DAY, " ");
    const show = sentence.match(SHOW);
    const cue = show ?? sentence.match(CUE) ?? (AT.test(sentence) ? sentence.match(SAYS) : null);
    // "Wake me up in the morning" could be a light, a sound or a face: that is asked, not scheduled
    // "Pills at 8, 14 and 20": what and when, and nothing else
    const plain = cue ? null : sentence.match(WHAT_AT);
    if (plain && !featuresNamed(plain[1]).length && !namesThing(plain[1])) return statedSchedules(text.replace(plain[1], `remind me about ${plain[1]}`));
    if (!cue || (/^wak/i.test(cue[0]) && !AT.test(sentence))) {
      const { off, rest } = readDays(sentence);
      for (const d of off) never.add(d);
      left.push(off.length ? rest : full);
      continue;
    }
    const before = sentence.slice(0, cue.index);
    if (NONE.test(before)) {
      for (const d of readDays(sentence).off) never.add(d);
      const kept = full.replace(NEVER_REMINDS, " ");
      if (kept !== full) cut = true;
      left.push(kept);
      continue;
    }
    const after = sentence.slice(cue.index! + cue[0].length);
    const first = out.length;
    const leadTime = readTime(before);
    const leadDays = readDays(leadTime.rest);
    const lead = { time: leadTime, days: daysFrom(leadDays, ALL_DAYS) };

    let buffer: string[] = [];
    let named = show ? messageFrom(show[1]) : /^wak/i.test(cue[0]) ? "Wake up" : /^greet/i.test(cue[0]) ? "Hello" : /^alarm/i.test(cue[0]) ? "Alarm" : "";
    let pendingDays: number[] | null = null;
    const add = (moment: Moment, days: number[] | null, message: string) => {
      const assumed = [...moment.assumed, ...(days ? [] : ["every day"])];
      const unclear = moment.unclear ?? (odd ? `A message repeats every week, so it can't run "${odd[0].trim()}". Pick the days.` : undefined);
      const firm = moment.firm ?? (odd ? "rhythm" : undefined);
      out.push({ when: moment.when(days ?? ALL_DAYS), message, said: sentence, assumed, ...(unclear ? { unclear } : {}), ...(firm ? { firm } : {}), ...(moment.zone ? { zone: moment.zone } : {}) });
    };
    const mineSoFar = () => out.slice(first);
    const all = pieces(after);
    let read = 0;
    for (const raw of all) {
      // "at 10, 1 and 4": the "at" is said once
      const last = out.length > first ? out[out.length - 1] : null;
      const listed = last?.when.kind === "at" && BARE_TIME.test(raw.trim()) ? `at ${raw.trim()}` : raw;
      // Six is early when it wakes someone
      const piece = /^(?:wak|alarm)/i.test(cue[0]) ? listed.replace(/\bat\s+([4-6](?::[0-5]\d)?)(?![:\d]|\s*[ap]m\b)/i, "at $1 am") : listed;
      const d = readDays(piece);
      const span = last?.when.kind === "every" && last.assumed.some((a) => / to /.test(a)) ? d.rest.match(WINDOW) : null;
      const hours = span && readWindow(span[1] ?? span[3], span[2] ?? span[4]);
      if (last?.when.kind === "every" && hours && !messageFrom(d.rest.replace(span[0], " "))) {
        // "Every 20 minutes to look away, 9 to 5:30 on weekdays": the hours of the one before
        last.when = { ...last.when, from: hours[0], to: hours[1], days: daysFrom(d, last.when.days) ?? last.when.days };
        last.assumed = last.assumed.filter((a) => !/ to /.test(a) && !(d.days && a === "every day"));
        read++;
        continue;
      }
      const t = readTime(d.rest);
      const words = messageFrom(t.rest.replace(WITH_NOISE, " "));
      if (last && d.off.length && !d.days && !t.moment) {
        // "no reminders on weekends" is about all of them
        for (const s of mineSoFar()) {
          s.when = { ...s.when, days: s.when.days.filter((x) => !d.off.includes(x)) };
          s.assumed = s.assumed.filter((a) => a !== "every day");
        }
        read++;
        continue;
      }
      if ((buffer.length || last) && ANOTHER.test(piece.trim())) break;
      const days = daysFrom(d, pendingDays ?? ALL_DAYS);
      if (t.moment) {
        const message = joined([...buffer, words]) || named;
        add(t.moment, days ?? pendingDays, message);
        [buffer, pendingDays, named] = [[], null, message];
      } else if (!words) {
        // only days: they belong to the time just read, or to the next one
        if (days && last) {
          const had = last.assumed.includes("every day") ? [] : last.when.days;
          last.when = { ...last.when, days: [...new Set([...had, ...days])].sort((a, b) => a - b) };
          last.assumed = last.assumed.filter((a) => a !== "every day");
        } else if (days) pendingDays = days;
      } else {
        if (last) {
          // what follows a complete one without a time of its own is something else, or a thing with no time
          if (startsAnew(piece, "to") || show || REASON.test(piece)) break;
          untimed.push(piece.trim());
          read++;
          break;
        }
        buffer.push(words);
        if (days) pendingDays = days;
      }
      read++;
    }
    if (out.length === first) {
      const message = joined(buffer) || named;
      const days = pendingDays ?? lead.days;
      if (lead.time.moment) add(lead.time.moment, days, message);
      else if (message && (days || perDay || odd || TIMES_ONLY.test(after)))
        add({ when: (x) => ({ kind: "at", time: "09:00", days: x }), assumed: [], unclear: perDay ? `At what times ${perDay[0].toLowerCase()}?` : "What time should it show?" }, days, message);
    } else if (lead.days) for (const s of mineSoFar()) if (s.assumed.includes("every day")) {
      s.when = { ...s.when, days: lead.days };
      s.assumed = s.assumed.filter((a) => a !== "every day");
    }
    // days said once, after the last of several times, are for all of them; so are words said after the times
    const mine = mineSoFar();
    const last = mine[mine.length - 1];
    if (mine.length > 1 && !last.assumed.includes("every day")) for (const s of mine) if (s.assumed.includes("every day")) {
      s.when = { ...s.when, days: last.when.days };
      s.assumed = s.assumed.filter((a) => a !== "every day");
    }
    for (let i = mine.length - 2; i >= 0; i--) if (!mine[i].message) mine[i].message = mine[i + 1].message;
    if (/^reminders?$/i.test(cue[0])) for (const s of mine) if (!s.message) {
      s.message = "Reminder";
      s.unclear ??= "What should it say?";
    }
    // What was read here is no request of its own; the words "remind me" and "alarm" still name a feature.
    const about = before.trim() ? leadDays.rest.replace(WHOSE, " ").replace(/(?:\s*\b(?:and|it|that|which|should|must|can|will|would|also|to|please|i|want|need|you)\b)+\s*$/i, "") : "";
    const names = /^alarm/i.test(cue[0]) ? "alarm" : /remind|^say/i.test(cue[0]) ? cue[0] : "";
    left.push(out.length > first ? [`${about}${names && names !== "alarm" && about ? " that " : " "}${names}`, ...all.slice(read)].join(", ") : full);
  }
  if (never.size) for (const s of out) {
    s.when = { ...s.when, days: s.when.days.filter((d) => !never.has(d)) };
    s.assumed = s.assumed.filter((a) => a !== "every day");
  }
  return { schedules: out.filter((s) => s.message && s.when.days.length), rest: out.length || never.size || cut ? left.join(". ") : text, untimed };
}
