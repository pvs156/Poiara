/**
 * Scheduled messages in a sentence: "reminds me to stretch at 3 pm on weekdays" → the rule that does it. Pure.
 * What had to be guessed is listed, so the reply can say so; a time that can't be told is a draft, never a guess that runs.
 */
import { hour12 } from "@/behavior/say";
import { toHhMm } from "@/behavior/schedule";
import type { When } from "@/model/v1/behavior";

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
const EXCEPT = new RegExp(String.raw`\b(?:except|but\s+not|not)\s+(?:on\s+|for\s+)?((?:${DAY}|weekends?)(?:\s*(?:,|and|or)\s*(?:on\s+)?(?:${DAY}))*)\b`, "i");

const MER = String.raw`(?:a\.?m\b\.?|p\.?m\b\.?)`;
const CLOCK = String.raw`(?:\d{1,2}(?::\d{2})?\s*${MER}|\d{1,2}:\d{2}|\d{1,2}(?:\s*o'?clock)?|noon|midday|midnight)`;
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
const ONCE = /\b(?:tomorrow|tonight|today|next\s+(?:week|month|year|\w+day)|on\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)\b(?:\s+\d+)?|on\s+the\s+\d+(?:st|nd|rd|th))\b/i;

/** "3 pm" → 15:00. `hint`: the words around it, for "8 at night". `later`: a time it must come after, for "9 to 5". */
function readClock(raw: string, hint = "", later?: string): { time: string; assumed?: string } | null {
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

/** The days a piece of text names, or null, and the text without them. */
export function readDays(text: string): { days: number[] | null; rest: string } {
  let rest = text;
  let days: Set<number> | null = null;
  const cutOut = (m: RegExpMatchArray) => (rest = `${rest.slice(0, m.index)} ${rest.slice(m.index! + m[0].length)}`);
  const not = rest.match(EXCEPT);
  const off = new Set<number>();
  if (not) {
    if (/weekend/i.test(not[1])) [0, 6].forEach((d) => off.add(d));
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
  if (off.size) days = new Set([...(days ?? ALL_DAYS)].filter((d) => !off.has(d)));
  return { days: days && [...days].sort((a, b) => a - b), rest };
}

type Moment = { when: (days: number[]) => Timed; assumed: string[]; unclear?: string };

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
      const a = readClock(w[1] ?? w[3]);
      // "9 to 5" is a working day; "from 9 to 11" stays in the morning
      const b = a && readClock(w[2] ?? w[4], "", a.time);
      if (a && b) [from, to] = [a.time, b.time];
      rest = cutOut(rest, w);
    } else assumed.push(`${hour12(from)} to ${hour12(to)}`);
    const everyMin = Math.min(240, Math.max(15, min));
    return { moment: { when: (days) => ({ kind: "every", everyMin, from, to, days }), assumed, ...(everyMin === min ? {} : { unclear: `The bot can repeat a message every 15 minutes to 4 hours, not every ${min < 60 ? `${min} minutes` : `${min / 60} hours`}.` }) }, rest };
  }
  const at = text.match(AT);
  if (at) {
    const read = readClock(at[1] ?? at[2], at[0] + (/\b(?:morning|evening|night|afternoon)s?\b/i.exec(text)?.[0].replace(/^night$/i, "at night") ?? ""));
    if (read) {
      const rest = cutOut(text, at).replace(/\b(?:every|each|in\s+the)\s+(?:morning|afternoon|evening|night)s?\b/gi, " ");
      const once = text.match(ONCE);
      return { moment: { when: (days) => ({ kind: "at", time: read.time, days }), assumed: read.assumed ? [read.assumed] : [], ...(once ? { unclear: `A rule repeats every week, so it can't be only for "${once[0]}".` } : {}) }, rest: once ? rest.replace(ONCE, " ") : rest };
    }
  }
  for (const [re, time] of VAGUE) {
    const m = text.match(re);
    if (m) return { moment: { when: (days) => ({ kind: "at", time, days }), assumed: [], unclear: `What time is "${m[0].trim()}"?` }, rest: cutOut(text, m) };
  }
  return { moment: null, rest: text };
}

const CUE = /\b(?:remind(?:s|ing)?|nudg(?:e|es|ing)|tell(?:s|ing)?|prompt(?:s|ing)?|alert(?:s|ing)?)\s+(?:me|us|him|her|them|my\s+\w+)\s*(?:to|about|of|that|when\s+it'?s\s+time\s+to|it'?s\s+time\s+to)?\b|\breminders?\s+(?:to|about|for|of)\b/i;
const SHOW = /\b(?:show(?:s|ing)?|say(?:s|ing)?|display(?:s|ing)?|flash(?:es|ing)?)\b(?:\s+(?:a\s+|the\s+)?(?:message|words?|text))?\s*(?:saying\s+|that\s+says\s+)?["“']([^"”]{1,80}?)["”']/i;
const MESSAGE_MAX = 47;

/** What the screen shows: plain characters, a capital first, cut at a word. */
export function messageFrom(words: string): string {
  let s = words
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7e]/g, " ")
    .replace(/^[\s,;:.-]+|[\s,;:.-]+$/g, "")
    .replace(/\s+/g, " ")
    .replace(/^(?:to|about|of|that|and|then|please|i\s+(?:should|need\s+to|have\s+to))\s+/i, "")
    .replace(/\s+(?:at|on|from|every|each|and|or|by|for|in|too|as\s+well|please|silently|starting)$/i, "")
    .trim();
  if (s.length > MESSAGE_MAX) s = s.slice(0, MESSAGE_MAX + 1).replace(/\s+\S*$/, "").slice(0, MESSAGE_MAX);
  return s ? s[0].toUpperCase() + s.slice(1) : "";
}

/** "Stand up", "Stretch" → "Stand up and stretch". */
const joined = (xs: string[]): string => messageFrom(xs.filter(Boolean).map((x, i) => (i && !/^[A-Z](?:[A-Z]|\b)/.test(x) ? x[0].toLowerCase() + x.slice(1) : x)).join(" and "));
const sentencesOf = (text: string): string[] => text.replace(/\b([ap])\.m\b\.?/gi, "$1m").split(/[.!?;\n]+(?=\s|$)/).map((s) => s.trim()).filter(Boolean);
/** "between 9 and 5", "Monday, Wednesday and Friday" and "9 to 5" hold together when the list is taken apart. */
function pieces(text: string): string[] {
  const held: string[] = [];
  const hold = (s: string) => `\u0001${held.push(s) - 1}\u0002`;
  const days = new RegExp(String.raw`\b(?:(?:on|every)\s+)?${DAY}(?:\s*(?:,\s*and|,|and|&)\s*(?:on\s+)?${DAY})+\b`, "gi");
  const kept = text.replace(new RegExp(WINDOW.source, "gi"), hold).replace(EXCEPT, hold).replace(days, hold);
  const back = (s: string): string => s.replace(/\u0001(\d+)\u0002/g, (_, i) => back(held[Number(i)]));
  return kept.split(/\s*(?:,\s*(?:and\s+)?(?:then\s+)?|\band\b(?:\s+then\b)?)\s*/i).map(back).filter((s) => s.trim());
}
/** A piece that starts something else than the next thing to be reminded of. */
const ANOTHER = /^(?:it|has|with|that|which|a|an|no|i|i'm|my|shows?|plays?|also|under|for\s+under|budget|please)\b/i;

/** "At 3 pm, no wait, 4 pm": the first time was a slip. */
const SLIP = new RegExp(String.raw`(?:\b(?:at|around)\s+)?\b${CLOCK}\s*[,.;–-]*\s*\b(?:(?:no|wait|actually|sorry|rather|or\s+rather|i\s+mean|make\s+(?:that|it)|scratch\s+that|oops)\b[\s,.]*)+(?:at\s+)?(?=${CLOCK})`, "gi");

/** Every scheduled message in the text, and the text without the ones that only show words. */
export function statedSchedules(text: string): { schedules: SaidSchedule[]; rest: string } {
  const out: SaidSchedule[] = [];
  let rest = text;
  for (const sentence of sentencesOf(text.replace(/’/g, "'").replace(SLIP, "at "))) {
    const show = sentence.match(SHOW);
    const cue = show ?? sentence.match(CUE);
    if (!cue) continue;
    const before = sentence.slice(0, cue.index);
    const after = sentence.slice(cue.index! + cue[0].length);
    const first = out.length;
    const lead = { time: readTime(before), days: readDays(before).days };

    let buffer: string[] = [];
    let named = show ? messageFrom(show[1]) : "";
    let pendingDays: number[] | null = null;
    const add = (moment: Moment, days: number[] | null, message: string) => {
      const assumed = [...moment.assumed, ...(days ? [] : ["every day"])];
      out.push({ when: moment.when(days ?? ALL_DAYS), message, said: sentence, assumed, ...(moment.unclear ? { unclear: moment.unclear } : {}) });
    };
    for (const piece of pieces(after)) {
      if (buffer.length + (out.length - first) > 0 && ANOTHER.test(piece.trim())) break;
      const d = readDays(piece);
      const t = readTime(d.rest);
      const words = messageFrom(t.rest);
      if (t.moment) {
        const message = joined([...buffer, words]) || named;
        add(t.moment, d.days ?? pendingDays, message);
        [buffer, pendingDays, named] = [[], null, message];
      } else if (!words) {
        // only days: they belong to the time just read, or to the next one
        const prev = out.length > first ? out[out.length - 1] : null;
        if (d.days && prev && prev.when.kind !== undefined) {
          const had = prev.assumed.includes("every day") ? [] : prev.when.days;
          prev.when = { ...prev.when, days: [...new Set([...had, ...d.days])].sort((a, b) => a - b) };
          prev.assumed = prev.assumed.filter((a) => a !== "every day");
        } else if (d.days) pendingDays = d.days;
      } else {
        if (out.length > first) break; // what follows a complete one without a time of its own is something else
        buffer.push(words);
        if (d.days) pendingDays = d.days;
      }
    }
    if (out.length === first) {
      const message = joined(buffer) || named;
      const days = pendingDays ?? lead.days;
      if (lead.time.moment) add(lead.time.moment, days, message);
      else if (days && message) add({ when: (x) => ({ kind: "at", time: "09:00", days: x }), assumed: [], unclear: "What time should it show?" }, days, message);
    } else if (lead.days) for (const s of out.slice(first)) if (s.assumed.includes("every day")) {
      s.when = { ...s.when, days: lead.days };
      s.assumed = s.assumed.filter((a) => a !== "every day");
    }
    // days said once, after the last of several times, are for all of them
    const mine = out.slice(first);
    const last = mine[mine.length - 1];
    if (mine.length > 1 && !last.assumed.includes("every day")) for (const s of mine) if (s.assumed.includes("every day")) {
      s.when = { ...s.when, days: last.when.days };
      s.assumed = s.assumed.filter((a) => a !== "every day");
    }
    if (show && out.length > first) rest = rest.replace(sentence.slice(cue.index!), " ");
  }
  return { schedules: out.filter((s) => s.message), rest };
}
