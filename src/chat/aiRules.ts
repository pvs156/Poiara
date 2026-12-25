/**
 * Reminders a model proposed, checked against the person's own words. The words decide the days; a model may word the
 * message better, work a time out ("5 minutes before") and read a time the word rules can't. Pure.
 */
import { statedExclusions } from "@/intake/exclude";
import { hour12 } from "@/behavior/say";
import { plainTimes } from "@/intake/clock";
import { ALL_DAYS, readDays, readTime, type SaidSchedule } from "@/intake/when";
import { notEnglish } from "@/intake/spelling";
import { featuresNamed } from "@/intake/words";
import type { When } from "@/model/v1/behavior";
import { cutText, screenText, splitEmoji } from "@/emoji/text";
import type { Edit } from "./edits";

type RuleEdit = Extract<Edit, { kind: "set_rule" }>;
type Timed = Extract<When, { kind: "at" | "every" }>;

const OFFSET = /\b(\d+|an?|half\s+an?|quarter\s+of\s+an)\s*(min(?:ute)?s?|hours?)\s+(before|early|earlier|ahead|prior|after|afterwards|later)\b/i;
const FILLER = new Set(["time", "that", "this", "with", "your", "from", "have", "every", "when", "take", "make", "minutes", "hours", "the", "and", "for", "you", "now", "are", "its", "has", "can", "get", "not", "out"]);
const stems = (s: string): string[] => (s.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((w) => !FILLER.has(w)).map((w) => w.slice(0, 5));
const numbers = (s: string): string[] => s.match(/\d+/g) ?? [];
/** In the characters the bot's screen has. */
const plain = (s: string): string => cutText(screenText(s.replace(/[\u2013\u2014]/g, "-").replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'").replace(/\u2026/g, "...")), 47).replace(/\s+/g, " ").trim();
const textOf = (e: RuleEdit): string => e.do.flatMap((a) => (a.kind === "message" ? [plain(a.text)] : []))[0] ?? "";

/** Words the person would know as their own: about the same thing, with no amount they didn't give. */
function fits(text: string, message: string): boolean {
  const said = new Set(stems(message));
  return stems(text).some((w) => said.has(w)) && numbers(text).every((n) => numbers(message).includes(n));
}

const sameTime = (a: Timed, b: When): boolean => (a.kind === "at" ? b.kind === "at" && b.time === a.time : b.kind === "every" && b.everyMin === a.everyMin && b.from === a.from && b.to === a.to);

/** The time the message puts a while before or after this one, or null. */
function shifted(time: string, message: string): string | null {
  const m = message.match(OFFSET);
  if (!m) return null;
  const n = /^\d/.test(m[1]) ? Number(m[1]) : /^half/i.test(m[1]) ? 0.5 : /^quarter/i.test(m[1]) ? 0.25 : 1;
  const min = (/^h/i.test(m[2]) ? n * 60 : n) * (/^(?:after|later)/i.test(m[3]) ? 1 : -1);
  const at = (((Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`;
}

/** Are this rule's times the person's own? Every hour and minute in it is one they gave, in digits or in words. */
export function saidTimes(e: RuleEdit, message: string): boolean {
  const text = plainTimes(message);
  const given = numbers(text).map(Number);
  if (/\b(?:noon|midday)\b/i.test(text)) given.push(12);
  if (/\bmidnight\b/i.test(text)) given.push(0, 12);
  const ok = (t: string): boolean => {
    const [h, m] = t.split(":").map(Number);
    return (given.includes(h) || given.includes(h % 12 || 12)) && (!m || given.includes(m));
  };
  return e.when.kind === "at" ? ok(e.when.time) || OFFSET.test(message) : e.when.kind === "every" ? ok(e.when.from) && ok(e.when.to) : false;
}

const alsoOf = (e: RuleEdit) => e.do.filter((a) => a.kind !== "message");

/**
 * The reminders of a message, from the model's rules and the word rules together. A rule of the model's whose time the
 * person gave is kept as it is: its time, its window, its words and what else it does. The words check it: the days they
 * state win, a date or another time zone switches it off, and what the model left out is put back. A half-read time of
 * the word rules gives way to a rule of the model's.
 */
export function settled(schedules: SaidSchedule[], planned: RuleEdit[], message: string): SaidSchedule[] {
  const left = planned.filter((e) => e.when.kind === "at" || e.when.kind === "every");
  const take = (i: number): RuleEdit | null => (i < 0 ? null : left.splice(i, 1)[0]);
  const about = (s: SaidSchedule, e: RuleEdit): boolean => stems(s.message).some((w) => stems(textOf(e)).includes(w));
  const namesDays = readDays(message).days !== null;
  const daysOf = (e: RuleEdit): number[] => (namesDays && "days" in e.when && e.when.days.length ? e.when.days : [...ALL_DAYS]);
  const better = (s: SaidSchedule, e: RuleEdit): string => {
    const text = textOf(e);
    const quoted = new RegExp(`["“”']${s.message.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(message);
    return text && !quoted && fits(text, message) ? text : s.message;
  };
  // The exact ones first, so a loose match never takes a rule that belongs to another reminder.
  const found = schedules.map((s): RuleEdit | null => {
    const moved = s.when.kind === "at" ? shifted(s.when.time, message) : null;
    return take(left.findIndex((e) => (moved ? e.when.kind === "at" && e.when.time === moved : sameTime(s.when, e.when))));
  });
  schedules.forEach((s, i) => {
    found[i] ??= take(left.findIndex((e) => e.when.kind === s.when.kind && (s.when.kind === "every" ? (e.when as typeof s.when).everyMin === s.when.everyMin : about(s, e) || s.firm === "zone")));
  });
  const out = schedules.flatMap((s, i): SaidSchedule[] => {
    const e = found[i];
    // "After 8" is no reminder when the model read the message whole.
    if (!e) return [s];
    const { unclear, ...rest } = s;
    const stated = !s.assumed.includes("every day");
    const guessed = Boolean(unclear) || s.assumed.some((a) => / as | to /.test(a));
    const moved = s.when.kind === "at" ? shifted(s.when.time, message) : null;
    const theirs = moved ? true : s.firm === "zone" || (guessed || s.when.kind === "every" ? saidTimes(e, message) : false);
    const base = theirs ? e.when : s.when;
    const when = { ...base, days: stated ? s.when.days : daysOf(e) } as Timed;
    const local = s.firm === "zone" && s.when.kind === "at" && e.when.kind === "at" && e.when.time !== s.when.time ? `The bot goes by your local time. Is ${hour12(s.when.time)} ${s.zone} the same as ${hour12(e.when.time)} for you?` : unclear;
    const keep = s.firm ? local : !e.on && !theirs ? unclear : undefined;
    return [{ ...rest, when, message: theirs || sameTime(when, e.when) || s.firm ? better(s, e) : s.message, also: alsoOf(e), assumed: s.assumed.filter((a) => !(theirs && / as | to /.test(a)) && !(a === "every day" && when.days.length < 7)), ...(keep ? { unclear: keep } : {}) }];
  });
  let readIt = false;
  // What only the model read, at a time the person did give.
  for (const e of left) {
    const text = textOf(e);
    const when = e.when as Timed;
    if (!e.on || !text || !saidTimes(e, message) || !(fits(text, message) || notEnglish(message)) || out.some((s) => sameTime(s.when, when))) continue;
    readIt = true;
    out.push({ when: { ...when, days: daysOf(e) }, message: text, said: message.slice(0, 300), assumed: namesDays ? [] : ["every day"], also: alsoOf(e) });
  }
  // "After 8" is no reminder when the model read the times of the message better.
  return readIt ? out.filter((s) => !s.unclear || s.firm || found[schedules.findIndex((x) => x.said === s.said && x.message === s.message)]) : out;
}

/** The model's change to a rule there is, held to the message: a time or days nobody named stay as they were. */
export function changedRule(e: RuleEdit, was: { when: When; do: RuleEdit["do"] }, message: string): RuleEdit {
  if ((e.when.kind !== "at" && e.when.kind !== "every") || e.when.kind !== was.when.kind) return e;
  const had = was.when as Timed;
  const days = readDays(message).days !== null || /\b(?:day|week|except|skip)\w*/i.test(message) ? e.when.days : had.days;
  return { ...e, when: { ...e.when, days: days.length ? days : had.days } };
}

const ASKS_REMINDER = /\b(?:remind|nag|pok|nudg|prod|ping|alert|tell|wak|prompt|notif)\w*\s+(?:me|us|him|her|them|my)\b/i;
/** What is left of a list of things Poiara lacks after these edits: not the reminders they make, nor what they rule out. */
export function stillLacking(all: string[], edits: Edit[]): string[] {
  const ruledOut = edits.flatMap((e) => (e.kind === "set_exclusions" ? e.add.map((x) => x.what) : []));
  const added = edits.flatMap((e) => (e.kind === "set_features" ? e.add : []));
  /** "Never reminds me": a bot without it is what was asked for. */
  const without = (u: string): boolean => {
    const m = u.match(/^\W*(?:never|no|not|without|doesn't|does not|don't)\b(.*)/i);
    const named = m ? featuresNamed(m[1]) : [];
    return named.length > 0 && !named.some((f) => added.includes(f));
  };
  const lacking = all.filter((u) => !without(u) && !(ruledOut.includes("sound") && /^\W*(?:(?:is|be|being|stays?)\s+)?(?:quiet|silent|mute)\w*\W*$/i.test(u)) && !statedExclusions(`no ${u}`).exclude.some((x) => ruledOut.includes(x.what)) && !(ruledOut.includes("motion") && /^(?:to\s+)?mov(?:e|es|ing|ement)\b/i.test(u)) && !(ruledOut.includes("voice") && /^(?:to\s+)?(?:talk|speak)(?:s|ing)?$/i.test(u)));
  const made = edits.filter((e): e is RuleEdit => e.kind === "set_rule" && (e.when.kind === "at" || e.when.kind === "every"));
  if (!made.length) return lacking;
  const about = new Set(made.flatMap((e) => stems(textOf(e))));
  return lacking.filter((u) => !ASKS_REMINDER.test(u) && !readTime(u).moment && !readDays(u).days && !/\bschedule/i.test(u) && !stems(u).some((w) => about.has(w)));
}

/** A model leaves the days empty when none was named, and a rule on no day never runs. */
export const everyDay = (e: RuleEdit): RuleEdit => ("days" in e.when && !e.when.days.length ? { ...e, when: { ...e.when, days: [...ALL_DAYS] } } : e);

/** A reminder there already is, asked for again, keeps the words it has: it is the same one. */
export function known(schedules: SaidSchedule[], asked: SaidSchedule[], rules: readonly { when: When; do: RuleEdit["do"] }[]): SaidSchedule[] {
  return schedules.map((s, i) => {
    const words = stems(asked[i]?.message ?? s.message);
    const had = rules.flatMap((r) => (sameTime(s.when as Timed, r.when) && "days" in r.when && String([...r.when.days].sort()) === String([...s.when.days].sort()) ? r.do.flatMap((a) => (a.kind === "message" ? [a.text] : [])) : []));
    const same = words.length ? had.find((t) => words.every((w) => stems(t).includes(w))) : undefined;
    // With an emoji it is said anew.
    return same && !splitEmoji(s.message).arts.length ? { ...s, message: same } : s;
  });
}

/** Reminders only the model could read, as if the words had named them. One without a message stays a rule of its own. */
export function schedulesFrom(planned: RuleEdit[], message: string): { schedules: SaidSchedule[]; others: RuleEdit[] } {
  const schedules: SaidSchedule[] = [];
  const others: RuleEdit[] = [];
  const { moment } = readTime(message);
  for (const e of planned) {
    const { when } = e;
    const text = textOf(e);
    if (e.id !== undefined || (when.kind !== "at" && when.kind !== "every") || !text) {
      others.push(e);
      continue;
    }
    const unclear = e.on ? undefined : moment ? moment.unclear : "What time should it show?";
    schedules.push({ when, message: text, said: message, also: alsoOf(e), assumed: when.days.length === 7 && !/\b(?:every|each)\s*day|daily\b/i.test(message) ? ["every day"] : [], ...(unclear ? { unclear } : {}) });
  }
  return { schedules, others };
}
