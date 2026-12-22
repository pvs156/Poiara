/**
 * The bot's `@evt` lines, and how they compare with the simulation. Pure.
 * A match says the bot did the same things in the same order as the simulation. It says nothing about the build.
 */
import type { SimEvent } from "@/model/v1/sim";
import { clockAt, EMPTY, HOLD_MS, MINUTE_MS, PRESS_MS, stateAt, TALK_MS } from "./engine";
import { whyNotEvent } from "./script";
import type { BotKit, Timeline, TraceEvent } from "./types";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
type TimelineEvent = { ms: number; event: TraceEvent };

/** Everything a bot would send during this simulation. */
export const eventsOf = (t: Timeline): TimelineEvent[] => t.entries.flatMap((e) => (e.trace ? [{ ms: e.ms, event: e.trace }] : []));

/** The line the firmware sends, key for key (beh_event in mod_behavior.h): the time first, then the rest. */
export function formatTrace({ name, d, t, ...rest }: TraceEvent): string {
  return `@evt ${name} ${JSON.stringify({ ...(d === undefined ? {} : { d }), ...(t === undefined ? {} : { t }), ...rest })}`;
}

function readEvent(name: string, data: Record<string, unknown>): TraceEvent | null {
  const when = { ...(typeof data.d === "number" ? { d: data.d } : {}), ...(typeof data.t === "string" ? { t: data.t } : {}) };
  switch (name) {
    case "boot":
      return typeof data.rules === "number" ? { name, ...when, rules: data.rules, ...(typeof data.hash === "string" ? { hash: data.hash } : {}) } : null;
    case "beh.fire":
      return typeof data.rule === "string" ? { name, ...when, rule: data.rule } : null;
    case "alert.start":
      return (data.from === "rule" || data.from === "reminder") && typeof data.text === "string" && typeof data.sound === "boolean" ? { name, ...when, from: data.from, text: data.text, sound: data.sound } : null;
    case "alert.stop":
    case "button":
      return { name, ...when };
    default:
      return null;
  }
}

/** One event as the device link hands it over, or null when it is not one of the behavior's. */
export const toTraceEvent = (name: string, data: unknown): TraceEvent | null => (data && typeof data === "object" && !Array.isArray(data) ? readEvent(name, data as Record<string, unknown>) : null);

/** The behavior's events in a pasted log. Everything else in it is ignored. */
export function parseTrace(log: string): TraceEvent[] {
  return log.split(/\r?\n/).flatMap((line) => {
    const m = /@evt ([a-z][a-z0-9.]*) (\{.*\})\s*$/.exec(line);
    if (!m) return [];
    try {
      const event = toTraceEvent(m[1], JSON.parse(m[2]));
      return event ? [event] : [];
    } catch {
      return [];
    }
  });
}

export type Comparison =
  /** The bot sent nothing to compare. */
  | { kind: "empty" }
  /** Everything so far is the same, and the bot has more to do. Only while listening live. */
  | { kind: "waiting"; matched: number; total: number; sawStart: boolean }
  | { kind: "match"; matched: number; total: number; sawStart: boolean }
  | { kind: "differs"; matched: number; total: number; sawStart: boolean; message: string };

const ruleName = (t: Timeline, id: string) => (t.ruleNumbers[id] ? `rule ${t.ruleNumbers[id]}` : "a rule that isn't in this design");
const upper = (s: string) => s[0].toUpperCase() + s.slice(1);
const stampOf = (e: TraceEvent) => (e.d !== undefined && e.t !== undefined ? `${DAYS[e.d] ?? "?"} ${e.t}` : "");
const when = (e: TraceEvent) => (stampOf(e) ? ` (${stampOf(e)})` : "");

/** "rule 1 runs", "the alert is dismissed": one event in plain words. */
function what(t: Timeline, e: TraceEvent): string {
  switch (e.name) {
    case "boot":
      return "the bot starts";
    case "beh.fire":
      return `${ruleName(t, e.rule)} runs`;
    case "alert.start":
      return `${e.from === "rule" ? "a message" : "a reminder"} shows${e.text ? `: "${e.text}"` : ""}`;
    case "alert.stop":
      return "the alert is dismissed";
    case "button":
      return "the button is pressed";
  }
}
/** What the bot had on it before the comparison can make it differ, though it does nothing wrong. "" when it can't be that. */
function ownCause(want: TraceEvent | null, got: TraceEvent): string {
  if (got.name === "alert.start" && got.from === "reminder") return " If that is a reminder saved on the bot, the bot is right: delete it on the bot's page and start over. You can add it again afterwards.";
  if (got.name === "alert.stop" && want?.name === "button") return " If a message was already showing on the bot, that press only dismissed it: start over.";
  return "";
}
const timed = (t: Timeline, id: string) => t.behavior.rules.some((r) => r.id === id && (r.when.kind === "at" || r.when.kind === "every"));

/** Why a rule should not have run at all, or null. */
function shouldNotRun(t: Timeline, got: TraceEvent): string | null {
  if (got.name !== "beh.fire") return null;
  if (!t.ruleNumbers[got.rule]) return "Your bot ran a rule that isn't in this design. Install the design again, then compare.";
  return t.entries.some((e) => e.skipped?.ruleId === got.rule && e.skipped.weekday === got.d && e.skipped.time === got.t) ? `Your bot ran ${ruleName(t, got.rule)} at ${got.t} on ${DAYS[got.d!]}. The simulation skips it: quiet hours.` : null;
}

const isPress = (e: SimEvent) => e.type === "button" || e.type === "voice-hold";
/**
 * Which of these events the bot's clock sets the time of: a timed rule, a reminder, the alert either shows, and that
 * alert going by itself. A person presses when they press, and what follows from that has no time to compare.
 */
function clocked(t: Timeline, want: TimelineEvent[]): boolean[] {
  let fired = false;
  let alert = false;
  return want.map(({ ms, event: e }) => {
    if (e.name === "beh.fire") return (fired = timed(t, e.rule));
    if (e.name === "alert.start") return (alert = e.from === "rule" ? fired : t.script.some((x) => x.type === "reminder-add" && x.time === e.t));
    return e.name === "alert.stop" && alert && !t.script.some((x) => isPress(x) && pressEnd(x) === ms);
  });
}
const hasTime = (e: TraceEvent) => e.d !== undefined && e.t !== undefined;

/** What is different about two events, in words, or null when they are the same. `byClock`: its time is compared too (clocked). */
function difference(t: Timeline, want: TraceEvent, got: TraceEvent, byClock: boolean): string | null {
  const stray = got.name === "beh.fire" && want.name === "beh.fire" && want.rule === got.rule && want.d === got.d && want.t === got.t ? null : shouldNotRun(t, got);
  if (stray) return stray;
  const other = `In the simulation, ${what(t, want)}${when(want)}. On your bot, ${what(t, got)}${when(got)} instead.${ownCause(want, got)}`;
  if (want.name !== got.name) return other;
  if (want.name === "boot" && got.name === "boot" && want.rules !== got.rules)
    return `Your bot has ${got.rules} rule${got.rules === 1 ? "" : "s"} and this design sends ${want.rules}. Install the design again, then compare.`;
  // Firmware from before this code sends none: sawRules() then says that they were not compared.
  if (want.name === "boot" && got.name === "boot" && got.hash !== undefined && want.hash !== got.hash) return OTHER_RULES;
  if (want.name === "beh.fire" && got.name === "beh.fire") {
    if (want.rule !== got.rule) return other;
    // Only a timed rule has a time it must run at, and only a bot with a set clock says when it did.
    if (timed(t, want.rule) && got.t !== undefined && got.d !== undefined && (want.t !== got.t || want.d !== got.d))
      return `${upper(ruleName(t, want.rule))} runs at ${want.t} on ${DAYS[want.d!]} in the simulation. Your bot ran it at ${got.t} on ${DAYS[got.d]}.`;
  }
  if (want.name === "alert.start" && got.name === "alert.start") {
    if (want.from !== got.from) return other;
    if (want.text !== got.text) return `The message is different. The simulation shows "${want.text}"; your bot shows "${got.text}".`;
    if (want.sound !== got.sound) return want.sound ? "The alert has a sound in the simulation, and is silent on your bot." : "The alert is silent in the simulation, and has a sound on your bot.";
  }
  // The rule's own time is told above. Only a bot with a set clock says when it was.
  if (want.name !== "beh.fire" && byClock && hasTime(want) && hasTime(got) && (want.t !== got.t || want.d !== got.d)) return `In the simulation, ${what(t, want)}${when(want)}. On your bot, it was at ${got.t} on ${DAYS[got.d!]}.`;
  return null;
}

const OTHER_RULES = "Your bot has other rules or quiet hours than this design. Install the design again, then compare.";
/** The short code of the rules the bot said it has when it last started: undefined when it did not say. */
function rulesSent(t: Timeline, sent: TraceEvent[]): string | null | undefined {
  const boot = sent.findLast((e) => e.name === "boot");
  return boot?.name === "boot" ? (boot.hash ?? (t.rulesHash ? undefined : null)) : undefined;
}
/**
 * Whether the bot's rules themselves were compared with the design's. Its events name only the rule that ran, and a
 * rule keeps its id when it is edited, so without this a match says nothing about smiles, nods, chimes and later messages.
 * `asked`: the bot's answer to beh.rules (Session.rules).
 */
export const sawRules = (t: Timeline, sent: TraceEvent[], asked?: string | null): boolean => asked !== undefined || rulesSent(t, sent) !== undefined;

const startsOf = (t: Timeline) => eventsOf(t).filter((e) => e.event.name === "boot");
/** What the bot should send, without the starts nobody saw (`missed`, counted from 0) and what a start-up rule did in them. */
function expected(t: Timeline, missed: number[]): TimelineEvent[] {
  const gone = missed.map((n) => startsOf(t)[n]?.ms);
  return eventsOf(t).filter((e) => !gone.includes(e.ms));
}

function compare(t: Timeline, sent: TraceEvent[], opts: { live?: boolean; missed?: number[] }): { result: Comparison; missed: number[]; /** The bot did more than was compared. */ extra: TraceEvent | null; want: TimelineEvent[]; /** clocked(), for each of `want`. */ byClock: boolean[]; got: TraceEvent[] } {
  const starts = startsOf(t).length;
  const seen = sent.flatMap((e, i) => (e.name === "boot" ? [i] : []));
  let missed = opts.missed?.length ? opts.missed : seen.length > 0 || (!!opts.live && !sent.length) ? [] : [0];
  // It started more often than expected, so a start that was left out has been seen after all.
  if (seen.length > starts - missed.length) missed = [];
  const sawStart = !missed.includes(0);
  // An older session may be in the log too: count the starts back from its end.
  const got = seen.length && starts && sawStart ? sent.slice(seen[Math.max(0, seen.length - (starts - missed.length))]) : sent;
  const want = expected(t, missed);
  const byClock = clocked(t, want);
  const total = want.length;
  const say = (result: Comparison) => ({ result, missed, extra: got[total] ?? null, want, byClock, got });
  if (!got.length && !opts.live) return say({ kind: "empty" });
  for (let i = 0; i < total; i++) {
    if (i >= got.length)
      return say(opts.live ? { kind: "waiting", matched: i, total, sawStart } : { kind: "differs", matched: i, total, sawStart, message: `Your bot's log ends early. Next in the simulation: ${what(t, want[i].event)}${when(want[i].event)}.` });
    const message = difference(t, want[i].event, got[i], byClock[i]);
    if (message) return say({ kind: "differs", matched: i, total, sawStart, message });
  }
  if (got.length > total && !opts.live) return say({ kind: "differs", matched: total, total, sawStart, message: `Your bot did one more thing after the script ended: ${what(t, got[total])}${when(got[total])}.` });
  return say({ kind: "match", matched: total, total, sawStart });
}

/**
 * Compares what the bot sent with the simulation: the order of the events, each message and each dismissal, the times
 * the bot's clock sets, and that no rule ran in quiet hours. It stops at the first difference. `live`: more may still come. A log can't show that the bot
 * was on during quiet hours: only follow() can tell that they were really played.
 */
export const compareTrace = (t: Timeline, sent: TraceEvent[], opts: { live?: boolean } = {}): Comparison => compare(t, sent, opts).result;

export type EventRow = {
  /** "Rule 1 runs" */
  text: string;
  /** "Mon 15:00" in the simulation, or "" while the bot has no clock. */
  when: string;
  /** "waiting": a connected bot has yet to do it. "skipped": not compared, because the bot has other rules, didn't say which it has, or the order was lost before it. */
  status: "match" | "differs" | "waiting" | "skipped";
  /** On a match: the bot didn't say when, or a person set the time. */
  time?: "not compared";
  why?: string;
};
const NO_RULES = "Your bot started, but its firmware doesn't say which rules it has.";
/** Whether the bot said, at a start or when asked (Session.rules), that it has other rules than the design. */
const otherRules = (t: Timeline, got: TraceEvent[], asked?: string | null): boolean => {
  const start = startsOf(t)[0]?.event;
  return (asked !== undefined && asked !== t.rulesHash) || (!!start && got.some((e) => e.name === "boot" && difference(t, start, e, false) !== null));
};
/**
 * Every event of the simulation, with what the bot did for it. Nothing is called a match once the order is lost, or on
 * a bot with other rules. `rules`: the bot's answer to beh.rules (Session.rules).
 */
export function eventRows(t: Timeline, sent: TraceEvent[], opts: { live?: boolean; missed?: number[]; rules?: string | null } = {}): EventRow[] {
  if (!sent.length && !opts.live) return [];
  const { want, byClock, got } = compare(t, sent, opts);
  const other = otherRules(t, got, opts.rules);
  let lost = false;
  const row = (e: TraceEvent, status: EventRow["status"], why?: string): EventRow => ({ text: upper(what(t, e)), when: stampOf(e), status, ...(why ? { why } : {}) });
  const rows = want.map(({ event }, i) => {
    const start = event.name === "boot" && got[i]?.name === "boot";
    if (lost || (other && !start)) return row(event, "skipped");
    if (!got[i]) return opts.live ? row(event, "waiting") : row(event, "differs", "Your bot's log doesn't have this.");
    const why = difference(t, event, got[i], byClock[i]);
    if (!why && other) return row(event, "skipped");
    if (!why && start && !sawRules(t, [got[i]], opts.rules)) return row(event, "skipped", NO_RULES);
    if (!why) return { ...row(event, "match"), ...(hasTime(event) && !(byClock[i] && hasTime(got[i])) && { time: "not compared" as const }) };
    lost = event.name !== got[i].name || (event.name === "beh.fire" && got[i].name === "beh.fire" && event.rule !== (got[i] as { rule: string }).rule);
    return row(event, "differs", why);
  });
  const more = lost || other ? [] : got.slice(want.length).map((e) => row(e, "differs", shouldNotRun(t, e) ?? "This isn't in the simulation."));
  return [...rows, ...more];
}

/** What no comparison can tell, for the parts this bot has: a person has to look and listen. */
export const notChecked = (kit: BotKit): string[] => [...(kit.sound ? ["Loudness"] : []), ...(kit.nod ? ["Motion strength"] : []), ...(kit.screen ? ["Screen brightness"] : []), "Wi-Fi reception"];

/** What a person does on the real bot for this event of the script, or null when there is nothing to do. */
export function instruction(e: SimEvent): string | null {
  switch (e.type) {
    case "power-on":
    case "power-off":
      return null; // the bot's own start stands for both
    case "wifi-on":
      return "Turn the Wi-Fi back on.";
    case "wifi-off":
      return "Turn the Wi-Fi off.";
    case "button":
      return (e.ms ?? 0) >= 400 ? `Hold the button for ${(e.ms! / 1000).toFixed(1)} seconds.` : "Press the button.";
    case "voice-hold":
      return 'Hold the button and ask "What time is it?"';
    case "reminder-add":
      return `Add a reminder on the bot's page for ${e.time ?? "the next minute"}: "${e.text ?? ""}".`;
    case "advance":
      return null;
  }
}

// ---- Playing the script on a real bot ----

/** A little before the moment, so there is time to look at the bot. */
const LEAD_MS = 5000;
/** How long to watch a minute in which nothing should happen, from the moment its clock is set. */
export const WATCH_MS = 2 * LEAD_MS;

/** The next thing to do on the bot, or to wait for. */
export type Step = {
  id: string;
  text: string;
  /** Where to set the bot's test clock first, so nobody waits for hours. */
  clock: { d: number; t: string } | null;
  /** The bot sends nothing for this step. "done": the person says so. "quiet": the minute has to pass in silence. */
  confirm: "done" | "quiet" | null;
  /** A start of the bot, counted from 0. It can be left out (Session.missed). */
  start?: number;
  /** It leaves a reminder on the bot, which stays there after the comparison. */
  reminder?: true;
};
/** How far someone has got with the script on their bot. */
export type Session = {
  events: TraceEvent[];
  /** The ids of the steps the bot doesn't report that are done. */
  done: string[];
  /** The starts that were left out. */
  missed: number[];
  /** Leave out the rest of the quiet-hour checks. */
  noQuiet?: boolean;
  /** The short code of the bot's rules, from its answer to beh.rules: null when it has none, left out when it can't say. */
  rules?: string | null;
};
export type Following = { result: Comparison; step: Step | null; /** The times when quiet hours hold a rule back, and how many of them were watched on the bot. */ quiet: { checked: number; total: number } };

type Item = Omit<Step, "clock"> & {
  ms: number;
  /** Which of the bot's events it is, or null when the bot doesn't report it. */
  event: number | null;
  /** Someone does it, and takes as long as they take. */
  person: boolean;
  /** It happens because of the clock, not because of what came just before it. */
  timed: boolean;
};

/** The times when quiet hours hold rules back. */
export function quietTimes(t: Timeline): { ms: number; time: string; rules: string[] }[] {
  const out = new Map<number, { ms: number; time: string; rules: string[] }>();
  for (const e of t.entries) {
    if (!e.skipped) continue;
    const at = out.get(e.ms) ?? { ms: e.ms, time: e.skipped.time, rules: [] };
    at.rules.push(ruleName(t, e.skipped.ruleId));
    out.set(e.ms, at);
  }
  return [...out.values()];
}
const quietId = (ms: number) => `quiet:${ms}`;

/** When a press of this event of the script is over: that is when the bot reports it. */
const pressEnd = (e: SimEvent) => e.at * 1000 + Math.max(0, e.ms ?? (e.type === "voice-hold" ? TALK_MS : PRESS_MS));

/** Everything there is to do and to see, in order of time. */
function itemsOf(t: Timeline, missed: number[]): Item[] {
  const starts = startsOf(t);
  const presses = t.script.filter((e) => e.type === "button" || (e.type === "voice-hold" && (!t.kit.voice || (e.ms ?? TALK_MS) < HOLD_MS)));
  const reported = new Set<SimEvent>();
  const items: Item[] = [];
  let last = -1;
  expected(t, missed).forEach(({ ms, event }, i) => {
    const item = (text: string, more: Partial<Item> = {}) => void items.push({ ms, id: `event:${i}`, text, confirm: null, event: i, person: false, timed: false, ...more });
    const press = event.name === "button" || event.name === "alert.stop" ? presses.find((e) => !reported.has(e) && pressEnd(e) === ms) : undefined;
    const follows = ms === last;
    last = ms;
    if (event.name === "boot") {
      const slow = !stateAt(t, ms).online;
      return item(`Press the RST button on the bot's board.${slow ? " Without Wi-Fi it takes about three minutes to start." : ""}`, { person: true, start: starts.findIndex((e) => e.ms === ms) });
    }
    if (press) {
      reported.add(press);
      return item(instruction(press)!, { person: true });
    }
    if (event.name === "alert.stop") return item("Wait a minute: the message goes by itself.");
    const first = "If nothing happens then, that is the first difference.";
    if (event.name === "beh.fire" && timed(t, event.rule)) return item(`${upper(ruleName(t, event.rule))} should run at ${event.t}. ${first}`, { timed: true });
    if (event.name === "alert.start" && event.from === "reminder" && !follows) return item(`The reminder "${event.text}" should show at ${event.t}. ${first}`, { timed: true });
    item("Wait a moment for the next event.");
  });
  for (const q of quietTimes(t)) items.push({ ms: q.ms, id: quietId(q.ms), text: `Nothing should happen at ${q.time}: quiet hours hold ${q.rules.join(" and ")} back.`, confirm: "quiet", event: null, person: false, timed: true });
  for (const e of t.script) {
    const text = reported.has(e) || whyNotEvent(e.type, t.kit, e.at ? stateAt(t, e.at * 1000 - 1) : EMPTY) ? null : instruction(e);
    if (text) items.push({ ms: e.at * 1000, id: `do:${e.at}:${text}`, text, confirm: "done", event: null, person: true, timed: false, ...(e.type === "reminder-add" ? { reminder: true } : {}) });
  }
  items.sort((a, b) => a.ms - b.ms);
  // Nothing comes after the last things a person does that the bot doesn't report, so there is nothing to see of them.
  while (items.length && items[items.length - 1].confirm === "done") items.pop();
  return items;
}

/** When the bot in the simulation got the time it has at `ms`, or null while it has none. */
function clockSince(t: Timeline, ms: number): number | null {
  let since: number | null = null;
  for (const f of t.frames) {
    if (f.ms > ms) break;
    since = f.state.clockSet ? (since ?? f.ms) : null;
  }
  return since;
}

/**
 * Where to set the test clock for a step, or null when it can stay as it is: what comes next is about to happen, or
 * there is no time that is safe. It never goes back into a minute in which something went off: that would run again.
 */
function clockFor(t: Timeline, items: Item[], at: number): Step["clock"] {
  const item = items[at];
  const before = items[at - 1];
  if (item.start !== undefined || (!item.timed && !item.person)) return null;
  // A person takes as long as they take, so after them the clock has to be set again.
  if (before && item.ms - before.ms <= 2 * LEAD_MS && (item.person || (!before.person && items.slice(0, at).findLast((x) => x.timed || x.person)?.timed))) return null;
  const since = clockSince(t, item.ms);
  if (since === null) return null;
  const ran = items.slice(0, at).findLast((x) => x.timed && x.event !== null);
  const to = Math.max(item.ms - LEAD_MS, since, ran ? (Math.floor(ran.ms / MINUTE_MS) + 1) * MINUTE_MS : 0);
  if (to > item.ms) return null;
  const c = clockAt(t, to);
  return { d: c.weekday, t: c.stamp.slice(4) };
}

/**
 * Where someone is who plays the script on a real bot: how it compares so far, and what to do next. A match needs every
 * event, and every time quiet hours hold a rule back to have been watched or left out.
 */
export function follow(t: Timeline, session: Session): Following {
  const compared = compare(t, session.events, { live: true, missed: session.missed });
  const { missed, extra } = compared;
  const other = session.rules !== undefined && session.rules !== t.rulesHash;
  const result: Comparison = other ? { kind: "differs", matched: 0, total: expected(t, missed).length, sawStart: !missed.includes(0), message: OTHER_RULES } : compared.result;
  const matched = result.kind === "empty" ? 0 : result.matched;
  const items = itemsOf(t, missed);
  const times = quietTimes(t);
  const quiet = { checked: times.filter((q) => session.done.includes(quietId(q.ms))).length, total: times.length };
  const isDone = (x: Item) => session.done.includes(x.id);
  // What the bot has reported is behind us, and the quiet hours before it. The next thing is the first one after that,
  // or something before it that a person has yet to do.
  const behind = items.findLastIndex((x) => x.event !== null && x.event < matched);
  const ahead = items.findIndex((x, i) => i > behind && x.confirm !== "done" && !(x.confirm === "quiet" && (session.noQuiet || isDone(x))));
  const todo = items.slice(0, Math.max(0, ahead)).findIndex((x) => x.confirm === "done" && !isDone(x));
  const open = todo < 0 ? ahead : todo;
  if (open < 0 || result.kind === "differs") return { result, step: null, quiet };
  if (result.kind === "match" && extra) {
    return { result: { ...result, kind: "differs", message: shouldNotRun(t, extra) ?? `Your bot did something that isn't in the script: ${what(t, extra)}${when(extra)}.${ownCause(null, extra)}` }, step: null, quiet };
  }
  const { id, text, confirm, start, reminder } = items[open];
  const step: Step = { id, text, confirm, clock: open < behind ? null : clockFor(t, items, open), ...(start === undefined ? {} : { start }), ...(reminder ? { reminder } : {}) };
  return { result: result.kind === "match" ? { ...result, kind: "waiting" } : result, step, quiet };
}
