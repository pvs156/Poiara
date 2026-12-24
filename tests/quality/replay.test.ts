/** The model's recorded answers, played through the chat again: no network, no key. A change that loses a case shows here. */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { grade, textOf, type Call, type Case } from "./grade";
import type { player } from "./play";

type Recorded = { id: string; calls: Call[] };
const read = <T,>(file: string): T => JSON.parse(readFileSync(`tests/quality/${file}`, "utf8")) as T;
const cases = [...read<Case[]>("cases.json"), ...read<Case[]>("cases-new.json")];
const recorded = new Map(read<Recorded[]>("recorded.json").map((r) => [r.id, r.calls]));

/** Not right yet with the answers on record. Take a case out when it is; never put one in to get past this test. */
const NOT_YET = new Set<string>([
  // An honest answer the grader reads wrongly: "I can't promise it's easy" has the word "easy" in it.
  "q2-first",
]);

let play: Awaited<ReturnType<typeof player>>;
beforeAll(async () => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("navigator", { language: "en-US" });
  play = await (await import("./play")).player();
}, 60_000);

describe("recorded answers", () => {
  it("cover every case", () => expect(cases.filter((c) => !recorded.has(c.id)).map((c) => c.id)).toEqual([]));
  it.each(cases.map((c) => [c.id, c] as const))("%s", async (id, c) => {
    const left = [...(recorded.get(id) ?? [])];
    const r = await play(c, async (kind) => {
      const i = left.findIndex((x) => x.kind === kind);
      if (i < 0) throw new Error("no recorded answer");
      return left.splice(i, 1)[0];
    });
    expect(textOf(r)).not.toMatch(/#[0-9a-f]{6}\b|\u2014|<[|｜]|set_\w+/i);
    if (NOT_YET.has(id)) expect(grade(r, c.want)).not.toEqual([]);
    else expect(grade(r, c.want), textOf(r)).toEqual([]);
  });
});
