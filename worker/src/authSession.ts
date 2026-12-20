/** Session and challenge cookies for passkey accounts. Only the SHA-256 of a token is ever stored. */
import { originAllowed } from "./guard";

export const SESSION_COOKIE = "poiara_session";
export const CHALLENGE_COOKIE = "poiara_challenge";
export const SESSION_MS = 30 * 24 * 3600_000;
export const REFRESH_BELOW_MS = 29 * 24 * 3600_000;
export const CHALLENGE_MS = 300_000;

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** 32 random bytes, base64url (43 characters). */
export function newToken(): string {
  return b64url(crypto.getRandomValues(new Uint8Array(32)));
}

/** Lowercase hex SHA-256. */
export async function hashToken(token: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

export const sessionCookie = (token: string) => `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_MS / 1000}`;
export const clearSessionCookie = () => `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
export const challengeCookie = (token: string) => `${CHALLENGE_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=${CHALLENGE_MS / 1000}`;
export const clearChallengeCookie = () => `${CHALLENGE_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=0`;

/** Starts a 30-day session and returns its Set-Cookie value. */
export async function createSession(db: D1Database, userId: string, now = Date.now()): Promise<string> {
  const token = newToken();
  await db.prepare("INSERT INTO sessions (id_hash, user_id, expires) VALUES (?1, ?2, ?3)").bind(await hashToken(token), userId, now + SESSION_MS).run();
  return sessionCookie(token);
}

export type SessionUser = { userId: string; setCookie?: string };

/** The signed-in user, or null. Extends the session (and re-sends the cookie) once a day of use. */
export async function sessionUser(req: Request, db: D1Database, now = Date.now()): Promise<SessionUser | null> {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return null;
  const hash = await hashToken(token);
  const row = await db
    .prepare("SELECT s.user_id AS user_id, s.expires AS expires, u.id AS uid FROM sessions s LEFT JOIN users u ON u.id = s.user_id WHERE s.id_hash = ?1")
    .bind(hash)
    .first<{ user_id: string; expires: number; uid: string | null }>();
  if (!row) return null;
  if (row.expires <= now || !row.uid) {
    await db.prepare("DELETE FROM sessions WHERE id_hash = ?1").bind(hash).run();
    return null;
  }
  if (row.expires - now < REFRESH_BELOW_MS) {
    await db.prepare("UPDATE sessions SET expires = ?2 WHERE id_hash = ?1").bind(hash, now + SESSION_MS).run();
    return { userId: row.user_id, setCookie: sessionCookie(token) };
  }
  return { userId: row.user_id };
}

export async function endSession(req: Request, db: D1Database): Promise<void> {
  const token = readCookie(req, SESSION_COOKIE);
  if (token) await db.prepare("DELETE FROM sessions WHERE id_hash = ?1").bind(await hashToken(token)).run();
}

/** The host and origin the browser is on: the allowed Origin header, else the request's own origin. */
export function relyingParty(req: Request, allowedOrigins = ""): { rpID: string; origin: string } {
  const sent = req.headers.get("origin");
  const origin = sent && originAllowed(req, allowedOrigins) ? sent : new URL(req.url).origin;
  return { rpID: new URL(origin).hostname, origin };
}

export function withCookies(res: Response, ...cookies: (string | undefined)[]): Response {
  for (const c of cookies) if (c) res.headers.append("Set-Cookie", c);
  return res;
}
