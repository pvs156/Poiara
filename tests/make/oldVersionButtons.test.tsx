// @vitest-environment jsdom
/** The buttons under an older version are about that version: its preview plays it as it was, and none changes the design on show. */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));
vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));

import { useChat } from "@/chat/store";
import { useProject } from "@/model/store";
import { deleteVersion, useHistory, versionsOf } from "@/stores/history";
import { restoreVersion } from "@/stores/checkpoint";
import { ChatPanel, send } from "@/ui/workspace/ChatPanel";
import { SimulateTab } from "@/ui/sim/SimulateTab";
import { useWork } from "@/ui/workspace/work";
import { useUi } from "@/ui/state";
import { setView } from "@/ui/make/view";
import { change, click, mount, type Mounted } from "../v1/_kit/render";
import { openDesign } from "../v1/_kit/screens";
import { designWith } from "../v1/_kit/docs";

let m: Mounted | null = null;
let sim: Mounted | null = null;
const store = () => useProject.getState();
const replies = () => [...m!.host.querySelectorAll<HTMLElement>(".msg.assistant")].filter((x) => x.querySelector(".mk-version"));
const under = (n: number) => [...replies()[n].querySelectorAll('[aria-label="What next"] button')].map((b) => b.textContent);
const button = (name: string, root: ParentNode) => [...root.querySelectorAll("button")].find((b) => b.textContent!.trim() === name);
const say = (text: string) => change(() => send(text));
const clock = () => sim!.host.querySelector('[data-testid="sim-clock"]')!.textContent!;
const openSim = async () => void (sim = await mount(<SimulateTab onGo={(t) => useUi.getState().setTab(t)} />));

const wider = () => change(() => store().set({ shell: { ...store().project.shell, params: { ...store().project.shell.params, width: store().project.shell.params.width + 4 } } }));

beforeEach(async () => {
  vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
  window.HTMLElement.prototype.scrollIntoView = () => {};
  localStorage.clear();
  useChat.setState({ byDesign: {} });
  useWork.setState({ work: null, earlier: {} });
  setView({ building: null, picked: null, picking: false });
  openDesign(designWith(["clock", "face"], "retro-tv", "a clock"));
  useHistory.getState().setData({ byDesign: {} });
  m = await mount(<ChatPanel empty={false} onGuide={() => {}} />);
  await say("Remind me to stretch at 4:30 pm on Tuesdays and Thursdays");
  await say("Change the stretch reminder to 5 pm");
});
afterEach(async () => {
  await sim?.unmount();
  await m?.unmount();
  m = sim = null;
  useUi.getState().setJump(null);
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("the buttons under an older version", () => {
  it("only its preview is left, with its own time; the version on show keeps them all", () => {
    expect(under(0)).toEqual(["Preview Tuesday at 4:30 PM"]);
    expect(under(1)).toEqual(expect.arrayContaining(["Preview Tuesday at 5 PM", "Edit schedule"]));
  });
  it("its preview plays the reminder as it was, says so, and changes nothing", async () => {
    const before = JSON.stringify(store().project);
    await openSim();
    await click(button("Preview Tuesday at 4:30 PM", replies()[0]));
    expect(clock()).toMatch(/^Tue 16:29:5/);
    expect(sim!.host.textContent).toContain("This is Version 1 as it was, not your design as it is now.");
    expect(sim!.host.textContent).toContain("Tuesday at 4:30 PM");
    expect(button("Replace my script with this run", sim!.host)).toBeUndefined();
    await click(button("Press the button", sim!.host));
    await click(button("Reset", sim!.host));
    expect(JSON.stringify(store().project)).toBe(before);
    await click(button("Show my design as it is now", sim!.host));
    expect(sim!.host.textContent).not.toContain("as it was");
    await click(button("Run my rule", sim!.host));
    expect(clock()).toMatch(/^Tue 16:59:5/);
  });
  it("works when the Simulate tab opens after the press, and the newest preview goes back to the design as it is now", async () => {
    await click(button("Preview Tuesday at 4:30 PM", replies()[0]));
    expect(useUi.getState().tab).toBe("simulate");
    await openSim();
    expect(clock()).toMatch(/^Tue 16:29:5/);
    expect(useUi.getState().jump).toBeNull();
    await click(button("Preview Tuesday at 5 PM", replies()[1]));
    expect(clock()).toMatch(/^Tue 16:59:5/);
    expect(sim!.host.textContent).not.toContain("as it was");
  });
  it("follows the version that is gone back to, and Undo", async () => {
    await click(button("Undo", replies()[1]));
    expect(under(0)).toEqual(expect.arrayContaining(["Preview Tuesday at 4:30 PM", "Edit schedule"]));
    expect(under(1)).toEqual(["Preview Tuesday at 5 PM"]);
    await click(button("Go back to this version", replies()[1]));
    expect(under(0)).toEqual(["Preview Tuesday at 4:30 PM"]);
    expect(under(1)).toContain("Edit schedule");
  });
  it("a change by hand keeps a version's buttons as long as its reminders are the same", async () => {
    await wider();
    expect(under(1)).toEqual(expect.arrayContaining(["Preview Tuesday at 5 PM", "Edit schedule"]));
    expect(under(0)).toEqual(["Preview Tuesday at 4:30 PM"]);
    const [r] = store().project.behavior!.rules;
    await change(() => store().set({ behavior: { rules: [{ ...r, when: { kind: "at", time: "18:00", days: [2, 4] } }] } }));
    expect(under(1)).toEqual(["Preview Tuesday at 5 PM"]);
  });
  it("a reminder removed since can still be previewed as it was", async () => {
    await change(() => store().set({ behavior: { rules: [] } }));
    await click(button("Preview Tuesday at 4:30 PM", replies()[0]));
    await openSim();
    expect(clock()).toMatch(/^Tue 16:29:5/);
  });
  it("a version that is no longer kept has no buttons", async () => {
    await act(async () => useHistory.getState().setData({ byDesign: {} }));
    expect(under(0)).toEqual([]);
    expect(under(1)).toContain("Edit schedule");
  });
});

/** Faults found in review. */
describe("which version the design on show comes from", () => {
  const offer = async () => {
    useChat.getState().push(store().openId, { id: "offer", role: "assistant", text: "Which would you like?", actions: [{ kind: "costs", label: "Review costs" }] });
    await change(() => {});
    return button("Review costs", m!.host);
  };
  it("a reply that made no version is about the design on show, also after Undo and after going back", async () => {
    await click(button("Undo", replies()[1]));
    expect(await offer()).toBeTruthy();
    await click(button("Go back to this version", replies()[1]));
    await click(button("Go back to this version", replies()[0]));
    expect(button("Review costs", m!.host)).toBeTruthy();
  });
  it("Undo in the top bar takes the newest version out, also when that leads to a design no version shows", async () => {
    await say("make it blue");
    await wider();
    await say("Change the stretch reminder to 6 pm");
    expect(under(3)).toContain("Edit schedule");
    await change(() => void store().undo());
    expect(under(3)).toEqual(["Preview Tuesday at 6 PM"]);
    expect(under(1)).toContain("Edit schedule");
    await change(() => void store().redo());
    expect(under(3)).toContain("Edit schedule");
  });
  it("so does putting back an entry from History that is no version in the chat", async () => {
    await wider();
    const wide = store().project.shell.params.width;
    vi.setSystemTime(Date.now() + 5000);
    await say("Change the stretch reminder to 6 pm");
    const entry = versionsOf(store().openId).find((v) => v.snapshot.shell.params.width === wide && v.label !== "Version 3")!;
    await change(() => void restoreVersion(entry.id));
    vi.useRealTimers();
    expect(under(2)).toEqual(["Preview Tuesday at 6 PM"]);
    expect(under(1)).toContain("Edit schedule");
  });
  it("going back to the oldest version that is kept does not lose it", async () => {
    const oldest = versionsOf(store().openId).find((v) => v.label === "Version 1")!;
    const list = versionsOf(store().openId);
    const filler = Array.from({ length: 18 }, (_, i) => ({ ...list[0], id: `f${i}`, label: "Before a change" }));
    await change(() => useHistory.getState().setData({ byDesign: { [store().openId]: [list[0], ...filler, oldest] } }));
    await click(button("Go back to this version", replies()[0]));
    expect(replies()[0].textContent).toContain("On show now");
    expect(under(0)).toContain("Edit schedule");
    expect(under(1)).toEqual(["Preview Tuesday at 5 PM"]);
  });
  it("the preview stops saying it is an older version once that is the design on show", async () => {
    await openSim();
    await click(button("Preview Tuesday at 4:30 PM", replies()[0]));
    expect(sim!.host.textContent).toContain("as it was");
    await click(button("Undo", replies()[1]));
    expect(sim!.host.textContent).not.toContain("as it was");
    expect(button("Clear the script", sim!.host)).toBeTruthy();
  });
  it("a jump to a version that has become the design on show is not left waiting", async () => {
    const id = versionsOf(store().openId).find((v) => v.label === "Version 2")!.id;
    useUi.getState().setJump({ to: "preview-rule", ruleId: store().project.behavior!.rules[0].id, version: { id, name: "Version 2" } });
    await openSim();
    expect(useUi.getState().jump).toBeNull();
    expect(clock()).toMatch(/^Tue 16:59:5/);
    expect(sim!.host.textContent).not.toContain("as it was");
  });
  it("an older version offers only the rules that can run", async () => {
    const [r] = store().project.behavior!.rules;
    await change(() => store().set({ behavior: { rules: [r, { ...r, id: "off", on: false, do: [{ kind: "message", text: "Lunch" }] }] } }));
    await say("Change the stretch reminder to 6 pm");
    await say("Change the stretch reminder to 7 pm");
    await openSim();
    await click(button("Preview Tuesday at 6 PM", replies()[2]));
    expect(sim!.host.textContent).toContain("Version 3 as it was");
    expect(sim!.host.querySelector('[aria-label="Rule to run"]')).toBeNull();
  });
  it("a changed version that is gone back to, and Undo of that, keep the right buttons", async () => {
    const right = () => {
      expect(under(1)).toEqual(expect.arrayContaining(["Preview Tuesday at 5 PM", "Edit schedule"]));
      expect(under(0)).toEqual(["Preview Tuesday at 4:30 PM"]);
    };
    await wider();
    await click(button("Go back to this version", replies()[1]));
    right();
    await change(() => void store().undo());
    right();
    await click(button("Go back to this version", replies()[0]));
    expect(under(1)).toEqual(["Preview Tuesday at 5 PM"]);
    expect(under(0)).toContain("Edit schedule");
    await change(() => void store().undo());
    right();
  });
  it("an older version's preview does not come back by itself after it was the design on show", async () => {
    await openSim();
    await click(button("Preview Tuesday at 4:30 PM", replies()[0]));
    await click(button("Undo", replies()[1]));
    await click(button("Run my rule", sim!.host));
    await say("Change the stretch reminder to 6 pm");
    expect(sim!.host.textContent).not.toContain("as it was");
    expect(clock()).toMatch(/^Tue 17:59:5/);
  });
  it("a newest version deleted from History has no buttons for another time after Undo", async () => {
    await wider();
    await say("Change the stretch reminder to 6 pm");
    await change(() => deleteVersion(store().openId, versionsOf(store().openId).find((v) => v.label === "Version 3")!.id));
    expect(under(2)).toContain("Edit schedule");
    await change(() => void store().undo());
    expect(under(2)).toEqual([]);
  });
});
