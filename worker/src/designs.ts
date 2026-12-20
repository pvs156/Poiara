/** /api/designs[/:id]: the signed-in account's designs. Owner-only; a stale save keeps both copies. */
import { ProjectDocSchema } from "../../src/model/project";
import { sessionUser, withCookies } from "./authSession";
import type { Env } from "./env";
import { guardJson, json, originAllowed } from "./guard";

export const DESIGN_MAX_BYTES = 262144;
export const DESIGNS_PER_USER = 100;
export const CONFLICT_SUFFIX = " (from another device)";

const ID = /^[A-Za-z0-9_-]{1,64}$/;
type Row = { id: string; user_id: string; name: string; doc: string; updated_at: string };

function parseBody(body: unknown) {
  const b = (body ?? {}) as { name?: unknown; doc?: unknown; baseUpdatedAt?: unknown };
  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (name.length < 1 || name.length > 80) return null;
  if (b.baseUpdatedAt !== null && typeof b.baseUpdatedAt !== "string") return null;
  const doc = ProjectDocSchema.safeParse(b.doc);
  if (!doc.success) return null;
  return { name, doc: doc.data, baseUpdatedAt: b.baseUpdatedAt as string | null };
}

export async function handleDesigns(req: Request, env: Env, now = Date.now()): Promise<Response> {
  const db = env.DB;
  const rest = new URL(req.url).pathname.slice("/api/designs".length);
  const s = await sessionUser(req, db, now);
  if (!s) return json({ error: "sign in" }, 401);
  const reply = (data: unknown, status = 200) => withCookies(json(data, status), s.setCookie);
  const notFound = () => reply({ error: "not found" }, 404);

  if (rest === "" || rest === "/") {
    if (req.method !== "GET") return reply({ error: "method" }, 405);
    const { results } = await db
      .prepare("SELECT id, name, updated_at FROM designs WHERE user_id = ?1 ORDER BY updated_at DESC")
      .bind(s.userId)
      .all<{ id: string; name: string; updated_at: string }>();
    return reply({ designs: (results ?? []).map((r) => ({ id: r.id, name: r.name, updatedAt: r.updated_at })) });
  }

  const id = rest.slice(1);
  if (!ID.test(id)) return reply({ error: "invalid" }, 400);
  const find = () => db.prepare("SELECT * FROM designs WHERE id = ?1").bind(id).first<Row>();

  if (req.method === "GET") {
    const row = await find();
    if (!row || row.user_id !== s.userId) return notFound();
    return reply({ id: row.id, name: row.name, doc: JSON.parse(row.doc), updatedAt: row.updated_at });
  }

  if (req.method === "DELETE") {
    if (!originAllowed(req, env.ALLOWED_ORIGINS)) return reply({ error: "forbidden" }, 403);
    const row = await find();
    if (!row || row.user_id !== s.userId) return notFound();
    await db.prepare("DELETE FROM designs WHERE id = ?1 AND user_id = ?2").bind(id, s.userId).run();
    return reply({ ok: true });
  }

  if (req.method !== "PUT") return reply({ error: "method" }, 405);
  const g = await guardJson(req, DESIGN_MAX_BYTES, env.ALLOWED_ORIGINS, "PUT");
  if (!g.ok) return withCookies(g.response, s.setCookie);
  const body = parseBody(g.body);
  if (!body) return reply({ error: "invalid" }, 400);
  const docText = JSON.stringify(body.doc);
  const insert = (newId: string, name: string, doc: string, at: string) =>
    db.prepare("INSERT INTO designs (id, user_id, name, doc, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(id) DO NOTHING").bind(newId, s.userId, name, doc, at).run();

  // Compare-and-set: every write is conditional on what was read, so a save that lands in between is never overwritten.
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await find();
    if (row && row.user_id !== s.userId) return notFound();

    if (!row) {
      const n = await db.prepare("SELECT count(*) AS n FROM designs WHERE user_id = ?1").bind(s.userId).first<{ n: number }>();
      if (Number(n?.n ?? 0) >= DESIGNS_PER_USER) return reply({ error: "too many designs" }, 403);
      const updatedAt = new Date(now).toISOString();
      if ((await insert(id, body.name, docText, updatedAt)).meta.changes === 1) return reply({ updatedAt });
      continue; // created meanwhile: go again against that row
    }

    let copy: { id: string; name: string; updatedAt: string } | undefined;
    if (row.updated_at !== body.baseUpdatedAt) {
      // The account copy moved on since this one was based on it: keep it under a new id.
      copy = { id: crypto.randomUUID(), name: row.name.slice(0, 80 - CONFLICT_SUFFIX.length) + CONFLICT_SUFFIX, updatedAt: row.updated_at };
      await insert(copy.id, copy.name, row.doc, copy.updatedAt);
    }
    const updatedAt = new Date(Math.max(now, Date.parse(row.updated_at) + 1)).toISOString();
    const done = await db
      .prepare("UPDATE designs SET name = ?2, doc = ?3, updated_at = ?4 WHERE id = ?1 AND user_id = ?5 AND updated_at = ?6")
      .bind(id, body.name, docText, updatedAt, s.userId, row.updated_at)
      .run();
    if (done.meta.changes === 1) return reply(copy ? { updatedAt, copy } : { updatedAt });
    // Another save landed first: drop this attempt's copy (the next one copies the newer row) and go again.
    if (copy) await db.prepare("DELETE FROM designs WHERE id = ?1").bind(copy.id).run();
  }
  return reply({ error: "busy" }, 503);
}
