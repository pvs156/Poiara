/** Signing in with Google, against a stand-in for Google's token endpoint. */
import { describe, expect, it, vi } from "vitest";
import { handleAuth, handleMe } from "../../worker/src/auth";
import { fakeD1 } from "./d1fake";
import { call, env, ORIGIN, setCookies, signIn, type DB } from "./http";

const NOW = 1_800_000_000_000;
const KEYS = { GOOGLE_CLIENT_ID: "client-1", GOOGLE_CLIENT_SECRET: "hush" };
const n = (db: DB, sql: string) => Number((db.raw.prepare(`SELECT count(*) AS n FROM ${sql}`).get() as { n: number }).n);
const part = (x: unknown) => Buffer.from(JSON.stringify(x)).toString("base64url");
const token = (claims: object) => `${part({ alg: "RS256" })}.${part(claims)}.sig`;

async function start(db: DB, cookie?: string, extra = {}) {
  const res = await handleAuth(call("/api/auth/google/start", { body: {}, cookie, origin: ORIGIN }), env(db, { ...KEYS, ...extra }), { now: NOW });
  const url = res.ok ? new URL(((await res.json()) as { url: string }).url) : null;
  return { res, url, cookie: setCookies(res).poiara_challenge?.value };
}
async function finish(db: DB, s: Awaited<ReturnType<typeof start>>, over: { claims?: object; state?: string; cookie?: string | null; session?: string; extra?: object; tokenStatus?: number; query?: string } = {}) {
  const claims = { iss: "https://accounts.google.com", aud: "client-1", exp: NOW / 1000 + 600, nonce: s.url!.searchParams.get("nonce"), sub: "g-1", email: "maker@example.com", email_verified: true, ...over.claims };
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ id_token: token(claims) }, { status: over.tokenStatus ?? 200 }));
  const cookies = [over.cookie === null ? null : `poiara_challenge=${over.cookie ?? s.cookie}`, over.session].filter(Boolean).join("; ");
  const query = over.query ?? `code=abc&state=${encodeURIComponent(over.state ?? s.url!.searchParams.get("state")!)}`;
  const res = await handleAuth(call(`/api/auth/google/callback?${query}`, { cookie: cookies }), env(db, { ...KEYS, ...over.extra }), { now: NOW, fetch: fetch as never });
  return { res, fetch, to: res.headers.get("location"), session: setCookies(res).poiara_session };
}

describe("signing in with Google", () => {
  it("sends people to Google with a state, a nonce and a code challenge, and asks for the email only", async () => {
    const { res, url } = await start(fakeD1());
    expect(res.status).toBe(200);
    expect(url!.origin + url!.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    const q = Object.fromEntries(url!.searchParams);
    expect(q).toMatchObject({ client_id: "client-1", response_type: "code", scope: "openid email", redirect_uri: `${ORIGIN}/api/auth/google/callback`, code_challenge_method: "S256" });
    for (const k of ["state", "nonce", "code_challenge"]) expect(q[k]).toMatch(/^[\w-]{43}$/);
    expect(url!.href).not.toContain("hush");
  });
  it("isn't there without both keys", async () => {
    expect((await start(fakeD1(), undefined, { GOOGLE_CLIENT_SECRET: "" })).res.status).toBe(404);
  });
  it("makes an account the first time, and finds it again the next", async () => {
    const db = fakeD1();
    const first = await finish(db, await start(db));
    expect(first.res.status).toBe(302);
    expect(first.to).toBe(`${ORIGIN}/make?account=google`);
    const body = new URLSearchParams(String(first.fetch.mock.calls[0][1].body));
    expect(first.fetch.mock.calls[0][0]).toBe("https://oauth2.googleapis.com/token");
    expect(Object.fromEntries(body)).toMatchObject({ code: "abc", client_id: "client-1", client_secret: "hush", redirect_uri: `${ORIGIN}/api/auth/google/callback`, grant_type: "authorization_code" });
    expect(body.get("code_verifier")).toMatch(/^[\w-]{43}$/);
    const me = async (s: string) => ((await (await handleMe(call("/api/me", { cookie: `poiara_session=${s}` }), env(db), NOW)).json()) as { user: { id: string } }).user;
    const a = await me(first.session.value);
    expect(a).toEqual({ id: expect.any(String), passkeys: 0, email: "maker@example.com" });
    const again = await finish(db, await start(db));
    expect((await me(again.session.value)).id).toBe(a.id);
    expect(n(db, "users")).toBe(1);
  });
  it("adds Google to the account somebody is signed in to, and to no other", async () => {
    const db = fakeD1();
    const a = await signIn(db, { userId: "A", now: NOW });
    const done = await finish(db, await start(db, a.cookie), { session: a.cookie });
    expect(done.to).toBe(`${ORIGIN}/make?account=google`);
    expect(db.raw.prepare("SELECT user_id FROM google_accounts").get()).toEqual({ user_id: "A" });
    const b = await signIn(db, { userId: "B", now: NOW });
    expect((await finish(db, await start(db, b.cookie), { session: b.cookie })).to).toBe(`${ORIGIN}/make?account=taken`);
    const c = await signIn(db, { userId: "C", now: NOW });
    // Signed out, or into somebody else, while at Google: nothing is linked.
    expect((await finish(db, await start(db, c.cookie), { session: a.cookie, claims: { sub: "g-2" } })).to).toBe(`${ORIGIN}/make?account=failed`);
    expect(n(db, "google_accounts")).toBe(1);
  });
  it.each([
    ["another state", { state: "x".repeat(43) }],
    ["no cookie", { cookie: null }],
    ["another nonce", { claims: { nonce: "other" } }],
    ["a token for another app", { claims: { aud: "client-2" } }],
    ["a token from somebody else", { claims: { iss: "https://evil.example" } }],
    ["an old token", { claims: { exp: NOW / 1000 - 600 } }],
    ["no subject", { claims: { sub: "" } }],
    ["a refusal by Google", { tokenStatus: 400 }],
  ])("refuses %s", async (_what, over) => {
    const db = fakeD1();
    const r = await finish(db, await start(db), over);
    expect(r.to).toBe(`${ORIGIN}/make?account=failed`);
    expect(r.session).toBeUndefined();
    expect(n(db, "users")).toBe(0);
  });
  it("says so when the person changed their mind, and one answer works once", async () => {
    const db = fakeD1();
    const s = await start(db);
    expect((await finish(db, s, { query: `error=access_denied&state=${s.url!.searchParams.get("state")}` })).to).toBe(`${ORIGIN}/make?account=cancelled`);
    const t = await start(db);
    await finish(db, t);
    expect((await finish(db, t)).to).toBe(`${ORIGIN}/make?account=failed`);
  });
  it("keeps an address only when Google has checked it", async () => {
    const db = fakeD1();
    await finish(db, await start(db), { claims: { email_verified: false } });
    expect(db.raw.prepare("SELECT email FROM google_accounts").get()).toEqual({ email: null });
  });
});
