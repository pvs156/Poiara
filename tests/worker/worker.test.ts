import { describe, it, expect, vi, afterEach } from "vitest";
import worker from "../../worker/src/index";
import { handleMap, MAP_DAILY_CAP } from "../../worker/src/map";
import { handleWaitlist } from "../../worker/src/waitlist";
import { fakeD1 } from "./d1fake";

const ORIGIN = "https://poiara.example.workers.dev";
type DB = ReturnType<typeof fakeD1>;
const env = (db: DB = fakeD1(), key?: string) => ({ DB: db as never, ASSETS: { fetch: vi.fn(async () => new Response("asset")) } as never, ANTHROPIC_API_KEY: key });
const req = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(ORIGIN + path, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "1.2.3.4", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });

const CLAUDE_OK = { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ features: ["clock", "nod"], unsupported: [], styleId: "rounded-cube" }) }] };
const good = { email: "Maker@Example.com", hasPrinter: true, kit: "parts", consent: true };

afterEach(() => vi.restoreAllMocks());

describe("request rules", () => {
  it("refuses non-JSON with 415", async () => {
    expect((await worker.fetch(req("/api/map", "x", { "content-type": "text/plain" }), env(), {} as never)).status).toBe(415);
  });
  it("refuses another site's origin with 403", async () => {
    expect((await worker.fetch(req("/api/waitlist", good, { origin: "https://evil.example" }), env(), {} as never)).status).toBe(403);
  });
  it("accepts a request with no Origin (same-site tools, curl)", async () => {
    expect((await worker.fetch(req("/api/map", { prompt: "a clock" }), env(), {} as never)).status).toBe(200);
  });
  it("accepts an origin listed in ALLOWED_ORIGINS (local dev behind the Next proxy), and only that", async () => {
    const e = { ...env(), ALLOWED_ORIGINS: "http://localhost:3123,http://127.0.0.1:3123" };
    expect((await worker.fetch(req("/api/map", { prompt: "a clock" }, { origin: "http://localhost:3123" }), e, {} as never)).status).toBe(200);
    expect((await worker.fetch(req("/api/map", { prompt: "a clock" }, { origin: "http://localhost:9999" }), e, {} as never)).status).toBe(403);
  });
  it("accepts its own origin", async () => {
    expect((await worker.fetch(req("/api/map", { prompt: "a clock" }, { origin: ORIGIN }), env(), {} as never)).status).toBe(200);
  });
  it("serves everything else from the static files", async () => {
    const e = env();
    const r = await worker.fetch(new Request(ORIGIN + "/make"), e, {} as never);
    expect(await r.text()).toBe("asset");
    expect((e.ASSETS as unknown as { fetch: ReturnType<typeof vi.fn> }).fetch).toHaveBeenCalled();
  });
});

describe("/api/map", () => {
  it("uses the rules when there is no key", async () => {
    const r = await handleMap(req("/api/map", { prompt: "a clock that nods" }), env());
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ source: "rules", features: expect.arrayContaining(["clock"]) });
  });
  it("uses the rules when Claude fails", async () => {
    const messages = { create: vi.fn(async () => { throw new Error("overloaded"); }) };
    const r = await handleMap(req("/api/map", { prompt: "a clock" }), env(fakeD1(), "k"), { messages });
    expect(await r.json()).toMatchObject({ source: "rules" });
  });
  it("uses Claude when it answers, and caps the prompt at 2000 characters", async () => {
    const messages = { create: vi.fn(async () => CLAUDE_OK) };
    const r = await handleMap(req("/api/map", { prompt: "x".repeat(5000) }), env(fakeD1(), "k"), { messages });
    expect(await r.json()).toMatchObject({ source: "claude", features: expect.arrayContaining(["clock", "nod"]) });
    const sent = (messages.create.mock.calls[0] as unknown as [{ messages: { content: string }[] }])[0].messages[0].content;
    expect(sent.length).toBe(2000);
  });
  it("falls back to the rules past 20 requests in 10 minutes, without calling Claude", async () => {
    const db = fakeD1();
    const messages = { create: vi.fn(async () => CLAUDE_OK) };
    const now = 1_000_000_000_000;
    for (let i = 0; i < 20; i++) await handleMap(req("/api/map", { prompt: "a clock" }), env(db, "k"), { messages, now });
    const r = await handleMap(req("/api/map", { prompt: "a clock" }), env(db, "k"), { messages, now });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ source: "rules" });
    expect(messages.create).toHaveBeenCalledTimes(20);
    const later = await handleMap(req("/api/map", { prompt: "a clock" }), env(db, "k"), { messages, now: now + 10 * 60_000 });
    expect(await later.json()).toMatchObject({ source: "claude" });
  });
});

describe("/api/waitlist", () => {
  const count = (db: DB) => Number((db.raw.prepare("SELECT count(*) AS n FROM waitlist").get() as { n: number }).n);

  it("stores one row per email, whatever the case", async () => {
    const db = fakeD1();
    expect((await handleWaitlist(req("/api/waitlist", good), env(db))).status).toBe(200);
    expect((await handleWaitlist(req("/api/waitlist", { ...good, email: "maker@example.com", kit: "assembled" }), env(db))).status).toBe(200);
    expect(count(db)).toBe(1);
    expect(db.raw.prepare("SELECT email, kit FROM waitlist").get()).toEqual({ email: "maker@example.com", kit: "assembled" });
  });
  it("quietly drops the honeypot", async () => {
    const db = fakeD1();
    expect((await handleWaitlist(req("/api/waitlist", { ...good, website: "spam.example" }), env(db))).status).toBe(200);
    expect(count(db)).toBe(0);
  });
  it("names the field that's wrong", async () => {
    const r = await handleWaitlist(req("/api/waitlist", { ...good, email: "nope" }), env());
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ field: "email" });
  });
  it("refuses bodies over 4096 bytes", async () => {
    expect((await handleWaitlist(req("/api/waitlist", { ...good, sentence: "x".repeat(5000) }), env())).status).toBe(413);
  });
  it("slows down past 5 posts an hour", async () => {
    const db = fakeD1();
    const now = 1_000_000_000_000;
    for (let i = 0; i < 5; i++) await handleWaitlist(req("/api/waitlist", { ...good, email: `m${i}@example.com` }), env(db), now);
    const r = await handleWaitlist(req("/api/waitlist", { ...good, email: "m9@example.com" }), env(db), now);
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ error: "slow down" });
  });
  it("answers 500 when the database fails, and logs no email", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const r = await handleWaitlist(req("/api/waitlist", good), env(fakeD1({ fail: true })));
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ error: "unavailable" });
    const logged = JSON.stringify([...spy.mock.calls, ...log.mock.calls]);
    expect(logged).not.toMatch(/example\.com/i);
  });
});

describe("rate limits beyond one IP", () => {
  const ip = (addr: string) => ({ "cf-connecting-ip": addr });
  it("treats every address in one IPv6 /64 as one visitor", async () => {
    const db = fakeD1();
    const messages = { create: vi.fn(async () => CLAUDE_OK) };
    const now = 1_000_000_000_000;
    for (let i = 0; i < 20; i++) await handleMap(req("/api/map", { prompt: "a clock" }, ip(`2001:db8:1:2::${(i + 1).toString(16)}`)), env(db, "k"), { messages, now });
    const r = await handleMap(req("/api/map", { prompt: "a clock" }, ip("2001:db8:1:2:ffff::99")), env(db, "k"), { messages, now });
    expect(await r.json()).toMatchObject({ source: "rules" });
    expect(messages.create).toHaveBeenCalledTimes(20);
  });
  it("caps Claude calls for the whole site per day, then serves the rules", async () => {
    const db = fakeD1();
    const messages = { create: vi.fn(async () => CLAUDE_OK) };
    const now = 1_000_000_000_000;
    for (let i = 0; i < MAP_DAILY_CAP; i++) await handleMap(req("/api/map", { prompt: "a clock" }, ip(`10.0.${Math.floor(i / 250)}.${i % 250}`)), env(db, "k"), { messages, now });
    const r = await handleMap(req("/api/map", { prompt: "a clock" }, ip("10.9.9.9")), env(db, "k"), { messages, now });
    expect(await r.json()).toMatchObject({ source: "rules" });
    expect(messages.create).toHaveBeenCalledTimes(MAP_DAILY_CAP);
  }, 60_000);
  it("clears counters from finished windows", async () => {
    const db = fakeD1();
    const now = 1_000_000_000_000;
    for (let i = 0; i < 30; i++) await handleMap(req("/api/map", { prompt: "a clock" }, ip(`10.1.0.${i}`)), env(db), { now });
    await handleMap(req("/api/map", { prompt: "a clock" }, ip("10.2.0.1")), env(db), { now: now + 2 * 24 * 3600_000, sweep: true });
    const n = Number((db.raw.prepare("SELECT count(*) AS n FROM rate").get() as { n: number }).n);
    expect(n).toBeLessThanOrEqual(2);
  });
});
