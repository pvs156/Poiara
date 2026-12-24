import { describe, it, expect, vi } from "vitest";
import worker from "../../worker/src/index";
import { handleAuth, handleMe, NEW_ACCOUNTS_DAY, type AuthDeps } from "../../worker/src/auth";
import { fakeD1 } from "./d1fake";
import { ORIGIN, call, env, setCookies, signIn, type DB } from "./http";

const NOW = 1_800_000_000_000;
const DAY0 = Date.UTC(2026, 0, 1);
const count = (db: DB, table: string, where = "1") => Number((db.raw.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).get() as { n: number }).n);

function fakes(over: Partial<{ reg: unknown; auth: unknown }> = {}) {
  const verifyRegistration = vi.fn(async (_opts: unknown) =>
    over.reg ?? { verified: true, registrationInfo: { credential: { id: "cred-1", publicKey: new Uint8Array([1, 2, 3]), counter: 0, transports: ["internal"] } } },
  );
  const verifyAuthentication = vi.fn(async (_opts: unknown) => over.auth ?? { verified: true, authenticationInfo: { newCounter: 5 } });
  return { verifyRegistration, verifyAuthentication, deps: (now = NOW): AuthDeps => ({ now, verifyRegistration: verifyRegistration as never, verifyAuthentication: verifyAuthentication as never }) };
}
const challengeCookie = (res: Response) => `poiara_challenge=${setCookies(res).poiara_challenge.value}`;
const both = (...c: (string | undefined)[]) => c.filter(Boolean).join("; ");

async function register(db: DB, f = fakes(), cookie?: string, credId = "cred-1") {
  const e = env(db);
  const opt = await handleAuth(call("/api/auth/register/options", { body: {}, cookie }), e, f.deps());
  const options = (await opt.json()) as { challenge: string; rp: { id: string }; excludeCredentials?: { id: string }[] };
  const res = await handleAuth(call("/api/auth/register/verify", { body: { id: credId, response: {} }, cookie: both(cookie, challengeCookie(opt)) }), e, f.deps());
  return { opt, options, res };
}

describe("/api/auth", () => {
  it("creates an account with a passkey and signs in", async () => {
    const db = fakeD1();
    const f = fakes();
    const { opt, options, res } = await register(db, f);
    expect(opt.status).toBe(200);
    expect(options.rp.id).toBe("poiara.example.workers.dev");
    expect(setCookies(opt).poiara_challenge).toBeTruthy();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { id: string; passkeys: number } };
    expect(body.user).toEqual({ id: expect.any(String), passkeys: 1 });
    expect(setCookies(res).poiara_session.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(count(db, "users")).toBe(1);
    expect(db.raw.prepare("SELECT public_key, user_id FROM passkeys").get()).toEqual({ public_key: "AQID", user_id: body.user.id });
    expect(f.verifyRegistration.mock.calls[0][0]).toMatchObject({ expectedChallenge: options.challenge, expectedOrigin: ORIGIN, expectedRPID: "poiara.example.workers.dev" });
  });

  it("uses the page's origin behind the dev proxy", async () => {
    const db = fakeD1();
    const f = fakes();
    const e = env(db, { ALLOWED_ORIGINS: "http://localhost:3123,http://127.0.0.1:3123" });
    const origin = "http://localhost:3123";
    const opt = await handleAuth(call("http://127.0.0.1:8787/api/auth/register/options", { body: {}, origin }), e, f.deps());
    expect(((await opt.json()) as { rp: { id: string } }).rp.id).toBe("localhost");
    await handleAuth(call("http://127.0.0.1:8787/api/auth/register/verify", { body: { id: "cred-1", response: {} }, origin, cookie: challengeCookie(opt) }), e, f.deps());
    expect(f.verifyRegistration.mock.calls[0][0]).toMatchObject({ expectedOrigin: "http://localhost:3123", expectedRPID: "localhost" });
  });

  it("adds a second passkey to the signed-in account", async () => {
    const db = fakeD1();
    await register(db);
    const userId = (db.raw.prepare("SELECT id FROM users").get() as { id: string }).id;
    const { cookie } = await signIn(db, { userId, now: NOW });
    const f2 = fakes({ reg: { verified: true, registrationInfo: { credential: { id: "cred-2", publicKey: new Uint8Array([4, 5, 6]), counter: 0 } } } });
    const { options, res } = await register(db, f2, cookie, "cred-2");
    expect(options.excludeCredentials?.map((c) => c.id)).toContain("cred-1");
    expect(res.status).toBe(200);
    expect(count(db, "passkeys", `user_id = '${userId}'`)).toBe(2);
    expect(count(db, "users")).toBe(1);
    const me = await handleMe(call("/api/me", { cookie }), env(db), NOW);
    expect(await me.json()).toEqual({ user: { id: userId, passkeys: 2 } });
  });

  it("signs in with a known passkey and stores the new counter", async () => {
    const db = fakeD1();
    await register(db);
    const f = fakes();
    const e = env(db);
    const opt = await handleAuth(call("/api/auth/login/options", { body: {} }), e, f.deps());
    expect(opt.status).toBe(200);
    const res = await handleAuth(call("/api/auth/login/verify", { body: { id: "cred-1", response: {} }, cookie: challengeCookie(opt) }), e, f.deps());
    expect(res.status).toBe(200);
    expect(setCookies(res).poiara_session.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((db.raw.prepare("SELECT counter FROM passkeys").get() as { counter: number }).counter).toBe(5);
  });

  it("refuses an unknown passkey", async () => {
    const db = fakeD1();
    const f = fakes();
    const e = env(db);
    const opt = await handleAuth(call("/api/auth/login/options", { body: {} }), e, f.deps());
    const res = await handleAuth(call("/api/auth/login/verify", { body: { id: "nobody", response: {} }, cookie: challengeCookie(opt) }), e, f.deps());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "unknown passkey" });
    expect(setCookies(res).poiara_session).toBeUndefined();
  });

  it("refuses a challenge twice, and an old one", async () => {
    const db = fakeD1();
    const f = fakes();
    const e = env(db);
    const opt = await handleAuth(call("/api/auth/register/options", { body: {} }), e, f.deps());
    const c = challengeCookie(opt);
    expect((await handleAuth(call("/api/auth/register/verify", { body: { id: "cred-1", response: {} }, cookie: c }), e, f.deps())).status).toBe(200);
    const again = await handleAuth(call("/api/auth/register/verify", { body: { id: "cred-1", response: {} }, cookie: c }), e, f.deps());
    expect(again.status).toBe(400);
    expect(await again.json()).toEqual({ error: "expired" });

    const opt2 = await handleAuth(call("/api/auth/login/options", { body: {} }), e, f.deps());
    const old = await handleAuth(call("/api/auth/login/verify", { body: { id: "cred-1", response: {} }, cookie: challengeCookie(opt2) }), e, f.deps(NOW + 300_001));
    expect(old.status).toBe(400);
    expect(await old.json()).toEqual({ error: "expired" });
  });

  it("refuses a challenge of another kind", async () => {
    const db = fakeD1();
    const f = fakes();
    const e = env(db);
    const opt = await handleAuth(call("/api/auth/login/options", { body: {} }), e, f.deps());
    const res = await handleAuth(call("/api/auth/register/verify", { body: { id: "cred-1", response: {} }, cookie: challengeCookie(opt) }), e, f.deps());
    expect(res.status).toBe(400);
    expect(count(db, "users")).toBe(0);
  });

  it("refuses an unverified response", async () => {
    const db = fakeD1();
    const { res } = await register(db, fakes({ reg: { verified: false } }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "not verified" });
    expect(count(db, "users")).toBe(0);
    expect(setCookies(res).poiara_session).toBeUndefined();
  });

  it("refuses another site's origin", async () => {
    const db = fakeD1();
    const f = fakes();
    const e = env(db);
    const opt = await handleAuth(call("/api/auth/register/options", { body: {} }), e, f.deps());
    const res = await handleAuth(call("/api/auth/register/verify", { body: { id: "cred-1", response: {} }, origin: "https://evil.example", cookie: challengeCookie(opt) }), e, f.deps());
    expect(res.status).toBe(403);
    expect(f.verifyRegistration).not.toHaveBeenCalled();
  });

  it("signs out", async () => {
    const db = fakeD1();
    const { cookie } = await signIn(db, { now: NOW });
    const res = await handleAuth(call("/api/auth/logout", { body: {}, cookie }), env(db), fakes().deps());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(count(db, "sessions")).toBe(0);
    expect(setCookies(res).poiara_session).toEqual({ value: "", attrs: expect.stringContaining("Max-Age=0") });
    expect(await (await handleMe(call("/api/me", { cookie }), env(db), NOW)).json()).toEqual({ user: null });
  });

  it("slows down past 10 auth calls a minute", async () => {
    const db = fakeD1();
    const f = fakes();
    const e = env(db);
    for (let i = 0; i < 10; i++) expect((await handleAuth(call("/api/auth/login/options", { body: {} }), e, f.deps())).status).toBe(200);
    const r = await handleAuth(call("/api/auth/login/options", { body: {} }), e, f.deps());
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ error: "slow down" });
    expect((await handleAuth(call("/api/auth/login/options", { body: {} }), e, f.deps(NOW + 60_000))).status).toBe(200);
  });

  it("signs out however many sign-ins were tried, and signing out uses none of them up", async () => {
    const db = fakeD1();
    const { cookie } = await signIn(db, { now: NOW });
    const ask = (what: string) => handleAuth(call(`/api/auth/${what}`, { body: {}, cookie }), env(db), fakes().deps());
    for (let i = 0; i < 20; i++) expect((await ask("logout")).status).toBe(200);
    for (let i = 0; i < 10; i++) expect((await ask("login/options")).status).toBe(200);
    expect((await ask("login/options")).status).toBe(429);
    expect((await ask("logout")).status).toBe(200);
    expect(count(db, "sessions")).toBe(0);
  });

  it("answers 503 in JSON when the database fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const path of ["register/options", "login/verify", "logout"]) {
      const r = await handleAuth(call(`/api/auth/${path}`, { body: {}, cookie: "poiara_session=x" }), env(fakeD1({ fail: true })));
      expect(r.status).toBe(503);
      expect(await r.json()).toEqual({ error: "unavailable" });
    }
    expect((await handleMe(call("/api/me", { cookie: "poiara_session=x" }), env(fakeD1({ fail: true })))).status).toBe(503);
    expect(log).toHaveBeenCalledTimes(4);
    log.mockRestore();
  });

  it("lets one address start only so many new accounts a day, and always sign in", async () => {
    const db = fakeD1();
    const start = (i: number, ip = "1.2.3.4") => handleAuth(call("/api/auth/register/options", { body: {}, ip }), env(db), { now: DAY0 + i * 60_000 });
    for (let i = 0; i < NEW_ACCOUNTS_DAY; i++) expect((await start(i)).status).toBe(200);
    const over = await start(NEW_ACCOUNTS_DAY);
    expect(over.status).toBe(429);
    expect(await over.json()).toEqual({ error: "too many accounts" });
    expect((await start(NEW_ACCOUNTS_DAY, "9.9.9.9")).status).toBe(200);
    expect((await handleAuth(call("/api/auth/login/options", { body: {} }), env(db), { now: DAY0 + 100 * 60_000 })).status).toBe(200);
    const { cookie } = await signIn(db, { now: DAY0 });
    expect((await handleAuth(call("/api/auth/register/options", { body: {}, cookie }), env(db), { now: DAY0 + 101 * 60_000 })).status).toBe(200);
  });

  it("answers 404 for an unknown auth route", async () => {
    expect((await handleAuth(call("/api/auth/nope", { body: {} }), env(), fakes().deps())).status).toBe(404);
  });

  it("routes /api/auth and /api/me through the Worker", async () => {
    const e = env();
    const me = await worker.fetch(call("/api/me"), e, {} as never);
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual({ user: null });
    const opt = await worker.fetch(call("/api/auth/login/options", { body: {} }), e, {} as never);
    expect(opt.status).toBe(200);
  });
});
