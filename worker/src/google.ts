/** Signing in with Google: the code flow, with a state, a nonce and PKCE. Only the email address is asked for. */
import { CHALLENGE_COOKIE, CHALLENGE_MS, challengeCookie, clearChallengeCookie, createSession, hashToken, newToken, readCookie, relyingParty, sessionUser, withCookies } from "./authSession";
import type { Env } from "./env";
import { clientIp, json } from "./guard";
import { allow, DAY, visitorKey } from "./rate";
import { service } from "./standin";
import { logFailure } from "./watch";

const AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const CALLBACK = "/api/auth/google/callback";
/** How far Google's clock and this one may differ. */
const SKEW_MS = 60_000;

export const googleReady = (env: Env): boolean => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

type Trip = { state: string; nonce: string; verifier: string; origin: string; user_id: string | null; expires: number };

const s256 = async (text: string) =>
  btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** POST, so that no other site can send somebody on this trip. Answers with the address to go to. */
export async function startGoogle(req: Request, env: Env, now: number): Promise<Response> {
  if (!googleReady(env)) return json({ error: "not found" }, 404);
  const db = env.DB;
  const s = await sessionUser(req, db, now);
  const [token, state, nonce, verifier] = [newToken(), newToken(), newToken(), newToken()];
  const { origin } = relyingParty(req, env.ALLOWED_ORIGINS);
  await db.prepare("DELETE FROM google_trips WHERE expires < ?1").bind(now).run();
  await db
    .prepare("INSERT INTO google_trips (id_hash, state, nonce, verifier, origin, user_id, expires) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)")
    .bind(await hashToken(token), state, nonce, verifier, origin, s?.userId ?? null, now + CHALLENGE_MS)
    .run();
  const url = new URL(service(env, AUTHORIZE));
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!,
    redirect_uri: origin + CALLBACK,
    response_type: "code",
    scope: "openid email",
    state,
    nonce,
    code_challenge: await s256(verifier),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return withCookies(json({ url: url.href }), challengeCookie(token), s?.setCookie);
}

type Claims = { iss?: string; aud?: string; exp?: number; nonce?: string; sub?: string; email?: string; email_verified?: boolean };

/** The token comes straight from Google over HTTPS, so its signature isn't checked again (OpenID Connect Core 3.1.3.7). */
function claimsOf(idToken: unknown): Claims | null {
  try {
    const part = String(idToken).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), (c) => c.charCodeAt(0)))) as Claims;
  } catch {
    return null;
  }
}

/** Google sends the person back here. Always ends on the design tool, with a word on how it went. */
export async function finishGoogle(req: Request, env: Env, now: number, get: typeof fetch, newAccounts: number): Promise<Response> {
  const db = env.DB;
  const asked = new URL(req.url);
  let origin = asked.origin;
  const back = (account: "google" | "cancelled" | "failed" | "taken" | "limit", session?: string) =>
    withCookies(new Response(null, { status: 302, headers: { Location: `${origin}/make?account=${account}` } }), clearChallengeCookie(), session);
  const cookie = readCookie(req, CHALLENGE_COOKIE);
  if (!googleReady(env) || !cookie) return back("failed");
  // Read and deleted in one go: an answer works once.
  const trip = await db.prepare("DELETE FROM google_trips WHERE id_hash = ?1 RETURNING state, nonce, verifier, origin, user_id, expires").bind(await hashToken(cookie)).first<Trip>();
  if (!trip || trip.expires < now || asked.searchParams.get("state") !== trip.state) return back("failed");
  origin = trip.origin;
  if (asked.searchParams.get("error")) return back(asked.searchParams.get("error") === "access_denied" ? "cancelled" : "failed");

  const res = await get(service(env, TOKEN), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: asked.searchParams.get("code") ?? "",
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: origin + CALLBACK,
      grant_type: "authorization_code",
      code_verifier: trip.verifier,
    }).toString(),
  }).catch(() => null);
  const claims = res?.ok ? claimsOf(((await res.json().catch(() => null)) as { id_token?: string } | null)?.id_token) : null;
  if (!claims) {
    logFailure("server", "google", { reason: "token", status: res?.status });
    return back("failed");
  }
  if (!ISSUERS.includes(claims.iss ?? "") || claims.aud !== env.GOOGLE_CLIENT_ID || claims.nonce !== trip.nonce || !claims.sub || (claims.exp ?? 0) * 1000 < now - SKEW_MS) return back("failed");
  const email = claims.email_verified === true && claims.email ? claims.email : null;

  const s = await sessionUser(req, db, now);
  if (trip.user_id && s?.userId !== trip.user_id) return back("failed");
  const known = await db.prepare("SELECT user_id FROM google_accounts WHERE sub = ?1").bind(claims.sub).first<{ user_id: string }>();
  if (known) {
    if (trip.user_id && known.user_id !== trip.user_id) return back("taken");
    await db.prepare("UPDATE google_accounts SET email = ?2 WHERE sub = ?1").bind(claims.sub, email).run();
    return back("google", trip.user_id ? undefined : await createSession(db, known.user_id, now));
  }
  const at = new Date(now).toISOString();
  const link = (userId: string) => db.prepare("INSERT INTO google_accounts (sub, user_id, email, created_at) VALUES (?1, ?2, ?3, ?4)").bind(claims.sub, userId, email, at);
  if (trip.user_id) {
    if (await db.prepare("SELECT 1 AS x FROM google_accounts WHERE user_id = ?1").bind(trip.user_id).first()) return back("taken");
    await link(trip.user_id).run();
    return back("google");
  }
  if (!(await allow(db, `accounts:${visitorKey(clientIp(req))}`, newAccounts, DAY, now))) return back("limit");
  const userId = newToken();
  await db.batch([db.prepare("INSERT INTO users (id, created_at) VALUES (?1, ?2)").bind(userId, at), link(userId)]);
  return back("google", await createSession(db, userId, now));
}
