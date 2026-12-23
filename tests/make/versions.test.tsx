// @vitest-environment jsdom
/** Every change made in the chat can be gone back to: from History's saved versions, so also after the page is loaded again. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));

import { useChat } from "@/chat/store";
import { useProject } from "@/model/store";
import { useHistory, versionsOf } from "@/stores/history";
import { ChatPanel, send } from "@/ui/workspace/ChatPanel";
import { useWork } from "@/ui/workspace/work";
import { setView } from "@/ui/make/view";
import { change, click, mount, type Mounted } from "../v1/_kit/render";
import { openDesign } from "../v1/_kit/screens";
import { designWith } from "../v1/_kit/docs";

let m: Mounted | null = null;
const store = () => useProject.getState();
const width = () => store().project.shell.params.width;
const cards = () => [...m!.host.querySelectorAll<HTMLElement>(".mk-version")];
const button = (name: string, root: ParentNode) => [...root.querySelectorAll("button")].find((b) => b.textContent!.trim() === name);
const open = async () => {
  await m?.unmount();
  m = await mount(<ChatPanel empty={false} onGuide={() => {}} />);
};
/** No network in a test: the built-in word rules answer. */
const say = (text: string) => change(() => send(text));
beforeEach(async () => {
  vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
  window.HTMLElement.prototype.scrollIntoView = () => {};
  localStorage.clear();
  useChat.setState({ byDesign: {} });
  useWork.setState({ work: null, earlier: {} });
  setView({ building: null, picked: null, picking: false });
  openDesign(designWith(["clock", "face"], "rounded-cube", "a clock"));
  useHistory.getState().setData({ byDesign: {} });
  await open();
  await say("make it wider");
  await say("make it wider");
});
afterEach(async () => {
  await m?.unmount();
  m = null;
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("going back to a version", () => {
  it("each card has its version saved, and an earlier one can be gone back to", async () => {
    const wide = width();
    expect(cards()).toHaveLength(2);
    expect(button("Undo", cards()[1])).toBeTruthy();
    expect(button("Go back to this version", cards()[1])).toBeUndefined();
    await click(button("Go back to this version", cards()[0])!);
    expect(width()).toBeLessThan(wide);
    expect(cards()[0].textContent).toContain("On show now");
    expect(cards()[1].textContent).toContain("Undone");
    await click(button("Go back to this version", cards()[1])!);
    expect(width()).toBe(wide);
    expect(cards()[1].textContent).not.toContain("Undone");
  });
  it("works after the page was loaded again, when Undo is gone", async () => {
    // What a reload keeps: the messages and the versions, as text. What it loses: the way back in memory.
    const messages = JSON.parse(JSON.stringify(useChat.getState().byDesign)) as Record<string, { undoId?: string }[]>;
    for (const list of Object.values(messages)) for (const x of list) if (x.undoId) x.undoId = `${x.undoId}-reloaded`;
    useChat.setState({ byDesign: messages as never });
    await open();
    expect(m!.host.textContent).not.toMatch(/Undo isn't available/);
    expect(button("Undo", m!.host)).toBeUndefined();
    const wide = width();
    await click(button("Go back to this version", cards()[0])!);
    expect(width()).toBeLessThan(wide);
  });
  it("a change that was undone says so, also after another change", async () => {
    await click(button("Undo", cards()[1])!);
    expect(cards()[1].textContent).toContain("Undone");
    await say("make it blue");
    expect(cards()).toHaveLength(3);
    expect(cards()[1].textContent).toContain("Undone");
    expect(cards()[2].textContent).not.toContain("Undone");
  });
  it("a version that is no longer kept says so, and offers nothing", async () => {
    await change(() => useHistory.getState().setData({ byDesign: {} }));
    expect(button("Go back to this version", cards()[0])).toBeUndefined();
    expect(cards()[0].textContent).toContain("no longer kept");
  });
  it("saving them does not fill History with doubles", () => {
    const list = versionsOf(store().openId);
    expect(list.map((v) => v.label).slice(0, 2)).toEqual(["Version 2", "Version 1"]);
    expect(list).toHaveLength(3);
  });
});
