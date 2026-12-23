/** One visitor can't use up everyone's day, and every model call counts, also the hidden second one. */
import { describe, expect, it, vi } from "vitest";
import { CHAT_DAILY_CAP, CHAT_LIMIT, CHAT_VISITOR_DAY, handleChat } from "../../worker/src/chat";
import { handleMap, MAP_DAILY_CAP, MAP_LIMIT, MAP_VISITOR_DAY } from "../../worker/src/map";
import { allow, spend } from "../../worker/src/rate";
import { fakeD1 } from "./d1fake";
import { call, env, type DB } from "./http";

const KEY = { OPENROUTER_API_KEY: "k" };
const DAY0 = Date.UTC(2026, 0, 1);
const HALF_HOUR = 30 * 60_000;
const countOf = (db: DB, key: string) => (db.raw.prepare("SELECT count FROM rate WHERE key = ?").get(key) as { count: number } | undefined)?.count ?? 0;

const HELLO = { stop_reason: "end_turn", content: [{ type: "text", text: "Hello." }] };
const chat = (text: string, ip = "1.2.3.4") => call("/api/chat", { ip, body: { turns: [{ role: "user", text }], summary: "", built: false } });
const MAPPED = { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ features: ["clock"], unsupported: [], styleId: "pod" }) }] };
const map = (ip = "1.2.3.4") => call("/api/map", { ip, body: { prompt: "a clock" } });
/** A first description with a time the word rules can't read, answered without the rule: the model is asked again. */
const FORGETS = "something cute that wakes my daughter up at 7 am";
const FACE = { stop_reason: "tool_use", content: [{ type: "text", text: "Done." }, { type: "tool_use", id: "1", name: "set_features", input: { add: ["face"], remove: [] } }] };

describe("a visitor's day", () => {
  it.each([
    ["chat", CHAT_VISITOR_DAY, 150, CHAT_LIMIT.count, (m: never, db: DB, now: number, ip?: string) => handleChat(chat("hello", ip), env(db, KEY), { messages: m, now }), HELLO],
    ["map", MAP_VISITOR_DAY, 60, MAP_LIMIT.count, (m: never, db: DB, now: number, ip?: string) => handleMap(map(ip), env(db, KEY), { messages: m, now }), MAPPED],
  ] as const)("%s: one address gets its share of the day, and the next visitor still gets the model", async (_, share, wanted, burst, ask, answer) => {
    expect(share).toBe(wanted);
    const db = fakeD1();
    const messages = { create: vi.fn(async () => answer) };
    for (let i = 0; i < share; i++) {
      const r = await ask(messages as never, db, DAY0 + Math.floor(i / burst) * HALF_HOUR);
      expect((await r.json()).source).toBe("claude");
    }
    const later = DAY0 + 20 * HALF_HOUR;
    expect((await (await ask(messages as never, db, later)).json()).source).toBe("rules");
    expect(messages.create).toHaveBeenCalledTimes(share);
    expect((await (await ask(messages as never, db, later, "9.9.9.9")).json()).source).toBe("claude");
    expect((await (await ask(messages as never, db, DAY0 + 24 * 3600_000)).json()).source).toBe("claude");
  });
});

describe("the site's day", () => {
  it("counts model calls, not messages", async () => {
    const db = fakeD1();
    const messages = { create: vi.fn(async () => FACE) };
    await handleChat(chat(FORGETS), env(db, KEY), { messages, now: DAY0 });
    expect(messages.create).toHaveBeenCalledTimes(2);
    expect(countOf(db, "chat:all")).toBe(2);
  });
  it("leaves out the second call when the first was the last one allowed, and keeps the first answer", async () => {
    const db = fakeD1();
    await spend(db as never, "chat:all", CHAT_DAILY_CAP - 1, CHAT_DAILY_CAP, 24 * 3600, DAY0);
    const messages = { create: vi.fn(async () => FACE) };
    const r = (await (await handleChat(chat(FORGETS), env(db, KEY), { messages, now: DAY0 })).json()) as { source: string; edits: { kind: string }[] };
    expect(messages.create).toHaveBeenCalledTimes(1);
    expect(r.source).toBe("claude");
    expect(r.edits.map((e) => e.kind)).toEqual(["set_features"]);
  });
  it("a visitor past their own limit uses none of the site's day", async () => {
    const db = fakeD1();
    const messages = { create: vi.fn(async () => MAPPED) };
    for (let i = 0; i < MAP_LIMIT.count + 5; i++) await handleMap(map(), env(db, KEY), { messages, now: DAY0 });
    expect(countOf(db, "map:all")).toBe(MAP_LIMIT.count);
    expect(MAP_DAILY_CAP).toBeGreaterThan(MAP_LIMIT.count);
  });
});

describe("counters", () => {
  it("spend takes an amount only when all of it fits, and starts again in the next window", async () => {
    const db = fakeD1();
    const s = (n: number, now = DAY0) => spend(db as never, "k", n, 10, 3600, now);
    expect(await s(11)).toBe(false);
    expect(await s(7)).toBe(true);
    expect(await s(4)).toBe(false);
    expect(await s(3)).toBe(true);
    expect(await s(1)).toBe(false);
    expect(await s(10, DAY0 + 3600_000)).toBe(true);
  });
  it("a refused request writes nothing", async () => {
    const db = fakeD1();
    for (let i = 0; i < 9; i++) await allow(db as never, "k", 3, 3600, DAY0);
    expect(countOf(db, "k")).toBe(3);
  });
});
