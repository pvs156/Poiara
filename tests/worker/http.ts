/** Request and cookie helpers shared by the account tests. */
import { vi } from "vitest";
import type { Env } from "../../worker/src/env";
import { createSession, SESSION_MS } from "../../worker/src/authSession";
import { fakeD1 } from "./d1fake";

export const ORIGIN = "https://poiara.example.workers.dev";
export type DB = ReturnType<typeof fakeD1>;

export const env = (db: DB = fakeD1(), extra: Partial<Env> = {}): Env =>
  ({ DB: db as never, ASSETS: { fetch: vi.fn(async () => new Response("asset")) } as never, ...extra }) as Env;

export function call(path: string, init: { method?: string; body?: unknown; cookie?: string; origin?: string; ip?: string } = {}): Request {
  const headers: Record<string, string> = { "cf-connecting-ip": init.ip ?? "1.2.3.4" };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.cookie) headers.cookie = init.cookie;
  if (init.origin) headers.origin = init.origin;
  const url = path.startsWith("http") ? path : ORIGIN + path;
  return new Request(url, {
    method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
    headers,
    body: init.body === undefined ? undefined : typeof init.body === "string" ? init.body : JSON.stringify(init.body),
  });
}

export function setCookies(res: Response): Record<string, { value: string; attrs: string }> {
  const out: Record<string, { value: string; attrs: string }> = {};
  for (const line of res.headers.getSetCookie()) {
    const [pair, ...rest] = line.split(";");
    const i = pair.indexOf("=");
    out[pair.slice(0, i).trim()] = { value: pair.slice(i + 1), attrs: rest.join(";").trim() };
  }
  return out;
}

/** Signs a user in directly: a users row plus a session. Returns the request cookie. */
export async function signIn(db: DB, opts: { userId?: string; now?: number; expires?: number } = {}): Promise<{ userId: string; cookie: string }> {
  const userId = opts.userId ?? `user-${Math.random().toString(36).slice(2)}`;
  const now = opts.now ?? Date.now();
  db.raw.prepare("INSERT OR IGNORE INTO users (id, created_at) VALUES (?, ?)").run(userId, new Date(now).toISOString());
  const sc = await createSession(db as never, userId, now);
  if (opts.expires !== undefined) db.raw.prepare("UPDATE sessions SET expires = ? WHERE user_id = ? AND expires = ?").run(opts.expires, userId, now + SESSION_MS);
  return { userId, cookie: sc.split(";")[0] };
}
