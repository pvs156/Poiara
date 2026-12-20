import { describe, it, expect, vi } from "vitest";
import worker from "../../worker/src/index";
import { handleBots, botFromAuth, hashKey, BOTS_LIMIT } from "../../worker/src/bots";
import { fakeD1 } from "./d1fake";

const ORIGIN = "https://poiara.example.workers.dev";
type DB = ReturnType<typeof fakeD1>;
const env = (db: DB = fakeD1()) => ({ DB: db as never, ASSETS: { fetch: vi.fn(async () => new Response("asset")) } as never });
const req = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(ORIGIN + path, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "1.2.3.4", ...headers }, body: JSON.stringify(body) });

describe("POST /api/bots", () => {
  it("issues a 43-character key and stores only its hash", async () => {
    const db = fakeD1();
    const r = await handleBots(req("/api/bots", {}), env(db));
    expect(r.status).toBe(200);
    const { id, key } = (await r.json()) as { id: string; key: string };
    expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    const row = db.raw.prepare("SELECT * FROM bots WHERE id = ?").get(id) as Record<string, string>;
    expect(row.key_hash).toBe(await hashKey(key));
    expect(row.key_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(key);
  });
  it("keeps a short name, trimmed to 24 characters", async () => {
    const db = fakeD1();
    const { id } = (await (await handleBots(req("/api/bots", { name: "  " + "n".repeat(40) }), env(db))).json()) as { id: string };
    expect((db.raw.prepare("SELECT name FROM bots WHERE id = ?").get(id) as { name: string }).name).toBe("n".repeat(24));
  });
  it("allows 5 new bots per visitor per day, then 429", async () => {
    const e = env();
    for (let i = 0; i < BOTS_LIMIT.perVisitor; i++) expect((await handleBots(req("/api/bots", {}), e)).status).toBe(200);
    const r = await handleBots(req("/api/bots", {}), e);
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ error: "slow down" });
    expect((await handleBots(req("/api/bots", {}, { "cf-connecting-ip": "5.6.7.8" }), e)).status).toBe(200);
  });
  it("caps new bots at 100 a day site-wide", async () => {
    const e = env();
    let last = 0;
    for (let i = 0; i <= BOTS_LIMIT.site; i++) last = (await handleBots(req("/api/bots", {}, { "cf-connecting-ip": `10.0.${i >> 8}.${i & 255}` }), e)).status;
    expect(last).toBe(429);
  });
  it("says unavailable when the database fails", async () => {
    const r = await handleBots(req("/api/bots", {}), env(fakeD1({ fail: true })));
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ error: "unavailable" });
  });
  it("refuses another site's origin", async () => {
    expect((await handleBots(req("/api/bots", {}, { origin: "https://evil.example" }), env())).status).toBe(403);
  });
  it("is routed by the Worker", async () => {
    expect((await worker.fetch(req("/api/bots", {}), env(), {} as never)).status).toBe(200);
  });
});

describe("botFromAuth", () => {
  it("finds a bot by its key, notes when it was seen, and refuses a wrong one", async () => {
    const db = fakeD1();
    const { id, key } = (await (await handleBots(req("/api/bots", {}), env(db))).json()) as { id: string; key: string };
    expect(await botFromAuth(new Request(ORIGIN, { headers: { authorization: `Bot ${key}` } }), db as never, Date.UTC(2026, 11, 20, 9))).toEqual({ id });
    expect((db.raw.prepare("SELECT last_seen FROM bots WHERE id = ?").get(id) as { last_seen: string }).last_seen).toBe("2026-12-20T09:00:00.000Z");
    expect(await botFromAuth(new Request(ORIGIN, { headers: { authorization: "Bot nope" } }), db as never)).toBeNull();
    expect(await botFromAuth(new Request(ORIGIN, { headers: { authorization: `Bearer ${key}` } }), db as never)).toBeNull();
    expect(await botFromAuth(new Request(ORIGIN), db as never)).toBeNull();
  });
});
