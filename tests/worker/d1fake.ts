/** A small D1 stand-in over node:sqlite, with the Worker's migrations applied. Enough for prepare/bind/run/first/all. */
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

type Row = Record<string, unknown>;
export function fakeD1(opts: { fail?: boolean } = {}) {
  const db = new DatabaseSync(":memory:");
  for (const f of readdirSync("worker/migrations").sort()) db.exec(readFileSync(join("worker/migrations", f), "utf8"));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async run() {
      if (opts.fail) throw new Error("D1_ERROR: boom");
      const r = db.prepare(sql).run(...(args as never[]));
      return { success: true, meta: { changes: Number(r.changes) } };
    },
    async first<T = Row>(): Promise<T | null> {
      if (opts.fail) throw new Error("D1_ERROR: boom");
      return (db.prepare(sql).get(...(args as never[])) as T) ?? null;
    },
    async all<T = Row>(): Promise<{ results: T[] }> {
      if (opts.fail) throw new Error("D1_ERROR: boom");
      return { results: db.prepare(sql).all(...(args as never[])) as T[] };
    },
  });
  return { prepare: (sql: string) => stmt(sql), raw: db };
}
