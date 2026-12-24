/** What building costs here (/api/plan), the free places, and the test payment on Stripe's own page. */
import { accessOf, billingOn, freeLeft, PRICE, takeFreePlace } from "./access";
import { relyingParty, sessionUser, withCookies } from "./authSession";
import type { Env } from "./env";
import { googleReady } from "./google";
import { clientIp, guardJson, json } from "./guard";
import { allow, visitorKey } from "./rate";
import { service } from "./standin";
import { logFailure } from "./watch";

const SESSIONS = "https://api.stripe.com/v1/checkout/sessions";
const CURRENCY = "usd";
const BILLING_LIMIT = { count: 20, windowSec: 60 };
/** How old a message from Stripe may be. */
const FRESH_MS = 300_000;
export type BillingDeps = { now?: number; fetch?: typeof fetch };

/** Test keys only: with a live key in the settings by mistake, nothing is sent and nobody is charged. */
const testKey = (env: Env): string | null => (/^(?:sk|rk)_test_/.test(env.STRIPE_SECRET_KEY ?? "") ? env.STRIPE_SECRET_KEY! : null);

/** GET /api/plan: whether building asks for anything on this site, and what this visitor has. */
export async function handlePlan(req: Request, env: Env, now = Date.now()): Promise<Response> {
  const google = googleReady(env);
  if (!billingOn(env)) return json({ billing: false, google });
  try {
    const s = await sessionUser(req, env.DB, now);
    const [left, access] = [await freeLeft(env.DB), s ? await accessOf(env.DB, s.userId) : null];
    return withCookies(json({ billing: true, google, price: PRICE, freeLeft: left, access, ready: testKey(env) !== null }), s?.setCookie);
  } catch {
    logFailure("database", "plan", { reason: "failed" });
    return json({ error: "unavailable" }, 503);
  }
}

type Session = { id?: string; client_reference_id?: string; payment_status?: string; livemode?: boolean; amount_total?: number; currency?: string; payment_intent?: string };

/** Writes down a payment that is whole, in test money, and of somebody who is still here. A refunded one stays refunded. */
async function record(db: D1Database, s: Session, now: number): Promise<void> {
  if (s.payment_status !== "paid" || s.livemode !== false || s.amount_total !== PRICE || s.currency !== CURRENCY || !s.id || !s.client_reference_id) return;
  await db
    .prepare(
      `INSERT INTO payments (session_id, user_id, intent, amount, currency, status, created_at)
       SELECT ?1, id, ?3, ?4, ?5, 'paid', ?6 FROM users WHERE id = ?2
       ON CONFLICT(session_id) DO NOTHING`,
    )
    .bind(s.id, s.client_reference_id, s.payment_intent ?? null, s.amount_total, s.currency, new Date(now).toISOString())
    .run();
}

/** Stripe's own signature on a message: HMAC-SHA256 of its time and its text. */
async function signed(header: string, body: string, secret: string, now: number): Promise<boolean> {
  const parts = header.split(",").map((p) => p.split("=") as [string, string]);
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  if (!t || Math.abs(now - t * 1000) > FRESH_MS) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  for (const [k, v] of parts) {
    if (k !== "v1" || !/^[0-9a-f]{64}$/.test(v)) continue;
    const mac = Uint8Array.from(v.match(/../g)!, (h) => parseInt(h, 16));
    if (await crypto.subtle.verify("HMAC", key, mac, new TextEncoder().encode(`${t}.${body}`))) return true;
  }
  return false;
}

async function webhook(req: Request, env: Env, now: number): Promise<Response> {
  const body = await req.text();
  if (!env.STRIPE_WEBHOOK_SECRET || body.length > 256 * 1024 || !(await signed(req.headers.get("stripe-signature") ?? "", body, env.STRIPE_WEBHOOK_SECRET, now))) return json({ error: "not signed" }, 400);
  const event = JSON.parse(body) as { type?: string; data?: { object?: Session & { refunded?: boolean } } };
  const what = event.data?.object ?? {};
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") await record(env.DB, what, now);
  if (event.type === "charge.refunded" && what.refunded === true && what.payment_intent) await env.DB.prepare("UPDATE payments SET status = 'refunded' WHERE intent = ?1").bind(what.payment_intent).run();
  return json({ ok: true });
}

export async function handleBilling(req: Request, env: Env, deps: BillingDeps = {}): Promise<Response> {
  const now = deps.now ?? Date.now();
  const get = deps.fetch ?? fetch;
  const action = new URL(req.url).pathname.slice("/api/billing/".length);
  if (!billingOn(env)) return json({ error: "not found" }, 404);
  try {
    if (action === "webhook" && req.method === "POST") return await webhook(req, env, now);
    if (!(await allow(env.DB, `billing:${visitorKey(clientIp(req))}`, BILLING_LIMIT.count, BILLING_LIMIT.windowSec, now))) return json({ error: "slow down" }, 429);
    const g = await guardJson(req, 4096, env.ALLOWED_ORIGINS);
    if (!g.ok) return g.response;
    const s = await sessionUser(req, env.DB, now);
    if (!s) return json({ error: "sign in" }, 401);
    const answer = (data: unknown, status = 200) => withCookies(json(data, status), s.setCookie);
    const has = await accessOf(env.DB, s.userId);

    if (action === "free") {
      if (has) return answer({ access: has });
      // A passkey costs nothing to make: ten of them would be all the places.
      if (!(await env.DB.prepare("SELECT 1 AS x FROM google_accounts WHERE user_id = ?1").bind(s.userId).first())) return answer({ error: "google first" }, 403);
      return (await takeFreePlace(env.DB, s.userId, now)) ? answer({ access: "free" }) : answer({ error: "none left" }, 409);
    }

    const key = testKey(env);
    const stripe = async (path: string, form?: Record<string, string>): Promise<(Session & { url?: string }) | null> => {
      const res = await get(service(env, SESSIONS) + path, {
        method: form ? "POST" : "GET",
        headers: { authorization: `Bearer ${key}`, ...(form ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
        body: form && new URLSearchParams(form).toString(),
      }).catch(() => null);
      const data = res?.ok ? ((await res.json().catch(() => null)) as Session & { url?: string }) : null;
      if (!data) logFailure("server", "stripe", { reason: "refused", status: res?.status });
      return data;
    };

    if (action === "checkout") {
      if (has) return answer({ access: has }, 409);
      if (!key) return answer({ error: "unavailable" }, 503);
      const { origin } = relyingParty(req, env.ALLOWED_ORIGINS);
      const email = (await env.DB.prepare("SELECT email FROM google_accounts WHERE user_id = ?1").bind(s.userId).first<{ email: string | null }>())?.email;
      const made = await stripe("", {
        mode: "payment",
        client_reference_id: s.userId,
        ...(email ? { customer_email: email } : {}),
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": CURRENCY,
        "line_items[0][price_data][unit_amount]": String(PRICE),
        "line_items[0][price_data][product_data][name]": "Poiara: build your robots",
        success_url: `${origin}/make?paid={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/make?paid=cancelled`,
      });
      return made?.url ? answer({ url: made.url }) : answer({ error: "unavailable" }, 503);
    }

    if (action === "confirm") {
      const id = (g.body as { session?: unknown } | null)?.session;
      if (typeof id !== "string" || !/^cs_test_\w{1,200}$/.test(id)) return answer({ error: "bad session" }, 400);
      if (!key) return answer({ error: "unavailable" }, 503);
      const paid = await stripe(`/${id}`);
      if (!paid) return answer({ error: "unavailable" }, 503);
      if (paid.client_reference_id === s.userId) await record(env.DB, paid, now);
      const access = await accessOf(env.DB, s.userId);
      return access ? answer({ access }) : answer({ error: "not paid" }, 402);
    }
    return answer({ error: "not found" }, 404);
  } catch {
    logFailure("database", "billing", { reason: "failed" });
    return json({ error: "unavailable" }, 503);
  }
}
