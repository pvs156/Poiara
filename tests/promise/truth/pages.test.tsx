// @vitest-environment jsdom
/** The Check tab, the Export page and the install step show one status, with the risks beside the button. */
import { afterEach, expect, it, vi } from "vitest";
import { applyEdits } from "@/chat/edits";
import type { ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";
import { InstallPanel } from "@/ui/robots/InstallPanel";
import { useUi } from "@/ui/state";
import { BotTabs } from "@/ui/workspace/BotTabs";
import { designWith } from "../../v1/_kit/docs";
import { change, click, mount, type Mounted } from "../../v1/_kit/render";
import { openDesign, prepareBrowser } from "../../v1/_kit/screens";

vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));
vi.mock("@/stores/checkpoint", () => ({ checkpoint: () => null, restoreVersion: () => false }));

let m: Mounted;
afterEach(() => m?.unmount());
const design = (over: Partial<ProjectDoc> = {}): ProjectDoc => ({
  ...applyEdits(designWith(["clock", "face"]), [
    { kind: "set_exclusions", add: [{ what: "sound", said: "silent" }], remove: [], origin: "described" },
    { kind: "set_rule", on: false, when: { kind: "at", time: "15:00", days: [1] }, do: [{ kind: "message", text: "Stretch" }], said: "stretch in the afternoon", origin: "described" },
  ]).doc,
  unsupported: ["waters my plants"],
  intake: { budgetUsd: 45 },
  ...over,
});
const stand = () => m.host.querySelector('[data-testid="design-status"]')!.textContent;
const row = (id: string) => m.host.querySelector<HTMLElement>(`[data-check^="${id}"]`)!;
const button = (name: string, within: ParentNode = m.host) => [...within.querySelectorAll("button")].find((b) => b.textContent?.trim() === name);
const show = async (doc: ProjectDoc) => {
  openDesign(doc, "check");
  m = await mount(<BotTabs onStartGuide={() => {}} />);
};

it("the same words on Check, Export and the install step", async () => {
  await show(design());
  const said = stand();
  expect(said).toMatch(/Left out: waters my plants; still a draft: “Stretch”.*full cost isn't known/);
  await change(() => useUi.getState().setTab("export"));
  expect(stand()).toBe(said);
  // Right above the button.
  expect(m.host.querySelector(".stand")!.nextElementSibling!.textContent).toBe("Download build pack");
  expect(m.host.querySelector(".pack-list")!.textContent).toMatch(/I can't confirm the full budget yet/);
  await m.unmount();
  prepareBrowser();
  m = await mount(<InstallPanel />);
  expect(stand()).toBe(said);
});

it("shows the person's words, and each open request has a control that works", async () => {
  await show(design());
  expect(row("f.exclude.sound").textContent).toContain("From your description: “silent”");
  await click(button("Drop this request", row("f.unsupported.0")));
  expect(useProject.getState().project.unsupported).toEqual([]);
  expect(m.host.querySelector('[data-check="f.unsupported.0"]')).toBeNull();
  const id = useProject.getState().project.behavior!.rules[0].id;
  await click(button("Edit this rule", row("f.rule.")));
  expect(useUi.getState()).toMatchObject({ tab: "behavior" });
  // Behavior may already have acted on it and cleared it.
  expect([null, id]).toContain(useUi.getState().jump?.ruleId ?? null);
});

it("every row that is not a pass has something to press", async () => {
  await show(design());
  const none = [...m.host.querySelectorAll<HTMLElement>('[data-check]:not([data-status="pass"])')].filter((r) => !r.querySelector("button, input")).map((r) => r.dataset.check);
  expect(none).toEqual([]);
});

it("a broken exclusion stops the install too, and leads to Check", async () => {
  const d = design();
  openDesign({ ...d, parts: [...d.parts, { partId: "buzzer-passive-12mm", qty: 1, role: "" }] }, "bot");
  prepareBrowser();
  m = await mount(<InstallPanel />);
  expect(m.host.querySelector('[aria-label="Before you install"]')!.textContent).toMatch(/No sound: /);
  await click(button("Fix on Check"));
  expect(useUi.getState()).toMatchObject({ tab: "check", mode: "design" });
});
