import { describe, it, expect } from "vitest";
import {
  SESSION_MS,
  createSession,
  hashToken,
  sessionUser,
  relyingParty,
} from "../../worker/src/authSession";
import { guardJson, originAllowed } from "../../worker/src/guard";
import { fakeD1 } from "./d1fake";
import { ORIGIN, call, type DB } from "./http";

const NOW = 1_800_000_000_000;
const addUser = (db: DB, id = "u1") => db.raw.prepare("INSERT INTO users (id, created_at) VALUES (?, ?)").run(id, "2026-01-01T00:00:00.000Z");
const row = (db: DB) => db.raw.prepare("SELECT * FROM sessions").get() as { id_hash: string; user_id: string; expires: number } | undefined;
const tokenOf = (setCookie: string) => /^poiara_session=([^;]*)/.exec(setCookie)![1];

describe("sessions", () => {
  it("sets a hashed, HttpOnly session cookie for 30 days", async () => {
    const db = fakeD1();
    addUser(db);
    const sc = await createSession(db as never, "u1", NOW);
    expect(sc).toMatch(/^poiara_session=[A-Za-z0-9_-]{43}; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=2592000$/);
    const token = tokenOf(sc);
    const r = row(db)!;
    expect(r.id_hash).toBe(await hashToken(token));
    expect(r.id_hash).not.toContain(token);
    expect(r.user_id).toBe("u1");
    expect(r.expires).toBe(NOW + SESSION_MS);
  });

  it("finds the user without re-sending a fresh cookie", async () => {
    const db = fakeD1();
    addUser(db);
    const sc = await createSession(db as never, "u1", NOW);
    const s = await sessionUser(call("/api/me", { cookie: sc.split(";")[0] }), db as never, NOW + 1000);
    expect(s).toEqual({ userId: "u1" });
  });

  it("extends a session used with fewer than 29 days left", async () => {
    const db = fakeD1();
    addUser(db);
    const sc = await createSession(db as never, "u1", NOW);
    const later = NOW + 2 * 24 * 3600_000;
    const s = await sessionUser(call("/api/me", { cookie: sc.split(";")[0] }), db as never, later);
    expect(s?.userId).toBe("u1");
    expect(s?.setCookie?.startsWith(`poiara_session=${tokenOf(sc)};`)).toBe(true);
    expect(row(db)!.expires).toBe(later + SESSION_MS);
  });

  it("drops an expired session", async () => {
    const db = fakeD1();
    addUser(db);
    const sc = await createSession(db as never, "u1", NOW);
    expect(await sessionUser(call("/api/me", { cookie: sc.split(";")[0] }), db as never, NOW + SESSION_MS + 1)).toBeNull();
    expect(row(db)).toBeUndefined();
  });

  it("refuses a forged cookie, no cookie, and a deleted user", async () => {
    const db = fakeD1();
    addUser(db);
    expect(await sessionUser(call("/api/me", { cookie: "poiara_session=nope" }), db as never, NOW)).toBeNull();
    expect(await sessionUser(call("/api/me"), db as never, NOW)).toBeNull();
    const sc = await createSession(db as never, "u1", NOW);
    db.raw.prepare("DELETE FROM users").run();
    expect(await sessionUser(call("/api/me", { cookie: sc.split(";")[0] }), db as never, NOW)).toBeNull();
  });
});

describe("relying party", () => {
  it("is the Worker's own host by default", () => {
    expect(relyingParty(call("/api/auth/login/options", { body: {} }))).toEqual({ rpID: "poiara.example.workers.dev", origin: ORIGIN });
  });
  it("is the page's host behind the dev proxy", () => {
    const req = call("http://127.0.0.1:8787/api/auth/login/options", { body: {}, origin: "http://localhost:3123" });
    expect(relyingParty(req, "http://localhost:3123,http://127.0.0.1:3123")).toEqual({ rpID: "localhost", origin: "http://localhost:3123" });
  });
});

describe("guard", () => {
  it("accepts PUT when asked and refuses POST then", async () => {
    expect((await guardJson(call("/x", { method: "PUT", body: {} }), 10, "", "PUT")).ok).toBe(true);
    const g = await guardJson(call("/x", { body: {} }), 10, "", "PUT");
    expect(g.ok).toBe(false);
    if (!g.ok) expect(g.response.status).toBe(405);
  });
  it("knows a foreign origin", () => {
    expect(originAllowed(call("/x", { origin: "https://evil.example" }))).toBe(false);
    expect(originAllowed(call("/x"))).toBe(true);
    expect(originAllowed(call("/x", { origin: ORIGIN }))).toBe(true);
  });
});
