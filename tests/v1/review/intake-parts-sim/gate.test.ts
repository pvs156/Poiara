/** The first message: what Poiara can't build gets the requirements card, whoever read it. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { DEFAULT_SHELL_PARAMS } from "@/model/project";
import { json, load } from "../../c/_load";

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

/** What Claude's reading says, and what its chat reply says. */
const claude = (map: object, reply: object = { reply: "That isn't something I can build.", edits: [] }) => (url: string) => json({ ...(url === "/api/map" ? { styleId: "rounded-cube", ...map } : reply), source: "claude" });

describe("the gate on a first message", () => {
  it.each(["A headphone stand", "a mic stand", "a cute lamp", "a bot that waters my plants on schedule"])("offline, %s: the card with its alternatives, and no parts", async (s) => {
    const t = await load();
    await t.send(s);
    expect(t.s().project.parts).toEqual([]);
    expect(t.last().intake).toMatchObject({ stage: "open", why: "unsupported", unsupported: [s] });
    expect(t.last().text).toContain(`Poiara can't build "${s}" yet.`);
  });
  // The rules read a face, Claude reads that nothing in it can be built.
  const SENTENCE = "a jar for face cream";
  const nothing = { features: [], unsupported: [SENTENCE] };
  it("Claude finds nothing in a sentence the rules thought clear: the card, no parts, no body", async () => {
    const t = await load(claude(nothing));
    await t.send(SENTENCE);
    const p = t.s().project;
    expect(p.parts).toEqual([]);
    expect(p.shell).toEqual({ styleId: "rounded-cube", params: DEFAULT_SHELL_PARAMS });
    expect(p.prompt).toBe(SENTENCE);
    expect(t.history().map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(t.last().intake).toMatchObject({ stage: "open", why: "unsupported", unsupported: [SENTENCE] });
    expect(t.last().text).toContain("You could start from one of these:");
  });
  it("also when the chat can't answer: the rules' own guess is not built over Claude's reading", async () => {
    const t = await load((url) => (url === "/api/map" ? claude(nothing)(url) : Promise.reject(new Error("offline"))));
    await t.send(SENTENCE);
    expect(t.s().project.parts).toEqual([]);
    expect(t.last().intake).toMatchObject({ why: "unsupported" });
  });
  it("what Claude does find is built as before", async () => {
    const t = await load(claude({ features: ["clock"], unsupported: [] }, { reply: "A clock.", edits: [{ kind: "set_features", add: ["clock"], remove: [] }] }));
    await t.send("a clock");
    expect(t.on()).toEqual(["clock"]);
    expect(t.last().intake).toMatchObject({ stage: "offer" });
  });
  it("another bot opened while Claude reads: neither gets a card or a change", async () => {
    let release!: () => void;
    const wait = new Promise<void>((r) => (release = r));
    const t = await load(async (url) => (await wait, claude(nothing)(url)));
    const id = t.s().openId;
    const sending = t.send(SENTENCE);
    await vi.waitFor(() => expect(t.fetchMock).toHaveBeenCalled());
    t.s().newDesign("other");
    release();
    await sending;
    expect(t.s().project).toMatchObject({ prompt: "other", parts: [] });
    expect(t.useChat.getState().byDesign[id].some((m) => m.intake)).toBe(false);
  });
});

describe("what is left out of a bot that is built", () => {
  it.each([
    ["A bluetooth speaker", "bluetooth"],
    ["battery powered clock", "battery powered"],
  ])("offline, %s: the reply says so and the design keeps it", async (s, missing) => {
    const t = await load();
    await t.send(s);
    expect(t.s().project.parts.length).toBeGreaterThan(0);
    expect(t.s().project.unsupported).toEqual([missing]);
    expect(t.last().text).toContain(`I can't build "${missing}" yet, so that is left out.`);
  });
});
