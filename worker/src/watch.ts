/** Notices what fails behind an answer that still looks fine: one log line each, and the last outcomes for /api/health. Never any user text. */
import type { MessagesLike } from "../../src/ai/mapPrompt";
import { allow, DAY } from "./rate";

export type Area = "model" | "voice" | "database" | "limit" | "server";
export type Failure = { reason: string; status?: number };

/** The one line. Only fixed words and an HTTP status: an error's own message can hold what somebody typed. */
export function logFailure(area: Area, route: string, { reason, status }: Failure): void {
  console.error(JSON.stringify({ event: "failure", area, route, reason, ...(status === undefined ? {} : { status }) }));
}

const BY_STATUS: Record<number, string> = { 401: "key", 402: "credit", 403: "key", 408: "timeout", 429: "busy", 504: "timeout" };

export function failureOf(e: unknown): Failure {
  const { name = "", status } = (e ?? {}) as { name?: string; status?: unknown };
  if (typeof status === "number") return { reason: BY_STATUS[status] ?? "provider", status };
  if (/timeout|abort/i.test(name)) return { reason: "timeout" };
  if (name === "SyntaxError") return { reason: "unusable" };
  return { reason: "network" };
}

/** Workers AI's error for a spent daily free allowance. */
export const isAllowance = (e: unknown): boolean => /\b4006\b|daily free allocation/i.test(e instanceof Error ? e.message : String(e));

/** Keeps how `area` last went. Never throws: it must not cost anyone their answer. */
export async function record(db: D1Database, area: "model" | "voice", failure: Failure | null, now = Date.now()): Promise<void> {
  try {
    await (failure
      ? db.prepare("INSERT INTO health (area, fails, fail_at, reason) VALUES (?1, 1, ?2, ?3) ON CONFLICT(area) DO UPDATE SET fails = fails + 1, fail_at = ?2, reason = ?3").bind(area, now, failure.reason)
      : db.prepare("INSERT INTO health (area, fails, ok_at) VALUES (?1, 0, ?2) ON CONFLICT(area) DO UPDATE SET fails = 0, ok_at = ?2").bind(area, now)
    ).run();
  } catch {
    logFailure("database", "health", { reason: "write" });
  }
}

/** Logs a limit for the whole site once a day, however many requests meet it. */
export async function logLimit(db: D1Database, route: string, now?: number): Promise<void> {
  if (await allow(db, `logged:${route}`, 1, DAY, now).catch(() => false)) logFailure("limit", route, { reason: "site day" });
}

class LimitReached extends Error {}

/**
 * The model, watched. `take` is asked before every call, the hidden second one too, and may refuse it.
 * `report`: call it once with whether the model's answer was used.
 */
export function watched(messages: MessagesLike, route: string, take: () => Promise<boolean> = async () => true) {
  let calls = 0;
  let limited = false;
  const failures: Failure[] = [];
  return {
    messages: {
      create: async (req, opts) => {
        const taken = await take().catch((e: unknown) => {
          logFailure("database", route, { reason: "write" });
          throw e;
        });
        if (!taken) {
          limited = true;
          throw new LimitReached();
        }
        calls++;
        try {
          const res = await messages.create(req, opts);
          const stop = (res as { stop_reason?: unknown } | null)?.stop_reason;
          if (stop !== "end_turn" && stop !== "tool_use") failures.push({ reason: stop === "max_tokens" ? "cut off" : stop === "refusal" ? "refused" : "unusable" });
          return res;
        } catch (e) {
          failures.push(failureOf(e));
          throw e;
        }
      },
    } satisfies MessagesLike as MessagesLike,
    /** Every call so far was answered in full. */
    fine: () => !failures.length,
    async report(db: D1Database, used: boolean, now?: number): Promise<void> {
      if (limited) await logLimit(db, route, now);
      if (!calls) return;
      if (!used && !failures.length) failures.push({ reason: "unusable" });
      for (const f of failures) logFailure("model", route, f);
      // A refusal is about what was asked, so it says nothing about the model being down.
      if (used) await record(db, "model", null, now);
      else if (!limited && failures[0].reason !== "refused") await record(db, "model", failures[0], now);
    },
  };
}
