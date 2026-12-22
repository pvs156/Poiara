/** Review round: what a sentence is (a question, a greeting, a request), and an honest "left out" list. */
import { describe, it, expect } from "vitest";
import { mapPromptRules, type MapResult } from "@/ai/mapPrompt";
import { chatRules } from "@/chat/rules";
import { CAN_BUILD, clarify, TIMER } from "@/intake/clarify";
import { statedAnswers } from "@/intake/extract";
import { readIntent } from "@/intake/intent";
import { readMessage } from "@/intake/message";
import { newProject } from "@/model/project";
import { STARTERS } from "@/ui/workspace/ChatPanel";

const read = (s: string) => readIntent(s, mapPromptRules(s));

describe("a question or a greeting is not a request", () => {
  it.each(["What can you build?", "what can you do", "How does this work?", "Is this free?", "who made you?", "Can I use my own printer?", "Do I need to solder?", "Can you help me?", "tell me how it works", "when will it ship?", "explain the parts", "What's this?", "hey, what can you make?", "How does the clock work?"])("question: %s", (s) => {
    expect(readMessage(s).kind).toBe("question");
  });
  it.each(["Hello", "hi there", "help", "Help me please", "Good morning!", "thanks", "ok"])("greeting: %s", (s) => {
    expect(readMessage(s).kind).toBe("greeting");
  });
  it.each([
    ["Can you build me a lamp?", "a lamp"],
    ["Could you please make a clock that nods?", "a clock that nods"],
    ["Can you help me focus?", "help me focus"],
    ["Can it remind me to stretch?", "remind me to stretch"],
    ["Can you make it play music?", "play music"],
    ["Can you play music?", "play music"],
    ["What about a clock with a face?", "a clock with a face"],
    ["Is it possible to build a coffee maker?", "a coffee maker"],
    ["a clock with a face?", "a clock with a face"],
    ["How can I drink more water?", "How can I drink more water"],
  ])("a request asked politely: %s", (s, text) => {
    expect(readMessage(s)).toEqual({ kind: "request", text });
  });
  it.each([...STARTERS, "Help me focus", "A plant pot that waters itself", "a lamp", "first design", "what I want is a clock", "when I get home, say hello", "do the dishes", "tell me the time", "wake me up in the morning", "I want something that helps me study."])("a request keeps its own words: %s", (s) => {
    expect(readMessage(s)).toEqual({ kind: "request", text: s });
  });
  it("words that name nothing are not quoted back as something Poiara can't build", () => {
    for (const s of ["make me something fun", "a robot", "a cool gift for my friend", "hi"]) expect(read(s), s).toMatchObject({ features: [], unsupported: [], ambiguity: null });
  });
  it("the rules answer the same way on an empty design", () => {
    const empty = newProject("");
    for (const s of ["What can you build?", "Hello", "help"]) {
      const r = chatRules(s, empty);
      expect(r.edits, s).toEqual([]);
      expect(r.reply, s).toContain(CAN_BUILD);
      expect(r.reply, s).not.toContain("can't build");
    }
    const vague = chatRules("Help me focus", empty);
    expect(vague.edits).toEqual([]);
    expect(vague.reply).toMatch(/^There are a few ways to help you focus: .*Which is closest\?$/);
    expect(vague.reply).not.toContain("can't build");
  });
});

describe("supported requests are never listed as left out", () => {
  it.each([
    "Remind me to stretch and drink water",
    "Remind me to drink water, stretch and take breaks",
    "Remind me to call mum, water the plants and buy milk",
    "a bot that reminds me of meetings, birthdays and bills",
    "A clock and something to help me focus",
    "A robot that reminds my grandma who lives alone to take her pills",
    "reminds me of the pills that I take",
    "reminds me about meetings with clients",
    "a clock for my grandma who lives alone",
    "a clock with a wooden look",
    "a clock that motivates me to study",
    "a clock that keeps me on track in the morning",
  ])("%s", (s) => {
    const r = read(s);
    expect(r.unsupported).toEqual([]);
    expect(r.features.length).toBeGreaterThan(0);
  });
  it.each(["help me focus on my thesis", "I get distracted by my phone", "help me study math", "make me take regular breaks", "keep me awake in the morning", "help my kids focus at school", "I want to drink more water during the day", "screen breaks", "something for my morning routine"])("a topic said in more words: %s", (s) => {
    expect(read(s).ambiguity).not.toBeNull();
    expect(read(s).unsupported).toEqual([]);
  });
  it("Claude listing the topic itself as unsupported does not make it so", () => {
    const claude: MapResult = { features: ["clock"], unsupported: ["help me focus", "plays Spotify"], styleId: "rounded-cube", source: "claude" };
    expect(readIntent("a clock that plays Spotify and something to help me focus", claude).unsupported).toEqual(["plays Spotify"]);
  });
});

describe("what can't be built is always listed", () => {
  it.each([
    ["a morning coffee maker", ["a morning coffee maker"]],
    ["a water level sensor", ["a water level sensor"]],
    ["a water fountain", ["a water fountain"]],
    ["a break room sign", ["a break room sign"]],
    ["focus music player", ["focus music player"]],
    ["a study lamp", ["a study lamp"]],
    ["a robot that follows me when I'm distracted", ["follows me"]],
    ["a robot that makes me coffee in the morning", ["makes me coffee in the morning"]],
    ["read me the morning news", ["read me the morning news"]],
    ["track my water intake", ["track my water intake"]],
    ["a robot that brings me water", ["brings me water"]],
    ["I need a lamp to study", ["a lamp"]],
    ["Help me focus with a timer", [TIMER]],
  ])("beside a topic: %s", (s, unsupported) => {
    expect(read(s).unsupported).toEqual(unsupported);
    expect(read(s).features).toEqual([]);
  });
  it.each([
    ["a countdown clock", [TIMER]],
    ["pomodoro reminders", [TIMER]],
    ["a clock with a pomodoro timer", ["a pomodoro timer"]],
    ["a clock with a study lamp", ["a study lamp"]],
    ["reminds me of meetings and plays music", ["plays music"]],
    ["reminds me of meetings and play music", ["play music"]],
    ["Remind me to stretch. Play music", ["Play music"]],
    ["Remind me to stretch, also play music", ["play music"]],
    ["Remind me to stretch and a lamp", ["a lamp"]],
    ["a reminder bot that plays music", ["plays music"]],
    ["a lamp that reminds me to stretch", ["a lamp"]],
    ["a clock who plays music", ["plays music"]],
    ["a clock with a lamp", ["a lamp"]],
    ["a clock? or a lamp?", ["or a lamp"]],
  ])("beside a feature: %s", (s, unsupported) => {
    expect(read(s).unsupported).toEqual(unsupported);
    expect(read(s).features.length).toBeGreaterThan(0);
  });
  it("a timer Claude left out of its list is still listed", () => {
    const claude: MapResult = { features: ["clock"], unsupported: [], styleId: "rounded-cube", source: "claude" };
    expect(readIntent("a countdown clock", claude).unsupported).toEqual([TIMER]);
    expect(readIntent("remind me to set the kitchen timer", { ...claude, features: ["reminders"] }).unsupported).toEqual([]);
  });
});

describe("what is said not to be wanted, and amounts that are not a budget", () => {
  it.each([
    ["A clock without sound", ["clock"]],
    ["a clock, no face", ["clock"]],
    ["a clock that doesn't make any noise or talk", ["clock"]],
    ["a face that never beeps", ["face"]],
  ])("%s", (s, features) => {
    expect(read(s)).toMatchObject({ features, unsupported: [] });
  });
  it("a denied feature doesn't hide a vague request, and a denied ability to focus still is one", () => {
    expect(clarify("Help me focus, without sound")?.topic).toBe("focus");
    expect(clarify("I can't focus")?.topic).toBe("focus");
  });
  it("an amount inside a reminder is not a budget", () => {
    expect(statedAnswers("Remind me about $500 rent").answers).toEqual({});
    expect(read("Remind me about $500 rent").unsupported).toEqual([]);
    expect(statedAnswers("a bot that reminds me of meetings for $40").answers).toEqual({ budgetUsd: 40 });
  });
});
