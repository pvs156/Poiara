/** "A clock that works without wifi": the words around the Wi-Fi answer are no request, and the first reply says what won't work. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mapPromptRules } from "@/ai/mapPrompt";
import { readIntent } from "@/intake/intent";
import { json, load } from "../../c/_load";

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

const NEEDS = "The clock needs Wi-Fi to keep time. Without it, that won't work.";

describe("a sentence that says there is no Wi-Fi", () => {
  it.each([
    "a clock that works without wifi",
    "a clock that runs without wifi",
    "a clock that will run with no wifi",
    "a clock which still works without internet",
    "a clock that works with no wifi at my desk",
    "a clock that still works offline",
  ])("%s: nothing is left out, and the answer is kept", (s) => {
    expect(readIntent(s, mapPromptRules(s))).toMatchObject({ features: ["clock"], unsupported: [], answers: { wifi: "no" } });
  });
  it("what else the clause asks for is still listed", () => {
    const s = "a clock that plays music and works without wifi";
    expect(readIntent(s, mapPromptRules(s)).unsupported).toEqual(["plays music"]);
  });
  it.each(["a clock that works without wifi", "Can you make a clock that runs without wifi?", "Can I build a clock without Wi-Fi?"])("%s: the first reply says that the clock needs it", async (s) => {
    const t = await load();
    await t.send(s);
    expect(t.on()).toEqual(["clock"]);
    expect(t.s().project.unsupported).toEqual([]);
    expect(t.last().text).not.toMatch(/couldn't do|can't build/);
    expect(t.last().text).toContain(NEEDS);
  });
  it("says it under Claude's reply too, and only when something needs Wi-Fi", async () => {
    const t = await load((url) => json({ source: "claude", ...(url === "/api/map" ? { features: ["clock"], unsupported: [], styleId: "pod" } : { reply: "Here is a clock.", edits: [{ kind: "set_features", add: ["clock"], remove: [] }] }) }));
    await t.send("a clock without wifi");
    expect(t.last().text).toBe(`Here is a Rounded cube that shows the time.\n\n${NEEDS}`);
    const face = await load();
    await face.send("an animated face, no wifi here");
    expect(face.last().text).not.toContain("Wi-Fi");
    const online = await load();
    await online.send("a clock");
    expect(online.last().text).not.toContain("Wi-Fi");
  });
});
