/** Accounts: passkeys, signing in with Google (google.ts), sign-out and /api/me. No password. */
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticatorTransportFuture,
} from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import {
  CHALLENGE_COOKIE,
  CHALLENGE_MS,
  challengeCookie,
  clearChallengeCookie,
  clearSessionCookie,
  createSession,
  endSession,
  hashToken,
  newToken,
  readCookie,
  relyingParty,
  sessionUser,
  withCookies,
} from "./authSession";
import type { Env } from "./env";
import { finishGoogle, startGoogle } from "./google";
import { clientIp, guardJson, json } from "./guard";
import { allow, DAY, visitorKey } from "./rate";
import { logFailure } from "./watch";

export const AUTH_LIMIT = { count: 10, windowSec: 60 };
/** New accounts one address may start in a day. Signing in to one that exists is not counted. */
export const NEW_ACCOUNTS_DAY = 20;
export type AuthDeps = { now?: number; fetch?: typeof fetch; verifyRegistration?: typeof verifyRegistrationResponse; verifyAuthentication?: typeof verifyAuthenticationResponse };
/** `email`: only with Google. Null when Google had not checked it. */
export type Me = { id: string; passkeys: number; email?: string | null };

type Kind = "register" | "add" | "login";
type PasskeyRow = { credential_id: string; user_id: string; public_key: string; counter: number; transports: string | null };

const transportsOf = (t: string | null) => (t ? (JSON.parse(t) as AuthenticatorTransportFuture[]) : undefined);

async function me(db: D1Database, userId: string): Promise<Me> {
  const r = await db.prepare("SELECT count(*) AS n FROM passkeys WHERE user_id = ?1").bind(userId).first<{ n: number }>();
  const google = await db.prepare("SELECT email FROM google_accounts WHERE user_id = ?1").bind(userId).first<{ email: string | null }>();
  return { id: userId, passkeys: Number(r?.n ?? 0), ...(google ? { email: google.email } : {}) };
}

async function storeChallenge(db: D1Database, challenge: string, kind: Kind, userId: string | null, now: number): Promise<string> {
  const token = newToken();
  await db.prepare("DELETE FROM auth_challenges WHERE expires < ?1").bind(now).run();
  await db
    .prepare("INSERT INTO auth_challenges (id_hash, challenge, kind, user_id, expires) VALUES (?1, ?2, ?3, ?4, ?5)")
    .bind(await hashToken(token), challenge, kind, userId, now + CHALLENGE_MS)
    .run();
  return challengeCookie(token);
}

/** Takes (and deletes) the challenge named by the cookie. Null when missing, expired or of another kind. */
async function takeChallenge(req: Request, db: D1Database, kinds: Kind[], now: number) {
  const token = readCookie(req, CHALLENGE_COOKIE);
  if (!token) return null;
  const hash = await hashToken(token);
  const row = await db
    .prepare("SELECT challenge, kind, user_id, expires FROM auth_challenges WHERE id_hash = ?1")
    .bind(hash)
    .first<{ challenge: string; kind: Kind; user_id: string | null; expires: number }>();
  if (!row) return null;
  await db.prepare("DELETE FROM auth_challenges WHERE id_hash = ?1").bind(hash).run();
  if (row.expires < now || !kinds.includes(row.kind)) return null;
  return row;
}

const fail = (error: string, status = 400) => withCookies(json({ error }, status), clearChallengeCookie());

/** A database that fails is a plain 503, and one line in the log. */
async function orUnavailable(route: string, answer: () => Promise<Response>): Promise<Response> {
  try {
    return await answer();
  } catch {
    logFailure("database", route, { reason: "failed" });
    return json({ error: "unavailable" }, 503);
  }
}

export const handleAuth = (req: Request, env: Env, deps: AuthDeps = {}): Promise<Response> => orUnavailable("auth", () => auth(req, env, deps));

async function auth(req: Request, env: Env, deps: AuthDeps): Promise<Response> {
  const now = deps.now ?? Date.now();
  const db = env.DB;
  const action = new URL(req.url).pathname.slice("/api/auth/".length);
  // Signing out is never refused: somebody leaving a shared computer has to get out.
  if (action !== "logout" && !(await allow(db, `auth:${visitorKey(clientIp(req))}`, AUTH_LIMIT.count, AUTH_LIMIT.windowSec, now))) return json({ error: "slow down" }, 429);
  // Google sends the person back with a plain visit: the state and the cookie are what is checked there.
  if (action === "google/callback" && req.method === "GET") return finishGoogle(req, env, now, deps.fetch ?? fetch, NEW_ACCOUNTS_DAY);
  const g = await guardJson(req, 64 * 1024, env.ALLOWED_ORIGINS);
  if (!g.ok) return g.response;
  const body = (g.body ?? {}) as { id?: unknown };
  const rp = relyingParty(req, env.ALLOWED_ORIGINS);

  switch (action) {
    case "register/options": {
      const s = await sessionUser(req, db, now);
      if (!s && !(await allow(db, `accounts:${visitorKey(clientIp(req))}`, NEW_ACCOUNTS_DAY, DAY, now))) return json({ error: "too many accounts" }, 429);
      const userId = s?.userId ?? newToken();
      const existing = s
        ? ((await db.prepare("SELECT credential_id, transports FROM passkeys WHERE user_id = ?1").bind(s.userId).all<PasskeyRow>()).results ?? [])
        : [];
      const options = await generateRegistrationOptions({
        rpName: "Poiara",
        rpID: rp.rpID,
        userName: "Poiara",
        userDisplayName: "Poiara",
        userID: new TextEncoder().encode(userId),
        attestationType: "none",
        authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
        excludeCredentials: existing.map((p) => ({ id: p.credential_id, transports: transportsOf(p.transports) })),
      });
      const cookie = await storeChallenge(db, options.challenge, s ? "add" : "register", userId, now);
      return withCookies(json(options), cookie, s?.setCookie);
    }

    case "register/verify": {
      const ch = await takeChallenge(req, db, ["register", "add"], now);
      if (!ch || !ch.user_id) return fail("expired");
      if (ch.kind === "add") {
        const s = await sessionUser(req, db, now);
        if (s?.userId !== ch.user_id) return fail("expired");
      }
      const verify = deps.verifyRegistration ?? verifyRegistrationResponse;
      let result: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
      try {
        result = await verify({ response: body as never, expectedChallenge: ch.challenge, expectedOrigin: rp.origin, expectedRPID: rp.rpID, requireUserVerification: false });
      } catch {
        return fail("not verified");
      }
      if (!result.verified) return fail("not verified");
      const cred = result.registrationInfo.credential;
      const at = new Date(now).toISOString();
      const taken = await db.prepare("SELECT 1 AS x FROM passkeys WHERE credential_id = ?1").bind(cred.id).first();
      if (taken) return fail("not verified");
      if (ch.kind === "register") await db.prepare("INSERT INTO users (id, created_at) VALUES (?1, ?2)").bind(ch.user_id, at).run();
      await db
        .prepare("INSERT INTO passkeys (credential_id, user_id, public_key, counter, transports, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
        .bind(cred.id, ch.user_id, isoBase64URL.fromBuffer(cred.publicKey), cred.counter, cred.transports ? JSON.stringify(cred.transports) : null, at)
        .run();
      const session = ch.kind === "register" ? await createSession(db, ch.user_id, now) : undefined;
      return withCookies(json({ user: await me(db, ch.user_id) }), clearChallengeCookie(), session);
    }

    case "login/options": {
      const options = await generateAuthenticationOptions({ rpID: rp.rpID, allowCredentials: [], userVerification: "preferred" });
      return withCookies(json(options), await storeChallenge(db, options.challenge, "login", null, now));
    }

    case "login/verify": {
      const ch = await takeChallenge(req, db, ["login"], now);
      if (!ch) return fail("expired");
      const id = typeof body.id === "string" ? body.id : "";
      const pk = await db
        .prepare("SELECT p.credential_id, p.user_id, p.public_key, p.counter, p.transports FROM passkeys p JOIN users u ON u.id = p.user_id WHERE p.credential_id = ?1")
        .bind(id)
        .first<PasskeyRow>();
      if (!pk) return fail("unknown passkey");
      const verify = deps.verifyAuthentication ?? verifyAuthenticationResponse;
      let result: Awaited<ReturnType<typeof verifyAuthenticationResponse>>;
      try {
        result = await verify({
          response: body as never,
          expectedChallenge: ch.challenge,
          expectedOrigin: rp.origin,
          expectedRPID: rp.rpID,
          credential: { id: pk.credential_id, publicKey: isoBase64URL.toBuffer(pk.public_key), counter: pk.counter, transports: transportsOf(pk.transports) },
          requireUserVerification: false,
        });
      } catch {
        return fail("not verified");
      }
      if (!result.verified) return fail("not verified");
      await db.prepare("UPDATE passkeys SET counter = ?2 WHERE credential_id = ?1").bind(pk.credential_id, result.authenticationInfo.newCounter).run();
      const session = await createSession(db, pk.user_id, now);
      return withCookies(json({ user: await me(db, pk.user_id) }), clearChallengeCookie(), session);
    }

    case "google/start":
      return startGoogle(req, env, now);

    case "delete-account": {
      const s = await sessionUser(req, db, now);
      if (!s) return json({ error: "sign in" }, 401);
      // All of it or none: "Nothing changed" has to be true when this fails.
      const parts = [
        "UPDATE bots SET user_id = NULL WHERE user_id = ?1",
        "DELETE FROM waitlist WHERE user_id = ?1",
        "DELETE FROM designs WHERE user_id = ?1",
        "DELETE FROM passkeys WHERE user_id = ?1",
        "DELETE FROM sessions WHERE user_id = ?1",
        "DELETE FROM auth_challenges WHERE user_id = ?1",
        "DELETE FROM google_accounts WHERE user_id = ?1",
        "DELETE FROM google_trips WHERE user_id = ?1",
        "UPDATE free_places SET user_id = NULL WHERE user_id = ?1",
        "UPDATE payments SET user_id = NULL WHERE user_id = ?1",
        "DELETE FROM users WHERE id = ?1",
      ];
      await db.batch(parts.map((sql) => db.prepare(sql).bind(s.userId)));
      return withCookies(json({ ok: true }), clearSessionCookie());
    }

    case "logout":
      await endSession(req, db);
      return withCookies(json({ ok: true }), clearSessionCookie());

    default:
      return json({ error: "not found" }, 404);
  }
}

/** GET /api/me: who is signed in, or {user:null}. */
export const handleMe = (req: Request, env: Env, now = Date.now()): Promise<Response> =>
  orUnavailable("me", async () => {
    const s = await sessionUser(req, env.DB, now);
    if (!s) return json({ user: null });
    return withCookies(json({ user: await me(env.DB, s.userId) }), s.setCookie);
  });
