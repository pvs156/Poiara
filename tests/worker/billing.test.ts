/** Free places and the test payment, against a stand-in for Stripe. */
import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import worker from "../../worker/src/index";
import { handleAuth } from "../../worker/src/auth";
import { FREE_PLACES, PRICE } from "../../worker/src/access";
import { handleBilling, handlePlan } from "../../worker/src/billing";
import type { Env } from "../../worker/src/env";
import { fakeD1 } from "./d1fake";
import { call, env, ORIGIN, signIn, type DB } from "./http";

const NOW = 1_800_000_000_000;
const TEST: Partial<Env> = { BILLING: "test", STRIPE_SECRET_KEY: "sk_test_1", STRIPE_WEBHOOK_SECRET: "whsec_1", GOOGLE_CLIENT_ID: "c", GOOGLE_CLIENT_SECRET: "s" };
const plan = async (db: DB, cookie?: string, extra: Partial<Env> = TEST) => (await handlePlan(call("/api/plan", { cookie }), env(db, extra), NOW)).json();
const google = (db: DB, userId: string) => db.raw.prepare("INSERT INTO google_accounts VALUES (?, ?, ?, 'now')").run(`g-${userId}`, userId, `${userId}@example.com`);
const take = async (db: DB, userId: string) => {
  const s = await signIn(db, { userId, now: NOW });
  google(db, userId);
  const r = await handleBilling(call("/api/billing/free", { body: {}, cookie: s.cookie }), env(db, TEST), { now: NOW });
  return { ...s, status: r.status, body: await r.json() };
};
const paid = (userId: string, over: object = {}) => ({ id: "cs_test_1", object: "checkout.session", client_reference_id: userId, payment_status: "paid", status: "complete", livemode: false, amount_total: PRICE, currency: "usd", payment_intent: "pi_1", ...over });
const stripe = (body: unknown, status = 200) => vi.fn(async (_u: string, _i: RequestInit) => Response.json(body, { status }));
const post = (db: DB, path: string, cookie: string | undefined, body: unknown, fetch = stripe({}), extra: Partial<Env> = TEST) => handleBilling(call(`/api/billing/${path}`, { body, cookie, origin: ORIGIN }), env(db, extra), { now: NOW, fetch: fetch as never });
const hook = (db: DB, event: unknown, o: { secret?: string; at?: number } = {}) => {
  const body = JSON.stringify(event);
  const t = Math.floor((o.at ?? NOW) / 1000);
  const v1 = createHmac("sha256", o.secret ?? "whsec_1").update(`${t}.${body}`).digest("hex");
  return handleBilling(new Request(`${ORIGIN}/api/billing/webhook`, { method: "POST", body, headers: { "stripe-signature": `t=${t},v1=${v1}` } }), env(db, TEST), { now: NOW });
};
const done = (userId: string, over = {}) => ({ type: "checkout.session.completed", livemode: false, data: { object: paid(userId, over) } });

describe("a site without the switch", () => {
  it.each([[{}], [{ BILLING: "" }], [{ BILLING: "live" }], [{ BILLING: "yes" }]])("asks nobody for anything: %j", async (extra) => {
    const db = fakeD1();
    const e = { ...TEST, BILLING: undefined, ...extra };
    expect(await plan(db, undefined, e)).toEqual({ billing: false, google: true });
    const s = await signIn(db, { userId: "A", now: NOW });
    for (const p of ["free", "checkout", "confirm", "webhook"]) expect((await post(db, p, s.cookie, {}, stripe({}), e)).status).toBe(404);
  });
  it("is the real one: the switch is only in the test site's settings", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("worker/wrangler.jsonc", "utf8")).not.toMatch(/BILLING|STRIPE/);
    expect(readFileSync("worker/wrangler.test.jsonc", "utf8")).toMatch(/"name": "poiara-test"[\s\S]*"BILLING": "test"/);
    expect(readFileSync(".github/workflows/deploy.yml", "utf8")).not.toContain("wrangler.test");
  });
});

describe("the free places", () => {
  it("go to the first ten Google accounts, once each", async () => {
    const db = fakeD1();
    expect(FREE_PLACES).toBe(10);
    expect(await plan(db)).toEqual({ billing: true, google: true, price: PRICE, freeLeft: 10, access: null, ready: true });
    for (let i = 1; i <= 10; i++) expect((await take(db, `u${i}`)).body).toEqual({ access: "free" });
    const late = await take(db, "u11");
    expect(late.status).toBe(409);
    expect(await plan(db, late.cookie)).toMatchObject({ freeLeft: 0, access: null });
    const first = await signIn(db, { userId: "u1", now: NOW });
    expect(await plan(db, first.cookie)).toMatchObject({ access: "free" });
    expect((await post(db, "free", first.cookie, {})).status).toBe(200);
    expect(db.raw.prepare("SELECT count(*) AS n FROM free_places").get()).toEqual({ n: 10 });
  });
  it("need Google, so one person can't take them all with passkeys", async () => {
    const db = fakeD1();
    const s = await signIn(db, { userId: "A", now: NOW });
    const r = await post(db, "free", s.cookie, {});
    expect([r.status, await r.json()]).toEqual([403, { error: "google first" }]);
    expect((await post(db, "free", undefined, {})).status).toBe(401);
  });
  it("aren't given out twice when an account is deleted", async () => {
    const db = fakeD1();
    const a = await take(db, "A");
    expect((await handleAuth(call("/api/auth/delete-account", { body: {}, cookie: a.cookie }), env(db), { now: NOW })).status).toBe(200);
    expect(await plan(db)).toMatchObject({ freeLeft: 9 });
    expect(db.raw.prepare("SELECT user_id FROM free_places").get()).toEqual({ user_id: null });
    expect(db.raw.prepare("SELECT count(*) AS n FROM google_accounts").get()).toEqual({ n: 0 });
  });
});

describe("the test payment", () => {
  it("opens Stripe's own page for five dollars, once", async () => {
    const db = fakeD1();
    const s = await signIn(db, { userId: "A", now: NOW });
    google(db, "A");
    const fetch = stripe({ url: "https://checkout.stripe.com/c/pay/cs_test_1", livemode: false });
    const r = await post(db, "checkout", s.cookie, {}, fetch);
    expect(await r.json()).toEqual({ url: "https://checkout.stripe.com/c/pay/cs_test_1" });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer sk_test_1");
    expect(Object.fromEntries(new URLSearchParams(String(init.body)))).toMatchObject({
      mode: "payment", client_reference_id: "A", customer_email: "A@example.com", "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": "usd", "line_items[0][price_data][unit_amount]": "500",
      success_url: `${ORIGIN}/make?paid={CHECKOUT_SESSION_ID}`, cancel_url: `${ORIGIN}/make?paid=cancelled`,
    });
  });
  it.each(["sk_live_1", "rk_live_1", "", undefined])("never uses a key for real money: %s", async (STRIPE_SECRET_KEY) => {
    const db = fakeD1();
    const s = await signIn(db, { userId: "A", now: NOW });
    const fetch = stripe({});
    expect((await post(db, "checkout", s.cookie, {}, fetch, { ...TEST, STRIPE_SECRET_KEY })).status).toBe(503);
    expect(fetch).not.toHaveBeenCalled();
    expect(await plan(db, s.cookie, { ...TEST, STRIPE_SECRET_KEY })).toMatchObject({ ready: false });
  });
  it("needs an account, and isn't asked of somebody who has access", async () => {
    const db = fakeD1();
    expect((await post(db, "checkout", undefined, {})).status).toBe(401);
    const a = await take(db, "A");
    expect((await post(db, "checkout", a.cookie, {})).status).toBe(409);
  });
  it("counts once Stripe says it is paid, on the way back", async () => {
    const db = fakeD1();
    const s = await signIn(db, { userId: "A", now: NOW });
    for (let i = 0; i < 2; i++) {
      const fetch = stripe(paid("A"));
      expect(await (await post(db, "confirm", s.cookie, { session: "cs_test_1" }, fetch)).json()).toEqual({ access: "paid" });
      expect(fetch.mock.calls[0][0]).toBe("https://api.stripe.com/v1/checkout/sessions/cs_test_1");
    }
    expect(await plan(db, s.cookie)).toMatchObject({ access: "paid" });
    expect(db.raw.prepare("SELECT count(*) AS n FROM payments").get()).toEqual({ n: 1 });
  });
  it.each([["somebody else's", { client_reference_id: "B" }], ["not paid", { payment_status: "unpaid" }], ["less", { amount_total: 1 }], ["another currency", { currency: "inr" }], ["real money", { livemode: true }]])("doesn't count one that is %s", async (_w, over) => {
    const db = fakeD1();
    const s = await signIn(db, { userId: "A", now: NOW });
    expect((await post(db, "confirm", s.cookie, { session: "cs_test_1" }, stripe(paid("A", over)))).status).toBe(402);
    expect(await plan(db, s.cookie)).toMatchObject({ access: null });
    expect((await hook(db, done("A", over))).status).toBe(200);
    expect(await plan(db, s.cookie)).toMatchObject({ access: null });
  });
  it("asks Stripe for nothing but a test session", async () => {
    const db = fakeD1();
    const s = await signIn(db, { userId: "A", now: NOW });
    const fetch = stripe(paid("A"));
    for (const session of ["../customers", "cs_live_1", 5, undefined]) expect((await post(db, "confirm", s.cookie, { session }, fetch)).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("counts from Stripe's message too, when the page was closed, and stops when it is refunded in full", async () => {
    const db = fakeD1();
    const s = await signIn(db, { userId: "A", now: NOW });
    expect((await hook(db, done("A"))).status).toBe(200);
    expect(await plan(db, s.cookie)).toMatchObject({ access: "paid" });
    await hook(db, { type: "charge.refunded", livemode: false, data: { object: { payment_intent: "pi_1", refunded: false } } });
    expect(await plan(db, s.cookie)).toMatchObject({ access: "paid" });
    await hook(db, { type: "charge.refunded", livemode: false, data: { object: { payment_intent: "pi_1", refunded: true } } });
    expect(await plan(db, s.cookie)).toMatchObject({ access: null });
    // The page opened again, or the first message sent again, doesn't undo the refund.
    await hook(db, done("A"));
    expect((await post(db, "confirm", s.cookie, { session: "cs_test_1" }, stripe(paid("A")))).status).toBe(402);
    expect(await plan(db, s.cookie)).toMatchObject({ access: null });
  });
  it("believes only messages Stripe signed, just now", async () => {
    const db = fakeD1();
    const s = await signIn(db, { userId: "A", now: NOW });
    expect((await hook(db, done("A"), { secret: "whsec_2" })).status).toBe(400);
    expect((await hook(db, done("A"), { at: NOW - 3600_000 })).status).toBe(400);
    expect((await handleBilling(new Request(`${ORIGIN}/api/billing/webhook`, { method: "POST", body: "{}" }), env(db, TEST), { now: NOW })).status).toBe(400);
    expect(await plan(db, s.cookie)).toMatchObject({ access: null });
  });
  it("leaves a payment without its owner when the account is deleted", async () => {
    const db = fakeD1();
    const s = await signIn(db, { userId: "A", now: NOW });
    await hook(db, done("A"));
    await handleAuth(call("/api/auth/delete-account", { body: {}, cookie: s.cookie }), env(db), { now: NOW });
    expect(db.raw.prepare("SELECT user_id FROM payments").get()).toEqual({ user_id: null });
  });
});

it("is reached through the Worker, and a broken database is a plain 503", async () => {
  const ctx = {} as ExecutionContext;
  expect(await (await worker.fetch(call("/api/plan"), env(fakeD1(), TEST), ctx)).json()).toMatchObject({ billing: true });
  expect((await worker.fetch(call("/api/billing/checkout", { body: {} }), env(fakeD1(), TEST), ctx)).status).toBe(401);
  expect((await worker.fetch(call("/api/plan"), env(fakeD1({ fail: true }), TEST), ctx)).status).toBe(503);
});
