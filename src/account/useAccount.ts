"use client";
/** Who is signed in, and the state of saving to the account. Not persisted: the session cookie is the truth. */
import { create } from "zustand";
import { useProject } from "@/model/store";
import type { DesignsState, LocalDesign } from "@/model/designs";
import { ApiError, deleteAccount as apiDeleteAccount, designsApi, getMe, logout, SignedOutError, type Me } from "./api";
import { syncAll } from "./sync";

export type SyncState = "idle" | "saving" | "saved" | "offline" | "full";
/** Why a save didn't get through: the account has no room, which waiting won't change, or it can't be reached. */
export const notSaved = (e: unknown): "full" | "offline" => (e instanceof ApiError && e.status === 403 && (e.error === "too many designs" || e.error === "account full") ? "full" : "offline");
type Account = {
  status: "checking" | "signedOut" | "signedIn";
  me: Me | null;
  sync: SyncState;
  refresh(): Promise<void>;
  /** After a passkey sign-in or sign-up: keep this browser's designs, upload them as extras, download the account's. */
  signedIn(me: Me): Promise<void>;
  /** Throws when the account can't be reached: the session goes on, and so does being signed in here. */
  signOut(): Promise<void>;
  deleteAccount(): Promise<void>;
  /** Any SignedOutError ends up here: show "Sign in", keep every local design. */
  ended(): void;
  setSync(s: SyncState): void;
  setMe(me: Me): void;
};

const designsNow = (): DesignsState => ({ designs: useProject.getState().designs, openId: useProject.getState().openId });

/**
 * Applies a sync result without losing what happened while it ran: a design edited since the snapshot keeps its live
 * copy (following a re-id), a design deleted since stays deleted, a design added since is kept, and a design opened
 * since stays open.
 */
export function mergeLive(snapshot: DesignsState, next: DesignsState & { renamed?: Record<string, string> }, live: DesignsState): DesignsState {
  const renamed = next.renamed ?? {};
  const to = (id: string) => renamed[id] ?? id;
  const before = new Map(snapshot.designs.map((d) => [d.id, d]));
  const liveIds = new Set(live.designs.map((d) => to(d.id)));
  const deleted = new Set(snapshot.designs.filter((d) => !liveIds.has(to(d.id))).map((d) => to(d.id)));
  const edited = new Map(live.designs.filter((d) => before.get(d.id)?.updatedAt !== d.updatedAt).map((d) => [to(d.id), d]));
  const designs: LocalDesign[] = next.designs
    .filter((d) => !deleted.has(d.id))
    .map((d) => {
      const e = edited.get(d.id);
      return e ? { ...e, id: d.id, baseUpdatedAt: d.baseUpdatedAt, owner: d.owner ?? e.owner, dirty: true } : d;
    });
  for (const e of live.designs) if (!before.has(e.id) && !designs.some((x) => x.id === e.id)) designs.push(e);
  // Edited here while the sync dropped it (deleted elsewhere): keep the edit, to be uploaded again.
  for (const [id, e] of edited) if (before.has(e.id) && !designs.some((x) => x.id === id)) designs.push({ ...e, id, dirty: true });
  const liveOpen = to(live.openId);
  const openId = live.openId !== snapshot.openId && designs.some((d) => d.id === liveOpen) ? liveOpen : designs.some((d) => d.id === next.openId) ? next.openId : designs[0].id;
  return { designs, openId };
}

export const useAccount = create<Account>()((set, get) => {
  const runSync = async () => {
    set({ sync: "saving" });
    const snapshot = designsNow();
    try {
      const next = await syncAll(snapshot, designsApi, () => crypto.randomUUID(), get().me?.id);
      useProject.getState().apply(mergeLive(snapshot, next, designsNow()));
      set({ sync: "saved" });
    } catch (e) {
      if (e instanceof SignedOutError) get().ended();
      else set({ sync: notSaved(e) });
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
      } catch (e) {
        if (!(e instanceof SignedOutError)) throw e;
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
