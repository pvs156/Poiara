import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { STYLES } from "@/geometry/styles";
import { deriveProject } from "@/ui/derive";

function fakeStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

async function load() {
  vi.resetModules();
  vi.stubGlobal("localStorage", fakeStorage());
  vi.stubGlobal("navigator", { language: "en-US" });
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
  const { send } = await import("@/ui/workspace/ChatPanel");
  const { useProject } = await import("@/model/store");
  const { useChat } = await import("@/chat/store");
  return { send, useProject, useChat };
}

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe("the workspace's first message", () => {
  it("names the empty design and starts from the body's own sizes, so the bot fits", async () => {
    const { send, useProject } = await load();
    await send("a desk robot that shows the time, reminds me of things and nods");
    const p = useProject.getState().project;
    expect(p.prompt).toBe("a desk robot that shows the time, reminds me of things and nods");
    expect(p.parts.length).toBeGreaterThan(0);
    expect(p.shell.params.width).toBe(STYLES[p.shell.styleId].defaults.width);
    expect(deriveProject(p).issues).toEqual([]);
  });

  it("keeps a description the design already has, and later messages don't touch it", async () => {
    const { send, useProject } = await load();
    useProject.getState().set({ prompt: "keep me" });
    await send("a clock");
    expect(useProject.getState().project.prompt).toBe("keep me");
    await send("make it wider");
    expect(useProject.getState().project.prompt).toBe("keep me");
    expect(useProject.getState().project.shell.params.width).toBe(STYLES["rounded-cube"].defaults.width + 5);
  });
});
