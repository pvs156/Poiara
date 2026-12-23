// @vitest-environment jsdom
/** Blank projects are used again, but only this tab's own; and a link to a project that isn't here says so. */
import { act, StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));
vi.mock("@/ui/Studio", () => ({ Studio: () => <div data-testid="studio" /> }));

import MakePage from "@/app/make/page";
import { useAccount } from "@/account/useAccount";
import { useChat } from "@/chat/store";
import { openHref, startHref } from "@/landing/links";
import { startProject } from "@/landing/start";
import { displayName, initialState, type LocalDesign } from "@/model/designs";
import { useProject } from "@/model/store";
import { MyBots } from "@/ui/MyBots";
import { Topbar } from "@/ui/shell/Topbar";
import { useUi } from "@/ui/state";
import { designWith } from "../../v1/_kit/docs";
import { change, click, mount, type Mounted } from "../../v1/_kit/render";
import { prepareBrowser } from "../../v1/_kit/screens";

const s = () => useProject.getState();
const T = "2026-12-20T10:00:00.000Z";
const real = (id: string): LocalDesign => ({ id, name: id, doc: designWith(["clock"], "pod"), updatedAt: T, baseUpdatedAt: null, dirty: true });
const names = () => s().designs.map(displayName);
let ui: Mounted | null = null;
beforeEach(() => {
  prepareBrowser();
  localStorage.clear();
  sessionStorage.clear();
  useChat.setState({ byDesign: {} });
  useAccount.setState({ status: "signedOut", me: null, sync: "idle" });
  s().apply({ designs: [real("Lamp")], openId: "Lamp" });
  window.history.replaceState(null, "", "/make");
});
afterEach(async () => {
  await ui?.unmount();
  ui = null;
  vi.restoreAllMocks();
});
const at = async (url: string) => {
  window.history.replaceState(null, "", url);
  ui = await mount(<StrictMode><MakePage /></StrictMode>);
};
const button = (name: string, root: ParentNode = document) => [...root.querySelectorAll("button")].find((b) => b.textContent === name)!;

describe("a blank project", () => {
  it("that another tab has open is left alone", async () => {
    startProject("pod"); // tab 1
    const theirs = s().openId;
    sessionStorage.clear(); // tab 2 starts from the same saved list, with a session of its own
    await at(startHref("retro-tv"));
    expect(s().designs.map((d) => d.id)).toContain(theirs);
    expect(s().openId).not.toBe(theirs);
    expect(s().designs).toHaveLength(3);
    startProject("pod"); // tab 2's own one makes way
    expect(s().designs).toHaveLength(3);
    expect(s().designs.map((d) => d.id)).toContain(theirs);
  });
  it("that a first visit begins with makes way, saved or not", async () => {
    s().apply(initialState("fresh", T));
    localStorage.clear(); // nothing is saved until something changes
    await at("/make");
    await change(() => s().rename("nobody", "x")); // any write saves the list
    startProject("pod");
    expect(s().designs).toHaveLength(1);
  });
  it("made by this tab makes way also when another project is open", () => {
    startProject("new");
    s().open("Lamp");
    startProject("new");
    expect(names()).toEqual(["Lamp", "Untitled bot"]);
  });
});

describe("New project", () => {
  const top = () => mount(<Topbar name="x" hasParts={false} narrow={false} />);
  it("in the top bar uses the blank one again", async () => {
    ui = await top();
    for (let i = 0; i < 3; i++) await click(button("New project"));
    expect(names()).toEqual(["Lamp", "Untitled bot"]);
    expect(s().project).toMatchObject({ parts: [], shell: { styleId: "rounded-cube" } });
    expect(useUi.getState()).toMatchObject({ mode: "design", tab: "bot", narrowView: "chat" });
  });
  it("in Projects too, and it closes the dialog", async () => {
    const onClose = vi.fn();
    ui = await mount(<MyBots onClose={onClose} />);
    for (let i = 0; i < 3; i++) await click(button("New"));
    expect(names()).toEqual(["Lamp", "Untitled bot"]);
    expect(onClose).toHaveBeenCalledTimes(3);
  });
  it("uses the blank one that deleting the last project leaves", async () => {
    vi.stubGlobal("confirm", () => true);
    ui = await mount(<MyBots onClose={() => {}} />);
    await click(button("Delete"));
    expect(names()).toEqual(["Untitled bot"]);
    await click(button("New"));
    expect(names()).toEqual(["Untitled bot"]);
    vi.unstubAllGlobals();
  });
});

describe("a link to a project that isn't here", () => {
  const status = () => ui!.host.querySelector('[role="status"]')!.textContent;
  it("says so, and can be waved away", async () => {
    await at(openHref("gone"));
    expect(s().openId).toBe("Lamp");
    expect(status()).toBe("That project isn't in this browser.");
    await click(ui!.host.querySelector('[aria-label="Dismiss"]'));
    expect(status()).toBe("");
  });
  it("offers to open it once the account has brought it, and doesn't switch by itself", async () => {
    await at(openHref("gone"));
    await change(() => s().apply({ designs: [...s().designs, real("gone")], openId: "Lamp" }));
    expect(s().openId).toBe("Lamp");
    expect(status()).toBe("The project you asked for is here now.");
    await act(async () => button("Open it").click());
    expect(s().openId).toBe("gone");
    expect(status()).toBe("");
  });
  it("says nothing for one that is here, or a plain visit", async () => {
    await at(openHref("Lamp"));
    expect(status()).toBe("");
  });
});
