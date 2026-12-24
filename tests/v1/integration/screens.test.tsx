// @vitest-environment jsdom
/** Screens where two streams meet. Requests a-01, a-02, b-01, d1-02, f-03 and g-02. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/geometry/client", async () => {
  const { FAKE_PIECES } = await import("../_kit/pack");
  return { buildInWorker: vi.fn(() => Promise.resolve(FAKE_PIECES)), openInWorker: () => new Promise(() => {}) };
});
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => null }));

import { exportProjectJson, useProject } from "@/model/store";
import type { ProjectDoc } from "@/model/project";
import { modelIsCurrent, modelKey, useModel, useUi } from "@/ui/state";
import { buildInWorker } from "@/geometry/client";
import { TEMPLATES } from "@/catalog/templates";
import { openTemplate } from "@/ui/library/openTemplate";
import { InstallPanel } from "@/ui/robots/InstallPanel";
import { MyBots } from "@/ui/MyBots";
import { Receiving } from "@/ui/sourcing/Receiving";
import { ExportStep } from "@/ui/steps/Export";
import { Studio } from "@/ui/Studio";
import { useView } from "@/ui/make/view";
import { ChatPanel } from "@/ui/workspace/ChatPanel";
import { designWith } from "../_kit/docs";
import { change, click, mount, type Mounted } from "../_kit/render";
import { openDesign, openNothing, prepareBrowser } from "../_kit/screens";

const store = () => useProject.getState();
const clock = (): ProjectDoc => ({ ...designWith(["clock", "face"], "pod", "a clock"), region: "US", layout: "zones" });
let m: Mounted;
const text = () => m.host.textContent ?? "";
const button = (name: string | RegExp) => [...document.querySelectorAll("button")].find((b) => (typeof name === "string" ? b.textContent === name : name.test(b.textContent ?? "")))!;
const settle = (ms = 400) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));

beforeEach(() => {
  prepareBrowser();
  openNothing();
  for (const d of store().designs) if (d.id !== store().openId) store().remove(d.id);
});
afterEach(async () => {
  await m.unmount();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

it("Projects, Open: a design with the same shape as the one on show gets its model (a-01)", async () => {
  openDesign(clock());
  await change(() => void store().duplicate(store().openId));
  const other = store().designs.find((d) => d.id !== store().openId)!.id;
  m = await mount(
    <>
      <Studio />
      <MyBots onClose={() => {}} />
    </>,
  );
  await settle();
  const row = [...document.querySelectorAll("dialog .bots li")].find((li) => !li.classList.contains("open"))!;
  await click([...row.querySelectorAll("button")].find((b) => b.textContent === "Open"));
  await settle();
  expect(store().openId).toBe(other);
  expect([useModel.getState().status, modelIsCurrent(useModel.getState(), modelKey(store().project), 0)]).toEqual(["ready", true]);
});

it("the same template opened again keeps the model it already has: a build takes many seconds (a-01)", async () => {
  m = await mount(<Studio />);
  await change(() => openTemplate(TEMPLATES[0], "bot"));
  await settle();
  const builds = vi.mocked(buildInWorker).mock.calls.length;
  await change(() => openTemplate(TEMPLATES[0], "export"));
  await settle();
  expect([useModel.getState().status, modelIsCurrent(useModel.getState(), modelKey(store().project), 0)]).toEqual(["ready", true]);
  expect(vi.mocked(buildInWorker).mock.calls.length).toBe(builds);
});

describe("the empty chat's way to the ready designs (a-02)", () => {
  it("opens the shelf with the library's cards, and goes away with the first message", async () => {
    m = await mount(<ChatPanel empty onGuide={() => {}} />);
    await click(button("Start from a ready design"));
    expect(useView.getState().shelf).toBe(true);
    await m.rerender(<ChatPanel empty={false} onGuide={() => {}} />);
    expect(text()).not.toContain("ready design");
  });
});

describe("opening a project file over a design whose build has started (b-01)", () => {
  const choose = async (doc: ProjectDoc) => {
    const input = m.host.querySelector<HTMLInputElement>('input[type="file"][accept=".json,application/json"]')!;
    const file = new File([exportProjectJson(doc)], "bot.json", { type: "application/json" });
    // jsdom's File has no text()
    Object.defineProperty(file, "text", { value: async () => exportProjectJson(doc) });
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    await change(() => void input.dispatchEvent(new Event("change", { bubbles: true })));
    await settle(20);
  };
  const lamp = () => ({ ...designWith(["clock"], "rounded-cube", "the file's bot"), region: "US" as const });
  const show = async (doc: ProjectDoc) => {
    openDesign(doc, "export");
    m = await mount(<ExportStep onStartGuide={() => {}} blockers={[]} onGo={() => {}} />);
  };
  it.each([
    ["ticked guide steps", { guide: { completed: ["kit"], current: 1 } }],
    ["an install date", { installedAt: "2026-12-20T10:00:00.000Z" }],
  ])("asks when the open design has %s; No keeps everything", async (_what, over) => {
    const ask = vi.fn(() => false);
    vi.stubGlobal("confirm", ask);
    await show({ ...clock(), ...over });
    const before = store().project;
    await choose(lamp());
    expect(ask).toHaveBeenCalledOnce();
    expect(ask.mock.calls[0]).toEqual([expect.stringContaining("build progress")]);
    expect(store().project).toEqual(before);
    ask.mockReturnValue(true);
    await choose(lamp());
    expect(store().project.prompt).toBe("the file's bot");
  });
  it("doesn't ask when nothing of a build would be lost, and never asks about a file it can't read", async () => {
    const ask = vi.fn(() => false);
    vi.stubGlobal("confirm", ask);
    await show(clock());
    await choose(lamp());
    expect(ask).not.toHaveBeenCalled();
    expect(store().project.prompt).toBe("the file's bot");
  });
});

it("receiving says not to record the same parts in Parts I have, because both are counted (d1-02)", async () => {
  openDesign(clock(), "parts");
  m = await mount(<Receiving partId="ips-2.4-st7789" name="Screen" />);
  expect(text()).toContain("Don't add it to Parts I have as well: it would be counted twice.");
});

describe("the install button and the checks (g-02, f-01, f-03)", () => {
  const show = async (doc: ProjectDoc) => {
    Object.defineProperty(navigator, "serial", { value: {}, configurable: true });
    openDesign(doc);
    m = await mount(<InstallPanel />);
  };
  afterEach(() => void delete (navigator as unknown as { serial?: unknown }).serial);
  it("a rule this bot can't run turns it off and says why", async () => {
    // the bot has no servo
    await show({ ...clock(), behavior: { rules: [{ id: "r", on: true, when: { kind: "startup" }, do: [{ kind: "nod" }] }] } });
    expect(button("Install to my bot").disabled).toBe(true);
    expect(m.host.querySelector('[aria-label="Before you install"]')?.textContent).toContain("Behavior rules: Rule 1");
    await change(() => store().set({ behavior: { rules: [] } }));
    expect(button("Install to my bot").disabled).toBe(false);
  });
  it("so does a ground wire that is missing from the wiring table", async () => {
    const doc = clock();
    await show({ ...doc, pins: doc.pins.filter((p) => p.partPin !== "GND_OUT") });
    expect(button("Install to my bot").disabled).toBe(true);
  });
  it("a body its parts don't fit does not: a bot already printed keeps getting its software", async () => {
    const doc = clock();
    await show({ ...doc, shell: { ...doc.shell, params: { ...doc.shell.params, width: 60 } } });
    expect(button("Install to my bot").disabled).toBe(false);
  });
});
