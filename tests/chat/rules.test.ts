import { describe, it, expect } from "vitest";
import { newProject, type ProjectDoc } from "@/model/project";
import { STYLES } from "@/geometry/styles";
import { deriveFor } from "@/derive/design";
import { designWith } from "../v1/_kit/docs";
import { chatRules, OFFLINE_ANSWER, OFFLINE_QUESTION } from "@/chat/rules";
import { EditSchema } from "@/chat/edits";

const classic = (): ProjectDoc => {
  const d = newProject("desk bot");
  const s: ProjectDoc = { ...d, shell: { styleId: "rounded-cube", params: { ...STYLES["rounded-cube"].defaults } } };
  return { ...s, ...deriveFor(s, ["clock", "face", "nod"], "rounded-cube").patch };
};
const P = () => classic().shell.params;

describe("chatRules on a design with parts", () => {
  it("says the offline answer verbatim", () => {
    expect(OFFLINE_ANSWER).toBe("I didn't get that one. Try it in other words, such as \"make it blue\", \"add a face\" or \"remind me to stretch at 3 pm\".");
    expect(OFFLINE_QUESTION).toBe("I can't answer that one right now. Ask me about the cost, the parts, the size, printing, power, Wi-Fi or building it.");
  });

  it("adds and removes features", () => {
    expect(chatRules("add a speaker", classic()).edits).toEqual([{ kind: "set_features", add: ["speech"], remove: [] }]);
    expect(chatRules("no nodding", classic()).edits).toEqual([{ kind: "set_features", add: [], remove: ["nod"] }]);
    expect(chatRules("remove the nod", classic()).edits).toEqual([{ kind: "set_features", add: [], remove: ["nod"] }]);
  });

  it("switches body", () => {
    expect(chatRules("make it a retro tv", classic()).edits).toEqual([{ kind: "set_body", styleId: "retro-tv" }]);
    expect(chatRules("switch to pod", classic()).edits).toEqual([{ kind: "set_body", styleId: "pod" }]);
    expect(chatRules("classic", classic()).edits).toEqual([{ kind: "set_body", styleId: "rounded-cube" }]);
  });

  it("resizes from the current values", () => {
    const p = P();
    const size = (param: string, value: number) => ({ kind: "set_size", param, value });
    expect(chatRules("wider", classic()).edits).toEqual([size("width", p.width + 5)]);
    expect(chatRules("narrower", classic()).edits).toEqual([size("width", p.width - 5)]);
    expect(chatRules("taller", classic()).edits).toEqual([size("height", p.height + 5)]);
    expect(chatRules("shorter", classic()).edits).toEqual([size("height", p.height - 5)]);
    expect(chatRules("deeper", classic()).edits).toEqual([size("depth", p.depth + 5)]);
    expect(chatRules("bigger", classic()).edits).toEqual([size("width", p.width + 5), size("depth", p.depth + 5), size("height", p.height + 5)]);
    expect(chatRules("smaller", classic()).edits).toEqual([size("width", p.width - 5), size("depth", p.depth - 5), size("height", p.height - 5)]);
  });

  it("sets a named colour", () => {
    expect(chatRules("blue", classic()).edits).toEqual([{ kind: "set_color", hex: "#3b82f6" }]);
    for (const c of ["red", "orange", "yellow", "green", "purple", "pink", "white", "black", "grey"])
      expect(chatRules(`make it ${c}`, classic()).edits).toHaveLength(1);
  });

  it("renames, keeping the person's capitals", () => {
    expect(chatRules("call it Desk Buddy", classic()).edits).toEqual([{ kind: "rename", name: "Desk Buddy" }]);
    expect(chatRules("call it Blue Wider!", classic()).edits).toEqual([{ kind: "rename", name: "Blue Wider" }]);
  });

  it("answers questions with the offline answer and no edits", () => {
    const r = chatRules("what does the servo do?", classic());
    expect(r.edits).toEqual([]);
    expect(r.reply).toBe(OFFLINE_QUESTION);
    expect(r.source).toBe("rules");
    expect(chatRules("what does the speaker do?", classic()).edits).toEqual([]);
    expect(chatRules("blah blah", classic()).reply).toBe(OFFLINE_ANSWER);
  });

  it("only emits edits that pass the schema, and the reply says what changed", () => {
    for (const m of ["add a speaker", "bigger", "blue", "call it X", "switch to pod"]) {
      const r = chatRules(m, classic());
      for (const e of r.edits) expect(EditSchema.safeParse(e).success).toBe(true);
      expect(r.reply).not.toBe(OFFLINE_ANSWER);
    }
  });
});

describe("chatRules does not change what was not asked", () => {
  const only = (m: string) => chatRules(m, classic()).edits;
  const speaker = (m: string) => only(m).flatMap((e) => (e.kind === "set_features" ? e.add : []));
  it("reads negations as removals", () => {
    expect(only("I don't want the nod")).toEqual([{ kind: "set_features", add: [], remove: ["nod"] }]);
    expect(speaker("don't add a speaker")).toEqual([]);
    expect(only("don't add a speaker")).toEqual([{ kind: "set_features", add: [], remove: ["speech"] }]);
    expect(only("get rid of the nod")).toEqual([{ kind: "set_features", add: [], remove: ["nod"] }]);
  });
  it("switches body only when asked to", () => {
    for (const m of ["remove the pod", "no tv", "add a pod"]) expect(only(m).some((e) => e.kind === "set_body")).toBe(false);
    expect(only("make the tv bigger").map((e) => e.kind)).toEqual(["set_size", "set_size", "set_size"]);
    expect(only("pod")).toEqual([{ kind: "set_body", styleId: "pod" }]);
    expect(only("switch to pod")).toEqual([{ kind: "set_body", styleId: "pod" }]);
  });
  it("recolours only when asked to", () => {
    for (const m of ["remove the black screen", "add a green led"]) expect(only(m).some((e) => e.kind === "set_color")).toBe(false);
    expect(only("make it blue")).toEqual([{ kind: "set_color", hex: "#3b82f6" }]);
    expect(only("blue")).toEqual([{ kind: "set_color", hex: "#3b82f6" }]);
  });
  it("carries the verb to the next clause", () => {
    const f = only("add a clock and a speaker")[0];
    expect(f.kind === "set_features" && f.add).toEqual(expect.arrayContaining(["clock", "speech"]));
  });
});

describe("chatRules on an empty design", () => {
  it("never emits an empty set_features when nothing matched", () => {
    const r = chatRules("a robot", newProject("x"));
    expect(r.edits.some((e) => e.kind === "set_features" && !e.add.length && !e.remove.length)).toBe(false);
    expect(r.edits).toEqual([{ kind: "set_body", styleId: "rounded-cube" }]);
  });

  it("maps the first message to a body and features", () => {
    const r = chatRules("a retro tv clock that beeps", newProject("x"));
    expect(r.edits[0]).toEqual({ kind: "set_body", styleId: "retro-tv" });
    const f = r.edits[1];
    expect(f.kind).toBe("set_features");
    if (f.kind === "set_features") expect(f.add).toEqual(expect.arrayContaining(["clock", "alarm-sound"]));
    expect(r.reply).toMatch(/Retro TV/);
    expect(r.reply).toMatch(/show the time/i);
  });
});

describe("a reminder whose own words say off, drop or don't", () => {
  const removed = (m: string) => chatRules(m, designWith(["clock", "face", "reminders", "alarm-sound"])).edits.flatMap((e) => (e.kind === "set_features" ? e.remove : []));
  it.each(["remind me to turn off the lights at 11 pm", "remind me to drop the kids at 8 am", "remind me to turn off the alarm at 9 am", "say don't forget your keys at 8 am"])("takes no feature away: %s", (m) => expect(removed(m)).toEqual([]));
  it("still takes away what is named beside it", () => expect(removed("remove the face and remind me to stretch at 3 pm")).toEqual(["face"]));
  it("still turns reminders off when that is what is asked", () => expect(removed("turn off the reminders")).toEqual(["reminders"]));
  it("doesn't talk about batteries when somebody wants to be reminded to charge a phone", () => expect(chatRules("remind me to charge my phone", designWith(["clock", "reminders"])).reply).not.toMatch(/battery/));
});
