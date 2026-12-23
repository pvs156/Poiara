/** The owner finds out: one log line for each failure, without what was typed, and /api/health from the last outcomes. */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/src/index";
import { CHAT_DAILY_CAP, handleChat } from "../../worker/src/chat";
import { handleMap } from "../../worker/src/map";
import { handleHealth, FAILS_IN_A_ROW } from "../../worker/src/health";
import { spend } from "../../worker/src/rate";
import { openRouter } from "@/ai/openrouter";
import { fakeD1 } from "./d1fake";
import { call, env, type DB } from "./http";

const NOW = Date.UTC(2026, 0, 1, 12);
const KEY = { OPENROUTER_API_KEY: "k" };
const SECRET = "my daughter Zelda";
const HELLO = { stop_reason: "end_turn", content: [{ type: "text", text: "Hello." }] };
const chat = (ip = "1.2.3.4") => call("/api/chat", { ip, body: { turns: [{ role: "user", text: `a clock for ${SECRET}` }], summary: "", built: false } });
const say = (db: DB, messages: unknown, now = NOW) => handleChat(chat(), env(db, KEY), { messages: messages as never, now });
const health = async (db: DB, extra: object = KEY, now = NOW) => {
  const r = await handleHealth(call("/api/health"), env(db, extra), now);
  return { status: r.status, body: await r.json() };
};

let lines: string[];
beforeEach(() => {
  lines = [];
  for (const m of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void lines.push(a.map(String).join(" ")));
});
afterEach(() => vi.restoreAllMocks());

const answering = (status: number, body: unknown = { error: { message: `no: ${SECRET}` } }) => openRouter({ key: "k", fetchFn: async () => (typeof body === "string" ? new Response(body, { status }) : Response.json(body, { status })) });
const DOWN: [string, unknown, object][] = [
  ["no credit", answering(402), { reason: "credit", status: 402 }],
  ["a refused key", answering(401), { reason: "key", status: 401 }],
  ["a 502 page", answering(502, "<html>Bad gateway</html>"), { reason: "provider", status: 502 }],
  ["an error inside a 200", answering(200, { error: { message: SECRET, code: 429 } }), { reason: "busy", status: 429 }],
  ["a cut-off answer", answering(200, { choices: [{ finish_reason: "length", message: { content: "I w" } }] }), { reason: "cut off" }],
  ["an empty answer", answering(200, { choices: [{ finish_reason: "stop", message: { content: "" } }] }), { reason: "unusable" }],
  ["no network", { create: async () => { throw new TypeError(`fetch failed ${SECRET}`); } }, { reason: "network" }],
  ["no answer in time", { create: async () => { throw new DOMException("late", "TimeoutError"); } }, { reason: "timeout" }],
];

describe("one line for each failure", () => {
  it.each(DOWN)("%s", async (_, messages, failure) => {
    const r = await say(fakeD1(), messages);
    expect(r.status).toBe(200);
    expect((await r.json()).source).toBe("rules");
    expect(lines.map((l) => JSON.parse(l))).toEqual([{ event: "failure", area: "model", route: "chat", ...failure }]);
    expect(lines.join()).not.toContain("Zelda");
  });
  it("nothing when all is well, or when no model is set up", async () => {
    await say(fakeD1(), { create: async () => HELLO });
    await handleChat(chat(), env(), { now: NOW });
    expect(lines).toEqual([]);
  });
  it("one for a map answer that is not the JSON it was asked for", async () => {
    await handleMap(call("/api/map", { body: { prompt: SECRET } }), env(fakeD1(), KEY), { messages: { create: async () => HELLO }, now: NOW });
    expect(lines.map((l) => JSON.parse(l))).toEqual([{ event: "failure", area: "model", route: "map", reason: "unusable" }]);
  });
  it("one a day when the site's limit is reached, not one for each request", async () => {
    const db = fakeD1();
    await spend(db as never, "chat:all", CHAT_DAILY_CAP, CHAT_DAILY_CAP, 24 * 3600, NOW);
    for (let i = 0; i < 4; i++) await say(db, { create: async () => HELLO });
    expect(lines.map((l) => JSON.parse(l))).toEqual([{ event: "failure", area: "limit", route: "chat", reason: "site day" }]);
  });
  it("a database that fails is logged, and the rules still answer", async () => {
    const r = await say(fakeD1({ fail: true }), { create: async () => HELLO });
    expect((await r.json()).source).toBe("rules");
    expect(lines.map((l) => JSON.parse(l).area)).toEqual(["database"]);
  });
  it("an error nobody expected is a 503 in JSON, and one line", async () => {
    const r = await worker.fetch(call("/api/designs", { cookie: "poiara_session=x" }), env(fakeD1({ fail: true })), {} as never);
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "unavailable" });
    expect(lines.map((l) => JSON.parse(l))).toEqual([{ event: "failure", area: "server", route: "/api/designs", reason: "unexpected" }]);
  });
});

describe("/api/health", () => {
  const bad = { create: async () => { throw Object.assign(new Error("x"), { status: 402 }); } };
  it("is ok on a new site, and says nothing else", async () => {
    expect(await health(fakeD1())).toEqual({ status: 200, body: { status: "ok" } });
  });
  it("is routed, and is never kept by a cache", async () => {
    const r = await worker.fetch(call("/api/health"), env(), {} as never);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect((await worker.fetch(call("/api/health", { body: {} }), env(), {} as never)).status).toBe(405);
  });
  it("turns bad once the model has failed several times in a row, and good at the next answer", async () => {
    const db = fakeD1();
    for (let i = 1; i < FAILS_IN_A_ROW; i++) await say(db, bad);
    expect((await health(db)).status).toBe(200);
    await say(db, bad);
    expect(await health(db)).toEqual({ status: 503, body: { status: "degraded", areas: ["model"] } });
    await say(db, { create: async () => HELLO });
    expect((await health(db)).status).toBe(200);
  });
  it("without a model set up, old failures don't count: the rules are what is meant to answer", async () => {
    const db = fakeD1();
    for (let i = 0; i < FAILS_IN_A_ROW; i++) await say(db, bad);
    expect((await health(db, {})).status).toBe(200);
  });
  it("forgets failures nobody has met again for a day", async () => {
    const db = fakeD1();
    for (let i = 0; i < FAILS_IN_A_ROW; i++) await say(db, bad);
    expect((await health(db, KEY, NOW + 25 * 3600_000)).status).toBe(200);
  });
  it("names the limit while the site's day is used up", async () => {
    const db = fakeD1();
    await spend(db as never, "chat:all", CHAT_DAILY_CAP, CHAT_DAILY_CAP, 24 * 3600, NOW);
    expect(await health(db)).toEqual({ status: 503, body: { status: "degraded", areas: ["limit"] } });
    expect((await health(db, KEY, NOW + 24 * 3600_000)).status).toBe(200);
  });
  it("sees a database that can't be read, and one that can't be written", async () => {
    for (const fail of [true, /^INSERT/]) expect(await health(fakeD1({ fail }))).toEqual({ status: 503, body: { status: "degraded", areas: ["database"] } });
  });
  it("writes at most once in five minutes, and clears the counters that have ended", async () => {
    const db = fakeD1();
    await spend(db as never, "chat:1.2.3.4", 1, 5, 600, NOW - 3600_000);
    await health(db);
    expect(db.raw.prepare("SELECT count(*) AS n FROM rate").get()).toEqual({ n: 0 });
    await health(db, KEY, NOW + 60_000);
    expect(db.raw.prepare("SELECT ok_at FROM health WHERE area = 'database'").get()).toEqual({ ok_at: NOW });
  });
});

it("the Worker's logs are on, without a line for every request", () => {
  const conf = readFileSync("worker/wrangler.jsonc", "utf8");
  expect(conf).toMatch(/"observability":\s*\{\s*"enabled": true,\s*"logs":\s*\{[^}]*"invocation_logs": false/);
});
