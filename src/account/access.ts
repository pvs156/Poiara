"use client";
/** Whether building asks for anything on this site (/api/plan), and going on with it afterwards. Designing never asks. */
import { create } from "zustand";
import { ApiError, request } from "./api";

export type Access = "free" | "paid" | null;
export type Plan = { billing: false; google: boolean } | { billing: true; google: boolean; /** US cents. */ price: number; freeLeft: number; access: Access; /** A payment can be made. */ ready: boolean };
export type Note = "cancelled" | "failed" | "taken" | "limit" | "unpaid" | "not-paid" | "unreachable" | "gone";

type State = { plan: Plan | null; asking: boolean; note: Note | null };
export const useAccess = create<State>()(() => ({ plan: null, asking: false, note: null }));

/** All of the free places. The server gives them out (worker/src/access.ts). */
export const FREE_PLACES = 10;

/** Set while somebody is away at Google or Stripe to be let in. */
const WANTS = "poiara.wants-to-build";
export function wants(on?: boolean): boolean {
  try {
    if (on === undefined) return sessionStorage.getItem(WANTS) !== null;
    if (on) sessionStorage.setItem(WANTS, "1");
    else sessionStorage.removeItem(WANTS);
  } catch {}
  return Boolean(on);
}

export const needsAccess = (plan: Plan | null): boolean => plan?.billing === true && !plan.access;

/** The person went on to something else, or got what they asked for. */
export function stopAsking(): void {
  wants(false);
  useAccess.setState({ asking: false, note: null });
}

/** May this visitor build? If not, asks. A site that can't say asks for nothing. */
export function allowed(): boolean {
  if (!needsAccess(useAccess.getState().plan)) return true;
  wants(true);
  useAccess.setState({ asking: true, note: null });
  return false;
}

export async function loadPlan(): Promise<Plan | null> {
  const plan = await request<Plan>("/api/plan").catch(() => null);
  // One that can't be reached now doesn't take away what was known.
  if (plan && typeof plan.billing === "boolean") useAccess.setState({ plan });
  return useAccess.getState().plan;
}

const got = (access: Access) => useAccess.setState(({ plan }) => (plan?.billing ? { plan: { ...plan, access } } : {}));

export async function takeFreePlace(): Promise<boolean> {
  try {
    got((await request<{ access: Access }>("/api/billing/free", { body: {} })).access);
    return true;
  } catch (e) {
    await loadPlan();
    useAccess.setState({ note: e instanceof ApiError && e.error === "none left" ? "gone" : "unreachable" });
    return false;
  }
}

/** Leaves for Google. Comes back to /make?account=… */
export async function goToGoogle(): Promise<void> {
  await leave("/api/auth/google/start");
}
/** Leaves for Stripe's page. Comes back to /make?paid=… */
export async function goToPay(): Promise<void> {
  await leave("/api/billing/checkout");
}
async function leave(path: string): Promise<void> {
  try {
    const { url } = await request<{ url: string }>(path, { body: {} });
    location.assign(url);
  } catch {
    useAccess.setState({ note: "unreachable" });
    await loadPlan();
  }
}

const HOW: Record<string, Note> = { cancelled: "cancelled", failed: "failed", taken: "taken", limit: "limit" };

/** Reads how a trip to Google or Stripe went from the address, and clears it. */
export async function comeBack(): Promise<void> {
  const q = new URLSearchParams(location.search);
  const [account, paid] = [q.get("account"), q.get("paid")];
  if (account === null && paid === null) return;
  q.delete("account");
  q.delete("paid");
  history.replaceState(history.state, "", location.pathname + (q.size ? `?${q}` : "") + location.hash);
  if (account !== null) {
    const note = HOW[account] ?? null;
    if (note) useAccess.setState({ note, asking: wants() });
    return;
  }
  if (paid === "cancelled") return useAccess.setState({ note: "unpaid", asking: true });
  try {
    got((await request<{ access: Access }>("/api/billing/confirm", { body: { session: paid } })).access);
    wants(true);
  } catch (e) {
    useAccess.setState({ note: e instanceof ApiError && e.status === 402 ? "not-paid" : "unreachable", asking: true });
  }
}
