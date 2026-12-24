/** What the model's raw answer may do to a person: no markup, no refusal in front of an answer, no long dashes. */
import { describe, expect, it, vi } from "vitest";
import { chatWithClaude, CHAT_SYSTEM, OFF_TOPIC } from "@/ai/chatPrompt";
import { honestWords } from "@/chat/outcome";
import { designWith } from "../_kit/docs";

const answers = (...all: { text?: string; tool?: { name: string; input: unknown } }[]) => {
  let i = 0;
  return { create: vi.fn(async (_: Record<string, unknown>) => {
    const a = all[Math.min(i++, all.length - 1)];
    return { stop_reason: "end_turn", content: [...(a.text ? [{ type: "text", text: a.text }] : []), ...(a.tool ? [{ type: "tool_use", ...a.tool }] : [])] };
  }) };
};
const doc = designWith(["clock"]);
const ask = (say: string, m: ReturnType<typeof answers>) => chatWithClaude([{ role: "user", text: say }], "a clock", false, m, doc);

describe("the model's answer", () => {
  it("cuts a tool call written out as text, and asks once more", async () => {
    const m = answers({ text: "Sure! <｜tool▁calls▁begin｜>function<｜tool▁sep｜>set_color" }, { text: "Blue it is.", tool: { name: "set_color", input: { hex: "#0000ff" } } });
    expect(await ask("make it blue", m)).toMatchObject({ reply: "Blue it is.", edits: [{ kind: "set_color" }], source: "claude" });
    expect(m.create).toHaveBeenCalledTimes(2);
  });
  it("never shows the markup when it slips twice", async () => {
    const m = answers({ text: "<｜tool▁calls▁begin｜>set_color" });
    const r = await ask("make it blue", m);
    expect(r.reply).not.toMatch(/tool|｜/);
    expect(r).toMatchObject({ source: "rules", edits: [{ kind: "set_color" }] });
    expect(m.create).toHaveBeenCalledTimes(2);
  });
  it("asks once in a normal case", async () => {
    const m = answers({ text: "It is a clock." });
    await ask("what is it?", m);
    expect(m.create).toHaveBeenCalledTimes(1);
  });
  it("keeps an answer that comes after the refusal, and the refusal alone", async () => {
    expect((await ask("battery?", answers({ text: `${OFF_TOPIC} It runs from one USB-C cable.` }))).reply).toBe("It runs from one USB-C cable.");
    expect((await ask("who won?", answers({ text: OFF_TOPIC }))).reply).toBe(OFF_TOPIC);
  });
  it("has no long dashes", async () => expect((await ask("wifi?", answers({ text: "Yes — it needs Wi-Fi." }))).reply).toBe("Yes, it needs Wi-Fi."));
  it("gets the facts, and quiet hours beside exclusions", async () => {
    const m = answers({ text: "ok" });
    await ask("hm?", m);
    expect(JSON.stringify(m.create.mock.calls[0][0].system)).toMatch(/There is no battery.*design_summary/);
    expect(CHAT_SYSTEM(false)).toMatch(/set_quiet_hours, never an exclusion/);
  });
});

it("a promise to do something, when nothing was done, is not shown", () => {
  expect(honestWords("Your reminder is saved on the robot. Let me set that reminder now.", false)).toBe("Your reminder is saved on the robot.");
});
