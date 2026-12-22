// @vitest-environment jsdom
/** A deleted rule comes back once, whichever Undo is used: the Behavior tab's own, or the design history's. */
import { afterEach, it, expect } from "vitest";
import { hydrationReminder } from "@/behavior/preset";
import { useProject } from "@/model/store";
import type { Rule } from "@/model/v1/behavior";
import { BehaviorTab } from "@/ui/behavior/BehaviorTab";
import { designWith } from "../../_kit/docs";
import { change, click, mount, type Mounted } from "../../_kit/render";
import { openDesign } from "../../_kit/screens";

let m: Mounted | null = null;
afterEach(async () => {
  await m?.unmount();
  m = null;
});
const rules = () => useProject.getState().project.behavior?.rules ?? [];
const ids = () => rules().map((r) => r.id);
const button = (name: string) => [...m!.host.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name);
const greet: Rule = { id: "greet", on: true, when: { kind: "startup" }, do: [{ kind: "message", text: "Hello" }] };
/** What the design history's Undo does: the rules are what they were. */
const putBack = (before: Rule[]) => change(() => useProject.getState().set({ behavior: { rules: before } }));

async function deleteFirst() {
  openDesign({ ...designWith(["clock", "reminders", "alarm-sound", "dismiss-button"], "pod"), behavior: { rules: [hydrationReminder("water"), greet] } }, "behavior");
  m = await mount(<BehaviorTab onGo={() => {}} />);
  const before = rules();
  await click(button("Delete rule 1"));
  expect(ids()).toEqual(["greet"]);
  return before;
}

it("the tab's Undo goes away when the rule is back by the design history", async () => {
  await putBack(await deleteFirst());
  expect(ids()).toEqual(["water", "greet"]);
  expect(m!.host.textContent).not.toContain("Rule deleted.");
  expect(button("Undo")).toBeUndefined();
});
it("pressed in the same moment, it does not add the rule again", async () => {
  const before = await deleteFirst();
  const undo = button("Undo")!;
  await change(() => {
    useProject.getState().set({ behavior: { rules: before } });
    undo.click();
  });
  expect(ids()).toEqual(["water", "greet"]);
});
it("on its own it still puts the rule back where it was", async () => {
  await deleteFirst();
  await click(button("Undo"));
  expect(ids()).toEqual(["water", "greet"]);
  expect(button("Undo")).toBeUndefined();
});
