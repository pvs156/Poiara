/** The saved script (`doc.sim`): how it grows, how long it runs, and what can be added to it now. Pure. */
import { DAY_MINUTES, toMinutes } from "@/behavior/schedule";
import { settingsFor } from "@/firmware/settings";
import type { ProjectDoc } from "@/model/project";
import { MAX_SIM_EVENTS, type Sim, type SimEvent } from "@/model/v1/sim";
import { BOOT_MS, clockAt, DEFAULT_START, HOLD_MS, MINUTE_MS, PRESS_MS, simulate, SYNC_MS, TALK_MS } from "./engine";
import type { BotKit, BotState, SimStart, Timeline } from "./types";

const ON: SimEvent = { at: 0, type: "power-on" };
/** A design without a script starts with the bot being switched on. */
export const scriptOf = (sim: Sim | undefined): SimEvent[] => (sim?.script.length ? sim.script : [ON]);
export const startOf = (sim: Sim | undefined): SimStart => sim?.start ?? DEFAULT_START;

/** When an event is over, in virtual milliseconds. "advance" lets the time run on from its own moment. */
export function eventEnd(e: SimEvent, start: SimStart): number {
  const at = e.at * 1000;
  switch (e.type) {
    case "power-on":
      return at + BOOT_MS + SYNC_MS;
    case "button":
      return at + (e.ms ?? PRESS_MS);
    case "voice-hold":
      return at + (e.ms ?? TALK_MS) + 2000;
    case "advance": {
      if (e.minutes !== undefined) return at + Math.max(0, Math.round(e.minutes * 60)) * 1000;
      if (!e.time) return at;
      const c = clockAt({ start }, at);
      const intoDay = c.minute * MINUTE_MS + Number(c.stamp.slice(-2)) * 1000;
      const wait = toMinutes(e.time) * MINUTE_MS - intoDay;
      return at + (wait > 0 ? wait : wait + DAY_MINUTES * MINUTE_MS);
    }
    default:
      return at;
  }
}
export const scriptEnd = (script: SimEvent[], start: SimStart): number => Math.max(0, ...script.map((e) => eventEnd(e, start)));

/** By time, after what is already there at that second. A full script stays as it is. */
export function insertEvent(script: SimEvent[], e: SimEvent): SimEvent[] {
  if (script.length >= MAX_SIM_EVENTS) return script;
  const sorted = script.map((x, i) => ({ x, i })).sort((a, b) => a.x.at - b.x.at || a.i - b.i).map(({ x }) => x);
  const i = sorted.findIndex((x) => x.at > e.at);
  return i < 0 ? [...sorted, e] : [...sorted.slice(0, i), e, ...sorted.slice(i)];
}

/** The script, run on to `to`: its last stretch of time grows, or one is added. Unchanged when it already runs that far. */
export function withAdvance(script: SimEvent[], start: SimStart, to: number): SimEvent[] {
  const end = scriptEnd(script, start);
  if (to <= end) return script;
  const stretch = (at: number): SimEvent => {
    const ms = to - at * 1000;
    const c = clockAt({ start }, to);
    return ms <= DAY_MINUTES * MINUTE_MS && c.stamp.endsWith(":00") && to % 1000 === 0 ? { at, type: "advance", time: c.time } : { at, type: "advance", minutes: Math.round((Math.ceil(ms / 1000) / 60) * 1e4) / 1e4 };
  };
  const last = script.findIndex((e) => e.type === "advance" && eventEnd(e, start) === end);
  if (last >= 0) return script.map((e, i) => (i === last ? stretch(e.at) : e));
  return insertEvent(script, stretch(Math.floor(end / 1000)));
}

/** Time for what the last event started to happen. */
const SETTLE_MS = 10_000;
/** The design's own script, from its start to its end: what the build pack holds and a real bot is compared with. */
export function simulateScript(doc: ProjectDoc): Timeline {
  const start = startOf(doc.sim);
  const script = scriptOf(doc.sim);
  // The clock of the simulation is the bot's local time, so the zone makes no difference here.
  return simulate(settingsFor(doc, { timeZone: "UTC" }), doc.behavior, script, { start, until: scriptEnd(script, start) + SETTLE_MS });
}

/** Why this can't happen to the bot now, or null. */
export function whyNotEvent(type: SimEvent["type"], kit: BotKit, s: BotState): string | null {
  const running = s.power === "off" ? "The bot is off." : s.power === "starting" ? "The bot is still starting." : null;
  switch (type) {
    case "power-on":
      return s.power === "off" ? null : "The bot is already on.";
    case "power-off":
      return s.power === "off" ? "The bot is already off." : null;
    case "wifi-on":
      return s.wifi ? "Wi-Fi is already on." : null;
    case "wifi-off":
      return s.wifi ? null : "Wi-Fi is already off.";
    case "button":
      return kit.button ? running : "This bot has no button.";
    case "voice-hold":
      return kit.voice ? running : "This bot has no voice commands.";
    case "reminder-add":
      return !kit.reminders ? "This bot doesn't have reminders." : (running ?? (s.online && s.wifi ? null : "Reminders are added on the bot's own page, which needs Wi-Fi."));
    case "advance":
      return null;
  }
}

/** One event of the script, in plain words. */
export function describeEvent(e: SimEvent): string {
  switch (e.type) {
    case "power-on":
      return "Switch the bot on";
    case "power-off":
      return "Switch the bot off";
    case "wifi-on":
      return "Turn Wi-Fi on";
    case "wifi-off":
      return "Turn Wi-Fi off";
    case "button":
      return (e.ms ?? 0) >= HOLD_MS ? `Hold the button for ${(e.ms! / 1000).toFixed(1)} seconds` : "Press the button";
    case "voice-hold":
      return "Hold the button and talk";
    case "reminder-add":
      return `Add a reminder${e.time ? ` for ${e.time}` : ""}: "${e.text ?? ""}"`;
    case "advance": {
      if (e.minutes === undefined) return `Let time pass until ${e.time ?? "then"}`;
      const n = Math.round(e.minutes * 10) / 10;
      return `Let ${n} minute${n === 1 ? "" : "s"} pass`;
    }
  }
}
