/**
 * The bot's `@evt` lines, and how they compare with the simulation. Pure.
 * A match says the bot did the same things in the same order as the simulation. It says nothing about the build.
 */
import type { SimEvent } from "@/model/v1/sim";
import { clockAt } from "./engine";
import type { Timeline, TraceEvent } from "./types";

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
      return typeof data.rules === "number" ? { name, ...when, rules: data.rules } : null;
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
const when = (e: TraceEvent) => (e.d !== undefined && e.t !== undefined ? ` (${DAYS[e.d] ?? "?"} ${e.t})` : "");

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
const timed = (t: Timeline, id: string) => t.behavior.rules.some((r) => r.id === id && (r.when.kind === "at" || r.when.kind === "every"));

/** What is different about two events, in words, or null when they are the same. */
function difference(t: Timeline, want: TraceEvent, got: TraceEvent): string | null {
  if (got.name === "beh.fire" && !(want.name === "beh.fire" && want.rule === got.rule && want.d === got.d && want.t === got.t)) {
    if (!t.ruleNumbers[got.rule]) return "Your bot ran a rule that isn't in this design. Install the design again, then compare.";
    if (t.entries.some((e) => e.skipped?.ruleId === got.rule && e.skipped.weekday === got.d && e.skipped.time === got.t))
      return `Your bot ran ${ruleName(t, got.rule)} at ${got.t} on ${DAYS[got.d!]}. The simulation skips it: quiet hours.`;
  }
  const other = `In the simulation, ${what(t, want)}${when(want)}. On your bot, ${what(t, got)}${when(got)} instead.`;
  if (want.name !== got.name) return other;
  if (want.name === "boot" && got.name === "boot" && want.rules !== got.rules)
    return `Your bot has ${got.rules} rule${got.rules === 1 ? "" : "s"} and this design sends ${want.rules}. Install the design again, then compare.`;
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
  return null;
}

/** What the bot should send, from its start on, or from just after it when the log does not show one. */
function expectedFrom(t: Timeline, sawStart: boolean): TimelineEvent[] {
  const all = eventsOf(t);
  if (sawStart || all[0]?.event.name !== "boot") return all;
  return all.filter((e) => e.ms > all[0].ms);
}

/**
 * Compares what the bot sent with the simulation: the order of the events, each message, each dismissal, and that
 * quiet hours held the same rules back. It stops at the first difference. `live`: more may still come.
 */
export function compareTrace(t: Timeline, sent: TraceEvent[], opts: { live?: boolean } = {}): Comparison {
  const starts = eventsOf(t).filter((e) => e.event.name === "boot").length;
  const seen = sent.flatMap((e, i) => (e.name === "boot" ? [i] : []));
  const sawStart = seen.length > 0 || (!!opts.live && !sent.length);
  // An older session may be in the log too: count the starts back from its end.
  const got = seen.length && starts ? sent.slice(seen[Math.max(0, seen.length - starts)]) : sent;
  const want = expectedFrom(t, sawStart);
  const total = want.length;
  if (!got.length && !opts.live) return { kind: "empty" };
  for (let i = 0; i < total; i++) {
    if (i >= got.length)
      return opts.live ? { kind: "waiting", matched: i, total, sawStart } : { kind: "differs", matched: i, total, sawStart, message: `Your bot's log ends early. Next in the simulation: ${what(t, want[i].event)}${when(want[i].event)}.` };
    const message = difference(t, want[i].event, got[i]);
    if (message) return { kind: "differs", matched: i, total, sawStart, message };
  }
  if (got.length > total && !opts.live) return { kind: "differs", matched: total, total, sawStart, message: `Your bot did one more thing after the script ended: ${what(t, got[total])}${when(got[total])}.` };
  return { kind: "match", matched: total, total, sawStart };
}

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
      return `Add a reminder on the bot's page${e.time ? ` for ${e.time}` : ""}: "${e.text ?? ""}".`;
    case "advance":
      return null;
  }
}

/** A little before the moment, so there is time to look at the bot. */
const LEAD_MS = 5000;

/**
 * How to bring a real bot to its next event, after `matched` of them: what to do by hand, and where to set its test
 * clock so nobody waits for hours. Null when the script is done.
 */
export function nextStep(t: Timeline, matched: number, sawStart = true): { todo: string[]; clock: { d: number; t: string } | null } | null {
  const want = expectedFrom(t, sawStart);
  const next = want[matched];
  if (!next) return null;
  if (next.event.name === "boot") return { todo: ["Unplug the bot, then plug it back in."], clock: null };
  const before = matched ? want[matched - 1].ms : 0;
  const mine = t.script.flatMap((e) => {
    const text = e.at * 1000 > before && e.at * 1000 <= next.ms ? instruction(e) : null;
    return text ? [{ ms: e.at * 1000, text }] : [];
  });
  mine.sort((a, b) => a.ms - b.ms);
  if (next.event.name === "alert.stop" && !mine.length) return { todo: ["Wait a minute: the message goes by itself."], clock: null };
  const first = mine[0]?.ms ?? next.ms;
  if (first - before <= 2 * LEAD_MS) return { todo: mine.map((m) => m.text), clock: null };
  const c = clockAt(t, first - LEAD_MS);
  return { todo: mine.map((m) => m.text), clock: { d: c.weekday, t: c.stamp.slice(4) } };
}
