"use client";
/** Checks the session on load, then saves changed designs to the account 1.5 s after the last edit. A save that didn't get through is tried again by itself. */
import { useEffect } from "react";
import { upsertDesigns } from "@/model/designs";
import { useProject } from "@/model/store";
import { designsApi, SignedOutError, type DesignsApi } from "./api";
import { saveOne } from "./sync";
import { notSaved, useAccount } from "./useAccount";

export const SAVE_DELAY_MS = 1500;
/** The wait before trying a failed save again; it doubles up to the longest while saving keeps failing. */
export const RETRY_MS = 5000;
export const RETRY_MAX_MS = 60_000;

/** Saves every changed design. Exported for tests. */
export async function saveDirty(api: DesignsApi = designsApi) {
  const dirty = useProject.getState().designs.filter((d) => d.dirty);
  if (!dirty.length) return;
  useAccount.getState().setSync("saving");
  let failed: "full" | "offline" | null = null;
  for (const d of dirty) {
    try {
      const r = await saveOne(d, api, () => crypto.randomUUID(), useAccount.getState().me?.id);
      const live = useProject.getState();
      const now = live.designs.find((x) => x.id === d.id);
      if (!now) continue; // deleted while saving
      // Edited again while saving: keep the new edits (still dirty), on top of the new base.
      const saved = now.updatedAt !== d.updatedAt ? { ...now, id: r.saved.id, owner: r.saved.owner, baseUpdatedAt: r.saved.baseUpdatedAt, dirty: true } : r.saved;
      if (r.renamedFrom) live.followId(r.renamedFrom, saved.id);
      live.apply(upsertDesigns({ designs: live.designs, openId: live.openId }, [saved, ...(r.extra ? [r.extra] : [])], r.renamedFrom ? { [r.renamedFrom]: saved.id } : {}));
    } catch (e) {
      if (e instanceof SignedOutError) return useAccount.getState().ended();
      if (failed !== "offline") failed = notSaved(e); // this one stays dirty and is tried again; the others still save
    }
  }
  useAccount.getState().setSync(failed ?? "saved");
}

export function useAccountSync() {
  useEffect(() => {
    void useAccount.getState().refresh();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let retry = RETRY_MS;
    let stopped = false;
    const schedule = (wait = SAVE_DELAY_MS) => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        timer = undefined;
        const a = useAccount.getState();
        if (a.status !== "signedIn") return;
        if (running || a.sync === "saving") return schedule();
        running = true;
        try {
          await saveDirty();
        } finally {
          running = false;
        }
        if (useAccount.getState().sync !== "offline") retry = RETRY_MS;
        else if (!timer && !stopped) {
          schedule(retry);
          retry = Math.min(retry * 2, RETRY_MAX_MS);
        }
      }, wait);
    };
    const unsubProject = useProject.subscribe((s, prev) => {
      if (s.designs !== prev.designs && s.designs.some((d) => d.dirty) && useAccount.getState().status === "signedIn") schedule();
    });
    return () => {
      stopped = true;
      clearTimeout(timer);
      unsubProject();
    };
  }, []);
}
