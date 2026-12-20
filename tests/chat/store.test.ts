import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

function fakeStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

let storage: ReturnType<typeof fakeStorage>;
async function load() {
  vi.resetModules();
  storage = fakeStorage();
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("navigator", { language: "en-US" });
  const chat = await import("@/chat/store");
  const model = await import("@/model/store");
  return { ...chat, ...model };
}

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe("chat history", () => {
  it("keeps the last 50 messages per design, under poiara.chat.v1", async () => {
    const { useChat, CHAT_KEY } = await load();
    expect(CHAT_KEY).toBe("poiara.chat.v1");
    for (let i = 0; i < 60; i++) useChat.getState().push("d1", { id: `m${i}`, role: "user", text: `hi ${i}` });
    const msgs = useChat.getState().byDesign.d1;
    expect(msgs).toHaveLength(50);
    expect(msgs[0].id).toBe("m10");
    expect(msgs[49].id).toBe("m59");
    expect(JSON.parse(storage.m.get("poiara.chat.v1")!).state.byDesign.d1).toHaveLength(50);
  });

  it("updates a message and clears a design", async () => {
    const { useChat } = await load();
    useChat.getState().push("d1", { id: "a", role: "assistant", text: "x", pending: { edits: [] } });
    useChat.getState().update("d1", "a", { pending: undefined, text: "y" });
    expect(useChat.getState().byDesign.d1[0]).toMatchObject({ id: "a", text: "y" });
    expect(useChat.getState().byDesign.d1[0].pending).toBeUndefined();
    useChat.getState().clear("d1");
    expect(useChat.getState().byDesign.d1).toBeUndefined();
  });

  it("removing a design clears its chat", async () => {
    const { useChat, useProject } = await load();
    const keep = useProject.getState().openId;
    const gone = useProject.getState().newDesign("second");
    useChat.getState().push(gone, { id: "a", role: "user", text: "hello" });
    useChat.getState().push(keep, { id: "b", role: "user", text: "hello" });
    useProject.getState().remove(gone);
    expect(useChat.getState().byDesign[gone]).toBeUndefined();
    expect(useChat.getState().byDesign[keep]).toHaveLength(1);
  });
});

describe("the design store's rev", () => {
  it("bumps on a design change but not on guide-only patches", async () => {
    const { useProject } = await load();
    const s = () => useProject.getState();
    const r0 = s().rev;
    s().set({ shell: { ...s().project.shell, params: { ...s().project.shell.params, width: 90 } } });
    expect(s().rev).toBe(r0 + 1);
    s().set({ guide: { completed: ["parts"], current: 1 } });
    expect(s().rev).toBe(r0 + 1);
    s().set({ installedAt: "2026-12-20T00:00:00.000Z" });
    s().markInstalled(s().openId, "2026-12-20T00:00:00.000Z");
    expect(s().rev).toBe(r0 + 1);
    s().replace({ ...s().project, prompt: "other" });
    expect(s().rev).toBe(r0 + 2);
    expect(JSON.parse(storage.m.get("poiara.designs.v1")!).state.rev).toBeUndefined();
  });

  it("doesn't bump on a firmware-status-only patch (Code, Export and the guide set it on mount)", async () => {
    const { useProject } = await load();
    const s = () => useProject.getState();
    const r0 = s().rev;
    s().set({ firmware: { status: "ok", files: {} } });
    expect(s().project.firmware.status).toBe("ok");
    expect(s().rev).toBe(r0);
    s().set({ firmware: { status: "not-compiled", files: {} }, guide: { completed: [], current: 0 } });
    expect(s().rev).toBe(r0);
    s().set({ firmware: { status: "ok", files: {} }, prompt: "changed" });
    expect(s().rev).toBe(r0 + 1);
  });
});
