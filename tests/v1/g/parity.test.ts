/** The simulator against the bot's own files: the same scripts through src/sim/engine.ts and through the firmware's C++, event for event. */
import { it, expect } from "vitest";
import { hydrationReminder } from "@/behavior/preset";
import { toHhMm, toMinutes } from "@/behavior/schedule";
import { settingsFor } from "@/firmware/settings";
import type { Action, Behavior, Rule } from "@/model/v1/behavior";
import type { SimEvent } from "@/model/v1/sim";
import type { FeatureId, StyleId } from "@/model/ids";
import { BOOT_MS, PRESS_MS, SYNC_MS, simulate } from "@/sim/engine";
import { compareTrace, eventsOf, formatTrace, parseTrace } from "@/sim/trace";
import { describeHost } from "../_kit/hostCpp";
import { designWith } from "../_kit/docs";
import { bot, mod } from "./moduleHost";

type Start = { day: number; time: string };
const POD: FeatureId[] = ["clock", "reminders", "alarm-sound", "dismiss-button"];

function both(behavior: Behavior, script: SimEvent[], start: Start, untilS: number, features = POD, style: StyleId = "pod") {
  const settings = settingsFor({ ...designWith(features, style), behavior }, { timeZone: "UTC" });
  const t = simulate(settings, behavior, [{ at: 0, type: "power-on" }, ...script], { start, until: untilS * 1000 });
  const synced = toMinutes(start.time) * 60 + (BOOT_MS + SYNC_MS) / 1000;
  const hms = `${Math.floor(synced / 3600)}:${Math.floor(synced / 60) % 60}:${synced % 60}`;
  // The host's boot step is the moment setup() ends, BOOT_MS into the simulation.
  const steps = script.flatMap((e) => [`until:${e.at * 1000 + (e.type === "button" ? PRESS_MS : 0) - BOOT_MS}`, ...(e.type === "button" ? ["press"] : e.type === "reminder-add" ? [`add:${e.time}:${e.text}`] : [])]);
  const out = bot(behavior, features, style).run("noclock", "boot", `until:${SYNC_MS}`, `run:${start.day}:${hms}`, ...steps, `until:${untilS * 1000 - BOOT_MS + 1500}`);
  const sent = out.flatMap((l) => l.match(/@evt [a-z.]+ \{[^}]*\}/g) ?? []);
  return { t, sent };
}
const same = (r: ReturnType<typeof both>) => {
  expect(r.sent).toEqual(eventsOf(r.t).map((e) => formatTrace(e.event)));
  expect(compareTrace(r.t, parseTrace(r.sent.join("\n"))).kind).toBe(r.sent.length ? "match" : "empty");
};

/** A small repeatable source of numbers. */
const dice = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
function anyDay(seed: number): Parameters<typeof both> {
  const roll = dice(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(roll() * xs.length)];
  const action = (): Action => pick<Action>([{ kind: "message", text: pick(["Stretch", "Drink", "Look up"]) }, { kind: "sound", sound: "alarm" }, { kind: "sound", sound: "chime" }, { kind: "happy" }, { kind: "nod" }]);
  const days = [0, 1, 2, 3, 4, 5, 6].filter(() => roll() < 0.7);
  const rules = Array.from({ length: 1 + Math.floor(roll() * 5) }, (_, i): Rule => {
    const from = Math.floor(roll() * 1440);
    const when = pick<Rule["when"]>([{ kind: "startup" }, { kind: "button" }, { kind: "reminder" }, { kind: "at", time: toHhMm(from), days }, { kind: "every", everyMin: 15 + Math.floor(roll() * 90), from: toHhMm(from), to: toHhMm(Math.floor(roll() * 1440)), days }]);
    return { id: `r${i}`, on: roll() < 0.9, when, do: Array.from({ length: 1 + Math.floor(roll() * 3) }, action) };
  });
  const behavior: Behavior = { rules, ...(roll() < 0.6 ? { quietHours: { from: toHhMm(Math.floor(roll() * 1440)), to: toHhMm(Math.floor(roll() * 1440)) } } : {}) };
  const [features, style] = pick<[FeatureId[], StyleId]>([[POD, "pod"], [[...POD, "face", "nod"], "rounded-cube"], [["clock", "reminders", "alarm-sound", "dismiss-button", "speech"], "pod"], [["clock", "alarm-sound"], "pod"]]);
  const button = features.includes("dismiss-button");
  // At half past the minute, away from the second in which a real bot's once-a-second check comes round.
  const script = Array.from({ length: 8 }, (_, i): SimEvent => {
    const at = 60 * (10 + i * 60 + Math.floor(roll() * 50)) + 30;
    return button && roll() < 0.6 ? { at, type: "button" } : { at, type: "reminder-add", time: toHhMm(Math.floor(roll() * 1440)), text: `Note ${i}` };
  });
  return [behavior, script, { day: Math.floor(roll() * 7), time: toHhMm(Math.floor(roll() * 1440)) }, 9 * 3600, features, style];
}

describeHost(mod, "the simulator and the firmware's own files", () => {
  it("agree on a day of the hydration reminder with quiet hours, a dismissal and a reminder", () => {
    const r = both({ quietHours: { from: "12:00", to: "14:00" }, rules: [hydrationReminder("water")] }, [{ at: 630, type: "button" }, { at: 700, type: "reminder-add", time: "12:20", text: "Call home" }, { at: 14430, type: "button" }], { day: 3, time: "08:55" }, 6 * 3600);
    same(r);
    expect(r.sent.length).toBeGreaterThan(10);
  });
  it("agree on 60 made-up days", { timeout: 120_000 }, () => {
    let events = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const r = both(...anyDay(seed));
      events += r.sent.length;
      expect({ seed, sent: r.sent }).toEqual({ seed, sent: eventsOf(r.t).map((e) => formatTrace(e.event)) });
    }
    expect(events).toBeGreaterThan(400);
  });
});
