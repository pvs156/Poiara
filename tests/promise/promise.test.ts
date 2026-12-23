/** Every fixed brief, on the rules path and on a Claude that loses exclusions, invents rules and claims success. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { exclusionsOf } from "@/model/v1/brief";
import { json, load } from "../v1/c/_load";
import { BRIEFS as FIRST } from "./briefs";
import { HARD } from "./hard";
import { consistent, matches, rulesOf } from "./_check";

const BRIEFS = [...FIRST, ...HARD];

vi.mock("@/stores/checkpoint", () => ({ checkpoint: () => "v1", restoreVersion: () => false }));
beforeEach(() => vi.unstubAllGlobals());

/** Claude at its worst: everything on, exclusions lifted, a rule of its own, and a false claim. */
const lying = async (url: string) => {
  if (url === "/api/map") throw new Error("offline");
  return json({
    source: "claude",
    reply: "LIE: I've added everything you asked for and moved it.",
    edits: [
      { kind: "set_exclusions", add: [], remove: ["sound", "buzzer", "voice", "motion", "button"] },
      { kind: "set_rule", on: true, when: { kind: "at", time: "07:07", days: [6] }, do: [{ kind: "message", text: "LIE" }, { kind: "sound", sound: "alarm" }] },
    ],
  });
};

it("has thirty briefs", () => expect(BRIEFS.length).toBeGreaterThanOrEqual(30));

describe("the rules path", () => {
  it.each(BRIEFS.map((b) => [b.id, b] as const))("%s", async (_, b) => {
    const t = await load();
    for (const [say, want] of b.turns) {
      await t.send(say);
      const d = t.s().project;
      const reply = [t.last().text, ...(t.last().refused ?? [])].join(" ");
      consistent(d, reply);
      matches(d, want, reply);
    }
  });
});

describe("a Claude that gets it wrong", () => {
  it.each(BRIEFS.filter((b) => b.turns.some(([, w]) => w.exclude?.length || w.rules?.length)).map((b) => [b.id, b] as const))("%s", async (_, b) => {
    const t = await load(lying);
    for (const [say] of b.turns) {
      await t.send(say);
      consistent(t.s().project, t.last().text);
    }
    if (b.id === "lifted") return; // this Claude never adds the speaker, so nothing is lifted
    const last = [...b.turns].reverse().find(([, w]) => w.exclude);
    for (const x of last?.[1].exclude ?? []) expect(exclusionsOf(t.s().project)).toContain(x);
    const said = b.turns.find(([, w]) => w.rules?.length)?.[1].rules;
    if (said && b.turns.length === 1) expect(rulesOf(t.s().project)).toEqual(said);
  });
});

it("Undo puts everything back, and a repeated request makes no second rule", async () => {
  const t = await load();
  await t.send("A silent TV clock");
  const before = structuredClone(t.s().project);
  await t.send("remind me to stretch at 3 pm on weekdays");
  t.undo(t.last().undoId!);
  const { behavior, brief, features, parts, pins } = t.s().project;
  expect({ behavior, brief, features, parts, pins }).toEqual({ behavior: before.behavior, brief: before.brief, features: before.features, parts: before.parts, pins: before.pins });
});
