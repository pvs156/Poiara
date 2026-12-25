/** Emoji asked for in the chat: they reach the message, and never remove the reminder they are for. */
import { describe, it, expect } from "vitest";
import { mapPromptRules } from "@/ai/mapPrompt";
import { validateBehavior } from "@/behavior/validate";
import { applyEdits, type Edit } from "@/chat/edits";
import { factAnswer, factLines } from "@/chat/facts";
import { planEdits } from "@/chat/plan";
import { messageOf } from "@/behavior/say";
import { newProject, type ProjectDoc } from "@/model/project";

const DAYS = [0, 1, 2, 3, 4, 5, 6];
const at = (time: string) => ({ kind: "at" as const, time, days: DAYS });
const say = (said: string, doc: ProjectDoc = newProject(""), planned: Edit[] = [], by: "claude" | "rules" = "claude") => applyEdits(doc, planEdits(said, doc, planned, by).edits).doc;
const shown = (d: ProjectDoc) => (d.behavior?.rules ?? []).map((r) => `${r.on ? "" : "off "}${r.when.kind === "at" ? r.when.time : r.when.kind} ${messageOf(r)}`);
const features: Edit[] = [{ kind: "set_features", add: ["clock", "face"], remove: [] }];
const start = () => say("A desk clock with a face. Remind me to drink water at 3 pm every day", newProject(""), features);

describe("an emoji for a reminder there is", () => {
  const model = (id?: string): Edit => ({ kind: "set_rule", ...(id ? { id } : {}), on: true, when: at("15:00"), do: [{ kind: "message", text: "💧 Drink water" }] });
  it.each(["At 3 pm show a water drop emoji 💧 with the words Drink water", "At 3 pm show a water drop emoji with the words Drink water", "At 3 pm show 💧 Drink water"])("%s: changes it, whatever the model does", (said) => {
    const doc = start();
    const id = doc.behavior!.rules[0].id;
    for (const planned of [[], [model(id)], [model()], [{ kind: "remove_rule", id } as Edit, model()]]) {
      const next = say(said, doc, planned);
      expect(shown(next)).toEqual(["15:00 💧 Drink water"]);
      expect(next.behavior!.rules[0].do).toContainEqual({ kind: "sound", sound: "alarm" });
    }
  });
  it.each(["Add an emoji to the reminder", "Put a water drop emoji on the reminder"])("%s", (said) => expect(shown(say(said, start(), []))).toEqual(["15:00 💧 Drink water"]));
  it("dropping it still removes it", () => {
    expect(shown(say("Drop the water reminder", start()))).toEqual([]);
    expect(shown(say("Delete the 3 pm reminder", start()))).toEqual([]);
  });
});

describe("an emoji in a new message", () => {
  it.each([
    ["Show Good morning ☀️ at 8 am", "08:00 Good morning ☀️"],
    ["At 8 am show 🌞 Good morning", "08:00 ☀️ Good morning"],
    ["Remind me to stretch at 4 pm with a heart emoji", "16:00 Stretch ❤️"],
    ["Remind me to call mum at 6 pm with an emoji", "18:00 ❤️ Call mum"],
  ])("%s", (said, rule) => expect(shown(say(said, start())).at(-1)).toBe(rule));
  it("in a first description that asks for emoji", () => {
    const d = say("A clock that shows emoji and texts, and reminds me to drink water at 3 pm", newProject(""), features);
    expect(shown(d)).toEqual(["15:00 💧 Drink water"]);
  });
  it("none where none was asked for", () => expect(shown(start())).toEqual(["15:00 Drink water"]));
  it("the model's own emoji are kept, and one the bot can't draw is said", () => {
    const d = say("At 8 am show 🦄 Hello", start());
    expect(shown(d).at(-1)).toBe("08:00 Hello");
    expect(planEdits("At 8 am show 🦄 Hello", start(), [], "claude").notes?.join(" ")).toContain("🦄");
  });
  it("a warning only for what it can't draw", () => {
    const with_ = (text: string) => { const d = start(); return validateBehavior({ ...d, behavior: { rules: [{ ...d.behavior!.rules[0], do: [{ kind: "message", text }] }] } }).map((x) => x.message).join(); };
    expect(with_("💧 Drink ☀️")).toBe("");
    expect(with_("🦄 Hi")).toContain("🦄");
  });
});

it("says truthfully that it shows emoji, and which", () => {
  const doc = start();
  for (const q of ["Can it show emoji?", "Which emojis can it show?"]) expect(factAnswer(q, doc)).toMatch(/💧/);
  expect(factLines(["clock"]).join(" ")).toMatch(/💧/);
});

it.each([
  ["a cute square desk clock", "pod"],
  ["a boxy clock with a face", "pod"],
  ["one solid block that shows the time", "pod"],
  ["a square robot that nods its head", "rounded-cube"],
  ["a rounded cube clock", "rounded-cube"],
  ["a square retro tv", "retro-tv"],
  ["a clock", "rounded-cube"],
])("%s is a %s", (said, style) => {
  expect(mapPromptRules(said).styleId).toBe(style);
  if (style === "pod") expect(say(said, newProject(""), [{ kind: "set_body", styleId: "rounded-cube" }, ...features]).shell.styleId).toBe("pod");
});
it("another body keeps the colour the design has", () => {
  const blue = say("make it blue", start(), [{ kind: "set_color", hex: "#3b82f6" }]);
  expect(say("make it a pod", blue, [{ kind: "set_body", styleId: "pod" }]).shell.params.color).toBe(blue.shell.params.color);
});
