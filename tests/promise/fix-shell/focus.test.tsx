// @vitest-environment jsdom
/** Where the keyboard is after a press that takes its own button away: never on <body>. */
import { act, StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));
vi.mock("@/account/useAccountSync", () => ({ useAccountSync: () => {} }));

import { useChat } from "@/chat/store";
import { useProject } from "@/model/store";
import { exclusionsOf } from "@/model/v1/brief";
import { BehaviorTab } from "@/ui/behavior/BehaviorTab";
import { Studio } from "@/ui/Studio";
import { FeaturesStep } from "@/ui/steps/Features";
import { useUi } from "@/ui/state";
import { PromisePanel } from "@/ui/workspace/PromisePanel";
import { click, mount, type Mounted } from "../../v1/_kit/render";
import { openDesign } from "../../v1/_kit/screens";
import { ruleId, silentTv } from "../preview/_doc";

let m: Mounted | null = null;
const phone = (on: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: on, addEventListener() {}, removeEventListener() {} }));
const button = (name: string | RegExp, root: ParentNode = document) => [...root.querySelectorAll("button")].find((b) => (typeof name === "string" ? b.textContent === name : name.test(b.textContent!)))!;
/** Enter on a button: it has the focus, then it is pressed. */
const press = async (b: HTMLElement) => {
  b.focus();
  expect(document.activeElement).toBe(b);
  await click(b);
  await act(async () => void (await new Promise((r) => setTimeout(r, 5))));
};
const at = () => document.activeElement!;
beforeEach(() => {
  phone(false);
  useChat.setState({ byDesign: {} });
});
afterEach(async () => {
  await m?.unmount();
  m = null;
  vi.unstubAllGlobals();
  useUi.getState().setJump(null);
  document.body.innerHTML = "";
});

describe("a button that opens a tab", () => {
  const open = async () => {
    openDesign(silentTv());
    const id = ruleId(silentTv());
    useChat.getState().push(useProject.getState().openId, { id: "r", role: "assistant", text: "ok", actions: [{ kind: "preview", ruleId: id, label: "Preview Monday at 3 PM" }, { kind: "edit-rule", ruleId: id, label: "Edit schedule" }, { kind: "costs", label: "Review costs" }] });
    // The promise panel sits beside the workspace here: where it is mounted is not what is tested.
    m = await mount(<><Studio /><div id="beside"><PromisePanel /></div></>);
  };
  const beside = () => document.getElementById("beside")!;
  const log = () => m!.host.querySelector(".chat-log")!;
  it("in the promise panel, puts the focus in that tab", async () => {
    await open();
    await press(button(/^Preview /, beside()));
    expect(document.getElementById("panel-simulate")!.contains(at())).toBe(true);
    await press(button("Review costs", beside()));
    expect(document.getElementById("panel-parts")!.contains(at())).toBe(true);
  });
  it("under a reply, does the same; Edit schedule still goes to the rule's time", async () => {
    await open();
    await press(button(/^Preview /, log()));
    expect(document.getElementById("panel-simulate")!.contains(at())).toBe(true);
    await press(button("Edit schedule", log()));
    expect(at().closest(`#rule-${ruleId(silentTv())}`)).not.toBeNull();
  });
});

describe("Allow, next to something ruled out", () => {
  it("in Features, goes to the heading of the list", async () => {
    openDesign(silentTv());
    m = await mount(<FeaturesStep embedded />);
    const allow = m.host.querySelector<HTMLElement>(".pr-ruled button")!;
    await press(allow);
    expect(allow.isConnected).toBe(false);
    expect(at().textContent).toBe("Features");
  });
  it("in Behavior too", async () => {
    openDesign(silentTv());
    m = await mount(<BehaviorTab onGo={() => {}} />);
    const before = exclusionsOf(useProject.getState().project).length;
    await press(m.host.querySelector<HTMLElement>(".pr-ruled button")!);
    expect(exclusionsOf(useProject.getState().project)).toHaveLength(before - 1);
    expect(at().textContent).toBe("Behavior");
  });
});

describe("closing Projects", () => {
  const dialog = () => document.querySelector("dialog")!;
  it("gives the focus back to the button that opened it, whichever way it is closed", async () => {
    openDesign(silentTv());
    m = await mount(<StrictMode><Studio /></StrictMode>);
    const opener = m.host.querySelector<HTMLElement>(".design-name")!;
    const ways: (() => Promise<void>)[] = [
      () => click(dialog().querySelector('[aria-label="Close"]')),
      () => click(button("Open", dialog())),
      () => act(async () => void dialog().dispatchEvent(new Event("cancel"))),
    ];
    for (const close of ways) {
      await press(opener);
      dialog().querySelector("button")!.focus();
      await close();
      expect(dialog()).toBeNull();
      expect(at()).toBe(opener);
    }
  });
  it("opened from More on a phone, gives it back to More", async () => {
    phone(true);
    openDesign(silentTv());
    m = await mount(<Studio />);
    await click(button("More"));
    await press(button("Projects", m.host));
    dialog().querySelector("button")!.focus();
    await click(dialog().querySelector('[aria-label="Close"]'));
    expect(at()).toBe(button("More"));
  });
});
