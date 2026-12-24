/** Who may build: a free place, or a payment. Asked only where the owner switched it on. */
import type { Env } from "./env";

/** Accounts that build for free, for good. */
export const FREE_PLACES = 10;
/** What building costs after that, once, in US cents. */
export const PRICE = 500;
export type Access = "free" | "paid" | null;

/**
 * Only Stripe's test mode exists: any other value means that nobody is asked for anything. Taking real money needs
 * more than a setting (the terms, refunds, tax, and a robot somebody has built), so it needs a change here too.
 */
export const billingOn = (env: Env): boolean => env.BILLING === "test";

export async function accessOf(db: D1Database, userId: string): Promise<Access> {
  const r = await db
    .prepare("SELECT EXISTS (SELECT 1 FROM free_places WHERE user_id = ?1) AS free, EXISTS (SELECT 1 FROM payments WHERE user_id = ?1 AND status = 'paid') AS paid")
    .bind(userId)
    .first<{ free: number; paid: number }>();
  return r?.free ? "free" : r?.paid ? "paid" : null;
}

export async function freeLeft(db: D1Database): Promise<number> {
  const r = await db.prepare("SELECT count(*) AS n FROM free_places").first<{ n: number }>();
  return Math.max(0, FREE_PLACES - Number(r?.n ?? 0));
}

/** Takes the next free place, in one statement so that two people can't get the last one. */
export async function takeFreePlace(db: D1Database, userId: string, now: number): Promise<boolean> {
  const r = await db
    .prepare(
      `INSERT INTO free_places (place, user_id, claimed_at)
       SELECT (SELECT count(*) FROM free_places) + 1, ?1, ?2
       WHERE (SELECT count(*) FROM free_places) < ?3 AND NOT EXISTS (SELECT 1 FROM free_places WHERE user_id = ?1)`,
    )
    .bind(userId, new Date(now).toISOString(), FREE_PLACES)
    .run();
  return r.meta.changes > 0;
}
