// @vitest-environment jsdom
/** Gaps 11 and 12: names, the details pages, and one menu that works by keyboard. */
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
  it("More has Projects, Devices and Workshop, and none of the old names", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    const names = texts(m.host.querySelectorAll(".topbar-ext-items button"));
    for (const n of ["Projects", "Devices", "Workshop"]) expect(names.filter((x) => x === n)).toHaveLength(1);
    expect(m.host.textContent).not.toMatch(/My (bots|robots|Workshop)/);
    await click(button("Projects"));
    expect(document.querySelector("dialog h2")!.textContent).toBe("Projects");
  });
});

describe("the details pages", () => {
  it("are in the order the work goes, and the arrows go through them", async () => {
    openDesign(doc, "wiring");
    m = await mount(<Studio />);
    expect(texts(m.host.querySelectorAll('[role="tab"]'))).toEqual(["Behavior", "Simulate", "Parts", "Wiring", "Check", "Export"]);
    $("#tab-wiring").focus();
    await key("ArrowRight");
    expect(document.activeElement!.id).toBe("tab-check");
    expect(useUi.getState().tab).toBe("check");
    await key("End");
    await key("ArrowRight");
    expect(useUi.getState().tab).toBe("behavior");
  });
  it("the build guide is in More", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    await click(button("Build guide"));
    expect(useUi.getState().mode).toBe("guide");
  });
});

describe("More, at every width", () => {
  it.each([false, true])("hands the focus on and takes it back (phone: %s)", async (on) => {
    phone(on);
    openDesign(doc);
    m = await mount(<Studio />);
    const more = button("More");
    await click(more);
    expect($(".topbar-ext-items").contains(document.activeElement)).toBe(true);
    await click(button("Projects"));
    expect($(".topbar-ext").dataset.open).toBe("false");
    expect(document.activeElement).toBe(more);
    expect(document.querySelector("dialog[open]")).not.toBeNull();
  });
  it("Escape and a press outside close it", async () => {
    openDesign(doc);
    m = await mount(<Studio />);
    const more = button("More");
    await click(more);
    await key("Escape");
    expect($(".topbar-ext").dataset.open).toBe("false");
    expect(document.activeElement).toBe(more);
    await click(more);
    await act(async () => void document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })));
    expect($(".topbar-ext").dataset.open).toBe("false");
  });
  it("before the first message it has nothing about a robot", async () => {
    openNothing();
    m = await mount(<Studio />);
    expect($(".topbar-ext-items").textContent).not.toContain("This robot");
    expect(m.host.querySelector('[role="tablist"]')).toBeNull();
  });
});
