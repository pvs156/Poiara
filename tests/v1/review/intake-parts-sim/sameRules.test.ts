/** "Compare with my bot" must not pass a bot that still runs the design's older rules: the bot's events say only which rule ran. */
import { it, expect, describe } from "vitest";
import { behaviorHash } from "@/behavior/image";
import { settingsFor } from "@/firmware/settings";
import type { Action, Behavior, Rule } from "@/model/v1/behavior";
import type { SimEvent } from "@/model/v1/sim";
import { simulate } from "@/sim/engine";
import { compareTrace, eventsOf, follow, parseTrace, sawRules } from "@/sim/trace";
import type { Timeline } from "@/sim/types";
import { describeHost } from "../../_kit/hostCpp";
import { designWith } from "../../_kit/docs";
import { anyDay, POD } from "../../g/days";
import { bot, mod } from "../../g/moduleHost";

const press = (...x: Action[]): Rule => ({ id: "r1", on: true, when: { kind: "button" }, do: x });
const nine = (texts: string[], ...more: Action[]): Rule => ({ id: "r2", on: true, when: { kind: "at", time: "09:00", days: [1] }, do: [...texts.map((text): Action => ({ kind: "message", text })), ...more] });
const chime: Action = { kind: "sound", sound: "chime" };
const older: Behavior = { rules: [press({ kind: "happy" }), nine(["A", "OLD"])] };
const newer: Behavior = { rules: [press(chime), nine(["A", "NEW"], chime)] };
const SCRIPT: SimEvent[] = [{ at: 0, type: "power-on" }, { at: 60, type: "button" }];

const image = (behavior: Behavior) => settingsFor({ ...designWith(POD, "pod"), behavior }, { timeZone: "UTC" });
const play = (behavior: Behavior): Timeline => simulate(image(behavior), behavior, SCRIPT, { start: { day: 1, time: "08:55" }, until: 400_000 });
const sentBy = (t: Timeline) => eventsOf(t).map((e) => structuredClone(e.event));
const OTHER = "Your bot has other rules or quiet hours than this design. Install the design again, then compare.";

describe("a bot with the design's older rules", () => {
  const t = play(newer);
  it("is a difference from its start on, although every rule has the same id and there are as many", () => {
    const got = sentBy(play(older));
    expect(got.map((e) => e.name)).toEqual(sentBy(t).map((e) => e.name));
    expect(compareTrace(t, got)).toMatchObject({ kind: "differs", matched: 0, message: OTHER });
    expect(follow(t, { events: got, done: [], missed: [] })).toMatchObject({ result: { kind: "differs", message: OTHER }, step: null });
    expect(compareTrace(t, sentBy(t)).kind).toBe("match");
  });
  it("is one before anything happened, when the bot was asked for its rules, also with the start left out", () => {
    const session = { events: [], done: [], missed: [0] };
    expect(follow(t, { ...session, rules: play(older).rulesHash })).toMatchObject({ result: { kind: "differs", message: OTHER }, step: null });
    expect(follow(t, { ...session, rules: null })).toMatchObject({ result: { kind: "differs", message: OTHER } });
    expect(follow(t, { ...session, rules: t.rulesHash }).result.kind).toBe("waiting");
  });
  it("whether the rules were compared at all is known: not from a log without the start, nor from firmware that doesn't say", () => {
    const all = sentBy(t);
    expect(sawRules(t, all)).toBe(true);
    expect(sawRules(t, all.slice(1))).toBe(false);
    expect(sawRules(t, [{ name: "boot", rules: 2 }, ...all.slice(1)])).toBe(false);
    expect(sawRules(t, all.slice(1), t.rulesHash)).toBe(true);
    expect(sawRules(play({ rules: [] }), [{ name: "boot", rules: 0 }])).toBe(true);
  });
});

describe("the short code of the rules", () => {
  it("changes with everything a rule or the quiet hours hold", () => {
    const every: Rule = { id: "e", on: true, when: { kind: "every", everyMin: 60, from: "09:00", to: "17:00", days: [1, 2] }, do: [chime] };
    const at = (when: Partial<Rule["when"]>): Behavior => ({ rules: [{ ...every, when: { ...every.when, ...when } as Rule["when"] }] });
    const all: Behavior[] = [older, newer, { rules: [every] }, at({ days: [1, 3] }), at({ from: "10:00" }), at({ to: "16:00" }), at({ everyMin: 30 }), { rules: [every], quietHours: { from: "22:00", to: "07:00" } }, { rules: [every], quietHours: { from: "22:00", to: "08:00" } }, { rules: [{ ...every, id: "f" }] }, { rules: [{ ...every, do: [{ kind: "nod" }] }] }];
    // straight from the image: what a body can't do is another matter
    const codes = all.map((b) => behaviorHash(settingsFor({ ...designWith([...POD, "face", "nod"], "rounded-cube"), behavior: b }).beh));
    expect(new Set(codes).size).toBe(all.length);
    for (const c of codes) expect(c).toMatch(/^[0-9a-f]{8}$/);
    expect(behaviorHash(undefined)).toBeNull();
  });
});

describeHost(mod, "the firmware's own files", () => {
  const events = (out: string[]) => parseTrace(out.flatMap((l) => l.match(/@evt [a-z.]+ \{[^}]*\}/g) ?? []).join("\n"));
  it("an older set of rules on the real firmware modules is told apart from the new one", () => {
    const steps = ["noclock", "boot", "until:2000", "run:1:08:55:05", "until:57100", "press", "until:398000"];
    expect(compareTrace(play(newer), events(bot(newer).run(...steps))).kind).toBe("match");
    expect(compareTrace(play(newer), events(bot(older).run(...steps)))).toMatchObject({ kind: "differs", message: OTHER });
  });
  it("answers beh.rules with the code the browser works out, for 40 made-up designs and for letters of every size", () => {
    const some: { behavior: Behavior; args: Parameters<typeof bot> }[] = [];
    for (let seed = 1; seed <= 40; seed++) {
      const d = anyDay(seed);
      some.push({ behavior: d.behavior, args: [d.behavior, d.features, d.style] });
    }
    for (const text of ["é".repeat(47), "水".repeat(47), "🙂".repeat(23), 'quote " and \\']) {
      const behavior: Behavior = { rules: [press({ kind: "message", text })] };
      some.push({ behavior, args: [behavior] });
    }
    for (const { behavior, args } of some) {
      const beh = settingsFor({ ...designWith(args[1] ?? POD, args[2] ?? "pod"), behavior }).beh;
      const code = behaviorHash(beh);
      const [reply] = bot(...args).run("cmd:beh.rules");
      expect(reply).toBe(`@poi 1 ok ${JSON.stringify({ rules: beh?.r.length ?? 0, ...(code ? { hash: code } : {}) })}`);
    }
  });
});
