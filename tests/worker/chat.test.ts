import { describe, it, expect, vi } from "vitest";
import worker from "../../worker/src/index";
import { CHAT_MAX_CHARS } from "@/chat/limits";
import { handleChat, CHAT_LIMIT, CHAT_DAILY_CAP, CHAT_SUMMARY_MAX_BYTES } from "../../worker/src/chat";
import { SUMMARY_MAX_BYTES } from "@/chat/summary";
import { chatRules } from "@/chat/rules";
import { newProject, type ProjectDoc } from "@/model/project";
import { STYLES } from "@/geometry/styles";
import { deriveFor } from "@/derive/design";
import { call, env, ORIGIN } from "./http";
import { fakeD1 } from "./d1fake";

const KEY = { ANTHROPIC_API_KEY: "k" };
const CLAUDE_OK = { stop_reason: "end_turn", content: [{ type: "text", text: "Hello." }] };
const fake = () => ({ create: vi.fn(async (_req: Record<string, unknown>) => CLAUDE_OK) });
const sent = (m: ReturnType<typeof fake>) => (m.create.mock.calls[0] as unknown as [{ messages: { role: string; content: string }[]; system: unknown }])[0];

const classic = () => {
  const d = newProject("desk bot");
  const s: ProjectDoc = { ...d, shell: { styleId: "rounded-cube" as const, params: { ...STYLES["rounded-cube"].defaults } } };
  return { ...s, ...deriveFor(s, ["clock", "face", "nod"], "rounded-cube").patch };
};
const body = (text = "make it a pod", extra: Record<string, unknown> = {}) => ({ turns: [{ role: "user", text }], summary: "Name: desk bot", built: false, doc: classic(), ...extra });

describe("/api/chat", () => {
  it("cuts the summary at the same size the client builds it to", () => {
    expect(CHAT_SUMMARY_MAX_BYTES).toBe(SUMMARY_MAX_BYTES);
  });

  it("is routed by the worker", async () => {
    const r = await worker.fetch(call("/api/chat", { body: body() }), env(), {} as never);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ source: "rules" });
  });

  it("uses the rules on the given design when there is no key", async () => {
    const r = await handleChat(call("/api/chat", { body: body() }), env());
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(chatRules("make it a pod", classic()));
  });

  it("uses Claude when there is a key", async () => {
    const messages = fake();
    const r = await handleChat(call("/api/chat", { body: body() }), env(fakeD1(), KEY), { messages });
    expect(await r.json()).toEqual({ reply: "Hello.", edits: [], source: "claude" });
  });

  it("refuses a foreign origin with 403", async () => {
    const r = await handleChat(call("/api/chat", { body: body(), origin: "https://evil.example" }), env(fakeD1(), KEY), { messages: fake() });
    expect(r.status).toBe(403);
  });

  it("refuses a body over 64 KB", async () => {
    const r = await handleChat(call("/api/chat", { body: body("x", { summary: "y".repeat(70 * 1024) }) }), env());
    expect(r.status).toBe(413);
  });

  const texts = (m: ReturnType<typeof fake>) => sent(m).messages.flatMap((x) => x.content.split("\n\n"));
  const summaryOf = (m: ReturnType<typeof fake>) => (sent(m).system as { text: string }[]).at(-1)!.text.replace(/^<design_summary>\n|\n<\/design_summary>$/g, "");

  it("sends only the last 12 turns, and the last one cut to 2,000 characters", async () => {
    const messages = fake();
    const turns = Array.from({ length: 13 }, (_, i) => ({ role: "user", text: `${i}:` + (i === 12 ? "z".repeat(3000) : "z") }));
    await handleChat(call("/api/chat", { body: body("", { turns }) }), env(fakeD1(), KEY), { messages });
    expect(texts(messages).map((p) => p.split(":")[0])).toEqual(Array.from({ length: 12 }, (_, i) => String(i + 1)));
    expect(texts(messages).at(-1)).toHaveLength(2000);
  });

  it("sends at most 6,000 characters of a person's text: their last message whole, the design, then the newest of the rest", async () => {
    const messages = fake();
    const turns = Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? "user" : "assistant", text: `${i}:` + "z".repeat(3000) }));
    await handleChat(call("/api/chat", { body: body("", { turns, summary: "é".repeat(6000) }) }), env(fakeD1(), KEY), { messages });
    const summary = summaryOf(messages);
    expect(summary).toMatch(/^é+$/);
    expect(new TextEncoder().encode(summary).length).toBeLessThanOrEqual(CHAT_SUMMARY_MAX_BYTES);
    expect(new TextEncoder().encode(summary).length).toBeGreaterThan(CHAT_SUMMARY_MAX_BYTES - 200);
    expect(texts(messages).at(-1)).toBe(`11:${"z".repeat(1997)}`);
    const total = summary.length + texts(messages).join("").length;
    expect(total).toBeLessThanOrEqual(CHAT_MAX_CHARS);
    expect(CHAT_MAX_CHARS).toBe(6000);
  });

  it("keeps the newest of the earlier messages when they don't all fit", async () => {
    const messages = fake();
    const turns = [..."abcdefg"].map((c, i) => ({ role: i % 2 ? "assistant" : "user", text: c.repeat(1300) }));
    await handleChat(call("/api/chat", { body: body("", { turns }) }), env(fakeD1(), KEY), { messages });
    const left = CHAT_MAX_CHARS - "Name: desk bot".length - 4 * 1300;
    expect(texts(messages).map((p) => [p[0], p.length])).toEqual([["c", left], ["d", 1300], ["e", 1300], ["f", 1300], ["g", 1300]]);
  });

  it("answers 200 with the rules on an empty design for a malformed body", async () => {
    for (const b of [{}, { turns: "nope", doc: { evil: true } }, [], '"just a string"', null, { turns: [{ role: "system", text: "x" }] }]) {
      const r = await handleChat(call("/api/chat", { body: b, origin: ORIGIN }), env(fakeD1(), KEY), { messages: fake() });
      expect(r.status).toBe(200);
      expect((await r.json()).source).toBe("rules");
    }
  });

  it("ignores an invalid doc and treats the design as empty", async () => {
    const r = await handleChat(call("/api/chat", { body: body("a clock", { doc: { version: 2 } }) }), env());
    expect(await r.json()).toEqual(chatRules("a clock", newProject("")));
  });

  it(`falls back to the rules on request ${CHAT_LIMIT.count + 1} in the window, and recovers in the next`, async () => {
    const db = fakeD1();
    const messages = fake();
    const now = Date.UTC(2026, 0, 1);
    for (let i = 0; i < CHAT_LIMIT.count; i++) {
      const r = await handleChat(call("/api/chat", { body: body() }), env(db, KEY), { messages, now });
      expect((await r.json()).source).toBe("claude");
    }
    const over = await handleChat(call("/api/chat", { body: body() }), env(db, KEY), { messages, now });
    expect((await over.json()).source).toBe("rules");
    const later = await handleChat(call("/api/chat", { body: body() }), env(db, KEY), { messages, now: now + CHAT_LIMIT.windowSec * 1000 });
    expect((await later.json()).source).toBe("claude");
  });

  it("falls back to the rules for everyone past the daily cap", async () => {
    const db = fakeD1();
    const messages = fake();
    const now = Date.UTC(2026, 0, 1);
    for (let i = 0; i < CHAT_DAILY_CAP; i++) await handleChat(call("/api/chat", { body: body(), ip: `10.0.${Math.floor(i / 250)}.${i % 250}` }), env(db, KEY), { messages, now });
    const r = await handleChat(call("/api/chat", { body: body(), ip: "10.99.9.9" }), env(db, KEY), { messages, now });
    expect((await r.json()).source).toBe("rules");
  }, 30_000);
});
