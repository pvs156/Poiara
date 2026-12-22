/** The saved script: how it grows, how long it runs, what can be added, and its two files in the build pack. */
import { describe, it, expect } from "vitest";
import { hydrationReminder } from "@/behavior/preset";
import { settingsFor } from "@/firmware/settings";
import { ProjectDocSchema, type ProjectDoc } from "@/model/project";
import { SimSchema, MAX_SIM_EVENTS, type SimEvent } from "@/model/v1/sim";
import { READINESS_LABEL, readinessOf } from "@/model/readiness";
import { revisionOf } from "@/model/v1/revision";
import { useProject } from "@/model/store";
import type { FeatureId } from "@/model/ids";
import { pack } from "@/export/contrib/g";
import { DEFAULT_START, kitOf, simulate, stateAt } from "@/sim/engine";
import { insertEvent, describeEvent, scriptEnd, scriptOf, simulateScript, startOf, whyNotEvent, withAdvance } from "@/sim/script";
import { expectedLog } from "@/sim/expectedLog";
import { compareTrace, parseTrace } from "@/sim/trace";
import { designWith, saved } from "../_kit/docs";
import { GOOD } from "../_kit/fields";

const POD: FeatureId[] = ["clock", "reminders", "alarm-sound", "dismiss-button"];
const ON: SimEvent = { at: 0, type: "power-on" };
const start = { day: 3, time: "08:55" };
const MIN = 60_000;

describe("doc.sim", () => {
  it("keeps the start, and a bad start is dropped alone", () => {
    expect(SimSchema.parse({ start, script: [ON] })).toEqual({ start, script: [ON] });
    expect(SimSchema.parse({ start: { day: 9, time: "x" }, script: [ON] })).toEqual({ script: [ON] });
    expect(ProjectDocSchema.parse(saved({ ...designWith(POD, "pod"), sim: GOOD.sim })).sim).toEqual(GOOD.sim);
  });
  it("a design without a script starts with the bot being switched on", () => {
    expect(scriptOf(undefined)).toEqual([ON]);
    expect(scriptOf({ script: [] })).toEqual([ON]);
    expect(startOf(undefined)).toEqual(DEFAULT_START);
    expect(startOf({ start, script: [] })).toEqual(start);
  });
  it("saving a script does not count as a change of the design", () => {
    useProject.getState().replace(designWith(POD, "pod"));
    const { rev, project } = useProject.getState();
    useProject.getState().set({ sim: { start, script: [ON, { at: 60, type: "button" }] } });
    expect(useProject.getState().rev).toBe(rev);
    expect(revisionOf(useProject.getState().project)).toBe(revisionOf(project));
  });
  it("readiness is the same whatever the script holds", () => {
    const doc = designWith(POD, "pod");
    const label = (d: ProjectDoc, blockers: unknown[] = []) => READINESS_LABEL[readinessOf(d, [], blockers)];
    for (const sim of [undefined, { script: [] }, GOOD.sim, { start, script: Array.from({ length: 50 }, (_, i): SimEvent => ({ at: i, type: "button" })) }]) {
      expect(label({ ...doc, sim })).toBe("Experimental");
      expect(label({ ...doc, sim }, ["x"])).toBe("Not ready");
    }
  });
});

describe("the script", () => {
  it("runs until its last event is over", () => {
    expect(scriptEnd([ON], start)).toBe(5000);
    expect(scriptEnd([ON, { at: 60, type: "button", ms: 100 }], start)).toBe(60_100);
    expect(scriptEnd([ON, { at: 60, type: "advance", minutes: 60 }], start)).toBe(61 * MIN);
    expect(scriptEnd([ON, { at: 0, type: "advance", time: "09:00" }], start)).toBe(5 * MIN);
    expect(scriptEnd([ON, { at: 0, type: "advance", time: "08:55" }], start)).toBe(24 * 60 * MIN); // tomorrow
  });
  it("events go in by time, after the ones already there at that second", () => {
    const s = insertEvent([ON, { at: 60, type: "button" }, { at: 90, type: "wifi-off" }], { at: 60, type: "power-off" });
    expect(s.map((e) => e.type)).toEqual(["power-on", "button", "power-off", "wifi-off"]);
  });
  it("time that passes is one event that grows", () => {
    const a = withAdvance([ON], start, 65 * MIN);
    expect(a).toEqual([ON, { at: 5, type: "advance", time: "10:00" }]);
    const b = withAdvance(a, start, 66 * MIN + 30_000);
    expect(b).toHaveLength(2);
    expect(scriptEnd(b, start)).toBe(66 * MIN + 30_000);
    expect(withAdvance(b, start, 10 * MIN)).toBe(b); // already inside the script
    const c = withAdvance(insertEvent(b, { at: 4000, type: "button" }), start, 30 * 60 * MIN);
    expect(scriptEnd(c, start)).toBe(30 * 60 * MIN);
    expect(c.filter((e) => e.type === "advance")).toHaveLength(2);
    expect(SimSchema.parse({ script: c }).script).toEqual(c);
  });
  it("never grows past what a design keeps", () => {
    const full = Array.from({ length: MAX_SIM_EVENTS }, (_, i): SimEvent => ({ at: i, type: "button" }));
    expect(withAdvance(full, start, 60 * MIN)).toBe(full);
    expect(insertEvent(full, { at: 99, type: "button" })).toBe(full);
  });
  it("says each event in plain words", () => {
    const words = GOOD.sim.script.map((e) => describeEvent(e));
    expect(words).toEqual(["Switch the bot on", "Press the button", "Let 60 minutes pass", "Let time pass until 09:00", 'Add a reminder for 10:30: "Call home"', "Hold the button and talk", "Turn Wi-Fi off", "Turn Wi-Fi on", "Switch the bot off"]);
  });
});

describe("what this bot can do now", () => {
  const at = (features: FeatureId[], script: SimEvent[], ms: number) => {
    const settings = settingsFor(designWith(features, "pod"), { timeZone: "UTC" });
    return { kit: kitOf(settings), state: stateAt(simulate(settings, undefined, script, { start, until: ms }), ms) };
  };
  it("gives a reason for everything it can't", () => {
    const { kit, state } = at(["clock"], [ON], 60_000);
    expect(whyNotEvent("button", kit, state)).toBe("This bot has no button.");
    expect(whyNotEvent("voice-hold", kit, state)).toBe("This bot has no voice commands.");
    expect(whyNotEvent("reminder-add", kit, state)).toBe("This bot doesn't have reminders.");
    expect(whyNotEvent("power-on", kit, state)).toBe("The bot is already on.");
    expect(whyNotEvent("power-off", kit, state)).toBeNull();
    expect(whyNotEvent("wifi-on", kit, state)).toBe("Wi-Fi is already on.");
    expect(whyNotEvent("wifi-off", kit, state)).toBeNull();
  });
  it("follows the bot's state: off, starting, without Wi-Fi", () => {
    const off = at(POD, [ON, { at: 60, type: "power-off" }], 70_000);
    expect(whyNotEvent("button", off.kit, off.state)).toBe("The bot is off.");
    expect(whyNotEvent("power-on", off.kit, off.state)).toBeNull();
    const starting = at(POD, [ON], 1000);
    expect(whyNotEvent("button", starting.kit, starting.state)).toBe("The bot is still starting.");
    const offline = at(POD, [ON, { at: 60, type: "wifi-off" }], 70_000);
    expect(whyNotEvent("button", offline.kit, offline.state)).toBeNull();
    expect(whyNotEvent("reminder-add", offline.kit, offline.state)).toBe("Reminders are added on the bot's own page, which needs Wi-Fi.");
  });
});

describe("sim/ in the build pack", () => {
  const behavior = { quietHours: { from: "10:30", to: "11:30" }, rules: [hydrationReminder("water")] };
  const doc: ProjectDoc = { ...designWith(POD, "pod"), behavior, sim: { start, script: [ON, { at: 600, type: "button" }, { at: 601, type: "advance", time: "12:05" }] } };
  const ctx = (d: ProjectDoc) => ({ doc: d, designName: "Desk pal", pieces: [], firmware: null, stills: {}, timeZone: "America/New_York", checks: [], inventory: [], createdAt: "2026-12-21T10:00:00.000Z" });
  it("holds the script and the expected log, and nothing without a script", async () => {
    expect((await pack.files(ctx({ ...doc, sim: undefined }))).map((f) => f.path)).toEqual(["behavior/rules.txt"]);
    const files = await pack.files(ctx(doc));
    expect(files.map((f) => f.path)).toEqual(["behavior/rules.txt", "sim/script.json", "sim/expected-log.txt"]);
    expect(JSON.parse(String(files[1].data))).toEqual({ start, script: doc.sim!.script });
  });
  it("the log reads like the tab's, carries the labels, and its event lines match the simulation", async () => {
    const t = simulateScript(doc);
    const text = expectedLog(t, "Desk pal");
    expect(text).toContain("Simulation, not a test of your bot");
    expect(text).toContain("Untested on hardware");
    expect(text).toContain('Wed 09:00:00  Rule 1 runs: show "Time to drink some water" and sound the alarm.');
    expect(text).toContain("Wed 09:05:00  Button pressed: the alert is dismissed.");
    expect(text).toContain("Wed 11:00:00  Rule 1 is skipped: quiet hours.");
    expect(text).toContain("Wed 12:00:00  Rule 1 runs");
    expect(compareTrace(t, parseTrace(text))).toMatchObject({ kind: "match", total: 8 });
    expect(text).not.toMatch(/verified|qualified|\btested\b/);
    expect(text).not.toContain("Simulated online reply");
  });
  it("says which replies are simulated on a bot that talks", () => {
    const talker = { ...designWith([...POD, "speech", "voice"], "pod"), sim: { start, script: [ON, { at: 60, type: "voice-hold" as const }] } };
    expect(expectedLog(simulateScript(talker), "Talker")).toContain('(Simulated online reply)');
  });
});
