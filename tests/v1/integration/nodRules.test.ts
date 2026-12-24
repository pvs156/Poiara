/** Nodding can leave a design by its body, its box, the chat or the Check tab. Its rules go on doing the rest either way. */
import { describe, expect, it } from "vitest";
import { applyEdits } from "@/chat/edits";
import { deriveFor, restyle } from "@/derive/design";
import { runChecks } from "@/feasibility/registry";
import { ruleErrors } from "@/behavior/rules";
import type { ProjectDoc } from "@/model/project";
import { designWith } from "../_kit/docs";

const base = designWith(["clock", "face", "nod", "reminders", "alarm-sound"]);
const doc = { ...base, behavior: { rules: [{ id: "r", on: true, when: { kind: "at", time: "16:00", days: [1, 2, 3, 4, 5] }, do: [{ kind: "message", text: "Stretch" }, { kind: "nod" }] }] } } as unknown as ProjectDoc;
const still = doc.features.filter((f) => f.enabled && f.id !== "nod").map((f) => f.id);
const fix = runChecks({ doc, designName: "Bot", fitIssues: [], pinError: null, inventory: [], pieces: null }).find((c) => c.id === "f.assembly")!.fix!;

describe.each<[string, () => ProjectDoc]>([
  ["the body becomes a Pod", () => ({ ...doc, ...restyle(doc, "pod").patch })],
  ["the box is unticked", () => ({ ...doc, ...deriveFor(doc, still, doc.shell.styleId).patch })],
  ["the chat changes the body", () => applyEdits(doc, [{ kind: "set_body", styleId: "pod" }]).doc],
  ["the chat takes it off", () => applyEdits(doc, [{ kind: "set_features", add: [], remove: ["nod"] }]).doc],
  ["Continue without nodding", () => ({ ...doc, ...fix.patch!(doc) })],
])("%s", (_n, change) => {
  it("keeps the reminder, without its nod", () => {
    const after = change();
    expect(after.behavior!.rules[0].do).toEqual([{ kind: "message", text: "Stretch" }]);
    expect(ruleErrors(after)).toEqual([]);
  });
});
it("a body that nods keeps the nod", () => expect(restyle(doc, "retro-tv").patch.behavior).toBeUndefined());
