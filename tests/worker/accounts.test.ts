import { describe, it, expect, vi } from "vitest";
import { handleAuth, handleMe } from "../../worker/src/auth";
import { handleWaitlist } from "../../worker/src/waitlist";
import { handleBots, BOTS_LIMIT } from "../../worker/src/bots";
import { fakeD1 } from "./d1fake";
import { call, env, setCookies, signIn, type DB } from "./http";

describe("migration 0005", () => {
  it("creates the account tables and links bots and waitlist", () => {
    const db = fakeD1();
    const cols = (t: string) => (db.raw.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name);
    expect(cols("users")).toEqual(["id", "created_at"]);
    expect(cols("passkeys")).toEqual(["credential_id", "user_id", "public_key", "counter", "transports", "created_at"]);
    expect(cols("sessions")).toEqual(["id_hash", "user_id", "expires"]);
    expect(cols("designs")).toEqual(["id", "user_id", "name", "doc", "updated_at"]);
    expect(cols("bots")).toEqual(expect.arrayContaining(["id", "key_hash", "name", "created_at", "last_seen", "user_id"]));
    expect(cols("waitlist")).toContain("user_id");
  });
  it("keeps no email or name on users", () => {
    const names = (fakeD1().raw.prepare("PRAGMA table_info(users)").all() as { name: string }[]).map((c) => c.name);
    expect(names.length).toBeGreaterThan(0);
    expect(names.join(",")).not.toMatch(/email|name/);
  });
});

const NOW = 1_800_000_000_000;
const n = (db: DB, sql: string, ...args: unknown[]) => Number((db.raw.prepare(`SELECT count(*) AS n FROM ${sql}`).get(...(args as never[])) as { n: number }).n);

function seed(db: DB, userId: string, opts: { passkeys: number; designs: number; bot: string; waitlist?: string }) {
  const at = new Date(NOW).toISOString();
  for (let i = 0; i < opts.passkeys; i++) db.raw.prepare("INSERT INTO passkeys VALUES (?, ?, 'AQID', 0, NULL, ?)").run(`${userId}-cred-${i}`, userId, at);
  for (let i = 0; i < opts.designs; i++) db.raw.prepare("INSERT INTO designs VALUES (?, ?, 'x', '{}', ?)").run(`${userId}-d${i}`, userId, at);
  db.raw.prepare("INSERT INTO bots (id, key_hash, name, created_at, last_seen, user_id) VALUES (?, ?, 'bot', ?, ?, ?)").run(opts.bot, `${opts.bot}-hash`, at, at, userId);
  if (opts.waitlist)
    db.raw.prepare("INSERT INTO waitlist (email, has_printer, kit, consent_at, updated_at, user_id) VALUES (?, 1, 'parts', ?, ?, ?)").run(opts.waitlist, at, at, userId);
}

describe("delete my account", () => {
  it("deletes the account and everything in it, with its waitlist entry, and unlinks bots", async () => {
    const db = fakeD1();
    const a = await signIn(db, { userId: "A", now: NOW });
    await signIn(db, { userId: "A", now: NOW });
    const b = await signIn(db, { userId: "B", now: NOW });
    seed(db, "A", { passkeys: 2, designs: 3, bot: "botA", waitlist: "a@example.com" });
    seed(db, "B", { passkeys: 1, designs: 1, bot: "botB" });
    const res = await handleAuth(call("/api/auth/delete-account", { body: {}, cookie: a.cookie }), env(db), { now: NOW });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(setCookies(res).poiara_session).toEqual({ value: "", attrs: expect.stringContaining("Max-Age=0") });
    for (const t of ["users WHERE id = 'A'", "passkeys WHERE user_id = 'A'", "sessions WHERE user_id = 'A'", "designs WHERE user_id = 'A'", "auth_challenges WHERE user_id = 'A'"]) expect(n(db, t)).toBe(0);
    expect(db.raw.prepare("SELECT user_id FROM bots WHERE id = 'botA'").get()).toEqual({ user_id: null });
    expect(n(db, "waitlist WHERE email = 'a@example.com'")).toBe(0);
    expect(n(db, "users WHERE id = 'B'")).toBe(1);
    expect(n(db, "passkeys WHERE user_id = 'B'")).toBe(1);
    expect(n(db, "sessions WHERE user_id = 'B'")).toBe(1);
    expect(n(db, "designs WHERE user_id = 'B'")).toBe(1);
    expect(db.raw.prepare("SELECT user_id FROM bots WHERE id = 'botB'").get()).toEqual({ user_id: "B" });
    expect(await (await handleMe(call("/api/me", { cookie: a.cookie }), env(db), NOW)).json()).toEqual({ user: null });
    expect(await (await handleMe(call("/api/me", { cookie: b.cookie }), env(db), NOW)).json()).toEqual({ user: { id: "B", passkeys: 1 } });

    const opt = await handleAuth(call("/api/auth/login/options", { body: {} }), env(db), { now: NOW });
    const ch = `poiara_challenge=${setCookies(opt).poiara_challenge.value}`;
    const login = await handleAuth(call("/api/auth/login/verify", { body: { id: "A-cred-0", response: {} }, cookie: ch }), env(db), { now: NOW });
    expect(login.status).toBe(400);
    expect(await login.json()).toEqual({ error: "unknown passkey" });
  });

  it("is all or nothing: when one part fails, everything is still there", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const opts: { fail?: RegExp } = {};
    const db = fakeD1(opts);
    const { cookie } = await signIn(db, { userId: "A", now: NOW });
    seed(db, "A", { passkeys: 2, designs: 3, bot: "botA", waitlist: "a@example.com" });
    opts.fail = /DELETE FROM passkeys/;
    const res = await handleAuth(call("/api/auth/delete-account", { body: {}, cookie }), env(db), { now: NOW });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "unavailable" });
    expect([n(db, "designs"), n(db, "passkeys"), n(db, "users"), n(db, "sessions"), n(db, "waitlist WHERE user_id = 'A'"), n(db, "bots WHERE user_id = 'A'")]).toEqual([3, 2, 1, 1, 1, 1]);
    opts.fail = undefined;
    expect((await handleAuth(call("/api/auth/delete-account", { body: {}, cookie }), env(db), { now: NOW })).status).toBe(200);
  });

  it("needs a session to delete", async () => {
    const db = fakeD1();
    await signIn(db, { userId: "A", now: NOW });
    seed(db, "A", { passkeys: 1, designs: 1, bot: "botA" });
    const res = await handleAuth(call("/api/auth/delete-account", { body: {}, cookie: "poiara_session=forged" }), env(db), { now: NOW });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "sign in" });
    expect(n(db, "users")).toBe(1);
    expect(n(db, "designs")).toBe(1);
  });
});

describe("waitlist link", () => {
  const entry = { email: "Maker@Example.com", hasPrinter: true, kit: "parts", consent: true };
  const linked = (db: DB) => (db.raw.prepare("SELECT user_id FROM waitlist WHERE email = 'maker@example.com'").get() as { user_id: string | null }).user_id;

  it("links a waitlist entry to the signed-in account", async () => {
    const db = fakeD1();
    const { userId, cookie } = await signIn(db, { now: NOW });
    expect((await handleWaitlist(call("/api/waitlist", { body: entry, cookie }), env(db), NOW)).status).toBe(200);
    expect(linked(db)).toBe(userId);
    // Signed out later: the link stays.
    await handleWaitlist(call("/api/waitlist", { body: { ...entry, kit: "assembled" } }), env(db), NOW);
    expect(linked(db)).toBe(userId);
  });

  it("never takes over an entry somebody else made, so deleting an account can't delete theirs", async () => {
    const db = fakeD1();
    const a = await signIn(db, { now: NOW });
    const b = await signIn(db, { now: NOW });
    await handleWaitlist(call("/api/waitlist", { body: entry }), env(db), NOW);
    await handleWaitlist(call("/api/waitlist", { body: entry, cookie: a.cookie }), env(db), NOW);
    expect(linked(db)).toBeNull();
    db.raw.exec("DELETE FROM waitlist");
    await handleWaitlist(call("/api/waitlist", { body: entry, cookie: a.cookie }), env(db), NOW);
    await handleWaitlist(call("/api/waitlist", { body: entry, cookie: b.cookie }), env(db), NOW);
    expect(linked(db)).toBeNull(); // two accounts say it is theirs: nobody can tell
  });

  it("leaves a signed-out entry unlinked", async () => {
    const db = fakeD1();
    await handleWaitlist(call("/api/waitlist", { body: entry }), env(db), NOW);
    expect(linked(db)).toBeNull();
  });
});

describe("bots", () => {
  const userOf = (db: DB, id: string) => (db.raw.prepare("SELECT user_id FROM bots WHERE id = ?").get(id) as { user_id: string | null }).user_id;

  it("links a new bot to the signed-in account", async () => {
    const db = fakeD1();
    const { userId, cookie } = await signIn(db, { now: NOW });
    const r = await handleBots(call("/api/bots", { body: { name: "desk" }, cookie }), env(db), { now: NOW });
    expect(r.status).toBe(200);
    const body = (await r.json()) as { id: string; key: string };
    expect(Object.keys(body).sort()).toEqual(["id", "key"]);
    expect(userOf(db, body.id)).toBe(userId);
    expect(setCookies(r).poiara_session).toBeUndefined();
  });

  it("re-sends the session cookie when it's due for a refresh", async () => {
    const db = fakeD1();
    const { cookie } = await signIn(db, { now: NOW });
    const r = await handleBots(call("/api/bots", { body: {}, cookie }), env(db), { now: NOW + 2 * 24 * 3600_000 });
    expect(r.status).toBe(200);
    expect(setCookies(r).poiara_session.value).toBe(cookie.split("=")[1]);
  });

  it("leaves a signed-out bot anonymous, under the same per-visitor limit", async () => {
    const db = fakeD1();
    const e = env(db);
    let id = "";
    for (let i = 0; i < BOTS_LIMIT.perVisitor; i++) id = ((await (await handleBots(call("/api/bots", { body: {} }), e, { now: NOW })).json()) as { id: string }).id;
    expect(userOf(db, id)).toBeNull();
    expect((await handleBots(call("/api/bots", { body: {} }), e, { now: NOW })).status).toBe(429);
  });

  it("a forged session cookie doesn't block install", async () => {
    const db = fakeD1();
    const r = await handleBots(call("/api/bots", { body: {}, cookie: "poiara_session=forged" }), env(db), { now: NOW });
    expect(r.status).toBe(200);
    expect(userOf(db, ((await r.json()) as { id: string }).id)).toBeNull();
  });
});
