/** A message that changes nothing still gets somewhere: why, and what could be done instead. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Edit } from "@/chat/edits";
import { liveActions } from "@/ui/workspace/chatActions";
import { json, load } from "../v1/c/_load";

vi.mock("@/stores/checkpoint", () => ({ checkpoint: () => "v1", restoreVersion: () => false }));
beforeEach(() => vi.unstubAllGlobals());

const GREETS = "A cute robot that says good morning out loud at 8 am every day";
/** A robot made by the word rules, then a model that answers this. */
async function after(start: string, answer: (rules: { id: string; when: unknown }[]) => { reply?: string; edits?: unknown[] }) {
  let on = false;
  const t = await load((url) => {
    if (!on || url !== "/api/chat") throw new Error("offline");
    return json({ source: "claude", reply: "", edits: [], ...answer((t.s().project.behavior?.rules ?? []) as never) });
  });
  await t.send(start);
  on = true;
  return t;
}
const ideas = (t: Awaited<ReturnType<typeof after>>) => (t.last().actions ?? []).filter((a) => a.kind === "idea");

describe("a request that changes nothing", () => {
  it("offers changes when what the model proposed was held back, and says what is there already", async () => {
    const t = await after(GREETS, ([r]) => ({ edits: [{ kind: "set_rule", id: r.id, on: true, when: r.when, do: [{ kind: "message", text: "Good morning" }, { kind: "sound", sound: "alarm" }, { kind: "nod" }] }] }));
    const before = structuredClone(t.s().project);
    await t.send("she's a bit deaf so make it easier to notice");
    expect(t.s().project).toEqual(before);
    expect(t.last().text).toMatch(/^Nothing in your design changed\. /);
    expect(t.last().text).toMatch(/It already speaks out loud/);
    expect(t.last().text).toMatch(/I could .+ or .+\. Which would you like\?$/);
    expect(t.last().text).not.toMatch(/nod/);
    expect(ideas(t).length).toBe(2);
  });
  it("says a repeated message is an extra one, and keeps the first where it was", async () => {
    const t = await after(GREETS, () => ({}));
    const first = structuredClone(t.s().project.behavior!.rules[0]);
    t.runAction({ kind: "idea", idea: "again", label: "Repeat the message" });
    const rules = t.s().project.behavior!.rules;
    expect(rules).toHaveLength(2);
    expect(rules[0]).toEqual(first);
    expect(t.last().text).toMatch(/also runs at 8:05 AM, every day, as well as at 8 AM, every day\./);
    expect(t.last().text).not.toMatch(/now runs/);
  });
  it("never repeats a claim of the model's that is not true", async () => {
    const t = await after(GREETS, () => ({ reply: "I made it smaller: 126 × 109 × 61 mm." }));
    await t.send("make it better for a small desk");
    expect(t.last().text).not.toMatch(/I made it|126/);
    expect(ideas(t).length).toBeGreaterThan(0);
  });
  it.each(["make it more fun", "it needs to feel calmer", "make it better for a small desk", "she's a bit deaf so make it easier to notice", "improve it"])("every button it offers does something: %s", async (message) => {
    for (const start of ["A silent clock", GREETS, "A pod that shows the time"]) {
      const t = await after(start, () => ({}));
      await t.send(message);
      const n = ideas(t).length;
      expect(n, start).toBeGreaterThan(0);
      expect(liveActions(t.last().actions!, t.s().project)).toHaveLength(n);
      for (const a of ideas(t)) {
        const was = structuredClone(t.s().project);
        t.runAction(a);
        expect(t.last().text, `${start}: ${a.label}`).not.toMatch(/Nothing in your design/);
        expect(t.last().refused, `${start}: ${a.label}`).toBeUndefined();
        expect(t.last().undoId).toBeTruthy();
        t.undo(t.last().undoId!);
        expect(t.s().project.shell).toEqual(was.shell);
      }
    }
  });
  it.each([
    ["make it better for a small desk", ["Make it smaller"]],
    ["make it chunkier", ["Make it bigger"]],
  ])("offers only what fits the wish: %s", async (message, labels) => {
    const t = await after(GREETS, () => ({}));
    await t.send(message);
    expect(ideas(t).map((a) => a.label)).toEqual(labels);
    expect(t.last().text).toMatch(/^Nothing in your design changed\. I could make it \w+\. Shall I\?$/);
  });
  it("offers nothing the person has ruled out", async () => {
    const t = await after("A silent clock", () => ({}));
    await t.send("make it easier to notice");
    expect(t.last().text).not.toMatch(/out loud|alarm/);
  });
  it("says so when a reminder is there already, and offers nothing else", async () => {
    const m = "remind me to stretch at 3 pm on weekdays";
    const t = await after("A silent TV that reminds me to stretch at 3 pm on weekdays", () => ({}));
    await t.send(m);
    expect(t.last().text).toBe("Nothing in your design changed. It already does that.");
    expect(ideas(t)).toEqual([]);
  });
  it("names the colour it has when that one is asked for", async () => {
    const t = await after("A blue clock", () => ({ edits: [{ kind: "set_color", hex: "#3f86d6" }] as Edit[] }));
    await t.send("make it blue");
    expect(t.last().text).toBe("Nothing in your design changed. It is blue already.");
    expect(ideas(t)).toEqual([]);
  });
  it("still lets the model say no, or ask back, in its own words", async () => {
    const t = await after(GREETS, () => ({ reply: "What should it do more of?" }));
    await t.send("make it better");
    expect(t.last().text).toBe("What should it do more of?");
  });
});
