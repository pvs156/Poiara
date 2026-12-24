import { describe, it, expect, vi, afterEach } from "vitest";
import { newProject, type ProjectDoc } from "@/model/project";
import { selectParts as todaysParts } from "@/derive/selectParts";
import { olderParts as selectParts } from "../v1/_kit/docs";
import { assignPins } from "@/derive/assignPins";
import { STYLES } from "@/geometry/styles";
import { placementsFor } from "@/geometry/fit";
import { layoutOf } from "@/model/built";
import type { FeatureId, PartId } from "@/model/ids";

function fakeStorage(seed: Record<string, string>) {
  const m = new Map(Object.entries(seed));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

async function loadStore(seed: Record<string, string>) {
  vi.resetModules();
  vi.stubGlobal("localStorage", fakeStorage(seed));
  vi.stubGlobal("navigator", { language: "en-US" });
  return import("@/model/store");
}

afterEach(() => vi.unstubAllGlobals());

const todays = (f: FeatureId[]) => {
  const parts = todaysParts(f);
  return { parts, pins: assignPins(parts) };
};

/** A design saved before the layout field existed. */
function saved(features: FeatureId[], screen: PartId, patch: Partial<ProjectDoc> = {}): ProjectDoc {
  const p = newProject("old bot");
  delete (p as { layout?: string }).layout;
  p.shell = { styleId: "rounded-cube", params: { ...STYLES["rounded-cube"].defaults, width: 84, depth: 80, height: 58, headHeight: 54, neckGap: 17 } };
  p.features = features.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(features, "rounded-cube").map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: screen } : l));
  p.pins = assignPins(p.parts);
  return { ...p, ...patch };
}

const seedOf = (doc: ProjectDoc) => ({
  "poiara.designs.v1": JSON.stringify({ state: { designs: [{ id: "d1", name: null, doc, updatedAt: "2026-12-01T00:00:00Z", baseUpdatedAt: null, dirty: false }], openId: "d1" }, version: 0 }),
});

describe("layoutOf", () => {
  it("reads a missing layout as legacy for a built design and zones otherwise", () => {
    const d = saved(["clock", "face"], "oled-1.3-sh1106");
    expect(layoutOf(d)).toBe("zones");
    expect(layoutOf({ ...d, guide: { completed: ["flash"], current: 8 } })).toBe("legacy");
    expect(layoutOf({ ...d, installedAt: "2026-12-01T00:00:00Z" })).toBe("legacy");
  });
  it("a recorded layout wins", () => {
    expect(layoutOf({ ...saved(["clock"], "oled-1.3-sh1106"), layout: "legacy" })).toBe("legacy");
    expect(layoutOf({ ...saved(["clock"], "oled-1.3-sh1106", { installedAt: "x" }), layout: "zones" })).toBe("zones");
  });
});

describe("the layout field in the store (Review Focus 1)", () => {
  it("a built OLED design loads as legacy and stays legacy after hand edits and un-ticking flash", async () => {
    const built = saved(["clock", "face", "nod", "reminders"], "oled-1.3-sh1106", { guide: { completed: ["kit", "print", "flash"], current: 8 } });
    const { useProject } = await loadStore(seedOf(built));
    const s = useProject.getState();
    expect(s.project.layout).toBe("legacy");
    // Parts, size and placements exactly as they were.
    expect(s.project.parts).toEqual(built.parts);
    expect(s.project.shell).toEqual(built.shell);
    s.set({ shell: { ...s.project.shell, params: { ...s.project.shell.params } } });
    s.set({ guide: { completed: ["kit", "print"], current: 3 } });
    const p = useProject.getState().project;
    expect(p.layout).toBe("legacy");
    expect(p.shell).toEqual(built.shell);
    expect(placementsFor(p)).toEqual(STYLES["rounded-cube"].legacyLayout(built.parts, built.shell.params));
    // Reopened later, now unbuilt: still legacy, and the screen upgrade leaves it alone.
    const again = (await loadStore(seedOf(p))).useProject.getState().project;
    expect(again.layout).toBe("legacy");
    expect(again.parts).toEqual(built.parts);
    expect(again.shell).toEqual(built.shell);
  });

  it("an unbuilt saved design loads as zones, its size untouched (Review Focus 4)", async () => {
    const d = { ...saved(["clock", "face"], "ips-2.4-st7789"), ...todays(["clock", "face"]), shell: { styleId: "rounded-cube" as const, params: { ...STYLES["rounded-cube"].defaults, width: 70, depth: 130 } } };
    const { useProject } = await loadStore(seedOf(d));
    const p = useProject.getState().project;
    expect(p.layout).toBe("zones");
    expect(p.shell).toEqual(d.shell);
  });

  it("new designs and resets are zones", async () => {
    const { useProject } = await loadStore({});
    expect(useProject.getState().project.layout).toBe("zones");
    useProject.getState().newDesign("another");
    expect(useProject.getState().project.layout).toBe("zones");
    useProject.getState().reset("again");
    expect(useProject.getState().project.layout).toBe("zones");
  });

  it("an imported design without a layout gets one, once", async () => {
    const { useProject } = await loadStore({});
    const built = saved(["clock", "face"], "oled-1.3-sh1106", { installedAt: "2026-12-01T00:00:00Z" });
    useProject.getState().replace(built);
    expect(useProject.getState().project.layout).toBe("legacy");
    useProject.getState().set({ installedAt: undefined, guide: { completed: [], current: 0 } });
    expect(useProject.getState().project.layout).toBe("legacy");
  });
});
