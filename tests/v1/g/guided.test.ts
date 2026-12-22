/**
 * "Compare with my bot", followed to the letter on the firmware's own files: a bot that does what the simulation does
 * gets a match whenever the button is pressed, and one with other quiet hours does not.
 */
import { it, expect } from "vitest";
import { hydrationReminder } from "@/behavior/preset";
import { settingsFor } from "@/firmware/settings";
import type { Behavior } from "@/model/v1/behavior";
import type { SimEvent } from "@/model/v1/sim";
import { simulate } from "@/sim/engine";
import { follow, parseTrace, type Following, type Session } from "@/sim/trace";
import type { Timeline } from "@/sim/types";
import { describeHost } from "../_kit/hostCpp";
import { designWith } from "../_kit/docs";
import { anyDay, POD } from "./days";
import { bot, mod } from "./moduleHost";

/** Does what the tab says until it says no more. `slow`: how long the person takes over each step, in ms. `saysRules`: false for firmware that doesn't send the short code of its rules. */
function guided(t: Timeline, make: () => ReturnType<typeof bot>, slow: number, saysRules = true): Following & { log: string[] } {
  const session: Session = { events: [], done: [], missed: [] };
  // One list of steps per power-up. The bot is played again from the beginning each time: the program takes no input.
  const lives: string[][] = [["noclock", "boot"]];
  const log: string[] = [];
  for (let i = 0; i < 400; i++) {
    const b = make();
    session.events = parseTrace(lives.flatMap((steps) => b.run(...steps)).flatMap((l) => l.match(/@evt [a-z.]+ \{[^}]*\}/g) ?? []).join("\n"));
    if (!saysRules) for (const e of session.events) if (e.name === "boot") delete e.hash;
    const now = follow(t, session);
    const { step } = now;
    if (!step || now.result.kind === "differs") return { ...now, log };
    log.push(`${step.clock?.t ?? "-"} ${step.text}`);
    const life = lives[lives.length - 1];
    if (step.start !== undefined) {
      lives.push(["noclock", "boot"]);
      continue;
    }
    if (step.clock) life.push(`cmd:sim.time ${JSON.stringify(step.clock)}`);
    const add = /^Add a reminder on the bot's page for (\d\d:\d\d): "(.*)"\.$/.exec(step.text);
    if (step.confirm === "quiet") life.push("wait:10000");
    else if (add) life.push(`wait:${slow}`, `add:${add[1]}:${add[2]}`);
    else if (step.text === "Press the button.") life.push(`wait:${slow}`, "press");
    else life.push("wait:10000");
    if (step.confirm) session.done = [...session.done, step.id];
    // Nothing new for a long time: a person would give up here.
    if (life.length > 600) break;
  }
  throw new Error(`the guide never ends:\n${log.slice(-12).join("\n")}`);
}
const ON: SimEvent = { at: 0, type: "power-on" };
const design = (behavior: Behavior, script: SimEvent[], hours: number, start = { day: 1, time: "08:55" }, features = POD, style: Parameters<typeof designWith>[1] = "pod") =>
  simulate(settingsFor({ ...designWith(features, style), behavior }, { timeZone: "UTC" }), behavior, [ON, ...script], { start, until: hours * 3600_000 });

describeHost(mod, "following the guide on the firmware's own files", () => {
  const water: Behavior = { rules: [hydrationReminder("water")] };
  it.each([301, 303, 330, 360, 364, 366, 420, 900])("a press %i s into the script gives a match, for a quick and a slow person", (at) => {
    const t = design(water, [{ at, type: "button" }], 1.2);
    for (const slow of [0, 2000, 90_000]) expect(guided(t, () => bot(water), slow).result, `${slow}`).toMatchObject({ kind: "match", matched: 6 });
  });
  const quiet: Behavior = { ...water, quietHours: { from: "10:30", to: "12:30" } };
  it("quiet hours are sat through: a bot that keeps them matches, one that doesn't is caught", () => {
    const t = design(quiet, [{ at: 600, type: "button" }], 4.2);
    expect(guided(t, () => bot(quiet), 0)).toMatchObject({ result: { kind: "match", matched: 8 }, quiet: { checked: 2, total: 2 } });
    expect(guided(t, () => bot(water), 0).result).toMatchObject({ kind: "differs", matched: 0, message: "Your bot has other rules or quiet hours than this design. Install the design again, then compare." });
    expect(guided(t, () => bot(water), 0, false).result).toMatchObject({ kind: "differs", matched: 6, message: "Your bot ran rule 1 at 11:00 on Mon. The simulation skips it: quiet hours." });
  });
  it("a reminder hours away and a restart in the middle need no waiting", () => {
    const t = design(quiet, [{ at: 60, type: "reminder-add", time: "11:20", text: "Call home" }, { at: 4000, type: "power-off" }, { at: 4010, type: "power-on" }], 4.2);
    const r = guided(t, () => bot(quiet), 2000);
    expect(r.result.kind).toBe("match");
    expect(r.log.filter((l) => l.includes("Call home"))).toEqual(['08:55:55 Add a reminder on the bot\'s page for 11:20: "Call home".', '11:19:55 The reminder "Call home" should show at 11:20. If nothing happens then, that is the first difference.']);
  });
  it("made-up days give a match too", { timeout: 240_000 }, () => {
    for (let seed = 1; seed <= 25; seed++) {
      const d = anyDay(seed);
      const t = design(d.behavior, d.script, d.hours, d.start, d.features, d.style);
      const r = guided(t, () => bot(d.behavior, d.features, d.style), seed % 3 ? 1000 : 20_000);
      expect({ seed, result: r.result, unchecked: r.quiet.total - r.quiet.checked }).toMatchObject({ seed, result: { kind: "match" }, unchecked: 0 });
    }
  });
});
