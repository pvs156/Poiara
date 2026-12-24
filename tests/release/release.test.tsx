// @vitest-environment jsdom
/** A tab from before a release: it is told, it can reload, and nothing typed is lost. */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useProject } from "@/model/store";
import { newProject } from "@/model/project";
import { checkRelease, RELEASE, useRelease } from "@/release/check";
import { NewRelease } from "@/release/NewRelease";
import { useInstalling, IDLE } from "@/ui/robots/installing";
import { useDrafts } from "@/ui/workspace/drafts";
import { useWork } from "@/ui/workspace/work";
import { change, click, mount, type Mounted } from "../v1/_kit/render";
import { prepareBrowser } from "../v1/_kit/screens";

let m: Mounted | null = null;
const live = (release: string) => vi.stubGlobal("fetch", vi.fn(async () => Response.json({ release })));
const button = (name: string) => [...m!.host.querySelectorAll("button")].find((b) => b.textContent === name);
const text = () => m!.host.textContent;
const design = (id: string, prompt = "a clock") => ({ id, name: null, doc: newProject(prompt), updatedAt: "2026-12-01T00:00:00.000Z", baseUpdatedAt: null, dirty: false });
const reload = vi.fn();

beforeEach(() => {
  prepareBrowser();
  sessionStorage.clear();
  reload.mockClear();
  useRelease.setState({ newer: false, hidden: false });
  useDrafts.setState({ byDesign: {} });
  useWork.setState({ work: null, earlier: {} });
  useInstalling.setState({ ...IDLE, run: null });
  useProject.getState().apply({ designs: [design("d1")], openId: "d1" });
});
afterEach(async () => {
  await m?.unmount();
  m = null;
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("checkRelease", () => {
  it("true only when the site says it is another release", async () => {
    live("other");
    expect(await checkRelease()).toBe(true);
    expect(vi.mocked(fetch).mock.calls[0]).toMatchObject(["/version.json", { cache: "no-store" }]);
    expect(useRelease.getState().newer).toBe(true);
  });
  it.each([
    ["the same release", () => live(RELEASE)],
    ["no connection", () => vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }))],
    ["a page instead of the file", () => vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>", { status: 404 })))],
    ["an answer without a release", () => vi.stubGlobal("fetch", vi.fn(async () => Response.json({})))],
  ])("false with %s", async (_, set) => {
    set();
    expect(await checkRelease()).toBe(false);
    expect(useRelease.getState().newer).toBe(false);
  });
});

describe("the offer", () => {
  it("isn't there until a newer release is known, and then reloads at a press", async () => {
    m = await mount(<NewRelease reload={reload} />);
    expect(text()).toBe("");
    await change(() => useRelease.setState({ newer: true }));
    expect(m.host.querySelector("[role=status]")?.textContent).toBe("Poiara was updated.");
    await click(button("Reload"));
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("looks again when the tab is come back to, or when a part of the page can't load", async () => {
    live("other");
    m = await mount(<NewRelease reload={reload} />);
    expect(text()).toBe("");
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    await vi.waitFor(() => expect(useRelease.getState().newer).toBe(true));
    useRelease.setState({ newer: false });
    const e = Object.assign(new Event("unhandledrejection"), { reason: Object.assign(new Error("Failed to load chunk"), { name: "ChunkLoadError" }) });
    await act(async () => void window.dispatchEvent(e));
    await vi.waitFor(() => expect(useRelease.getState().newer).toBe(true));
  });
  it("waits while a message is being answered or a robot is being written", async () => {
    useRelease.setState({ newer: true });
    m = await mount(<NewRelease reload={reload} />);
    expect(button("Reload")).toBeDefined();
    await change(() => useWork.setState({ work: { designId: "d1", phase: "asking", since: 0, hadParts: false, rev: 0 } }));
    expect(button("Reload")).toBeUndefined();
    await change(() => useWork.setState({ work: null }));
    await change(() => useInstalling.setState({ on: true }));
    expect(button("Reload")).toBeUndefined();
  });
  it("can be put off, and comes back when something fails to load", async () => {
    live("other");
    useRelease.setState({ newer: true });
    m = await mount(<NewRelease reload={reload} />);
    await click(m.host.querySelector("[aria-label='Not now']"));
    expect(text()).toBe("");
    await change(async () => void (await checkRelease()));
    expect(button("Reload")).toBeDefined();
  });
});

describe("nothing typed is lost", () => {
  it("the unsent message is there after the reload, in its own project", async () => {
    useProject.getState().apply({ designs: [design("d1"), design("d2")], openId: "d2" });
    useDrafts.setState({ byDesign: { d1: "make it wi", d2: "" } });
    m = await mount(<NewRelease reload={reload} />);
    window.dispatchEvent(new Event("pagehide"));
    await m.unmount();
    useDrafts.setState({ byDesign: {} });
    m = await mount(<NewRelease reload={reload} />);
    expect(useDrafts.getState().byDesign).toEqual({ d1: "make it wi" });
    expect(sessionStorage.length).toBe(0);
  });
  it("goes to the open project when its own was blank and never saved", async () => {
    useDrafts.setState({ byDesign: { d1: "a robot that wa" } });
    m = await mount(<NewRelease reload={reload} />);
    window.dispatchEvent(new Event("pagehide"));
    await m.unmount();
    useDrafts.setState({ byDesign: {} });
    useProject.getState().apply({ designs: [design("fresh", "")], openId: "fresh" });
    m = await mount(<NewRelease reload={reload} />);
    expect(useDrafts.getState().byDesign).toEqual({ fresh: "a robot that wa" });
  });
  it("asks first when another box holds something typed", async () => {
    useRelease.setState({ newer: true });
    m = await mount(
      <>
        <label>
          Version name <input />
        </label>
        <NewRelease reload={reload} />
      </>,
    );
    const input = m.host.querySelector("input")!;
    await act(async () => {
      input.value = "Clock without the servo";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(button("Reload"));
    expect(reload).not.toHaveBeenCalled();
    expect(text()).toContain("What you typed in “Version name” may not be saved yet.");
    await click(button("Reload anyway"));
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("asks first when the browser couldn't save the project", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    useProject.getState().apply({ designs: [{ ...design("d9"), dirty: true }], openId: "d9" });
    useRelease.setState({ newer: true });
    m = await mount(<NewRelease reload={reload} />);
    await click(button("Reload"));
    expect(reload).not.toHaveBeenCalled();
    expect(text()).toContain("This browser couldn't save your latest changes, so a reload would lose them.");
    expect(button("Save the project file")).toBeDefined();
    vi.restoreAllMocks();
  });
});
