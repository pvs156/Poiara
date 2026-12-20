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
