/**
 * The rules as they travel in the bot's settings image: one object under the key `beh`, with short field names,
 * because the whole image is 4096 bytes. firmware/poiara/settings_core.h reads and writes exactly this. Pure.
 */
import type { Action, Behavior, Rule } from "@/model/v1/behavior";
import { toMinutes } from "./schedule";

export type RuleImage = {
  /** The rule's id. */
  i: string;
  /** When: s startup, a at a time, e every so often, b button, r reminder. */
  w: "s" | "a" | "e" | "b" | "r";
  /** Minutes past midnight: the time, or the window's start. */
  t?: number;
  /** Minutes past midnight: the window's end. */
  u?: number;
  /** Every n minutes. */
  n?: number;
  /** Days, one bit each: bit 0 is Sunday. */
  d?: number;
  /** What to do: "m" and the text, h happy, c chime, a alarm, n nod. */
  x: string[];
};
export type BehaviorImage = {
  /** Quiet hours: from, to, in minutes past midnight. */
  q?: [number, number];
  r: RuleImage[];
};

const action = (a: Action): string => (a.kind === "message" ? `m${a.text}` : a.kind === "sound" ? (a.sound === "alarm" ? "a" : "c") : a.kind === "happy" ? "h" : "n");
const dayBits = (days: number[]) => days.reduce((bits, d) => bits | (1 << d), 0);

function ruleImage(r: Rule): RuleImage {
  const x = r.do.map(action);
  const w = r.when;
  if (w.kind === "at") return { i: r.id, w: "a", t: toMinutes(w.time), d: dayBits(w.days), x };
  if (w.kind === "every") return { i: r.id, w: "e", t: toMinutes(w.from), u: toMinutes(w.to), n: w.everyMin, d: dayBits(w.days), x };
  return { i: r.id, w: w.kind === "startup" ? "s" : w.kind === "button" ? "b" : "r", x };
}

const WHENS = "saebr"; // in BehWhen's order (behavior_core.h)
const DOS = "mhcan"; // in BehDo's order

/**
 * A short code for the rules and quiet hours in an image: two that do the same have the same one, and any change to a
 * rule gives another. Null without any. behRulesHash() in firmware/poiara/behavior_core.h works out the same from what
 * the bot has, so the two can be compared; keep them in step.
 */
export function behaviorHash(beh: BehaviorImage | undefined): string | null {
  if (!beh) return null;
  let h = 0x811c9dc5;
  const byte = (b: number) => void (h = Math.imul(h ^ (b & 0xff), 0x01000193) >>> 0);
  const number = (n: number) => (byte(n), byte(n >> 8));
  const text = (s: string) => (new TextEncoder().encode(s).forEach(byte), byte(0));
  byte(beh.q ? 1 : 0);
  (beh.q ?? [0, 0]).forEach(number);
  byte(beh.r.length);
  for (const r of beh.r) {
    text(r.i);
    byte(WHENS.indexOf(r.w));
    [r.t, r.u, r.n].forEach((n) => number(n ?? 0));
    byte(r.d ?? 0);
    byte(r.x.length);
    for (const x of r.x) {
      byte(DOS.indexOf(x[0]));
      text(x.slice(1));
    }
  }
  return h.toString(16).padStart(8, "0");
}

/** The rules that are on, less the ones in `leaveOut`, and the quiet hours. Null when that is nothing at all. */
export function behaviorImage(behavior: Behavior | undefined, leaveOut: ReadonlySet<string> = new Set()): BehaviorImage | null {
  if (!behavior) return null;
  const r = behavior.rules.filter((x) => x.on && !leaveOut.has(x.id)).map(ruleImage);
  const quiet = behavior.quietHours;
  const q: [number, number] | null = quiet && quiet.from !== quiet.to ? [toMinutes(quiet.from), toMinutes(quiet.to)] : null;
  if (!r.length && !q) return null;
  return q ? { q, r } : { r };
}
