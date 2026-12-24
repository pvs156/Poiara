import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { newProject, type ProjectDoc } from "@/model/project";
import { STYLES } from "@/geometry/styles";
import { deriveFor } from "@/derive/design";
import type { Edit } from "@/chat/edits";

// A synthetic over-budget parts list: when `extra.on` names a feature that is asked for, selectParts adds `extra.parts`.
const extra = vi.hoisted(() => ({ on: null as string | null, parts: [] as { partId: string; qty: number }[] }));
vi.mock("@/derive/selectParts", async (orig) => {
  const actual = await orig<typeof import("@/derive/selectParts")>();
  return {
    ...actual,
    selectParts: (features: string[], ...rest: unknown[]) => {
      const parts = (actual.selectParts as (...a: unknown[]) => ProjectDoc["parts"])(features, ...rest);
      return extra.on && features.includes(extra.on) ? [...parts, ...(extra.parts as ProjectDoc["parts"])] : parts;
    },
  };
});
/** The board has one 5V pin, and the amplifier that comes with "speech" uses it. */
const POWER = "This needs more 5V pins than the board has.";

const OFFLINE_NOTE = "The AI isn't answering right now. I still understand simple requests like *add a speaker* or *make it wider*.";
const BUILT_CONFIRM = "This bot is already built. Changing this swaps parts you've already wired. Go ahead?";

function fakeStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

const classic = (): ProjectDoc => {
  const d = newProject("desk bot");
  const s: ProjectDoc = { ...d, region: "US", shell: { styleId: "rounded-cube", params: { ...STYLES["rounded-cube"].defaults } } };
  return { ...s, ...deriveFor(s, ["clock", "face"], "rounded-cube").patch };
};

const reply = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

let fetchMock: ReturnType<typeof vi.fn>;
async function load() {
  vi.resetModules();
  vi.stubGlobal("localStorage", fakeStorage());
  vi.stubGlobal("navigator", { language: "en-US" });
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const send = await import("@/chat/send");
  const { useChat } = await import("@/chat/store");
  const { useProject } = await import("@/model/store");
  useProject.getState().replace(classic());
  const id = useProject.getState().openId;
  const history = () => useChat.getState().byDesign[id] ?? [];
  const last = () => history()[history().length - 1];
  return { ...send, useChat, useProject, id, history, last, s: () => useProject.getState() };
}

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => {
  vi.unstubAllGlobals();
  extra.on = null;
  extra.parts = [];
});

describe("sendChat", () => {
  it("Claude path: posts the turns, applies the edits once, shows notes and allows undo", async () => {
    const t = await load();
    const edits: Edit[] = [{ kind: "set_size", param: "width", value: 130 }, { kind: "rename", name: "Desk Buddy" }];
    fetchMock.mockImplementation(() => reply({ reply: "Wider, and named.", edits, source: "claude" }));
    const rev0 = t.s().rev;
    await t.sendChat("make it 130 wide and call it Desk Buddy");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/chat");
    const body = JSON.parse(init.body);
    expect(body.turns).toEqual([{ role: "user", text: "make it 130 wide and call it Desk Buddy" }]);
    expect(typeof body.summary).toBe("string");
    expect(body.built).toBe(false);
    expect(body.doc.shell.styleId).toBe("rounded-cube");

    expect(t.s().project.shell.params.width).toBe(130);
    expect(t.s().designs.find((d) => d.id === t.id)!.name).toBe("Desk Buddy");
    expect(t.s().rev).toBe(rev0 + 1);
    expect(t.history().map((m) => m.role)).toEqual(["user", "assistant"]);
    const a = t.last();
    // written from the design before and after, not the planner's words
    expect(a.text).toMatch(/^The width is now 130 mm \(it was [\d.]+\)\. It is now called "Desk Buddy"\.$/);
    expect(a.undoId).toBeTruthy();
    expect(t.canUndo(a.undoId!)).toBe(true);
    expect(t.undoFor(a.undoId!)!.rev).toBe(t.s().rev);
  });

  it("sends no more text than the server passes on: the message whole, then the newest before it", async () => {
    const t = await load();
    for (let i = 0; i < 12; i++) t.useChat.getState().push(t.id, { id: `m${i}`, role: i % 2 ? "assistant" : "user", text: `${i}:${"z".repeat(1500)}` });
    fetchMock.mockImplementation(() => reply({ reply: "", edits: [], source: "claude" }));
    await t.sendChat("make it wider");
    const { turns, summary } = JSON.parse(fetchMock.mock.calls[0][1].body) as { turns: { text: string }[]; summary: string };
    expect(turns.at(-1)!.text).toBe("make it wider");
    expect(turns.at(-2)!.text).toBe(`11:${"z".repeat(1500)}`);
    expect(summary.length + turns.reduce((n, x) => n + x.text.length, 0)).toBeLessThanOrEqual(6000);
  });

  it("sends at most the last 12 turns, without system notes", async () => {
    const t = await load();
    for (let i = 0; i < 20; i++) t.useChat.getState().push(t.id, { id: `m${i}`, role: i % 2 ? "assistant" : "user", text: `t${i}` });
    t.useChat.getState().push(t.id, { id: "sys", role: "system", text: "note" });
    fetchMock.mockImplementation(() => reply({ reply: "", edits: [], source: "claude" }));
    await t.sendChat("latest");
    const turns = JSON.parse(fetchMock.mock.calls[0][1].body).turns;
    expect(turns).toHaveLength(12);
    expect(turns[11]).toEqual({ role: "user", text: "latest" });
    expect(turns.some((x: { text: string }) => x.text === "note")).toBe(false);
    expect(t.last().text).toMatch(/^Nothing in your design changed\. I could /);
  });

  it("a later manual change makes undo unavailable", async () => {
    const t = await load();
    fetchMock.mockImplementation(() => reply({ reply: "ok", edits: [{ kind: "set_color", hex: "#112233" }], source: "claude" }));
    await t.sendChat("make it dark blue");
    const u = t.last().undoId!;
    expect(t.canUndo(u)).toBe(true);
    t.s().set({ guide: { completed: ["parts"], current: 1 } });
    expect(t.canUndo(u)).toBe(true);
    t.s().set({ shell: { ...t.s().project.shell, params: { ...t.s().project.shell.params, width: 95 } } });
    expect(t.canUndo(u)).toBe(false);
  });

  it("offline: uses the rules, and shows the offline note once across two sends", async () => {
    const t = await load();
    fetchMock.mockRejectedValue(new TypeError("network down"));
    await t.sendChat("add a speaker");
    expect(t.s().project.features.find((f) => f.id === "speech")?.enabled).toBe(true);
    await t.sendChat("make it wider");
    const notes = t.history().filter((m) => m.text === OFFLINE_NOTE);
    expect(notes).toHaveLength(1);
    expect(notes[0].role).toBe("system");
    expect(t.last().undoId).toBeTruthy();
  });

  it("a non-200 counts as offline", async () => {
    const t = await load();
    fetchMock.mockImplementation(() => reply({ error: "bad" }, 400));
    const w = t.s().project.shell.params.width;
    await t.sendChat("make it wider");
    expect(t.history().some((m) => m.text === OFFLINE_NOTE)).toBe(true);
    expect(t.s().project.shell.params.width).toBeGreaterThan(w);
  });

  it("a built design asks first; No leaves it, Yes applies it", async () => {
    const t = await load();
    t.s().set({ installedAt: "2026-12-20T00:00:00.000Z" });
    const before = structuredClone(t.s().project);
    const rev0 = t.s().rev;
    fetchMock.mockImplementation(() => reply({ reply: "I can make it 125 wide.", edits: [{ kind: "set_size", param: "width", value: 125 }], source: "claude" }));
    await t.sendChat("make it 125 wide");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).built).toBe(true);
    const ask = t.last();
    expect(ask.pending).toEqual({ edits: [{ kind: "set_size", param: "width", value: 125 }] });
    expect(ask.text).toContain(BUILT_CONFIRM);
    expect(t.s().project).toEqual(before);
    expect(t.s().rev).toBe(rev0);

    t.confirmPending(ask.id, false);
    expect(t.s().project).toEqual(before);
    expect(t.s().rev).toBe(rev0);
    expect(t.last().text).toBe("OK, I left it as it is.");
    expect(t.history().find((m) => m.id === ask.id)!.pending).toBeUndefined();

    await t.sendChat("make it 125 wide");
    const ask2 = t.last();
    t.confirmPending(ask2.id, true);
    expect(t.s().project.shell.params.width).toBe(125);
    expect(t.s().rev).toBe(rev0 + 1);
    expect(t.last().undoId).toBeTruthy();
    expect(t.canUndo(t.last().undoId!)).toBe(true);
    // a second answer to the same question does nothing
    t.confirmPending(ask2.id, true);
    expect(t.s().rev).toBe(rev0 + 1);
  });
});

describe("replies that change nothing", () => {
  it("on an unbuilt design: no change, no rev bump, no Undo, no notes, an earlier Undo still works", async () => {
    const t = await load();
    fetchMock.mockImplementationOnce(() => reply({ reply: "ok", edits: [{ kind: "set_color", hex: "#112233" }], source: "claude" }));
    await t.sendChat("dark blue");
    const earlier = t.last().undoId!;
    t.s().set({ firmware: { status: "ok", files: {} } });
    const before = structuredClone(t.s().project);
    const rev0 = t.s().rev;
    fetchMock.mockImplementationOnce(() =>
      reply({ reply: "It already has a clock.", edits: [{ kind: "set_features", add: ["clock"], remove: [] }, { kind: "set_size", param: "width", value: before.shell.params.width }, { kind: "set_body", styleId: "rounded-cube" }], source: "claude" }),
    );
    await t.sendChat("add a clock");
    expect(t.s().project).toEqual(before);
    expect(t.s().rev).toBe(rev0);
    const a = t.last();
    expect(a.text).toBe("It already shows the time.");
    expect(a.undoId).toBeUndefined();
    expect(a.notes).toBeUndefined();
    expect(t.canUndo(earlier)).toBe(true);
  });

  it("a reply that changes nothing but has a reason lists the reason, with no Undo", async () => {
    const t = await load();
    t.s().replace({ ...t.s().project, ...(await import("@/derive/design")).restyle(t.s().project, "pod").patch });
    const before = structuredClone(t.s().project);
    const rev0 = t.s().rev;
    fetchMock.mockImplementationOnce(() => reply({ reply: "Sorry.", edits: [{ kind: "set_features", add: ["nod"], remove: [] }], source: "claude" }));
    await t.sendChat("make it nod");
    expect(t.s().project).toEqual(before);
    expect(t.s().rev).toBe(rev0);
    expect(t.last().refused).toEqual(["Nodding head isn't possible on a Pod."]);
    expect(t.last().undoId).toBeUndefined();
  });

  it("a reply whose changes were all refused says so instead of its own text, with the reason apart from the changes", async () => {
    const t = await load();
    extra.on = "speech";
    extra.parts = [{ partId: "amp-max98357a", qty: 1 }];
    const before = structuredClone(t.s().project);
    const rev0 = t.s().rev;
    fetchMock.mockImplementationOnce(() => reply({ reply: "Okay, adding speaks out loud.", edits: [{ kind: "set_features", add: ["speech"], remove: [] }], source: "claude" }));
    await t.sendChat("add a speaker");
    expect(t.s().project).toEqual(before);
    expect(t.s().rev).toBe(rev0);
    const a = t.last();
    expect(a.text).toBe("Nothing in your design changed.");
    expect(a.refused).toContain(POWER);
    expect(a.notes).toBeUndefined();
    expect(a.undoId).toBeUndefined();
  });

  it("a reply with one change refused and one applied says only what changed, with the refusal apart, and Undo", async () => {
    const t = await load();
    extra.on = "speech";
    extra.parts = [{ partId: "amp-max98357a", qty: 1 }];
    fetchMock.mockImplementationOnce(() => reply({ reply: "Blue, and a speaker.", edits: [{ kind: "set_features", add: ["speech"], remove: [] }, { kind: "set_color", hex: "#3b82f6" }], source: "claude" }));
    await t.sendChat("blue with a speaker");
    const a = t.last();
    expect(a.text).toBe("It is blue now.");
    expect(a.refused).toContain(POWER);
    expect(a.undoId).toBeTruthy();
  });

  it("on a built design: no confirm and nothing changes", async () => {
    const t = await load();
    t.s().set({ installedAt: "2026-12-20T00:00:00.000Z" });
    const before = structuredClone(t.s().project);
    const rev0 = t.s().rev;
    fetchMock.mockImplementation(() => reply({ reply: "It has one.", edits: [{ kind: "set_features", add: ["clock"], remove: [] }], source: "claude" }));
    await t.sendChat("add a clock");
    expect(t.last().pending).toBeUndefined();
    expect(t.last().text).toBe("It already shows the time.");
    expect(t.s().project).toEqual(before);
    expect(t.s().rev).toBe(rev0);
  });
});

describe("the offline note when the server used its rules", () => {
  it("shows once per design when replies come back with source rules", async () => {
    const t = await load();
    fetchMock.mockImplementation(() => reply({ reply: "Okay.", edits: [{ kind: "set_color", hex: "#112233" }], source: "rules" }));
    await t.sendChat("dark blue");
    await t.sendChat("dark blue again");
    const notes = t.history().filter((m) => m.text === OFFLINE_NOTE);
    expect(notes).toHaveLength(1);
    expect(notes[0].role).toBe("system");
    expect(t.history()[1].text).toBe(OFFLINE_NOTE);
  });
  it("doesn't show for Claude replies", async () => {
    const t = await load();
    fetchMock.mockImplementation(() => reply({ reply: "Okay.", edits: [], source: "claude" }));
    await t.sendChat("hi");
    expect(t.history().some((m) => m.text === OFFLINE_NOTE)).toBe(false);
  });
});

describe("undo", () => {
  it("keeps a later hand rename when the reply didn't rename", async () => {
    const t = await load();
    const w = t.s().project.shell.params.width;
    fetchMock.mockImplementation(() => reply({ reply: "Wider.", edits: [{ kind: "set_size", param: "width", value: w + 5 }], source: "claude" }));
    await t.sendChat("wider");
    const u = t.last().undoId!;
    t.s().rename(t.id, "My own name");
    expect(t.canUndo(u)).toBe(true);
    t.undo(u);
    expect(t.s().project.shell.params.width).toBe(w);
    expect(t.s().designs.find((d) => d.id === t.id)!.name).toBe("My own name");
  });

  it("restores the snapshot fields and the name", async () => {
    const t = await load();
    const before = structuredClone(t.s().project);
    fetchMock.mockImplementation(() =>
      reply({ reply: "ok", edits: [{ kind: "set_body", styleId: "retro-tv" }, { kind: "set_features", add: ["nod"], remove: [] }, { kind: "rename", name: "Telly" }], source: "claude" }),
    );
    await t.sendChat("retro tv that nods, call it Telly");
    expect(t.s().project.shell.styleId).toBe("retro-tv");
    const u = t.last().undoId!;
    t.undo(u);
    const now = t.s().project;
    for (const k of ["prompt", "features", "parts", "pins", "shell", "firmware"] as const) expect(now[k]).toEqual(before[k]);
    expect(t.s().designs.find((d) => d.id === t.id)!.name).toBeNull();
    expect(t.canUndo(u)).toBe(false);
  });

  it("doesn't apply to another design", async () => {
    const t = await load();
    fetchMock.mockImplementation(() => reply({ reply: "ok", edits: [{ kind: "set_color", hex: "#112233" }], source: "claude" }));
    await t.sendChat("dark blue");
    const u = t.last().undoId!;
    t.s().newDesign("other");
    expect(t.canUndo(u)).toBe(false);
  });
});
