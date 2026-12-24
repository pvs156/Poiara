import { describe, it, expect, vi, afterEach } from "vitest";

function fakeStorage(seed: Record<string, string>) {
  const m = new Map(Object.entries(seed));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

async function loadStore(seed: Record<string, string>, language: string) {
  vi.resetModules();
  vi.stubGlobal("localStorage", fakeStorage(seed));
  vi.stubGlobal("navigator", { language });
  return import("@/model/store");
}

afterEach(() => vi.unstubAllGlobals());

describe("project region", () => {
  it("fills a saved project's missing region from the browser language", async () => {
    const { newProject } = await import("@/model/project");
    const saved = newProject("old bot");
    delete (saved as { region?: string }).region;
    const { useProject } = await loadStore({ "poiara.project.v1": JSON.stringify({ state: { project: saved }, version: 0 }) }, "en-IN");
    expect(useProject.getState().project.prompt).toBe("old bot");
    expect(useProject.getState().project.region).toBe("IN");
  });
  it("keeps a saved region", async () => {
    const { newProject } = await import("@/model/project");
    const saved = { ...newProject("bot"), region: "DE" };
    const { useProject } = await loadStore({ "poiara.project.v1": JSON.stringify({ state: { project: saved }, version: 0 }) }, "en-IN");
    expect(useProject.getState().project.region).toBe("DE");
  });
  it("a new project and a reset start from the browser language", async () => {
    const { useProject } = await loadStore({}, "en-GB");
    expect(useProject.getState().project.region).toBe("GB");
    useProject.getState().reset("again");
    expect(useProject.getState().project.region).toBe("GB");
  });
  it("an imported project without a region gets one", async () => {
    const { useProject, importProjectJson } = await loadStore({}, "pt-BR");
    const { newProject } = await import("@/model/project");
    useProject.getState().replace(importProjectJson(JSON.stringify(newProject("imported"))));
    expect(useProject.getState().project.region).toBe("BR");
  });
  it("rejects an unknown region in a project file", async () => {
    const { importProjectJson } = await loadStore({}, "en-US");
    const { newProject } = await import("@/model/project");
    expect(() => importProjectJson(JSON.stringify({ ...newProject("x"), region: "ZZ" }))).toThrow(/not a Poiara project/);
  });
  it("replaces a saved region this build doesn't know", async () => {
    const { newProject } = await import("@/model/project");
    const saved = { ...newProject("bot"), region: "ZZ" };
    const { useProject } = await loadStore({ "poiara.project.v1": JSON.stringify({ state: { project: saved }, version: 0 }) }, "en-IN");
    expect(useProject.getState().project.region).toBe("IN");
  });
});

describe("design regions", () => {
  it("gives every design a region: new, applied and replaced ones", async () => {
    const { useProject } = await loadStore({}, "en-GB");
    const { newProject } = await import("@/model/project");
    useProject.getState().newDesign("a lamp");
    expect(useProject.getState().project.region).toBe("GB");
    const at = "2026-12-01T00:00:00.000Z";
    useProject.getState().apply({ designs: [{ id: "x", name: null, doc: newProject("synced"), updatedAt: at, baseUpdatedAt: null, dirty: false }], openId: "x" });
    expect(useProject.getState().project.region).toBe("GB");
  });
  it("keeps each saved design's region and replaces an unknown one, in the designs key", async () => {
    const { newProject } = await import("@/model/project");
    const at = "2026-12-01T00:00:00.000Z";
    const designs = [
      { id: "de", name: null, doc: { ...newProject("de"), region: "DE" }, updatedAt: at, baseUpdatedAt: null, dirty: false },
      { id: "zz", name: null, doc: { ...newProject("zz"), region: "ZZ" }, updatedAt: at, baseUpdatedAt: null, dirty: false },
    ];
    const { useProject } = await loadStore({ "poiara.designs.v1": JSON.stringify({ state: { designs, openId: "zz" }, version: 0 }) }, "en-IN");
    expect(useProject.getState().designs.map((d) => [d.id, d.doc.region])).toEqual([
      ["de", "DE"],
      ["zz", "IN"],
    ]);
    expect(useProject.getState().project.region).toBe("IN");
  });
});

describe("saved designs move to today's parts", () => {
  async function oledDoc(extra: Record<string, unknown> = {}) {
    const { newProject } = await import("@/model/project");
    const { olderParts: selectParts } = await import("../v1/_kit/docs");
    const { assignPins } = await import("@/derive/assignPins");
    const p = newProject("old bot");
    p.features = (["clock", "face"] as const).map((id) => ({ id, enabled: true }));
    p.parts = selectParts(["clock", "face"]).map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: "oled-1.3-sh1106" as const } : l));
    p.pins = assignPins(p.parts);
    return { ...p, region: "US" as const, ...extra };
  }
  const saved = (docs: unknown[]) =>
    JSON.stringify({
      state: { designs: docs.map((doc, i) => ({ id: `d${i}`, name: null, doc, updatedAt: "2026-01-01T00:00:00.000Z", baseUpdatedAt: null, dirty: false })), openId: "d0" },
      version: 0,
    });
  const screens = (d: { parts: { partId: string }[] }) => d.parts.map((l) => l.partId).filter((id) => /oled|ips/.test(id));

  it("upgrades an unbuilt saved design on load and leaves a built one as it was", async () => {
    const unbuilt = await oledDoc();
    const built = await oledDoc({ installedAt: "2026-12-01T00:00:00.000Z" });
    const { useProject } = await loadStore({ "poiara.designs.v1": saved([unbuilt, built]) }, "en-US");
    const [a, b] = useProject.getState().designs;
    expect(screens(a.doc)).toEqual(["ips-2.4-ili9341"]);
    expect(a.doc.partsUpgradedAt).toBeTruthy();
    expect(useProject.getState().project.partsUpgradedAt).toBeTruthy();
    expect(b.doc).toEqual(built);
  });

  it("upgrades an unbuilt imported design, and designs taken from account sync", async () => {
    const { useProject, importProjectJson } = await loadStore({}, "en-US");
    expect(screens(importProjectJson(JSON.stringify(await oledDoc())))).toEqual(["ips-2.4-ili9341"]);
    const built = await oledDoc({ guide: { completed: ["test"], current: 9 } });
    expect(importProjectJson(JSON.stringify(built))).toEqual(built);
    const s = useProject.getState();
    s.apply({ designs: [{ ...s.designs[0], doc: await oledDoc() }], openId: s.openId });
    expect(screens(useProject.getState().project)).toEqual(["ips-2.4-ili9341"]);
  });

  it("doesn't upgrade a design while it's being edited: unticking the test step keeps its parts", async () => {
    const built = await oledDoc({ guide: { completed: ["test"], current: 9 } });
    const { useProject } = await loadStore({ "poiara.designs.v1": saved([built]) }, "en-US");
    expect(useProject.getState().project.parts).toEqual(built.parts);
    useProject.getState().set({ guide: { completed: [], current: 9 } });
    expect(useProject.getState().project.parts).toEqual(built.parts);
    expect(useProject.getState().project.partsUpgradedAt).toBeUndefined();
    useProject.getState().replace({ ...useProject.getState().project, prompt: "renamed" });
    useProject.getState().newDesign("another");
    expect(useProject.getState().designs[0].doc.parts).toEqual(built.parts);
  });

  it("marks the design that was installed, by id, even when another design is open by then", async () => {
    const { useProject } = await loadStore({}, "en-US");
    const first = useProject.getState().openId;
    const second = useProject.getState().newDesign("another");
    expect(useProject.getState().openId).toBe(second);
    useProject.getState().markInstalled(first, "2026-12-20T12:00:00.000Z");
    const byId = (id: string) => useProject.getState().designs.find((d) => d.id === id)!;
    expect(byId(first).doc.installedAt).toBe("2026-12-20T12:00:00.000Z");
    expect(byId(first).dirty).toBe(true);
    expect(byId(second).doc.installedAt).toBeUndefined();
    expect(useProject.getState().project.installedAt).toBeUndefined();
    useProject.getState().markInstalled("gone", "2026-12-20T12:00:00.000Z");
    expect(useProject.getState().designs.map((d) => d.id)).toEqual([first, second]);
  });
});

describe("designs saved before the power hub", () => {
  async function oldPowerDoc(extra: Record<string, unknown> = {}) {
    const { newProject } = await import("@/model/project");
    const { olderParts: selectParts } = await import("../v1/_kit/docs");
    const { assignPins } = await import("@/derive/assignPins");
    const p = newProject("old bot");
    p.features = (["clock", "face", "nod"] as const).map((id) => ({ id, enabled: true }));
    p.parts = selectParts(["clock", "face", "nod"], "rounded-cube", { power: false });
    p.pins = assignPins(p.parts);
    return { ...p, region: "US" as const, ...extra };
  }
  const saved = (docs: unknown[]) =>
    JSON.stringify({
      state: { designs: docs.map((doc, i) => ({ id: `d${i}`, name: null, doc, updatedAt: "2026-01-01T00:00:00.000Z", baseUpdatedAt: null, dirty: false })), openId: "d0" },
      version: 0,
    });

  it("upgrades an unbuilt one on load, in a body its parts fit, and leaves a built one as it was", async () => {
    const unbuilt = await oldPowerDoc();
    const built = await oldPowerDoc({ installedAt: "2026-12-01T00:00:00.000Z" });
    const { useProject } = await loadStore({ "poiara.designs.v1": saved([unbuilt, built]) }, "en-US");
    const [a, b] = useProject.getState().designs;
    expect(a.doc.parts.map((l) => l.partId)).toEqual(expect.arrayContaining(["esp32s3-waveshare", "ips-2.4-ili9341", "charger-usbc-5v"]));
    expect(a.doc.pins.some((p) => p.boardPin.startsWith("HUB-"))).toBe(false);
    const { checkFit } = await import("@/geometry/checks");
    expect(checkFit(a.doc.parts, a.doc.shell.styleId, a.doc.shell.params)).toEqual([]);
    expect(useProject.getState().project.partsUpgradedAt).toBeTruthy();
    expect(b.doc).toEqual(built);
  });

  it("upgrades an unbuilt imported one", async () => {
    const { importProjectJson } = await loadStore({}, "en-US");
    const up = importProjectJson(JSON.stringify(await oldPowerDoc()));
    expect(up.parts.map((l) => l.partId)).toContain("esp32s3-waveshare");
    expect(up.partsUpgradedAt).toBeTruthy();
  });
});
