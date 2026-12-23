// @vitest-environment jsdom
/** Gaps 11 and 12: names, the three steps, and one bar on a phone that works by keyboard. */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act } from "react";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));
vi.mock("@/account/useAccountSync", () => ({ useAccountSync: () => {} }));
vi.mock("@/ui/workspace/ChatPanel", () => ({ ChatPanel: () => null }));

import { Studio } from "@/ui/Studio";
import { useUi } from "@/ui/state";
import { useChat } from "@/chat/store";
import { useProject } from "@/model/store";
import type { ProjectDoc } from "@/model/project";
import { designWith } from "../../v1/_kit/docs";
import { mount, click, type Mounted } from "../../v1/_kit/render";
import { openDesign, openNothing, texts } from "../../v1/_kit/screens";

const PROMPT = "Make a silent retro TV that reminds me to stretch at 3 pm on weekdays. No buzzer, no voice, no motion.";
const doc: ProjectDoc = {
  ...designWith(["clock", "face"], "retro-tv", PROMPT),
  brief: { exclude: [{ what: "sound", words: "No buzzer" }], rules: [{ ruleId: "r1", words: "at 3 pm" }], blocked: [] } as unknown as ProjectDoc["brief"],
  behavior: { rules: [{ id: "r1", on: true, when: { kind: "at", time: "15:00", days: [1, 2, 3, 4, 5] }, do: [{ kind: "message", text: "Stretch" }] }] },
};
let m: Mounted | null = null;
const phone = (on: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: on, addEventListener() {}, removeEventListener() {} }));
const $ = (s: string) => m!.host.querySelector<HTMLElement>(s)!;
const button = (name: string | RegExp, root: ParentNode = m!.host) => [...root.querySelectorAll("button")].find((b) => (typeof name === "string" ? b.textContent === name : name.test(b.textContent!)))!;
const key = (k: string) => act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })));
beforeEach(() => phone(false));
afterEach(async () => {
  await m?.unmount();
  m = null;
  vi.unstubAllGlobals();
  useChat.setState({ byDesign: {} });
  document.body.innerHTML = "";
});

describe("names", () => {
  it("the bar and the chat's opening note use the suggested name, not the cut-off request", async () => {
    openDesign(doc);
    useChat.setState({ byDesign: {} });
    m = await mount(<Studio />);
    expect($('[data-testid="design-name"]').textContent).toBe("Silent stretch TV");
    expect(useChat.getState().byDesign[useProject.getState().openId][0].text).toContain("This is *Silent stretch TV*.");
  });
  it("the top bar has Projects, Devices and Workshop, and none of the old names", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    const names = texts(m.host.querySelectorAll(".topbar-right button"));
    for (const n of ["Projects", "Devices", "Workshop"]) expect(names.filter((x) => x === n)).toHaveLength(1);
    expect(m.host.textContent).not.toMatch(/My (bots|robots|Workshop)/);
    await click(button("Projects"));
    expect(document.querySelector("dialog h2")!.textContent).toBe("Projects");
  });
});

describe("the three steps", () => {
  it("group every tab, describe each one, and mark the step you are in", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    const groups = [...m.host.querySelectorAll(".tab-group")].map((g) => [g.querySelector(".tab-step")!.textContent, ...texts(g.querySelectorAll('[role="tab"]'))]);
    expect(groups).toEqual([["Preview", "Bot", "Behavior", "Simulate"], ["Prepare", "Parts", "Wiring", "Check"], ["Build", "Code", "Export"]]);
    for (const t of m.host.querySelectorAll('[role="tab"]')) expect(document.getElementById(t.getAttribute("aria-describedby")!)!.textContent).toMatch(/^(Preview|Prepare|Build)$/);
    await click($("#tab-wiring"));
    expect($(".tab-group.on .tab-step").textContent).toBe("Prepare");
    await click(button("Build guide"));
    expect(useUi.getState().mode).toBe("guide");
  });
});

describe("on a phone", () => {
  beforeEach(() => phone(true));
  const picker = () => $(".panel-pick > button");
  it("there is one bar: the chat, the open panel and the next step", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    expect($(".tabbar")).toBeNull();
    expect(m.host.querySelectorAll('[role="tablist"]')).toHaveLength(1);
    expect(texts(m.host.querySelectorAll(".view-switch > button, .panel-pick > button"))).toEqual(["Chat", "Preview: Bot▾", "Next: Prepare →"]);
  });
  it("the panel's button opens the list on the current tab; arrows move, a press chooses and gives the focus back", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    expect($("#panel-menu").hidden).toBe(true);
    await click(picker());
    expect(picker().getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement!.id).toBe("tab-bot");
    await key("ArrowDown");
    expect(document.activeElement!.id).toBe("tab-behavior");
    expect(useUi.getState().tab).toBe("bot"); // only the focus moved
    await key("End");
    expect(document.activeElement!.textContent).toBe("Build guide");
    await key("Home");
    await key("ArrowUp");
    expect(document.activeElement!.textContent).toBe("Build guide");
    await click($("#tab-check"));
    expect(useUi.getState()).toMatchObject({ tab: "check", narrowView: "bot" });
    expect(picker().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(picker());
  });
  it("Escape and a press outside close it", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    await click(picker());
    await key("Escape");
    expect($("#panel-menu").hidden).toBe(true);
    expect(document.activeElement).toBe(picker());
    await click(picker());
    await act(async () => void document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })));
    expect($("#panel-menu").hidden).toBe(true);
  });
  it("the next step walks Preview, Prepare, Build and the guide, also from the chat", async () => {
    openDesign(doc);
    useUi.getState().setNarrowView("chat");
    m = await mount(<Studio />);
    const next = () => $(".next-step");
    expect(next().textContent).toBe("Next: Preview →");
    for (const [label, tab] of [["Preview", "bot"], ["Prepare", "parts"], ["Build", "export"]]) {
      expect(next().textContent).toContain(label);
      await click(next());
      expect(useUi.getState()).toMatchObject({ tab, narrowView: "bot" });
    }
    expect(next().textContent).toBe("Next: Build guide →");
    await click(next());
    expect(useUi.getState().mode).toBe("guide");
  });
  it("everything else of the top bar is behind More, which hands the focus on and takes it back", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    expect(texts($(".topbar-right").children)).toHaveLength(1);
    const more = button("More");
    await click(more);
    const names = texts(m.host.querySelectorAll(".topbar-ext-items button"));
    for (const n of ["Library", "History", "Devices", "Workshop", "Projects", "New project"]) expect(names).toContain(n);
    expect($(".topbar-ext-items").contains(document.activeElement)).toBe(true);
    await click(button("Projects"));
    expect($(".topbar-ext").dataset.open).toBe("false");
    expect(document.activeElement).toBe(more);
    expect(document.querySelector("dialog[open]")).not.toBeNull();
  });
  it("before the first message there is no list to open", async () => {
    openNothing();
    m = await mount(<Studio />);
    expect(texts(m.host.querySelectorAll(".view-switch button"))).toEqual(["Chat", "Bot"]);
    expect(m.host.querySelector('[role="tablist"]')).toBeNull();
  });
});
