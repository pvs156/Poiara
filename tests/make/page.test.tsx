// @vitest-environment jsdom
/** /make as a conversation: the chat leads, the robot is beside it, and details stay out of the way. */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));
vi.mock("@/account/useAccountSync", () => ({ useAccountSync: () => {} }));

import { useAccount } from "@/account/useAccount";
import { useChat } from "@/chat/store";
import { answerCheck, checksFor, guideTicks, recordFindings } from "@/commission/checks";
import { tick } from "@/guide/progress";
import { buildGuide } from "@/guide/steps";
import { useProject } from "@/model/store";
import { Studio } from "@/ui/Studio";
import { useModel, useUi, modelKey, wiredKey } from "@/ui/state";
import { setView, useView } from "@/ui/make/view";
import { useWork } from "@/ui/workspace/work";
import { designWith } from "../v1/_kit/docs";
import { change, click, mount, type Mounted } from "../v1/_kit/render";
import { FAKE_PIECES } from "../v1/_kit/pack";
import { openDesign, openNothing, texts } from "../v1/_kit/screens";

const doc = () => designWith(["clock", "face"], "rounded-cube", "a desk robot");
let m: Mounted | null = null;
const $ = (s: string) => m!.host.querySelector<HTMLElement>(s)!;
const button = (name: string | RegExp, root: ParentNode = m!.host) => [...root.querySelectorAll("button")].find((b) => (typeof name === "string" ? b.textContent!.trim() === name : name.test(b.textContent!)))!;
const openId = () => useProject.getState().openId;
beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  useWork.setState({ work: null, earlier: {} });
  setView({ inside: false, chosen: false, drawer: null, picking: false, picked: null, building: null, shelf: false, did: {} });
});
afterEach(async () => {
  vi.useRealTimers();
  await m?.unmount();
  m = null;
  vi.unstubAllGlobals();
  useChat.setState({ byDesign: {} });
  document.body.innerHTML = "";
});
const open = async () => {
  openDesign(doc());
  m = await mount(<Studio />);
};

describe("the bar on top", () => {
  it("has three views, More, and one thing to do", async () => {
    await open();
    expect(texts(m!.host.querySelectorAll('[aria-label="View"] button'))).toEqual(["Robot", "Inside", "Code"]);
    expect(m!.host.querySelectorAll(".topbar .mk-go")).toHaveLength(1);
    expect($(".topbar .mk-go").textContent).toBe("Build it");
  });
  it("Inside and Robot are the same picture; Code covers it", async () => {
    await open();
    await click(button("Inside"));
    expect(useView.getState()).toMatchObject({ inside: true, chosen: true });
    expect(button("Inside").getAttribute("aria-pressed")).toBe("true");
    await click(button("Code"));
    expect(useUi.getState().tab).toBe("code");
    expect($("#panel-code").textContent).toContain('"pins"');
    await click(button("Robot"));
    expect(useUi.getState().tab).toBe("bot");
    expect(useView.getState().inside).toBe(false);
  });
  it("More has every detail page, and each opens over the robot with a way back", async () => {
    await open();
    await click(button("More"));
    const names = texts(m!.host.querySelectorAll(".topbar-ext-items button"));
    for (const n of ["Summary", "Adjust", "Behavior", "Simulate", "Parts", "Wiring", "Check", "Export", "Build guide", "Projects", "New project", "Library", "History", "Workshop"]) expect(names, n).toContain(n);
    await click(button("Wiring", $(".topbar-ext-items")));
    expect($("#panel-wiring")).not.toBeNull();
    expect($(".topbar-ext").dataset.open).toBe("false");
    await click($('[aria-label="Back to the robot"]'));
    expect($("#panel-wiring")).toBeNull();
  });
  it("before there is a robot there is nothing to look inside of, and nothing to build", async () => {
    openNothing();
    m = await mount(<Studio />);
    expect([button("Inside"), button("Code"), $(".mk-go")].map((b) => (b as HTMLButtonElement).disabled)).toEqual([true, true, true]);
  });
});

describe("the conversation", () => {
  it("starts with a greeting, and the ready designs are one press away", async () => {
    openNothing();
    m = await mount(<Studio />);
    expect($(".mk-hello").textContent).toMatch(/desk/);
    expect($(".mk-shelf")).toBeNull();
    await click(button("Start from a ready design"));
    expect($(".mk-shelf")).not.toBeNull();
    await click($('[aria-label="Back to the robot"]'));
    expect($(".mk-shelf")).toBeNull();
  });
  it("shows its work under the message, then folds it into one line", async () => {
    // The page starts a build of its own a moment after it opens. Held here, so a slow computer can't have it undo "ready".
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    openDesign(doc());
    const p = useProject.getState().project;
    useChat.getState().push(openId(), { id: "u1", role: "user", text: "make it a tv" });
    useModel.setState({ status: "building", pieces: null, builtKey: undefined, opened: null, openedKey: undefined });
    useWork.setState({ work: { designId: openId(), phase: "model", since: Date.now(), hadParts: false, rev: 0 } });
    m = await mount(<Studio />);
    expect($('.mk-steps [aria-current="step"]').textContent).toBe("Drawing the body");
    await change(() => useModel.setState({ status: "ready", pieces: [], builtKey: modelKey(p) }));
    expect($('.mk-steps [aria-current="step"]').textContent).toBe("Planning the wires");
    await change(() => useModel.setState({ opened: { inside: { styleId: "rounded-cube", cutX: 0, pieces: {}, routes: [] }, issues: [] }, openedKey: wiredKey(p) }));
    expect($('.mk-steps [aria-current="step"]')).toBeNull();
    const fold = button("5 steps");
    expect(fold.getAttribute("aria-expanded")).toBe("false");
    await click(fold);
    expect($(".mk-steps").textContent).toContain(`${p.pins.length} wires`);
  });
  it("each change is a numbered version", async () => {
    openDesign(doc());
    for (const [i, text] of ["Changed the colour.", "It nods now."].entries()) useChat.getState().push(openId(), { id: `a${i}`, role: "assistant", text, undoId: `undo${i}` });
    m = await mount(<Studio />);
    expect(texts(m.host.querySelectorAll(".mk-version b"))).toEqual(["Version 1", "Version 2"]);
  });
  it("a message about a part says so above it", async () => {
    openDesign(doc());
    useChat.getState().push(openId(), { id: "u1", role: "user", text: "About the neck: stop the nodding" });
    m = await mount(<Studio />);
    expect($(".msg.user small").textContent).toBe("About the neck");
    expect($(".msg.user .msg-text").textContent).toBe("stop the nodding");
  });
  it("a part that was pointed at can be let go of", async () => {
    await open();
    await change(() => setView({ picked: "neck" }));
    expect($(".composer").textContent).toContain("Neck");
    await click($('[aria-label="Stop pointing at the neck"]'));
    expect(useView.getState().picked).toBeNull();
  });
});

describe("building the real one", () => {
  const still = () => designWith(["clock", "face"], "rounded-cube", "a desk robot");
  const go = async (d = still()) => {
    openDesign(d);
    m = await mount(<Studio />);
    await change(() => useModel.setState({ status: "ready", pieces: [{ ...FAKE_PIECES[0], assembly: [] }], builtKey: modelKey(useProject.getState().project) }));
    await click($(".mk-go"));
  };
  it("a nodding robot can't be built yet: one press goes on without nodding", async () => {
    await go(designWith(["clock", "face", "nod"], "rounded-cube", "a desk robot"));
    expect($(".mk-build").textContent).toContain("The nodding neck can't be built yet");
    await click(button("Continue without nodding"));
    const p = useProject.getState().project;
    expect(p.features.filter((f) => f.enabled).map((f) => f.id)).toEqual(["clock", "face"]);
    expect(p.shell).toEqual(doc().shell);
    expect(p.parts.some((l) => l.partId === "servo-sg90")).toBe(false);
  });
  it("happens in the chat, one step at a time, and yes moves it on", async () => {
    await go();
    expect(useUi.getState().mode).toBe("design");
    expect($(".mk-build h2").textContent).toBe("Check your kit");
    expect($(".mk-build .buy-list")).not.toBeNull();
    // Said before anybody buys a part.
    expect($(".mk-build").textContent).toContain("Nobody has finished a robot from these designs yet");
    await click(button("I have the parts"));
    expect(guideTicks(useProject.getState().project).has("kit")).toBe(true);
    expect($(".mk-build h2").textContent).not.toBe("Check your kit");
  });
  it("a wire is shown as a wire, from pin to pin", async () => {
    await go();
    while (!$(".mk-wire")) await click($(".mk-build .mk-yes"));
    expect($(".mk-wire strong").textContent).toMatch(/\w/);
    expect(button("It’s in")).toBeTruthy();
    expect(button("All of these are in")).toBeTruthy();
  });
  it("what stops the build comes first, with its fix", async () => {
    const d = still();
    openDesign({ ...d, shell: { ...d.shell, params: { ...d.shell.params, width: 60 } } });
    m = await mount(<Studio />);
    await click($(".mk-go"));
    expect($(".mk-build").textContent).toMatch(/to fix/);
    expect($(".mk-build .mk-yes")).toBeNull();
  });
  it("typing “done” does the same as the button", async () => {
    await go();
    const box = $(".composer textarea") as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, "done");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click($(".send"));
    expect(guideTicks(useProject.getState().project).has("kit")).toBe(true);
    expect(useChat.getState().byDesign[openId()].some((x) => x.role === "user")).toBe(false);
  });
  it("at the end it says what was not checked, and offers to check it", async () => {
    let d = doc();
    for (const c of checksFor(d)) if (c.source === "person") d = { ...d, ...answerCheck(d, c, "yes", "2026-12-23T10:00:00.000Z") };
    d = { ...d, ...tick(d, buildGuide(d).find((s) => s.action === "test")!, true) };
    openDesign(d);
    m = await mount(<Studio />);
    await change(() => setView({ building: openId() }));
    const said = $(".mk-build").textContent!;
    expect(said).toMatch(/is alive\./);
    expect(said).not.toMatch(/every check passed/i);
    expect(texts(m.host.querySelectorAll(".mk-left li"))).toEqual(["what the robot can check itself over USB"]);
    await click(button("Check the rest"));
    expect($(".mk-build .gd-device")).not.toBeNull();
    const found = Object.fromEntries(checksFor(d).flatMap((c) => (c.source === "device" ? [[c.id, { status: "pass" as const }]] : [])));
    await change(() => useProject.getState().set(recordFindings(useProject.getState().project, found, "2026-12-23T10:00:00.000Z")));
    expect($(".mk-build").textContent).toContain("Every check passed.");
  });
  it("the keyboard goes on from the first step, and from each one after it", async () => {
    await open();
    useChat.getState().push(openId(), { id: "a1", role: "assistant", text: "Here it is." });
    await change(() => useModel.setState({ status: "ready", pieces: [], builtKey: modelKey(useProject.getState().project) }));
    expect(document.body.textContent).toContain("You’ll need a 3D printer, or a print service.");
    await click(button("Build the real one"));
    expect(document.activeElement!.textContent).toBe("Check your kit");
    await click(button("I have the parts"));
    expect(document.activeElement).toBe($(".mk-build h2"));
  });
  it("isn't offered while the shape doesn't fit: there is one way on, beside the picture", async () => {
    const d = doc();
    openDesign({ ...d, shell: { ...d.shell, params: { ...d.shell.params, width: 60 } } });
    useChat.getState().push(openId(), { id: "a1", role: "assistant", text: "Made it narrower." });
    m = await mount(<Studio />);
    expect(button("Build the real one")).toBeUndefined();
    expect($(".mk-stops").textContent).toMatch(/can’t be built yet/);
    expect([...m.host.querySelectorAll("button")].filter((b) => b.textContent === "Grow to fit")).toHaveLength(1);
    await click($(".mk-go"));
    expect([...m.host.querySelectorAll("button")].filter((b) => b.textContent === "Grow to fit")).toHaveLength(1);
  });
});

describe("More", () => {
  it("has the few things about this robot first, its detail pages together, then the rest", async () => {
    await open();
    const group = (name: string) => texts(m!.host.querySelectorAll(`[data-group="${name}"] .mk-more-grid button`));
    expect(group("robot").slice(0, 3)).toEqual(["Summary", "Adjust", "Build guide"]);
    expect(group("details")).toEqual(["Behavior", "Simulate", "Parts", "Wiring", "Check", "Export"]);
  });
});

describe("keeping the design while the parts are on their way", () => {
  const keep = () => m!.host.querySelector<HTMLElement>(".mk-keep");
  const build = async (status: "signedOut" | "signedIn" | "checking") => {
    useAccount.setState({ status });
    await open();
    await click(button("Build it"));
  };
  afterEach(() => {
    Reflect.deleteProperty(navigator, "storage");
    useAccount.setState({ status: "checking" });
  });
  it("offers sign-in or a file at the parts step when signed out, and holds nothing up", async () => {
    const persist = vi.fn(async () => true);
    Object.defineProperty(navigator, "storage", { value: { persist }, configurable: true });
    await build("signedOut");
    expect(keep()!.textContent).toMatch(/only in this browser/);
    expect(texts(keep()!.querySelectorAll("button"))).toEqual(["Sign in", "save the file"]);
    expect(persist).toHaveBeenCalledTimes(1);
    await click(button("I have the parts"));
    expect(keep()).toBeNull();
  });
  it("sign in opens the dialog; saving the file says how to open it again", async () => {
    await build("signedOut");
    await click(button("Sign in", keep()!));
    expect(m!.host.querySelector("#signin-title")).not.toBeNull();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() }));
    await click(button("save the file", keep()!));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(keep()!.textContent).toMatch(/Open project file/);
  });
  it("says nothing when signed in, or while that is not known, and a browser without the request is fine", async () => {
    await build("signedIn");
    expect(keep()).toBeNull();
    await change(() => useAccount.setState({ status: "checking" }));
    expect(keep()).toBeNull();
  });
});

describe("the page's heading", () => {
  const headings = () => texts(m!.host.querySelectorAll("h1"));
  it("is the greeting at first, and the project's name once there is a conversation", async () => {
    openNothing();
    m = await mount(<Studio />);
    expect(headings()).toEqual(["What should sit on your desk?"]);
    await m.unmount();
    await open();
    expect(headings()).toEqual([$("[data-testid=design-name]").textContent]);
  });
  it("is the detail page's own while one is open", async () => {
    await open();
    await click(button("More"));
    await click(button("Wiring", $(".topbar-ext-items")));
    expect(headings()).toHaveLength(1);
  });
});
