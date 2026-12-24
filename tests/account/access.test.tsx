// @vitest-environment jsdom
/** Asking for an account before building: only where the site says so, and never in the way of designing. */
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AccessCard, AccessHost } from "@/account/AccessCard";
import { allowed, stopAsking, useAccess, type Plan } from "@/account/access";
import { SignInDialog } from "@/account/AccountButton";
import { AccountPanel, DELETE_CONFIRM } from "@/account/AccountPanel";
import { useAccount } from "@/account/useAccount";
import { setView, useView, startBuilding } from "@/ui/make/view";
import { useUi } from "@/ui/state";
import { useProject } from "@/model/store";
import { mount, type Mounted } from "../v1/_kit/render";
import { prepareBrowser } from "../v1/_kit/screens";

const PLAN: Plan = { billing: true, google: true, price: 500, freeLeft: 7, access: null, ready: true };
let m: Mounted | null = null;
let answers: Record<string, unknown> = {};
const sent: string[] = [];
const text = () => m!.host.textContent!.replace(/\s+/g, " ");
const button = (name: string) => [...m!.host.querySelectorAll("button")].find((b) => b.textContent!.trim() === name);
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));
async function open(path: string, plan: unknown) {
  answers["/api/plan"] = plan;
  history.replaceState(null, "", path);
  m = await mount(<><AccessHost /><ul><AccessCard /></ul></>);
  await settle();
}

beforeEach(() => {
  prepareBrowser();
  sessionStorage.clear();
  answers = {};
  sent.length = 0;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    sent.push(`${init?.method ?? "GET"} ${url}`);
    const a = answers[url];
    return a === undefined ? Response.json({ error: "no" }, { status: 404 }) : a instanceof Response ? a.clone() : Response.json(a);
  });
  useAccess.setState({ plan: null, asking: false, note: null });
  useAccount.setState({ status: "signedOut", me: null });
  useView.setState({ building: null });
});
afterEach(async () => {
  await m?.unmount();
  m = null;
  vi.unstubAllGlobals();
});

it.each([["the switch is off", { billing: false, google: false }], ["the site can't say", undefined]])("building asks for nothing when %s", async (_w, plan) => {
  await open("/make", plan);
  await act(async () => startBuilding());
  expect(useView.getState().building).toBe(useProject.getState().openId);
  expect(m!.host.querySelector("dialog")).toBeNull();
});

/** What the old screen said and people don't need: how many places are left, and our rules about them. */
const RULES = /\d+ of the|places? (is|are) left|one each|Designing is free|Nobody has finished/;

it("asks in the chat, with one reason and one main button", async () => {
  await open("/make", PLAN);
  useUi.setState({ tab: "parts" });
  setView({ drawer: "adjust" });
  await act(async () => startBuilding());
  expect(useView.getState()).toMatchObject({ building: null, drawer: null });
  expect(useUi.getState().tab).toBe("bot");
  expect(m!.host.querySelector("dialog")).toBeNull();
  expect(text()).toContain("Let’s build this oneSign in to get your print files, wiring steps and software. Free for our first 10 builders.");
  expect(button("Continue with Google")).toBeTruthy();
  expect(button("Create a passkey")).toBeUndefined();
  expect(m!.host.querySelector('a[href="/privacy"]')).not.toBeNull();
  expect(text()).not.toMatch(RULES);
  expect(text()).not.toMatch(/\$5|4242/);
  await act(async () => button("Use a passkey")!.click());
  expect(button("Create a passkey")).toBeTruthy();
});

it("says the price before anybody signs in, once the places are gone", async () => {
  await open("/make", { ...PLAN, freeLeft: 0 });
  await act(async () => void allowed());
  expect(text()).toContain("Building costs $5, once.");
  expect(text()).not.toMatch(/Free for|places/);
  expect(button("Continue with Google")).toBeTruthy();
});

it("then asks for five dollars, says that it is a test and that nobody has finished a robot", async () => {
  useAccount.setState({ status: "signedIn", me: { id: "A", passkeys: 0, email: "a@example.com" } });
  await open("/make", { ...PLAN, freeLeft: 0 });
  await act(async () => void allowed());
  expect(button("Pay $5 (test)")).toBeTruthy();
  expect(text()).toMatch(/No real money is taken/);
  expect(text()).toContain("4242 4242 4242 4242");
  expect(text()).toMatch(/Nobody has finished a robot from these designs yet/);
});

it("somebody already signed in with Google goes straight on", async () => {
  useAccount.setState({ status: "signedIn", me: { id: "A", passkeys: 0, email: null } });
  answers["/api/billing/free"] = { access: "free" };
  await open("/make", PLAN);
  await act(async () => startBuilding());
  await settle();
  expect(useView.getState().building).toBe(useProject.getState().openId);
  expect(text()).toBe("");
});

it("and if that fails, says so once and can be tried again", async () => {
  useAccount.setState({ status: "signedIn", me: { id: "A", passkeys: 0, email: null } });
  await open("/make", PLAN);
  await act(async () => startBuilding());
  await settle();
  expect(sent.filter((x) => x.includes("billing/free"))).toHaveLength(1);
  expect(text()).toMatch(/couldn’t be reached/);
  answers["/api/billing/free"] = { access: "free" };
  await act(async () => button("Try again")!.click());
  await settle();
  expect(useView.getState().building).toBe(useProject.getState().openId);
});

it("a passkey account can add Google and build for free, or pay", async () => {
  useAccount.setState({ status: "signedIn", me: { id: "A", passkeys: 1 } });
  await open("/make", PLAN);
  await act(async () => void allowed());
  expect(button("Add Google, build for free")).toBeTruthy();
  expect(button("Pay $5 (test)")).toBeTruthy();
});

it("where Google isn't set up, offers passkeys and doesn't promise a free place", async () => {
  await open("/make", { ...PLAN, google: false });
  await act(async () => void allowed());
  expect(button("Create a passkey")).toBeTruthy();
  expect(text()).not.toMatch(/Free for/);
});

it("goes away when the person goes on talking", async () => {
  await open("/make", PLAN);
  await act(async () => void allowed());
  await act(async () => stopAsking());
  expect(text()).toBe("");
  expect(sessionStorage.getItem("poiara.wants-to-build")).toBeNull();
});

it("back from Google, takes the free place and goes on to building", async () => {
  sessionStorage.setItem("poiara.wants-to-build", useProject.getState().openId);
  useAccount.setState({ status: "signedIn", me: { id: "A", passkeys: 0, email: "a@example.com" } });
  answers["/api/billing/free"] = { access: "free" };
  await open("/make?account=google", PLAN);
  expect(sent).toContain("POST /api/billing/free");
  expect(useAccess.getState().plan?.billing && useAccess.getState().plan).toMatchObject({ access: "free" });
  expect(useView.getState().building).toBe(useProject.getState().openId);
  expect(location.search).toBe("");
});

it("back from paying, checks the payment and goes on; a payment that isn't there says so", async () => {
  useAccount.setState({ status: "signedIn", me: { id: "A", passkeys: 1 } });
  sessionStorage.setItem("poiara.wants-to-build", useProject.getState().openId);
  answers["/api/billing/confirm"] = { access: "paid" };
  await open("/make?paid=cs_test_1", { ...PLAN, freeLeft: 0 });
  expect(useView.getState().building).toBe(useProject.getState().openId);
  await m!.unmount();
  useView.setState({ building: null });
  answers["/api/billing/confirm"] = Response.json({ error: "not paid" }, { status: 402 });
  await open("/make?paid=cs_test_1", { ...PLAN, freeLeft: 0 });
  expect(useView.getState().building).toBeNull();
  expect(text()).toMatch(/payment hasn’t reached Poiara/);
});

it.each([["account=cancelled", /Nothing changed/], ["account=failed", /didn’t work/], ["account=taken", /already belongs/], ["paid=cancelled", /No payment was made/]])("says how it went: %s", async (query, says) => {
  await open(`/make?${query}`, PLAN);
  expect(text()).toMatch(says);
  expect(location.search).toBe("");
});

it("the sign-in window offers Google where it is set up, and only there", async () => {
  useAccess.setState({ plan: { billing: false, google: false } });
  m = await mount(<SignInDialog onClose={() => {}} />);
  expect(button("Continue with Google")).toBeUndefined();
  expect(text()).toMatch(/No email, no password/);
  await act(async () => useAccess.setState({ plan: { billing: false, google: true } }));
  expect(button("Continue with Google")).toBeTruthy();
  expect(text()).not.toMatch(/No email/);
});

it.each([["free", true], ["paid", true], [null, false]] as const)("deleting an account with %s access warns about losing it: %s", async (access, warns) => {
  const asked: string[] = [];
  vi.stubGlobal("confirm", (q: string) => (asked.push(q), false));
  useAccount.setState({ status: "signedIn", me: { id: "A", passkeys: 1 } });
  useAccess.setState({ plan: { ...PLAN, access } });
  m = await mount(<AccountPanel onClose={() => {}} />);
  await act(async () => button("Delete my account")!.click());
  expect(asked[0].includes("lost with it")).toBe(warns);
  if (!warns) expect(asked[0]).toBe(DELETE_CONFIRM);
});
