/**
 * Reminders a model proposed, checked against the person's own words. The words decide the days; a model may word the
 * message better, work a time out ("5 minutes before") and read a time the word rules can't. Pure.
 */
import { statedExclusions } from "@/intake/exclude";
import { ALL_DAYS, readDays, readTime, type SaidSchedule } from "@/intake/when";
import { featuresNamed } from "@/intake/words";
import type { When } from "@/model/v1/behavior";
import type { Edit } from "./edits";

type RuleEdit = Extract<Edit, { kind: "set_rule" }>;
type Timed = Extract<When, { kind: "at" | "every" }>;

const OFFSET = /\b(\d+|an?|half\s+an?|quarter\s+of\s+an)\s*(min(?:ute)?s?|hours?)\s+(before|early|earlier|ahead|prior|after|afterwards|later)\b/i;
const FILLER = new Set(["time", "that", "this", "with", "your", "from", "have", "every", "when", "take", "make", "minutes", "hours"]);
const stems = (s: string): string[] => (s.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => !FILLER.has(w)).map((w) => w.slice(0, 5));
const numbers = (s: string): string[] => s.match(/\d+/g) ?? [];
/** In the characters the bot's screen has. */
const plain = (s: string): string => s.replace(/[\u2013\u2014]/g, "-").replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'").replace(/\u2026/g, "...").replace(/[^\x20-\x7e]/g, " ").replace(/\s+/g, " ").trim().slice(0, 47);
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

/** The reminders the words name, with what the model did better. */
export function improved(schedules: SaidSchedule[], planned: RuleEdit[], message: string): SaidSchedule[] {
  const left = [...planned];
  return schedules.map((s) => {
    const { when } = s;
    const moved = when.kind === "at" ? shifted(when.time, message) : null;
    const i = left.findIndex((e) => (moved ? e.when.kind === "at" && e.when.time === moved : sameTime(when, e.when)));
    if (i < 0) return s;
    const text = textOf(left.splice(i, 1)[0]);
    const quoted = new RegExp(`["“”']${s.message.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(message);
    return { ...s, ...(moved && when.kind === "at" ? { when: { ...when, time: moved } } : {}), ...(text && !quoted && fits(text, message) ? { message: text } : {}) };
  });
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
    return same ? { ...s, message: same } : s;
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
    schedules.push({ when, message: text, said: message, assumed: when.days.length === 7 && !/\b(?:every|each)\s*day|daily\b/i.test(message) ? ["every day"] : [], ...(unclear ? { unclear } : {}) });
  }
  return { schedules, others };
}
