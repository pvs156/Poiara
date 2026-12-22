/** The simulator against the bot's own files: the same scripts through src/sim/engine.ts and through the firmware's C++, event for event. */
import { it, expect } from "vitest";
import { hydrationReminder } from "@/behavior/preset";
import { toMinutes } from "@/behavior/schedule";
import { settingsFor } from "@/firmware/settings";
import type { Behavior } from "@/model/v1/behavior";
import type { SimEvent } from "@/model/v1/sim";
import type { FeatureId, StyleId } from "@/model/ids";
import { BOOT_MS, PRESS_MS, SYNC_MS, simulate } from "@/sim/engine";
import { compareTrace, eventsOf, formatTrace, parseTrace } from "@/sim/trace";
import { describeHost } from "../_kit/hostCpp";
import { designWith } from "../_kit/docs";
import { anyDay } from "./days";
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

describeHost(mod, "the simulator and the firmware's own files", () => {
  it("agree on a day of the hydration reminder with quiet hours, a dismissal and a reminder", () => {
    const r = both({ quietHours: { from: "12:00", to: "14:00" }, rules: [hydrationReminder("water")] }, [{ at: 630, type: "button" }, { at: 700, type: "reminder-add", time: "12:20", text: "Call home" }, { at: 14430, type: "button" }], { day: 3, time: "08:55" }, 6 * 3600);
    same(r);
    expect(r.sent.length).toBeGreaterThan(10);
  });
  it("agree on 60 made-up days", { timeout: 120_000 }, () => {
    let events = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const d = anyDay(seed);
      const r = both(d.behavior, d.script, d.start, d.hours * 3600, d.features, d.style);
      events += r.sent.length;
      expect({ seed, sent: r.sent }).toEqual({ seed, sent: eventsOf(r.t).map((e) => formatTrace(e.event)) });
    }
    expect(events).toBeGreaterThan(400);
  });
});
