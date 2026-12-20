import { describe, it, expect } from "vitest";
import { mapPromptRules, mapWithClaude, withDependencies } from "@/ai/mapPrompt";

describe("rule-based prompt mapper", () => {
  it("maps the desk bot prompt", () => {
    const r = mapPromptRules("desk robot that shows time and reminds me, cute face");
    expect(r.features).toEqual(expect.arrayContaining(["clock", "reminders", "face", "dismiss-button"]));
    expect(r.unsupported).toEqual([]);
  });
  it("lists clauses outside the catalog as unsupported", () => {
    const r = mapPromptRules("plays Spotify and shows time");
    expect(r.unsupported).toContain("plays Spotify");
    expect(r.features).toContain("clock");
  });
  it("picks retro-tv style from words", () => {
    expect(mapPromptRules("retro tv style clock").styleId).toBe("retro-tv");
  });
  it("defaults to rounded-cube", () => {
    expect(mapPromptRules("shows time").styleId).toBe("rounded-cube");
  });
  it("adds dependencies", () => {
    expect(withDependencies(["reminders"]).sort()).toEqual(["alarm-sound", "clock", "dismiss-button", "reminders"]);
  });
  it("maps nodding", () => {
    expect(mapPromptRules("a little bot that nods its head").features).toContain("nod");
  });
});

describe("Claude mapper", () => {
  it("drops ids outside the catalog into unsupported", async () => {
    const fake = {
      create: async () => ({
        stop_reason: "end_turn",
        content: [{ type: "text", text: JSON.stringify({ features: ["clock", "laser"], unsupported: [], styleId: "rounded-cube" }) }],
      }),
    };
    const r = await mapWithClaude("time and a laser", fake);
    expect(r.features).toContain("clock");
    expect(r.features).not.toContain("laser");
    expect(r.unsupported).toContain("laser");
  });
  it("falls back to rules on a refusal", async () => {
    const fake = { create: async () => ({ stop_reason: "refusal", content: [] }) };
    const r = await mapWithClaude("shows time", fake);
    expect(r.features).toContain("clock");
    expect(r.source).toBe("rules");
  });
});

describe("the pod in the mapper", () => {
  const fakeClaude = (obj: unknown) => ({ create: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(obj) }] }) });
  it("a pod with nod keeps nod out and says why", async () => {
    const r = await mapWithClaude("x", fakeClaude({ features: ["clock", "nod"], unsupported: [], styleId: "pod" }));
    expect(r.styleId).toBe("pod");
    expect(r.features).not.toContain("nod");
    expect(r.unsupported).toContain("The Pod doesn't have a neck. Pick the Rounded cube or Retro TV to nod.");
  });
  it("the rules pick the pod for the word pod, and leave nod out there too", () => {
    const r = mapPromptRules("a pod that shows the time and nods");
    expect(r.styleId).toBe("pod");
    expect(r.features).toContain("clock");
    expect(r.features).not.toContain("nod");
    expect(r.unsupported).toContain("The Pod doesn't have a neck. Pick the Rounded cube or Retro TV to nod.");
  });
});
