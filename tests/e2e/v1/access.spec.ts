/**
 * Free places and the test payment, in a real browser. The Worker of the test address runs here with stand-ins for
 * Google and Stripe on this computer: no account, key or network of either is used.
 */
import { expect, test, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { designWith } from "../../v1/_kit/docs";
import { seedDesign } from "./kit";

const [SITE_PORT, STANDIN_PORT] = [3135, 3136];
const SITE = `http://localhost:${SITE_PORT}`;
const HOOK = "whsec_test";
test.skip(!process.env.E2E_STATIC, "needs the built site");
test.describe.configure({ mode: "serial" });
test.use({ baseURL: SITE });

let standin: Server;
let site: ChildProcess;
/** Who Google says is there, and whether Stripe's page takes the money. */
let person = 0;
const paid = new Map<string, Record<string, string>>();
let nonce = "";

test.beforeAll(async () => {
  test.setTimeout(180_000);
  standin = createServer((req, res) => {
    const url = new URL(req.url!, `http://localhost:${STANDIN_PORT}`);
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const json = (x: unknown) => res.setHeader("content-type", "application/json").end(JSON.stringify(x));
      const form = Object.fromEntries(new URLSearchParams(body));
      if (url.pathname === "/o/oauth2/v2/auth") {
        nonce = url.searchParams.get("nonce")!;
        const back = `${url.searchParams.get("redirect_uri")}?state=${url.searchParams.get("state")}`;
        return res.setHeader("content-type", "text/html").end(`<h1>Stand-in for Google</h1><a href="${back}&code=c">Allow</a> <a href="${back}&error=access_denied">Cancel</a>`);
      }
      if (url.pathname === "/token") {
        const claims = { iss: "https://accounts.google.com", aud: form.client_id, exp: Date.now() / 1000 + 600, nonce, sub: `g${person}`, email: `maker${person}@example.com`, email_verified: true };
        return json({ id_token: `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.x` });
      }
      if (url.pathname === "/v1/checkout/sessions") {
        const id = `cs_test_${paid.size + 1}`;
        paid.set(id, form);
        return json({ id, url: `http://localhost:${STANDIN_PORT}/pay/${id}` });
      }
      const id = url.pathname.split("/").pop()!;
      const s = paid.get(id)!;
      if (url.pathname.startsWith("/pay/"))
        return res.setHeader("content-type", "text/html").end(`<h1>Stand-in for Stripe</h1><a href="${s.success_url.replace("{CHECKOUT_SESSION_ID}", id)}">Pay</a> <a href="${s.cancel_url}">Back</a>`);
      json(session(id));
    });
  }).listen(STANDIN_PORT);
  const state = mkdtempSync(join(tmpdir(), "poiara-access-"));
  const config = ["-c", "worker/wrangler.test.jsonc", "--persist-to", state];
  await new Promise<void>((done, fail) => spawn("npx", ["wrangler", "d1", "migrations", "apply", "poiara-test", "--local", ...config], { stdio: "ignore" }).on("exit", (c) => (c ? fail(new Error(`migrations: ${c}`)) : done())));
  const vars = { STANDIN: `http://localhost:${STANDIN_PORT}`, GOOGLE_CLIENT_ID: "c", GOOGLE_CLIENT_SECRET: "s", STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: HOOK };
  site = spawn("npx", ["wrangler", "dev", ...config, "--local", "--assets", "out", "--port", String(SITE_PORT), "--inspector-port", "0", ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`])], { stdio: "ignore", detached: true });
  await expect(async () => expect((await fetch(`${SITE}/api/plan`)).status).toBe(200)).toPass({ timeout: 120_000 });
});
test.afterAll(() => {
  if (site?.pid) process.kill(-site.pid);
  standin?.close();
});

const session = (id: string) => ({ id, client_reference_id: paid.get(id)!.client_reference_id, payment_status: "paid", livemode: false, amount_total: 500, currency: "usd", payment_intent: `pi_${id}` });
const card = (page: Page) => page.getByRole("region", { name: "Let’s build this one" });
const doc = () => designWith(["clock", "face"], "rounded-cube");
const plan = async (page: Page) => (await page.request.get(`${SITE}/api/plan`)).json();
async function press(page: Page) {
  await page.getByRole("button", { name: "Build it", exact: true }).click();
  await expect(card(page)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
const building = (page: Page) => expect(page.getByRole("button", { name: "Building", exact: true })).toBeVisible();

for (const [name, viewport] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]] as const)
  test(`after a long chat the whole card can be seen, on a ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seedDesign(page, doc());
    const box = page.getByRole("textbox", { name: "Message Poiara" });
    for (const [i, q] of ["How much will it cost?", "How big is it?", "How long does it take to print?", "What power does it need?"].entries()) {
      await box.fill(q);
      await expect(page.locator(".composer button[type=submit]")).toBeEnabled();
      await box.press("Enter");
      await expect(page.locator(".msg.assistant")).toHaveCount(i + 1);
    }
    await press(page);
    await expect(card(page).getByRole("button", { name: "Continue with Google" })).toBeInViewport({ ratio: 1 });
    await expect(card(page).getByRole("link", { name: "Privacy" })).toBeInViewport({ ratio: 1 });
    await card(page).getByRole("button", { name: "Use a passkey" }).click();
    await expect(card(page).getByRole("button", { name: "Create a passkey" })).toBeInViewport({ ratio: 1 });
  });

test("designing asks for nothing; building sends people to Google, gives the free place and goes on", async ({ page }) => {
  person = 1;
  await seedDesign(page, doc());
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await press(page);
  await expect(card(page)).toContainText("Free for our first 10 builders");
  await page.screenshot({ path: "test-results/access-free.png" });
  await card(page).getByRole("button", { name: "Continue with Google" }).click();
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(card(page)).toContainText("Nothing changed");
  await card(page).getByRole("button", { name: "Continue with Google" }).click();
  await page.getByRole("link", { name: "Allow" }).click();
  await building(page);
  await expect(page).toHaveURL(`${SITE}/make`);
  expect(await plan(page)).toMatchObject({ access: "free", freeLeft: 9 });
  await page.reload();
  await page.getByRole("button", { name: "Build it", exact: true }).click();
  await building(page);
});

test("the eleventh pays on Stripe's page, and leaving it charges nothing", async ({ page, playwright }) => {
  test.setTimeout(240_000);
  // Nine more people take the rest.
  for (person = 2; person <= 10; person++) {
    const r = await playwright.request.newContext({ baseURL: SITE, extraHTTPHeaders: { "cf-connecting-ip": `10.1.0.${person}` } });
    const { url } = await (await r.post("/api/auth/google/start", { data: {} })).json();
    const allow = /href="([^"]+&code=c)"/.exec(await (await r.get(url)).text())![1];
    await r.get(allow, { maxRedirects: 0 });
    expect(await (await r.post("/api/billing/free", { data: {} })).json()).toEqual({ access: "free" });
    await r.dispose();
  }
  await seedDesign(page, doc());
  await press(page);
  await expect(card(page)).toContainText("Building costs $5, once");
  await card(page).getByRole("button", { name: "Continue with Google" }).click();
  await page.getByRole("link", { name: "Allow" }).click();
  const pay = card(page).getByRole("button", { name: "Pay $5 (test)" });
  await expect(pay).toBeVisible();
  await expect(card(page)).toContainText("No real money is taken");
  await page.screenshot({ path: "test-results/access-pay.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "test-results/access-pay-phone.png" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await pay.click();
  await page.getByRole("link", { name: "Back" }).click();
  await expect(card(page)).toContainText("No payment was made");
  expect(await plan(page)).toMatchObject({ access: null, freeLeft: 0 });
  await pay.click();
  await page.getByRole("link", { name: "Pay" }).click();
  await building(page);
  expect(await plan(page)).toMatchObject({ access: "paid" });

  // A refund, told by a signed message, asks again.
  const body = JSON.stringify({ type: "charge.refunded", data: { object: { payment_intent: `pi_cs_test_${paid.size}`, refunded: true } } });
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", HOOK).update(`${t}.${body}`).digest("hex");
  expect((await page.request.post(`${SITE}/api/billing/webhook`, { data: body, headers: { "stripe-signature": `t=${t},v1=${v1}`, "content-type": "application/json" } })).status()).toBe(200);
  await page.reload();
  await press(page);
});
