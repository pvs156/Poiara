// @vitest-environment jsdom
/** Starting from a ready design shows its robot at once, wherever it is chosen. The 3D stage is a stand-in that keeps what it is told. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const stage = vi.hoisted(() => ({ empty: true, calls: [] as string[] }));
vi.mock("@/landing/stage/stage", () => ({
  createStage: () =>
    new Proxy(
      { opened: 0 },
      {
        get: (o, name: string) => {
          if (name === "opened") return o.opened;
          return () => {
            stage.calls.push(name);
            if (name === "clear" || name === "sketch") stage.empty = true;
            if (name === "print" || name === "stopPrint") stage.empty = false;
            return name === "set" ? Promise.resolve() : name === "at" ? null : undefined;
          };
        },
      },
    ),
}));
vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));
vi.mock("@/account/useAccountSync", () => ({ useAccountSync: () => {} }));

import { useChat } from "@/chat/store";
import { useProject } from "@/model/store";
import { setView, useView } from "@/ui/make/view";
import { Studio } from "@/ui/Studio";
import { useUi } from "@/ui/state";
import { useWork } from "@/ui/workspace/work";
import { designWith } from "../v1/_kit/docs";
import { change, click, mount, type Mounted } from "../v1/_kit/render";
import { openDesign, openNothing } from "../v1/_kit/screens";

let m: Mounted;
const button = (name: string, root: ParentNode = document) => [...root.querySelectorAll("button")].find((b) => b.textContent!.trim() === name)!;
beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  useWork.setState({ work: null, earlier: {} });
  useChat.setState({ byDesign: {} });
  setView({ inside: false, chosen: false, drawer: null, picking: false, picked: null, building: null, shelf: false, did: {} });
  stage.empty = true;
  stage.calls.length = 0;
});
afterEach(async () => {
  await m.unmount();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});
/** The robot is on the page, uncovered, before its own body has been made (it never is, here). */
const showsRobot = () => {
  expect(useProject.getState().project.parts.length).toBeGreaterThan(0);
  expect(useUi.getState()).toMatchObject({ mode: "design", tab: "bot" });
  expect(document.querySelector(".mk-shelf")).toBeNull();
  expect(document.querySelector("#panel-bot")!.hasAttribute("inert")).toBe(false);
  expect(stage.empty).toBe(false);
};

describe("a ready design shows its robot at once", () => {
  it("from the shelf of an empty project", async () => {
    openNothing();
    m = await mount(<Studio />);
    expect(stage.empty).toBe(true);
    await click(button("Start from a ready design"));
    await click(button("Customize", document.querySelector(".mk-shelf")!));
    showsRobot();
  });
  it("from the Library, on a project that is in use, with a page open over it", async () => {
    openDesign(designWith(["clock", "face"], "pod"));
    m = await mount(<Studio />);
    await click(button("Inside"));
    await click(button("More"));
    await click(button("Library"));
    await click(button("Customize", document.querySelector("dialog")!));
    showsRobot();
    expect(useView.getState().inside).toBe(false);
  });
  it("and an emptied project shows no robot again", async () => {
    openNothing();
    m = await mount(<Studio />);
    await change(() => useProject.getState().set({ parts: designWith(["clock"]).parts }));
    expect(stage.empty).toBe(false);
    await change(() => useProject.getState().set({ parts: [] }));
    expect(stage.empty).toBe(true);
  });
});
