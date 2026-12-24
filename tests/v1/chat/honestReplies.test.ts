/** Replies a first-time visitor found wrong, half-answered or missing a warning. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { chatRules } from "@/chat/rules";
import { applyEdits, type Edit } from "@/chat/edits";
import { designWith } from "../_kit/docs";
import { json, load } from "../c/_load";

vi.mock("@/stores/checkpoint", () => ({ checkpoint: () => "v1", restoreVersion: () => false }));
beforeEach(() => vi.unstubAllGlobals());

const doc = designWith(["clock", "face"], "rounded-cube");
const reply = (q: string) => chatRules(q, doc).reply;

describe("two questions in one message", () => {
  it("both are answered", () => {
    expect(reply("How much will this cost me and do I have to solder?")).toMatch(/parts for this one come to about \$\d+.*solder/i);
    expect(reply("How big is it and does it need Wi-Fi?")).toMatch(/cm wide.*needs Wi-Fi/);
    expect(reply("Does it need Wi-Fi? How much does it cost?")).toMatch(/needs Wi-Fi.*about \$/);
  });
  it("one question is answered once, and about what it asks", () => {
    expect(reply("How much does it cost and is it expensive?").match(/about \$/g)).toHaveLength(1);
    expect(reply("Is my data private and safe?")).not.toMatch(/charger/);
    expect(reply("Is my data private and is it safe?")).not.toMatch(/charger/);
  });
});

describe("what it can't do", () => {
  it.each(["Can it follow me around the room and bring me coffee?", "make it follow me around", "Can it fly?", "could it walk to the kitchen"])("%s: a plain no", (q) => {
    expect(reply(q)).toMatch(/^No, it can't move around/);
    expect(chatRules(q, doc).edits).toEqual([]);
  });
  it.each(["How do I clean it?", "What does it bring to my desk?"])("%s is not read as one of those", (q) => expect(reply(q)).not.toMatch(/^No,/));
});

describe("a reminder without a time", () => {
  it.each(["remind me to take my pills", "she likes cats and it should tell her when to go to bed"])("%s: asks for the time", (q) => expect(reply(q)).toMatch(/What time\?/));
  it("not when there is one", () => expect(reply("remind me to stretch at 3 pm")).not.toMatch(/What time\?/));
});

describe("a bigger body that parts made bigger still", () => {
  const { width } = doc.shell.params;
  const size = (value: number): Edit => ({ kind: "set_size", param: "width", value });
  const speak: Edit = { kind: "set_features", add: ["speech", "voice"], remove: [] };
  it("is not called as small as it goes", () => {
    const r = applyEdits(doc, [speak, size(width + 1)]);
    expect(r.doc.shell.params.width).toBeGreaterThan(width + 1);
    expect(r.because.join(" ")).not.toMatch(/as small as/);
  });
  it("one asked to be smaller still says why it stopped", () => expect(applyEdits(doc, [size(1)]).because.join(" ")).toMatch(/as small as the parts inside allow/));
});

describe("medicine", () => {
  const at = (text: string): Edit => ({ kind: "set_rule", on: true, when: { kind: "at", time: "21:00", days: [0, 1, 2, 3, 4, 5, 6] }, do: [{ kind: "message", text }] });
  const WARNS = /Don't rely on it alone for medicine/g;
  const start = async (say: string, edits: Edit[]) => {
    let now = edits;
    const t = await load((url) => (url === "/api/map" ? json({ source: "claude", features: ["clock"], unsupported: [], styleId: "rounded-cube" }) : json({ source: "claude", reply: "Done.", edits: now })));
    await t.send(say);
    return { t, next: async (s: string, e: Edit[]) => ((now = e), await t.send(s), t.last().text) };
  };
  const clock: Edit = { kind: "set_features", add: ["clock"], remove: [] };
  it("the first design warns, once", async () => {
    const { t } = await start("Remind me to take my medicine every day at 9 pm", [clock, at("Take your medicine")]);
    expect(t.last().text.match(WARNS)).toHaveLength(1);
  });
  it("without the AI too", async () => {
    const t = await load();
    await t.send("Remind me to take my medicine every day at 9 pm");
    expect(t.history().map((m) => m.text).join(" ").match(WARNS)).toHaveLength(1);
  });
  it("one added later warns, and a change that is not about it doesn't repeat it", async () => {
    const { t, next } = await start("a clock", [clock]);
    expect(t.last().text).not.toMatch(WARNS);
    expect(await next("remind me to take my pills at 9 pm", [at("Take your pills")])).toMatch(WARNS);
    expect(await next("make it blue", [{ kind: "set_color", hex: "#3b82f6" }])).not.toMatch(WARNS);
  });
  it("other reminders don't", async () => {
    const { t } = await start("remind me to stretch at 9 pm", [clock, at("Stretch")]);
    expect(t.last().text).not.toMatch(WARNS);
  });
});
