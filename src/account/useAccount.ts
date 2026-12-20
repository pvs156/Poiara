"use client";
/** Who is signed in, and the state of saving to the account. Not persisted: the session cookie is the truth. */
import { create } from "zustand";
import { useProject } from "@/model/store";
import type { DesignsState, LocalDesign } from "@/model/designs";
import { deleteAccount as apiDeleteAccount, designsApi, getMe, logout, SignedOutError, type Me } from "./api";
import { syncAll } from "./sync";

export type SyncState = "idle" | "saving" | "saved" | "offline";
type Account = {
  status: "checking" | "signedOut" | "signedIn";
  me: Me | null;
  sync: SyncState;
  refresh(): Promise<void>;
  /** After a passkey sign-in or sign-up: keep this browser's designs, upload them as extras, download the account's. */
  signedIn(me: Me): Promise<void>;
  signOut(): Promise<void>;
  deleteAccount(): Promise<void>;
  /** Any SignedOutError ends up here: show "Sign in", keep every local design. */
  ended(): void;
  setSync(s: SyncState): void;
  setMe(me: Me): void;
};

const designsNow = (): DesignsState => ({ designs: useProject.getState().designs, openId: useProject.getState().openId });

/** Applies a sync result without losing edits made while it ran: a design changed since the snapshot keeps its live copy. */
export function mergeLive(snapshot: DesignsState, next: DesignsState, live: DesignsState): DesignsState {
  const before = new Map(snapshot.designs.map((d) => [d.id, d]));
  const synced = new Map(next.designs.map((d) => [d.id, d]));
  const edited = live.designs.filter((d) => before.get(d.id)?.updatedAt !== d.updatedAt);
  const designs: LocalDesign[] = next.designs.map((d) => {
    const e = edited.find((x) => x.id === d.id);
    return e ? { ...e, baseUpdatedAt: d.baseUpdatedAt, dirty: true } : d;
  });
  for (const e of edited) if (!synced.has(e.id) && !before.has(e.id)) designs.push(e);
  const openId = live.openId !== snapshot.openId && designs.some((d) => d.id === live.openId) ? live.openId : next.openId;
  return { designs, openId };
}

export const useAccount = create<Account>()((set, get) => {
  const runSync = async () => {
    set({ sync: "saving" });
    const snapshot = designsNow();
    try {
      const next = await syncAll(snapshot, designsApi, () => crypto.randomUUID());
      useProject.getState().apply(mergeLive(snapshot, next, designsNow()));
      set({ sync: "saved" });
    } catch (e) {
      if (e instanceof SignedOutError) get().ended();
      else set({ sync: "offline" });
    }
  };
  return {
    status: "checking",
    me: null,
    sync: "idle",
    refresh: async () => {
      const me = await getMe();
      if (!me) return set({ status: "signedOut", me: null, sync: "idle" });
      set({ status: "signedIn", me });
      await runSync();
    },
    signedIn: async (me) => {
      set({ status: "signedIn", me });
      await runSync();
    },
    signOut: async () => {
      try {
        await logout();
      } catch {
        // the cookie may already be gone; signed out either way
      }
      get().ended();
    },
    deleteAccount: async () => {
      await apiDeleteAccount();
      get().ended();
    },
    ended: () => set({ status: "signedOut", me: null, sync: "idle" }),
    setSync: (sync) => set({ sync }),
    setMe: (me) => set({ me }),
  };
});
