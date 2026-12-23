/** A small D1 stand-in over node:sqlite, with the Worker's migrations applied. Enough for prepare/bind/run/first/all, and batch: all of it or none, as in D1. */
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

type Row = Record<string, unknown>;
/** `fail`: true, or the SQL to refuse. */
export function fakeD1(opts: { fail?: boolean | RegExp } = {}) {
  const db = new DatabaseSync(":memory:");
  for (const f of readdirSync("worker/migrations").sort()) db.exec(readFileSync(join("worker/migrations", f), "utf8"));
  const boom = (sql: string) => {
    if (opts.fail instanceof RegExp ? opts.fail.test(sql) : opts.fail) throw new Error("D1_ERROR: boom");
  };
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async run() {
      boom(sql);
      const r = db.prepare(sql).run(...(args as never[]));
      return { success: true, meta: { changes: Number(r.changes) } };
    },
    async first<T = Row>(): Promise<T | null> {
      boom(sql);
      return (db.prepare(sql).get(...(args as never[])) as T) ?? null;
    },
    async all<T = Row>(): Promise<{ results: T[] }> {
      boom(sql);
      return { results: db.prepare(sql).all(...(args as never[])) as T[] };
    },
  });
  const batch = async (statements: { run(): Promise<unknown> }[]) => {
    db.exec("BEGIN");
    try {
      const out = [];
      for (const s of statements) out.push(await s.run());
      db.exec("COMMIT");
      return out;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  return { prepare: (sql: string) => stmt(sql), batch, raw: db };
}
