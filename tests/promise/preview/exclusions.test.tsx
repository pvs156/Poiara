// @vitest-environment jsdom
/** What was ruled out stays out in the Features list and the rule editor, with one control to allow it again. */
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { exclusionsOf } from "@/model/v1/brief";
import { useProject } from "@/model/store";
import { BehaviorTab } from "@/ui/behavior/BehaviorTab";
import { FeaturesStep } from "@/ui/steps/Features";
import { useUi } from "@/ui/state";
import { change, click, mount, type Mounted } from "../../v1/_kit/render";
import { openDesign } from "../../v1/_kit/screens";
import { make, ruleId, silentTv, stretch } from "./_doc";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
let m: Mounted | null = null;
afterEach(async () => {
  await m?.unmount();
  m = null;
  useUi.getState().setJump(null);
});
const doc = () => useProject.getState().project;
const on = () => doc().features.filter((f) => f.enabled).map((f) => f.id);
const box = (name: string) => m!.host.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!;
const button = (name: string) => [...m!.host.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name);
const noSound = (more: Parameters<typeof make>[0] = [], features: Parameters<typeof make>[1] = ["clock"]) => make([{ kind: "set_exclusions", add: [{ what: "sound" }], remove: [], origin: "described" }, ...more], features);

describe("the Features list", () => {
  it("an excluded feature can't be ticked, says why, and Allow lifts just that", async () => {
    openDesign(noSound());
    m = await mount(<FeaturesStep embedded />);
    expect(box("Alarm sound").disabled).toBe(true);
    expect(box("Alarm sound").closest("li")!.textContent).toContain("You asked for no sound");
    expect(box("Animated face").disabled).toBe(false);
    await click(box("Alarm sound").closest("li")!.querySelector("button"));
    expect(exclusionsOf(doc())).toEqual([]);
    expect(box("Alarm sound").disabled).toBe(false);
    expect(on()).toEqual(["clock"]);
  });
  it("a feature that needs something excluded says what it needs", async () => {
    openDesign(make([{ kind: "set_exclusions", add: [{ what: "button" }], remove: [] }]));
    m = await mount(<FeaturesStep embedded />);
    const li = box("Reminders").closest("li")!;
    expect(box("Reminders").disabled).toBe(true);
    expect(li.textContent).toContain("Reminders needs Dismiss button, and you asked for no button");
    expect(li.querySelector("button")!.textContent).toBe("Allow a button");
  });
  it("Alarm sound comes off without taking Reminders with it", async () => {
    openDesign(make([], ["clock", "reminders"]));
    m = await mount(<FeaturesStep embedded />);
    expect(box("Alarm sound").closest("li")!.textContent).not.toContain("Needed by");
    await click(box("Alarm sound"));
    expect(on()).toContain("reminders");
    expect(on()).not.toContain("alarm-sound");
  });
  it("something Poiara can't build can be taken off the list", async () => {
    openDesign({ ...silentTv(), unsupported: ["plays music", "waters my plants"] });
    m = await mount(<FeaturesStep embedded />);
    await click(button("Remove plays music"));
    expect(doc().unsupported).toEqual(["waters my plants"]);
  });
});

describe("the rule editor", () => {
  const option = (value: string) => m!.host.querySelector<HTMLOptionElement>(`select[aria-label="Rule 1, action 1"] option[value="${value}"]`)!;
  const open = async (d = silentTv()) => {
    openDesign(d, "behavior");
    m = await mount(<BehaviorTab onGo={() => {}} />);
  };
  it("excluded sound and nod actions are off, with the way to allow them", async () => {
    await open(noSound([stretch()]));
    expect(option("alarm").disabled).toBe(true);
    expect(option("alarm").textContent).toContain("you asked for no sound");
    expect(m!.host.querySelector(".beh-rule")!.textContent).not.toContain("Turn on Alarm sound");
    await click(button("Allow sound"));
    expect(exclusionsOf(doc())).toEqual([]);
    expect(option("alarm").textContent).not.toContain("you asked for");
  });
  it("the ready-made reminder leaves out the sound that was ruled out", async () => {
    await open(noSound());
    await click(button("Weekday hydration reminder"));
    expect(doc().behavior!.rules[0].do.map((a) => a.kind)).toEqual(["message"]);
  });
  it("a hand edit keeps the rule's id, and so the request it answers", async () => {
    const d = silentTv();
    await open(d);
    const time = m!.host.querySelector<HTMLInputElement>('input[aria-label="Rule 1, time"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(time, "16:00");
      time.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(doc().behavior!.rules[0]).toMatchObject({ id: ruleId(d), when: { time: "16:00" } });
    expect(doc().brief!.rules[0].ruleId).toBe(ruleId(d));
  });
  it("a jump focuses that rule's time and is used up, also while the tab is open", async () => {
    const d = make([stretch(), stretch({ when: { kind: "at", time: "10:00", days: [1] }, do: [{ kind: "message", text: "Walk" }] })]);
    useUi.getState().setJump({ to: "edit-rule", ruleId: ruleId(d, 1) });
    await open(d);
    expect(document.activeElement!.getAttribute("aria-label")).toBe("Rule 2, time");
    expect(useUi.getState().jump).toBeNull();
    await change(() => useUi.getState().setJump({ to: "edit-rule", ruleId: ruleId(d, 0) }));
    expect(document.activeElement!.getAttribute("aria-label")).toBe("Rule 1, time");
  });
});
