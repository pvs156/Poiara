// @vitest-environment jsdom
/** Run my rule in the Simulate tab, the jump from the chat, and the event-by-event comparison. */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyEdits } from "@/chat/edits";
import { useProject } from "@/model/store";
import { planRuleRun, runTimeline, scriptOfRun, type RuleRun } from "@/sim/ruleRun";
import { eventsOf, formatTrace } from "@/sim/trace";
import { SimulateTab } from "@/ui/sim/SimulateTab";
import { useUi } from "@/ui/state";
import { change, click, mount, type Mounted } from "../../v1/_kit/render";
import { openDesign } from "../../v1/_kit/screens";
import { ruleId, silentTv, stretch, WORK } from "./_doc";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
let m: Mounted | null = null;
beforeEach(() => void vi.useFakeTimers());
afterEach(async () => {
  await m?.unmount();
  m = null;
  vi.useRealTimers();
  useUi.getState().setJump(null);
});
const show = async (doc = silentTv()) => {
  openDesign(doc, "simulate");
  m = await mount(<SimulateTab onGo={(t) => useUi.getState().setTab(t)} />);
  return m.host;
};
const button = (name: string) => [...m!.host.querySelectorAll("button")].find((b) => b.textContent === name)!;
const clock = () => m!.host.querySelector('[data-testid="sim-clock"]')!.textContent!;
const screen = () => m!.host.querySelector('[role="img"]')!.getAttribute("aria-label");
const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));

describe("Run my rule", () => {
  it("starts just before the rule, shows it, and says it is silent and still", async () => {
    await show();
    await click(button("Run my rule"));
    expect(clock()).toMatch(/^Mon 14:59:5[78]/);
    expect(screen()).not.toContain("Stretch");
    await wait(3500);
    expect(clock()).toMatch(/^Mon 15:00:0/);
    expect(screen()).toContain("Stretch");
    const facts = m!.host.querySelector(".pr-facts")!.textContent!;
    expect(facts).toContain("Monday at 3 PM");
    expect(facts).toContain("SoundSilent");
    expect(facts).toContain("MotionNo motion");
    await click(button("Replay my rule"));
    expect(clock()).toMatch(/^Mon 14:59:5/);
  });
  it("leaves the saved script alone until it is told to keep the run", async () => {
    await show();
    await click(button("Run my rule"));
    await wait(3500);
    await click(button("Pause"));
    expect(useProject.getState().project.sim).toBeUndefined();
    await click(button("Replace my script with this run"));
    expect(useProject.getState().project.sim!.start).toEqual({ day: 1, time: "14:57" });
  });
  it("Back to my script plays the saved script again", async () => {
    await show();
    await click(button("Run my rule"));
    await click(button("Back to my script"));
    expect(clock()).toBe("Mon 08:55:00");
  });
  it("acts on a jump from the chat and clears it, also while the tab is open", async () => {
    const doc = silentTv();
    useUi.getState().setJump({ to: "preview-rule", ruleId: ruleId(doc) });
    await show(doc);
    expect(clock()).toMatch(/^Mon 14:59/);
    expect(useUi.getState().jump).toBeNull();
    await click(button("Back to my script"));
    await change(() => useUi.getState().setJump({ to: "preview-rule", ruleId: ruleId(doc) }));
    expect(clock()).toMatch(/^Mon 14:59/);
  });
  it("runs the rule as it is now when the chat moves it", async () => {
    const doc = silentTv();
    await show(doc);
    await click(button("Run my rule"));
    const moved = applyEdits(doc, [stretch({ id: ruleId(doc), when: { kind: "at", time: "16:00", days: WORK } })]).doc;
    await change(() => useProject.getState().set({ behavior: moved.behavior }));
    expect(clock()).toMatch(/^Mon 15:59/);
  });
  it("a rule that is off says so and offers its editor", async () => {
    const doc = applyEdits(silentTv(), [stretch({ id: ruleId(silentTv()), on: false })]).doc;
    await show(doc);
    await click(button("Run my rule"));
    expect(m!.host.querySelector('.pr-run [role="alert"]')!.textContent).toContain("is off");
    await click(button("Edit the rule"));
    expect(useUi.getState()).toMatchObject({ tab: "behavior", jump: { to: "edit-rule", ruleId: ruleId(doc) } });
  });
});

describe("Compare with my bot", () => {
  it("lists each event as matching or different, and what is not checked", async () => {
    const doc = silentTv();
    const run = planRuleRun(doc, ruleId(doc)) as RuleRun;
    await show({ ...doc, sim: scriptOfRun(run) });
    const log = eventsOf(runTimeline(doc, run)).map((e) => formatTrace(e.event)).join("\n").replace('"Stretch"', '"Sit"');
    const area = m!.host.querySelector("textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, log);
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(button("Compare the log"));
    const rows = [...m!.host.querySelectorAll('[aria-label="Event by event"] li')].map((x) => x.getAttribute("data-status"));
    expect(rows.slice(0, 3)).toEqual(["match", "match", "differs"]);
    const not = m!.host.querySelector('[aria-label="Not checked"]')!.textContent!;
    expect(not).toContain("Screen brightness Not checked");
    expect(not).toContain("Wi-Fi reception Not checked");
  });
});
