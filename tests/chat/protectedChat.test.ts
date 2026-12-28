/** The review's three messages, through the chat itself: only the reminder that was meant moves, and undo brings it back. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Rule } from "@/model/v1/behavior";

const FIRST = "Make a silent retro TV that reminds me to stretch at 4:30 pm on Tuesdays and Thursdays. No buzzer, no voice, no motion. I have a Bambu A1 mini and a $45 budget.";
const SECOND = "Also show ‘Water plants’ at 8 am every Saturday. Keep my stretch reminder.";
const THIRD = "Change only the stretch reminder to 5 pm. Leave Water plants alone.";
const line = (r: Rule) => `${r.do.find((a) => a.kind === "message")?.text} ${r.when.kind === "at" ? `${r.when.time} ${r.when.days.join("")}` : ""}`;

async function load(server: "rules" | "wrong model") {
  vi.resetModules();
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("navigator", { language: "en-US" });
  const { player } = await import("../quality/play");
  const play = await player();
  const { useProject } = await import("@/model/store");
  const { useChat } = await import("@/chat/store");
  const { undo } = await import("@/chat/send");
  const rules = () => useProject.getState().project.behavior?.rules ?? [];
  const wrong = async () => {
    const plants = rules().find((r) => /plants/i.test(line(r)))!;
    return { status: 200, ms: 0, body: { reply: "Moved your stretch reminder to 5 PM.", source: "claude", edits: [{ kind: "set_rule", id: plants.id, on: true, when: { kind: "at", days: [6], time: "17:00" }, do: plants.do }] } };
  };
  const result = await play({ id: "x", group: "x", setup: [FIRST, SECOND], say: THIRD } as never, server === "rules" ? null : (wrong as never));
  const last = () => (useChat.getState().byDesign[useProject.getState().openId] ?? []).findLast((m) => m.role === "assistant")!;
  return { result, rules, last, undo };
}

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe("change one, leave the other", () => {
  for (const server of ["rules", "wrong model"] as const)
    it(`moves only Stretch (${server})`, async () => {
      const t = await load(server);
      expect(t.result.before.rules.map(line).map((x) => x.toLowerCase())).toEqual(["stretch 16:30 24", "water plants 08:00 6"]);
      expect(t.rules().map(line).map((x) => x.toLowerCase())).toEqual(["stretch 17:00 24", "water plants 08:00 6"]);
      expect(t.last().text).toMatch(/“Stretch” now runs at 5 PM, .*It was at 4:30 PM/);
      expect(t.last().text).toMatch(/“Water plants” stays at 8 AM, on Saturday\./);
      t.undo(t.last().undoId!);
      expect(t.rules().map(line).map((x) => x.toLowerCase())).toEqual(["stretch 16:30 24", "water plants 08:00 6"]);
    });
});
