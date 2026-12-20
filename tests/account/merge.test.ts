import { describe, it, expect } from "vitest";
import { mergeLive } from "@/account/useAccount";
import type { DesignsState, LocalDesign } from "@/model/designs";
import { newProject } from "@/model/project";

const T0 = "2026-12-01T00:00:00.000Z";
const T1 = "2026-12-02T00:00:00.000Z";
const T9 = "2026-12-09T00:00:00.000Z";
const d = (id: string, prompt: string, over: Partial<LocalDesign> = {}): LocalDesign => ({ id, name: null, doc: newProject(prompt), updatedAt: T0, baseUpdatedAt: null, dirty: true, ...over });

describe("mergeLive", () => {
  it("keeps edits made during the sync when the design got a new id", () => {
    const snapshot: DesignsState = { designs: [d("x", "lamp")], openId: "x" };
    const next = Object.assign({ designs: [d("y", "lamp", { baseUpdatedAt: T1, dirty: false })], openId: "y" }, { renamed: { x: "y" } });
    const live: DesignsState = { designs: [d("x", "lamp that blinks", { updatedAt: T9 })], openId: "x" };
    const r = mergeLive(snapshot, next, live);
    expect(r.openId).toBe("y");
    expect(r.designs).toHaveLength(1);
    expect(r.designs[0]).toMatchObject({ id: "y", baseUpdatedAt: T1, dirty: true });
    expect(r.designs[0].doc.prompt).toBe("lamp that blinks");
  });

  it("doesn't bring back a design deleted during the sync", () => {
    const snapshot: DesignsState = { designs: [d("a", "lamp"), d("b", "clock")], openId: "a" };
    const next: DesignsState = { designs: [d("a", "lamp", { dirty: false }), d("b", "clock", { dirty: false }), d("c", "remote", { dirty: false })], openId: "a" };
    const live: DesignsState = { designs: [d("a", "lamp")], openId: "a" };
    const r = mergeLive(snapshot, next, live);
    expect(r.designs.map((x) => x.id).sort()).toEqual(["a", "c"]);
  });

  it("adds designs created during the sync and keeps the one opened meanwhile", () => {
    const snapshot: DesignsState = { designs: [d("a", "lamp")], openId: "a" };
    const next: DesignsState = { designs: [d("a", "lamp", { dirty: false })], openId: "a" };
    const live: DesignsState = { designs: [d("a", "lamp"), d("n", "new one", { updatedAt: T9 })], openId: "n" };
    const r = mergeLive(snapshot, next, live);
    expect(r.designs.map((x) => x.id)).toEqual(["a", "n"]);
    expect(r.openId).toBe("n");
  });

  it("keeps a design edited during the sync even if the sync dropped it", () => {
    const snapshot: DesignsState = { designs: [d("a", "lamp", { dirty: false }), d("b", "clock")], openId: "b" };
    const next: DesignsState = { designs: [d("b", "clock", { dirty: false })], openId: "b" };
    const live: DesignsState = { designs: [d("a", "lamp edited", { updatedAt: T9 }), d("b", "clock")], openId: "b" };
    const r = mergeLive(snapshot, next, live);
    expect(r.designs.find((x) => x.id === "a")?.doc.prompt).toBe("lamp edited");
  });
});
