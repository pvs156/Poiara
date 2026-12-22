/** Review round: the path after Undo, questions as a first message, and a design changed while its first message is read. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { CAN_BUILD, TIMER } from "@/intake/clarify";
import { openDraft } from "@/intake/draft";
import { reopenedDraft, savedDraft } from "@/intake/summary";
import { json, load } from "./_load";

type Loaded = Awaited<ReturnType<typeof load>>;
const claude = (map: object, reply: object = { reply: "Sure.", edits: [] }) => (url: string) => json({ ...(url === "/api/map" ? { styleId: "rounded-cube", ...map } : reply), source: "claude" });
/** Saves the card in the chat, as its button does. */
function save(t: Loaded) {
  const m = t.card();
  const r = t.saveRequirements(m.intake!);
  t.useChat.getState().update(t.s().openId, m.id, { intake: savedDraft(m.intake!, t.s().project) });
  return r;
}
const undoLast = (t: Loaded) => t.undo([...t.history()].reverse().find((m) => m.undoId)!.undoId!);
const changeThem = (t: Loaded) => t.change(reopenedDraft(t.card().intake!, t.s().project));

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe("Undo, then Change them", () => {
  it("builds the same bot again: body, name, behaviours, answers and what is left out", async () => {
    const t = await load();
    await t.send("a retro tv to help me focus and play music");
    t.pick("A big clock to keep time in view");
    t.change({ answers: { budgetUsd: 60 } });
    save(t);
    const built = structuredClone(t.s().project);
    undoLast(t);
    expect(t.s().project.parts).toEqual([]);
    changeThem(t);
    expect(t.card().intake).toMatchObject({ stage: "open", unsupported: ["play music"], styleId: "retro-tv" });
    expect(save(t)).toEqual({ status: "applied" });
    const again = t.s().project;
    expect(again.shell).toEqual(built.shell);
    expect(again.prompt).toBe("a retro tv to help me focus and play music");
    expect(again.unsupported).toEqual(["play music"]);
    expect(again.parts).toEqual(built.parts);
    expect(again.intake).toMatchObject({ must: ["clock"], nice: ["face"], budgetUsd: 60 });
  });
  it("an alternative keeps its name", async () => {
    const t = await load();
    await t.send("a lamp");
    t.pick("A desk clock");
    save(t);
    undoLast(t);
    changeThem(t);
    save(t);
    expect(t.s().project).toMatchObject({ prompt: "A desk clock", unsupported: ["a lamp"] });
  });
  it("a bot built at once comes back the same too, even when its card was saved unchanged", async () => {
    const t = await load();
    await t.send("a retro tv clock with a face that plays my Spotify");
    const built = structuredClone(t.s().project);
    t.change({ stage: "open" });
    expect(save(t)).toEqual({ status: "unchanged" });
    undoLast(t);
    changeThem(t);
    expect(save(t)).toEqual({ status: "applied" });
    expect(t.s().project).toMatchObject({ prompt: built.prompt, shell: built.shell, features: built.features, unsupported: ["plays my Spotify"] });
  });
  it("on a design with parts the card shows the design as it is now, not as it was saved", async () => {
    const t = await load();
    await t.send("Help me focus");
    t.pick("A big clock to keep time in view");
    save(t);
    expect(reopenedDraft(t.card().intake!, t.s().project)).toEqual(openDraft());
  });
});

describe("a new sentence after an Undo starts the bot again", () => {
  it('"Help me focus" gets its card, never "can\'t build"', async () => {
    const t = await load();
    await t.send("a clock");
    undoLast(t);
    await t.send("Help me focus");
    expect(t.last().intake).toMatchObject({ stage: "open", why: "ambiguous", topic: "focus" });
    expect(t.history().map((m) => m.text).join(" ")).not.toContain("can't build");
  });
  it("what is left out is stored, the fit line is offered, and the bot takes the new sentence as its name", async () => {
    const t = await load();
    await t.send("Help me focus");
    t.pick("A big clock to keep time in view");
    save(t);
    undoLast(t);
    await t.send("a clock with a face");
    undoLast(t);
    await t.send("A clock that plays my Spotify");
    expect(t.s().project).toMatchObject({ unsupported: ["plays my Spotify"], prompt: "A clock that plays my Spotify" });
    expect(t.history().filter((m) => m.intake).map((m) => m.intake!.stage)).toEqual(["replaced", "replaced", "offer"]);
  });
  it("also when something was asked in between, and after a reload", async () => {
    const t = await load();
    await t.send("a clock");
    await t.send("what does the clock do?");
    undoLast(t);
    const again = await load(undefined, t.storage);
    await again.send("Help me focus");
    expect(again.last().intake).toMatchObject({ why: "ambiguous" });
  });
  it("an answer to Claude's own question still goes to Claude", async () => {
    const t = await load(claude({ features: ["clock"], unsupported: ["plays Spotify"] }, { reply: "What size?", edits: [] }));
    await t.send("a clock, plays Spotify");
    t.fetchMock.mockClear();
    await t.send("medium");
    expect(t.fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/chat"]);
    expect(t.last().intake).toBeUndefined();
    expect(t.s().project).toMatchObject({ prompt: "a clock, plays Spotify", unsupported: ["plays Spotify"] });
  });
});

describe("a question or greeting as the first message", () => {
  it("a question goes to Claude, with nothing mapped, named or built", async () => {
    const t = await load(claude({ features: [], unsupported: [] }, { reply: "Clocks, reminders and faces.", edits: [] }));
    await t.send("What can you build?");
    expect(t.fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/chat"]);
    expect(t.last().text).toBe("Clocks, reminders and faces.");
    expect(t.s().project).toMatchObject({ prompt: "", parts: [], unsupported: [] });
    // and the description that follows is a first message
    t.fetchMock.mockImplementation(() => Promise.reject(new Error("offline")));
    await t.send("A clock that plays my Spotify");
    expect(t.s().project).toMatchObject({ prompt: "A clock that plays my Spotify", unsupported: ["plays my Spotify"] });
    expect(t.last().intake).toMatchObject({ stage: "offer" });
  });
  it.each([
    ["offline", undefined],
    ["the server's rules", () => json({ reply: "x", edits: [], source: "rules" })],
  ])("without Claude (%s) it says what Poiara can build and offers the alternatives", async (_, answer) => {
    const t = await load(answer);
    await t.send("What can you build?");
    expect(t.last().text).toContain(CAN_BUILD);
    expect(t.last().text).not.toContain("can't build");
    expect(t.last().intake).toMatchObject({ stage: "open", why: "unsupported", unsupported: [] });
    expect(t.s().project.prompt).toBe("");
    t.pick("A desk clock");
    save(t);
    expect(t.s().project).toMatchObject({ prompt: "A desk clock", unsupported: [] });
  });
  it.each(["Hello", "help", "make me something fun"])("%s: the alternatives, with nothing quoted, named or left out", async (s) => {
    const t = await load();
    await t.send(s);
    expect(t.last().text).toContain(CAN_BUILD);
    expect(t.last().text).not.toContain("can't build");
    expect(t.last().intake).toMatchObject({ why: "unsupported", unsupported: [] });
    expect(t.s().project.prompt).toBe("");
    expect(t.s().designs[0].name).toBeNull();
  });
  it("a second question leaves one card open, with its answers", async () => {
    const t = await load();
    await t.send("Help me focus");
    t.pick("A big clock to keep time in view");
    await t.send("what does that need?");
    expect(t.history().filter((m) => m.intake)).toHaveLength(1);
    expect(t.card().intake).toMatchObject({ stage: "open", choice: "focus.clock" });
  });
  it("a request asked as a question is read as the thing itself", async () => {
    const t = await load();
    await t.send("Can you build me a lamp?");
    expect(t.last().text).toContain('Poiara can\'t build "a lamp" yet.');
    expect(t.s().project.prompt).toBe("a lamp");
  });
});

describe("an ambiguous sentence with something else in it", () => {
  it("asks Claude for what is left out only: the table still picks the choices", async () => {
    const t = await load(claude({ features: ["clock"], unsupported: ["a gizmo", "help me focus"] }));
    await t.send("a gizmo to help me focus");
    expect(t.fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/map"]);
    expect(t.last().intake).toMatchObject({ why: "ambiguous", topic: "focus", unsupported: ["a gizmo"] });
    expect(t.s().project.parts).toEqual([]);
  });
  it("says what can't be built before it asks", async () => {
    const t = await load();
    await t.send("a morning coffee maker");
    expect(t.last().text).toBe('Poiara can\'t build "a morning coffee maker" yet. There are a few ways to help with your mornings. Which is closest?');
    expect(t.last().intake!.unsupported).toEqual(["a morning coffee maker"]);
  });
  it("a countdown clock builds the clock and lists the timer", async () => {
    const t = await load();
    await t.send("a countdown clock");
    expect(t.on()).toEqual(["clock"]);
    expect(t.s().project.unsupported).toEqual([TIMER]);
  });
});

describe("small things", () => {
  it("parts added while the first message is read are kept, and no card or name lands on them", async () => {
    let release!: () => void;
    const wait = new Promise<void>((r) => (release = r));
    const t = await load(async (url) => (url === "/api/map" ? (await wait, json({ features: [], unsupported: ["a lamp"], styleId: "pod", source: "claude" })) : json({ reply: "ok", edits: [], source: "claude" })));
    const { designWith } = await import("../_kit/docs");
    const sending = t.send("a lamp");
    await vi.waitFor(() => expect(t.fetchMock).toHaveBeenCalled());
    t.s().replace(designWith(["clock"]));
    const mine = structuredClone(t.s().project);
    release();
    await sending;
    expect(t.s().project).toEqual(mine);
    expect(t.history().some((m) => m.intake)).toBe(false);
  });
  it("saving a card nobody changed writes nothing, the first time too", async () => {
    const t = await load();
    await t.send("a clock");
    const before = structuredClone(t.s().project);
    const { designs, rev } = t.s();
    expect(t.saveRequirements(openDraft())).toEqual({ status: "unchanged" });
    expect(t.s().project).toEqual(before);
    expect(t.s().designs).toBe(designs);
    expect(t.s().rev).toBe(rev);
  });
});
