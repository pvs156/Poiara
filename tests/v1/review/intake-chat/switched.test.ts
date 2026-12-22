/** Another design is opened while the chat's answer is on its way: the first one never claims a change it did not get. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { designWith } from "../../_kit/docs";
import { json, load } from "../../c/_load";

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe("another design is opened before the reply arrives", () => {
  /** Sends `text`, opens a template while /api/chat is held open, then lets this reply through. */
  async function switchDuring(text: string, reply: object, start?: ReturnType<typeof designWith>) {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const t = await load(async (url) => (url === "/api/chat" ? (await held, json({ ...reply, source: "claude" })) : json({ features: ["clock"], unsupported: [], styleId: "pod", source: "claude" })));
    if (start) t.s().replace(start);
    const id = t.s().openId;
    const sending = t.send(text);
    await vi.waitFor(() => expect(t.fetchMock.mock.calls.map((c) => c[0])).toContain("/api/chat"));
    const { openTemplate } = await import("@/ui/library/openTemplate");
    const { getTemplate } = await import("@/catalog/templates");
    openTemplate(getTemplate("desk-clock")!, "bot");
    const other = t.s().project;
    release();
    await sending;
    expect(t.s().project).toEqual(other);
    t.s().open(id);
    return t;
  }
  const BUILT = { reply: "I built you a clock on a Pod.", edits: [{ kind: "set_features", add: ["clock"], remove: [] }] };

  it("the first design says that nothing was built, not that it was", async () => {
    const t = await switchDuring("a pod clock", BUILT);
    expect(t.s().project.parts).toEqual([]);
    expect(t.last().text).toBe("You opened another bot before I could start this one. Send your message again.");
    await t.send("a pod clock");
    expect(t.on()).toEqual(["clock"]);
  });
  it("on a design with parts it says that nothing was changed", async () => {
    const t = await switchDuring("add a face", { reply: "Added a face.", edits: [{ kind: "set_features", add: ["face"], remove: [] }] }, designWith(["clock"]));
    expect(t.on()).toEqual(["clock"]);
    expect(t.last().text).toBe("You opened another bot before I could change this one. Send your message again.");
  });
  it("an answer that changes nothing is kept as it is", async () => {
    const t = await switchDuring("why is it so wide?", { reply: "The screen needs the room.", edits: [] }, designWith(["clock"]));
    expect(t.last().text).toBe("The screen needs the room.");
  });
});
