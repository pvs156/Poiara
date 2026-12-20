import { describe, it, expect } from "vitest";
import { intentRules, interpretCommand, resolveTime, sayFor } from "../../worker/src/intent";

const fakeClaude = (obj: unknown) => ({ create: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(obj) }] }) });

describe("rules", () => {
  it.each([
    ["remind me at 3 to stretch", "14:05", { intent: "remind", args: { time: "15:00", text: "stretch" } }],
    ["remind me at 3 to stretch", "16:00", { intent: "remind", args: { time: "03:00", text: "stretch" } }],
    ["Remind me at 7:30 am to call mum.", "08:00", { intent: "remind", args: { time: "07:30", text: "call mum" } }],
    ["remind me at 9 pm to lock up", "08:00", { intent: "remind", args: { time: "21:00", text: "lock up" } }],
    ["remind me at three to drink water", "14:05", { intent: "remind", args: { time: "15:00", text: "drink water" } }],
    ["what time is it", "10:00", { intent: "time", args: {} }],
    ["What's my next reminder?", "10:00", { intent: "next_reminder", args: {} }],
    ["cancel that", "10:00", { intent: "cancel_last", args: {} }],
    ["say hi", "10:00", { intent: "say_hi", args: {} }],
    ["play some jazz", "10:00", { intent: "unknown", args: {} }],
  ])("%s at %s", (t, now, want) => expect(intentRules(t, now)).toEqual(want));
});

describe("times", () => {
  it("12 without am/pm resolves to the next noon or midnight", () => {
    expect(resolveTime(12, 0, null, "09:00")).toBe("12:00");
    expect(resolveTime(12, 0, null, "13:00")).toBe("00:00");
  });
  it("am and pm are taken as said, a 24-hour time as it is", () => {
    expect(resolveTime(12, 30, "am", "09:00")).toBe("00:30");
    expect(resolveTime(12, 30, "pm", "13:00")).toBe("12:30");
    expect(resolveTime(18, 15, null, "20:00")).toBe("18:15");
  });
  it("the time right now is not in the future", () => {
    expect(resolveTime(3, 0, null, "15:00")).toBe("03:00");
  });
  it("impossible times are null", () => {
    expect(resolveTime(25, 0, null, "10:00")).toBeNull();
    expect(resolveTime(3, 60, null, "10:00")).toBeNull();
    expect(resolveTime(13, 0, "pm", "10:00")).toBeNull();
  });
});

describe("Claude", () => {
  it("an impossible hour from Claude becomes unknown with the didn't-catch line", async () => {
    const i = await interpretCommand("remind me at 25 to x", "10:00", fakeClaude({ intent: "remind", hour: 25, minute: 0, ampm: null, text: "x" }));
    expect(i.intent).toBe("unknown");
    expect(sayFor(i, { now: "10:00", next: null })).toBe("Sorry, I didn't catch the time.");
  });
  it("a reminder from Claude is resolved to the next time after the bot's clock", async () => {
    const i = await interpretCommand("remind me at 3 to stretch", "14:05", fakeClaude({ intent: "remind", hour: 3, minute: null, ampm: null, text: "stretch" }));
    expect(i).toEqual({ intent: "remind", args: { time: "15:00", text: "stretch" } });
  });
  it("sends the model, effort, fallbacks and schema", async () => {
    const sent: Record<string, unknown>[] = [];
    await interpretCommand("what time is it", "10:00", { create: async (r) => (sent.push(r), { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ intent: "time", hour: null, minute: null, ampm: null, text: null }) }] }) });
    expect(sent[0]).toMatchObject({ model: "claude-opus-5-5", fallbacks: "default", betas: ["server-side-fallback-2026-07-01"], output_config: { effort: "low" } });
  });
  it("gives Claude a short timeout and no retries, so a slow answer falls back to the rules in time", async () => {
    const opts: unknown[] = [];
    await interpretCommand("what time is it", "10:00", { create: async (_r, o) => (opts.push(o), { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ intent: "time", hour: null, minute: null, ampm: null, text: null }) }] }) });
    const o = opts[0] as { timeout: number; maxRetries: number };
    expect(o.maxRetries).toBe(0);
    expect(o.timeout).toBeLessThanOrEqual(8000);
  });
  it("falls back to the rules when Claude fails or refuses", async () => {
    expect(await interpretCommand("cancel that", "10:00", { create: async () => { throw new Error("overloaded"); } })).toEqual({ intent: "cancel_last", args: {} });
    expect(await interpretCommand("say hi", "10:00", { create: async () => ({ stop_reason: "refusal", content: [] }) })).toEqual({ intent: "say_hi", args: {} });
    expect(await interpretCommand("say hi", "10:00", null)).toEqual({ intent: "say_hi", args: {} });
  });
});

describe("what the bot says", () => {
  it("uses the exact lines", () => {
    expect(sayFor({ intent: "remind", args: { time: "15:00", text: "stretch" } }, { now: "14:05", next: null })).toBe("Okay, I'll remind you at 3:00 PM to stretch.");
    expect(sayFor({ intent: "time", args: {} }, { now: "14:05", next: null })).toBe("It's 2:05 PM.");
    expect(sayFor({ intent: "time", args: {} }, { now: "00:07", next: null })).toBe("It's 12:07 AM.");
    expect(sayFor({ intent: "next_reminder", args: {} }, { now: "14:05", next: "15:00 stretch" })).toBe("Your next reminder is at 3:00 PM: stretch.");
    expect(sayFor({ intent: "next_reminder", args: {} }, { now: "14:05", next: null })).toBe("You have no reminders.");
    expect(sayFor({ intent: "cancel_last", args: {} }, { now: "14:05", next: null })).toBe("Okay, I've cancelled your last reminder.");
    expect(sayFor({ intent: "say_hi", args: {} }, { now: "14:05", next: null })).toBe("Hi there!");
    expect(sayFor({ intent: "unknown", args: {} }, { now: "14:05", next: null })).toBe("Sorry, I can only do reminders and the time.");
  });
});
