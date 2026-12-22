import { describe, it, expect, beforeEach } from "vitest";
import type { DesignsApi } from "@/account/api";
import { mergeLive, useAccount } from "@/account/useAccount";
import { syncAll } from "@/account/sync";
import { saveDirty } from "@/account/useAccountSync";
import { useProject } from "@/model/store";
import { saveNamed, versionsOf } from "@/stores/history";
import { designWith } from "../_kit/docs";

const doc = designWith(["clock"], "rounded-cube", "a clock");
const at = "2026-12-01T00:00:00.000Z";

/** An account that says every id in `foreign` belongs to someone else, so the design has to take a new one. */
const api = (foreign: string[], list: string[] = []): DesignsApi => ({
  list: async () => list.map((id) => ({ id, name: "x", updatedAt: at })),
  get: async () => {
    throw new Error("unused");
  },
  put: async (id) => (foreign.includes(id) ? { notFound: true } : { updatedAt: "2026-12-02T00:00:00.000Z" }),
  remove: async () => {},
});

beforeEach(() => {
  const s = useProject.getState();
  s.apply({ designs: [{ id: "taken", name: "Clock", doc, updatedAt: at, baseUpdatedAt: null, dirty: true }], openId: "taken" });
  saveNamed({ id: "taken", name: "Clock", doc }, "First");
  s.set({ prompt: "changed" });
});

describe("history and an id the account changes", () => {
  it("saving: the versions and the undo steps move to the new id", async () => {
    useAccount.setState({ status: "signedIn", me: { id: "me", passkeys: 1 } });
    await saveDirty(api(["taken"]));
    const { openId, undo } = useProject.getState();
    expect(openId).not.toBe("taken");
    expect(versionsOf("taken")).toEqual([]);
    expect(versionsOf(openId).map((v) => v.label)).toContain("First");
    expect(undo()).toBe(true);
    expect(useProject.getState().project.prompt).toBe("a clock");
  });
  it("signing in: the same", async () => {
    const now = () => ({ designs: useProject.getState().designs, openId: useProject.getState().openId });
    const snapshot = now();
    const next = await syncAll(snapshot, api(["taken"]), () => "fresh-id", "me");
    useProject.getState().apply(mergeLive(snapshot, next, now()));
    expect(useProject.getState().openId).toBe("fresh-id");
    expect(versionsOf("fresh-id").map((v) => v.label)).toContain("First");
    expect(versionsOf("taken")).toEqual([]);
    expect(useProject.getState().undo()).toBe(true);
  });
});
