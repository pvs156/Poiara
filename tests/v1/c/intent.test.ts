/** Reading the first sentence: what it asks for, what it already answers, and what it leaves unclear. */
import { describe, it, expect } from "vitest";
import { mapPromptRules, mapWithClaude, type MapResult } from "@/ai/mapPrompt";
import { readIntent } from "@/intake/intent";
import { statedAnswers } from "@/intake/extract";
import { clarify, ALTERNATIVES, TIMER_NOT_YET, TOPICS, alternativeSource } from "@/intake/clarify";
import { FEATURES } from "@/catalog/features";
import { FEATURE_IDS } from "@/model/ids";
import type { Template } from "@/catalog/templates";
import { STARTERS } from "@/ui/workspace/ChatPanel";

const read = (s: string) => readIntent(s, mapPromptRules(s));

describe("the acceptance sentences", () => {
  it('"Help me focus" is ambiguous: at least two concrete choices, the timer named as not available, no feature guessed', () => {
    const r = read("Help me focus");
    expect(r.features).toEqual([]);
    expect(r.unsupported).toEqual([]);
    expect(r.ambiguity!.topic).toBe("focus");
    expect(r.ambiguity!.choices.length).toBeGreaterThanOrEqual(2);
    expect(r.ambiguity!.choices.map((c) => c.label)).toEqual(expect.arrayContaining(["Break reminders at times you set", "A big clock to keep time in view"]));
    expect(r.ambiguity!.notYet).toBe(TIMER_NOT_YET);
  });
  it('"A plant pot that waters itself" is wholly unsupported, in the person\'s words, and not a drinking-water request', () => {
    const r = read("A plant pot that waters itself");
    expect(r).toMatchObject({ features: [], unsupported: ["A plant pot that waters itself"], ambiguity: null });
    expect(read("water my plants").ambiguity).toBeNull();
  });
  it('"A clock that plays my Spotify" keeps the clock and lists the Spotify clause', () => {
    const r = read("A clock that plays my Spotify");
    expect(r).toMatchObject({ features: ["clock"], unsupported: ["plays my Spotify"], ambiguity: null });
  });
  it('"A clock for under $40, no Wi-Fi at my desk" answers the budget and Wi-Fi, and neither is an unsupported request', () => {
    const r = read("A clock for under $40, no Wi-Fi at my desk");
    expect(r.features).toEqual(["clock"]);
    expect(r.answers).toEqual({ budgetUsd: 40, wifi: "no" });
    expect(r.unsupported).toEqual([]);
  });
  it("the three starter sentences are clear, with nothing left out", () => {
    for (const s of STARTERS) {
      const r = read(s);
      expect(r.ambiguity, s).toBeNull();
      expect(r.features.length, s).toBeGreaterThan(0);
      expect(r.unsupported, s).toEqual([]);
    }
  });
});

describe("the clarify table", () => {
  it.each([
    ["Something to help me study", "study"],
    ["make me take breaks", "break"],
    ["I forget to stretch", "stretch"],
    ["help me drink more water", "water"],
    ["wake me up in the morning", "morning"],
    ["a pomodoro timer", "timer"],
    ["a 25 minute timer", "timer"],
  ])("%s → %s", (sentence, topic) => {
    const a = read(sentence).ambiguity!;
    expect(a.topic).toBe(topic);
    expect(a.choices.length).toBeGreaterThanOrEqual(2);
  });
  it("every choice is built only from real features, and none promises a timer", () => {
    for (const c of [...TOPICS.flatMap((t) => t.choices), ...ALTERNATIVES]) {
      expect([...c.must, ...c.nice].length, c.id).toBeGreaterThan(0);
      for (const f of [...c.must, ...c.nice]) expect(FEATURE_IDS, c.id).toContain(f);
      expect(`${c.label} ${c.detail}`, c.id).not.toMatch(/timer|pomodoro|countdown/i);
    }
    const ids = [...TOPICS.flatMap((t) => t.choices), ...ALTERNATIVES].map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("runs before any AI guess: a map that guessed features does not hide the ambiguity", () => {
    const guess: MapResult = { features: ["clock", "reminders"], unsupported: [], styleId: "rounded-cube", source: "claude" };
    const r = readIntent("Help me focus", guess);
    expect(r.ambiguity!.topic).toBe("focus");
    expect(r.features).toEqual([]);
  });
  it("a sentence that names a real feature is not ambiguous", () => {
    expect(clarify("a bot that reminds me to drink water")).toBeNull();
    expect(clarify("a clock that helps me focus")).toBeNull();
    expect(read("a clock that helps me focus").unsupported).toEqual([]);
  });
  it("a timer asked for beside a clock is left out by name, and never counts as the clock", () => {
    expect(read("a clock with a pomodoro timer")).toMatchObject({ features: ["clock"], unsupported: ["a pomodoro timer"], ambiguity: null });
    expect(mapPromptRules("a pomodoro timer").features).toEqual([]);
    expect(read("a pomodoro timer").unsupported).toEqual(["a pomodoro timer"]);
    expect(read("Help me focus with a timer").unsupported).toEqual(["a countdown or pomodoro timer"]);
  });
  it("what else an ambiguous sentence asked for is still listed", () => {
    expect(read("help me focus and play music").unsupported).toEqual(["play music"]);
    expect(read("a lamp that helps me focus").unsupported).toEqual(["a lamp"]);
  });
  it("offers a desk clock, a reminder bot and an animated face as alternatives, and takes a library template's features when there is one", () => {
    expect(ALTERNATIVES.map((a) => a.label)).toEqual(["A desk clock", "A reminder bot", "An animated face"]);
    const t = { id: "desk-clock", styleId: "pod", features: ["clock", "face", "alarm-sound"] } as unknown as Template;
    expect(alternativeSource("desk-clock", [t])).toEqual({ styleId: "pod", must: ["clock"], nice: ["face", "alarm-sound"] });
    expect(alternativeSource("desk-clock", [])).toEqual({ styleId: undefined, must: ["clock"], nice: ["face"] });
  });
});

describe("answers already in the sentence", () => {
  it.each([
    ["a clock under $40", { budgetUsd: 40 }],
    ["a clock, budget of $1,200", { budgetUsd: 1200 }],
    ["a clock for less than 60 dollars", { budgetUsd: 60 }],
    ["a clock, $30 max", { budgetUsd: 30 }],
    ["a clock for $30-50", { budgetUsd: 50 }],
    ["a clock without wifi", { wifi: "no" }],
    ["a clock, I don't have internet there", { wifi: "no" }],
    ["a clock that works offline", { wifi: "no" }],
    ["a clock for the office wifi", { wifi: "restricted" }],
    ["a clock, I have a 3D printer", { printerAccess: "own" }],
    ["a clock, I don't have a printer", { printerAccess: "none" }],
    ["a clock, I'll use a printing service", { printerAccess: "service" }],
    ["a clock but I can't solder", { canSolder: "no" }],
    ["a clock, no soldering please", { canSolder: "no" }],
    ["a clock, I can solder", { canSolder: "yes" }],
    ["a clock, I'm a beginner", { skill: "new" }],
    ["my first project: a clock", { skill: "new" }],
    ["a clock, I'm experienced", { skill: "confident" }],
    ["a clock, I already have some parts", { ownsParts: "yes" }],
    ["a clock, I have no tools", { tools: [] }],
  ])("%s", (sentence, answers) => {
    expect(statedAnswers(sentence).answers).toEqual(answers);
    expect(read(sentence)).toMatchObject({ features: ["clock"], unsupported: [] });
  });
  it("does not guess: another currency, a price that is not a budget, or nothing said", () => {
    expect(statedAnswers("a clock under £40").answers).toEqual({});
    expect(statedAnswers("a clock that shows my $500 savings").answers).toEqual({});
    expect(statedAnswers("a clock over $40").answers).toEqual({});
    expect(statedAnswers("a clock").answers).toEqual({});
    expect(statedAnswers("").answers).toEqual({});
  });
  it("answers named by Claude as unsupported are taken out of the unsupported list", () => {
    const r = readIntent("A clock for under $40", { features: ["clock"], unsupported: ["under $40", "plays Spotify", "plays Spotify", " "], styleId: "rounded-cube", source: "claude" });
    expect(r.unsupported).toEqual(["plays Spotify"]);
  });
});

describe("the mapper", () => {
  it("keeps ordinary wording out of the unsupported list", () => {
    for (const s of ["a small buddy that shows the time", "a clock that looks nice on my desk", "a clock with a blue case", "a clock that beeps with a button"]) expect(mapPromptRules(s).unsupported, s).toEqual([]);
  });
  it("names the thing it can't build beside the feature it can", () => {
    expect(mapPromptRules("a lamp that nods")).toMatchObject({ features: ["nod"], unsupported: ["a lamp"] });
  });
  it("tells Claude not to guess features and not to list the builder's own limits as unsupported", async () => {
    let system = "";
    await mapWithClaude("Help me relax", { create: async (req) => ((system = String(req.system)), { stop_reason: "end_turn", content: [{ type: "text", text: '{"features":[],"unsupported":[],"styleId":"pod"}' }] }) });
    expect(system).toMatch(/do not guess/i);
    expect(system).toMatch(/budget/i);
  });
  it("survives an answer from Claude with missing lists by using the rules", async () => {
    const r = await mapWithClaude("a clock", { create: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: "{}" }] }) });
    expect(r).toMatchObject({ features: ["clock"], source: "rules" });
  });
  it("still knows every feature by name", () => {
    for (const id of FEATURE_IDS) expect(mapPromptRules(FEATURES[id].keywords[0]).features, id).toContain(id);
  });
});
