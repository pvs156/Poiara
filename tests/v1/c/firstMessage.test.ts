/** The first message of an empty design: stopped by the requirements card, or built at once. And saving the card. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { STYLES } from "@/geometry/styles";
import { DEFAULT_SHELL_PARAMS } from "@/model/project";
import { STARTERS } from "@/ui/workspace/ChatPanel";
import type { IntakeDraft } from "@/intake/draft";

const checkpoints = vi.hoisted(() => [] as unknown[][]);
vi.mock("@/stores/checkpoint", () => ({ checkpoint: (...a: unknown[]) => (checkpoints.push(a), "v1"), restoreVersion: () => false }));

function fakeStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}
type Answer = (url: string) => Promise<Response> | Response;
const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { "content-type": "application/json" } });

async function load(answer: Answer = () => Promise.reject(new Error("offline")), storage = fakeStorage()) {
  vi.resetModules();
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("navigator", { language: "en-US" });
  const fetchMock = vi.fn(async (url: string) => answer(url));
  vi.stubGlobal("fetch", fetchMock);
  const { send } = await import("@/ui/workspace/ChatPanel");
  const chat = await import("@/chat/send");
  const { useProject } = await import("@/model/store");
  const { useChat } = await import("@/chat/store");
  const { pickChoice, choicesOf } = await import("@/intake/summary");
  const s = () => useProject.getState();
  const history = () => useChat.getState().byDesign[s().openId] ?? [];
  const last = () => history()[history().length - 1];
  const card = () => [...history()].reverse().find((m) => m.intake)!;
  const change = (patch: Partial<IntakeDraft>) => useChat.getState().update(s().openId, card().id, { intake: { ...card().intake!, ...patch } });
  const pick = (label: string) => change(pickChoice(card().intake!, choicesOf(card().intake!).find((c) => c.label === label)!.id));
  const on = () => s().project.features.filter((f) => f.enabled).map((f) => f.id);
  return { send, ...chat, useProject, useChat, s, history, last, card, change, pick, on, fetchMock, storage };
}

beforeEach(() => {
  vi.unstubAllGlobals();
  checkpoints.length = 0;
});
afterEach(() => vi.unstubAllGlobals());

describe("the gate", () => {
  it('"Help me focus": a card, and no parts, body or name; nothing is sent to the server', async () => {
    const t = await load();
    await t.send("Help me focus");
    const p = t.s().project;
    expect(p.parts).toEqual([]);
    expect(p.shell).toEqual({ styleId: "rounded-cube", params: DEFAULT_SHELL_PARAMS });
    expect(p.prompt).toBe("");
    expect(t.s().designs[0].name).toBeNull();
    expect(t.history().map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(t.last().intake).toMatchObject({ stage: "open", why: "ambiguous", topic: "focus" });
    expect(t.fetchMock).not.toHaveBeenCalled();
  });
  it('"A plant pot that waters itself": an explanation, no parts and no body', async () => {
    const t = await load();
    await t.send("A plant pot that waters itself");
    expect(t.s().project.parts).toEqual([]);
    expect(t.s().project.shell.params).toEqual(DEFAULT_SHELL_PARAMS);
    expect(t.last().text).toContain('Poiara can\'t build "A plant pot that waters itself" yet.');
    expect(t.last().intake).toMatchObject({ why: "unsupported", unsupported: ["A plant pot that waters itself"] });
  });
  it("Claude finding a feature the rules missed builds it; Claude finding none stops it", async () => {
    const found = await load((url) => (url === "/api/map" ? json({ features: ["face"], unsupported: [], styleId: "pod", source: "claude" }) : json({ reply: "A face.", edits: [{ kind: "set_body", styleId: "pod" }, { kind: "set_features", add: ["face"], remove: [] }], source: "claude" })));
    await found.send("someone to grin at me all day");
    expect(found.on()).toEqual(["face"]);
    const none = await load((url) => (url === "/api/map" ? json({ features: [], unsupported: ["someone to grin at me"], styleId: "pod", source: "claude" }) : json({ reply: "x", edits: [], source: "claude" })));
    await none.send("someone to grin at me all day");
    expect(none.last().intake).toMatchObject({ why: "unsupported", unsupported: ["someone to grin at me"] });
    expect(none.fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/map"]);
  });
  it("a nonsense answer from /api/map falls back to the rules", async () => {
    const t = await load(() => json({ features: ["teleport"] }));
    await t.send("a lamp");
    expect(t.last().intake).toMatchObject({ why: "unsupported", unsupported: ["a lamp"] });
  });
  it("describing it differently replaces the card, and a clear sentence then builds as a first message does", async () => {
    const t = await load();
    await t.send("Help me focus");
    await t.send("a lamp");
    expect(t.history().filter((m) => m.intake).map((m) => m.intake!.stage)).toEqual(["replaced", "open"]);
    await t.send("a clock with a face");
    expect(t.on()).toEqual(["clock", "face"]);
    expect(t.s().project.shell.params.width).toBe(STYLES["rounded-cube"].defaults.width);
    expect(t.s().project.prompt).toBe("a clock with a face");
    expect(t.history().filter((m) => m.intake).map((m) => m.intake!.stage)).toEqual(["replaced", "replaced", "offer"]);
  });
  it("opening another bot while the first message is being read changes neither", async () => {
    let release!: () => void;
    const wait = new Promise<void>((r) => (release = r));
    const t = await load(async (url) => (url === "/api/map" ? (await wait, json({ features: ["face"], unsupported: [], styleId: "pod", source: "claude" })) : json({ reply: "x", edits: [], source: "claude" })));
    const id = t.s().openId;
    const sending = t.send("someone to grin at me");
    await vi.waitFor(() => expect(t.fetchMock).toHaveBeenCalled());
    t.s().newDesign("other");
    release();
    await sending;
    expect(t.s().project.prompt).toBe("other");
    expect(t.s().project.parts).toEqual([]);
    const said = t.useChat.getState().byDesign[id];
    expect(said[said.length - 1].text).toMatch(/opened another bot/);
    t.s().open(id);
    t.fetchMock.mockImplementation(() => Promise.reject(new Error("offline")));
    await t.send("a clock");
    expect(t.on()).toEqual(["clock"]);
  });
});

describe("a clear first message", () => {
  it.each(STARTERS)("builds at once: %s", async (sentence) => {
    const t = await load();
    await t.send(sentence);
    expect(t.s().project.parts.length).toBeGreaterThan(0);
    expect(t.s().project.unsupported).toEqual([]);
    expect(t.last().undoId).toBeTruthy();
    expect(t.last().intake).toEqual({ stage: "offer", why: "fit", marks: {}, answers: {} });
  });
  it('"A clock that plays my Spotify" builds the clock, stores the Spotify clause, and keeps Undo', async () => {
    const t = await load();
    await t.send("A clock that plays my Spotify");
    expect(t.on()).toEqual(["clock"]);
    expect(t.s().project.unsupported).toEqual(["plays my Spotify"]);
    expect(t.canUndo(t.last().undoId!)).toBe(true);
    t.undo(t.last().undoId!);
    expect(t.s().project.parts).toEqual([]);
    expect(t.s().project.unsupported).toEqual([]);
  });
  it("stores what the sentence already answers, without asking anything", async () => {
    const t = await load();
    await t.send("A clock for under $40, no Wi-Fi at my desk");
    expect(t.s().project.intake).toEqual({ budgetUsd: 40, wifi: "no" });
    expect(t.s().project.unsupported).toEqual([]);
    expect(t.s().project.parts.length).toBeGreaterThan(0);
  });
  it("stores Claude's unsupported list even when the reply changes nothing, and offers no card without parts", async () => {
    const t = await load((url) => (url === "/api/map" ? json({ features: ["clock"], unsupported: ["plays Spotify"], styleId: "pod", source: "claude" }) : json({ reply: "What size?", edits: [], source: "claude" })));
    await t.send("a clock, plays Spotify");
    expect(t.s().project.unsupported).toEqual(["plays Spotify"]);
    expect(t.last().intake).toBeUndefined();
  });
  it("later messages never add a card", async () => {
    const t = await load();
    await t.send("a clock");
    await t.send("help me focus");
    expect(t.last().intake).toBeUndefined();
    expect(t.history().filter((m) => m.intake)).toHaveLength(1);
  });
  it("a design that already has parts is never asked, even on its first chat message", async () => {
    const t = await load();
    const { designWith } = await import("../_kit/docs");
    t.s().replace(designWith(["clock"]));
    await t.send("help me focus");
    expect(t.history().some((m) => m.intake)).toBe(false);
    expect(t.on()).toEqual(["clock"]);
  });
  it("a later message on an emptied design explains what can't be built instead of the offline answer", async () => {
    const t = await load();
    await t.send("a clock");
    t.undo(t.last().undoId!);
    await t.send("a lamp");
    expect(t.last().text).toContain('Poiara can\'t build "a lamp" yet.');
    expect(t.s().project.parts).toEqual([]);
  });
});

describe("saving the card", () => {
  it("Choose parts applies the body and the features, stores the answers and what is left out, and can be undone", async () => {
    const t = await load();
    await t.send("a retro tv to help me focus and play music");
    t.pick("A big clock to keep time in view");
    t.change({ answers: { budgetUsd: 60, skill: "unknown" } });
    expect(t.saveRequirements(t.card().intake!)).toEqual({ status: "applied" });
    const p = t.s().project;
    expect(t.on()).toEqual(["clock", "face"]);
    expect(p.shell).toEqual({ styleId: "retro-tv", params: STYLES["retro-tv"].defaults });
    expect(p.prompt).toBe("a retro tv to help me focus and play music");
    expect(p.unsupported).toEqual(["play music"]);
    expect(p.intake).toMatchObject({ must: ["clock"], nice: ["face"], choice: "A big clock to keep time in view", budgetUsd: 60, skill: "unknown", confirmedAt: expect.any(String) });
    expect(checkpoints).toEqual([]);
    expect(t.last().notes).toEqual(expect.arrayContaining(["added Show the time", "added Animated face"]));
    t.undo(t.last().undoId!);
    expect(t.s().project.parts).toEqual([]);
    expect(t.s().project.unsupported).toEqual([]);
    expect(t.s().project.prompt).toBe("");
    // the answers stay, so nothing is asked twice
    expect(t.s().project.intake!.budgetUsd).toBe(60);
  });
  it("after hand edits, saving unchanged answers changes nothing at all", async () => {
    const t = await load();
    await t.send("a clock with a face");
    const { openDraft } = await import("@/intake/draft");
    expect(t.saveRequirements({ ...openDraft(), answers: { budgetUsd: 60 } })).toEqual({ status: "saved" });
    const shell = t.s().project.shell;
    t.s().set({ shell: { ...shell, params: { ...shell.params, width: 131, color: "#112233" } } });
    const before = structuredClone(t.s().project);
    const { rev, designs } = t.s();
    const said = t.history().length;
    expect(t.saveRequirements(openDraft())).toEqual({ status: "unchanged" });
    expect(t.saveRequirements({ ...openDraft(), answers: { budgetUsd: 60 }, marks: { face: "must" } })).toEqual({ status: "unchanged" });
    expect(t.s().project).toEqual(before);
    expect(t.s().rev).toBe(rev);
    expect(t.s().designs).toBe(designs);
    expect(t.history()).toHaveLength(said);
    expect(checkpoints).toEqual([]);
  });
  it("changed answers alone don't bump rev, so the chat's Undo stays", async () => {
    const t = await load();
    await t.send("a clock with a face");
    const undoId = t.last().undoId!;
    const { rev } = t.s();
    const { openDraft } = await import("@/intake/draft");
    expect(t.saveRequirements({ ...openDraft(), marks: { face: "nice" }, answers: { wifi: "yes" } })).toEqual({ status: "saved" });
    expect(t.s().project.intake).toMatchObject({ must: ["clock"], nice: ["face"], wifi: "yes" });
    expect(t.s().rev).toBe(rev);
    expect(t.canUndo(undoId)).toBe(true);
  });
  it("a changed behaviour on a design with parts takes a checkpoint first and keeps the hand edits", async () => {
    const t = await load();
    await t.send("a clock with a face");
    const shell = t.s().project.shell;
    t.s().set({ shell: { ...shell, params: { ...shell.params, width: 131, color: "#112233" } } });
    const { openDraft } = await import("@/intake/draft");
    expect(t.saveRequirements({ ...openDraft(), marks: { "alarm-sound": "nice" } })).toEqual({ status: "applied" });
    expect(checkpoints).toEqual([["before-regeneration", "Before changing the requirements"]]);
    expect(t.on()).toEqual(["clock", "face", "alarm-sound"]);
    expect(t.s().project.shell.params).toMatchObject({ width: 131, color: "#112233" });
  });
  it("a built design is asked first: No keeps the design and the new answers, Yes changes it", async () => {
    const t = await load();
    await t.send("a clock with a face");
    t.s().set({ installedAt: "2026-12-20T00:00:00.000Z" });
    const { openDraft } = await import("@/intake/draft");
    const draft: IntakeDraft = { ...openDraft(), marks: { "alarm-sound": "must" }, answers: { budgetUsd: 80 } };
    const parts = structuredClone(t.s().project.parts);
    expect(t.saveRequirements(draft)).toEqual({ status: "asked" });
    expect(t.last().text).toBe(t.BUILT_CONFIRM);
    expect(t.s().project.parts).toEqual(parts);
    expect(t.s().project.intake).toMatchObject({ budgetUsd: 80, must: ["clock", "face"] });
    expect(checkpoints).toEqual([]);
    t.confirmPending(t.last().id, false);
    expect(t.s().project.parts).toEqual(parts);

    t.saveRequirements(draft);
    t.confirmPending(t.last().id, true);
    expect(t.on()).toContain("alarm-sound");
    expect(t.s().project.intake!.must).toContain("alarm-sound");
    expect(checkpoints).toHaveLength(1);
  });
  it("a refused change says why and saves nothing", async () => {
    const t = await load();
    await t.send("a clock");
    const { openDraft } = await import("@/intake/draft");
    const budgets = await import("@/derive/budgets");
    const spy = vi.spyOn(budgets, "budgetIssues").mockReturnValue(["This draws more than a 3A adapter can give."]);
    const before = structuredClone(t.s().project);
    expect(t.saveRequirements({ ...openDraft(), marks: { nod: "must" }, answers: { wifi: "no" } })).toEqual({ status: "refused", reasons: ["This draws more than a 3A adapter can give."] });
    expect(t.s().project).toEqual(before);
    spy.mockRestore();
  });
  it("an alternative names the design after what it is", async () => {
    const t = await load();
    await t.send("A plant pot that waters itself");
    t.pick("A reminder bot");
    t.saveRequirements(t.card().intake!);
    expect(t.s().project.prompt).toBe("A reminder bot");
    expect(t.s().project.unsupported).toEqual(["A plant pot that waters itself"]);
    expect(t.on()).toContain("reminders");
  });
});

describe("reload and old data", () => {
  it("a half-answered card is still there after a reload", async () => {
    const t = await load();
    await t.send("Help me focus");
    t.pick("A big clock to keep time in view");
    t.change({ answers: { budgetUsd: 40, wifi: "unknown" } });
    const was = t.card().intake;
    const again = await load(undefined, t.storage);
    expect(again.card().intake).toEqual(was);
    expect(again.s().project.parts).toEqual([]);
  });
  it("a bad stored intake is dropped and the design still loads", async () => {
    const t = await load();
    await t.send("a clock");
    const saved = JSON.parse(t.storage.getItem("poiara.designs.v1")!);
    saved.state.designs[0].doc.intake = { must: ["teleport"], budgetUsd: "lots" };
    t.storage.setItem("poiara.designs.v1", JSON.stringify(saved));
    const again = await load(undefined, t.storage);
    expect(again.s().project.intake).toBeUndefined();
    expect(again.on()).toEqual(["clock"]);
  });
  it("an intake-only patch does not bump rev", async () => {
    const t = await load();
    const { rev } = t.s();
    t.s().set({ intake: { budgetUsd: 40 } });
    expect(t.s().rev).toBe(rev);
  });
});
