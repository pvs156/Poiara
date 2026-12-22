// @vitest-environment jsdom
/** The guide on screen: phone and desktop layouts, the checks, a replaced part, the changed-design note, the handoff, and an install. */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act } from "react";
import { readFileSync } from "node:fs";

const view = vi.hoisted(() => ({ props: {} as Record<string, unknown> }));
const device = vi.hoisted(() => ({ record: null as { mac: string } | null }));
const link = vi.hoisted(() => ({ current: null as unknown, picked: [] as boolean[], supported: true }));
vi.mock("@/ui/Viewer", () => ({ Viewer: (p: Record<string, unknown>) => ((view.props = p), null) }));
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}) }));
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => ({ manifest: { version: "v7" } }) }));
vi.mock("@/devices/query", () => ({ deviceForDesign: () => device.record }));
vi.mock("@/ui/ext/useDeviceLink", () => ({
  useDeviceLink: () => ({
    supported: link.supported,
    link: link.current,
    release: async () => {},
    connect: async (_ask: boolean, pick = false) => {
      link.picked.push(pick);
      if (link.current instanceof Error) throw link.current;
      return link.current;
    },
  }),
}));

import { GuidePlayer } from "@/ui/guide/GuidePlayer";
import { onInstalled } from "@/ui/guide/designPatch";
import { ext } from "@/ui/ext/streams/h";
import { useProject } from "@/model/store";
import { buildGuide } from "@/guide/steps";
import { tick } from "@/guide/progress";
import { deriveFor } from "@/derive/design";
import { answerCheck, checksFor, guideTicks, recordFindings, stateOf } from "@/commission/checks";
import { NOT_ANSWERING } from "@/commission/device";
import { savePosition } from "@/commission/resume";
import { fakeLink, type FakeHandlers } from "@/flash/fakeDevice";
import type { ProjectDoc } from "@/model/project";
import { designWith } from "../_kit/docs";
import { change, click, mount, type Mounted } from "../_kit/render";
import { openDesign, prepareBrowser, texts } from "../_kit/screens";

const cube = designWith(["clock", "face", "nod", "dismiss-button"], "rounded-cube");
const WIRE = "wire-ips-2.4-st7789";
const AT = "2026-12-21T10:00:00.000Z";
const doc = () => useProject.getState().project;
const at = (d: ProjectDoc, id: string, op = 0): ProjectDoc => ({ ...d, ...savePosition(d, buildGuide(d).findIndex((s) => s.id === id), op) });
const ticked = (d: ProjectDoc, ...ids: string[]) => buildGuide(d).filter((s) => ids.includes(s.id)).reduce((x, s) => ({ ...x, ...tick(x, s, true) }), d);
const state = (id: string, d = doc()) => stateOf(d, checksFor(d).find((c) => c.id === id)!).state;

let m: Mounted;
let narrow = false;
beforeEach(() => {
  prepareBrowser();
  narrow = false;
  device.record = null;
  Object.assign(link, { current: null, picked: [], supported: true });
  window.matchMedia = ((q: string) => ({ matches: narrow && q === "(max-width: 639px)", media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(async () => {
  await m?.unmount();
  vi.useRealTimers();
});
const open = async (d: ProjectDoc) => {
  openDesign(d);
  m = await mount(<GuidePlayer onExit={() => {}} />);
};
const button = (name: string, root: ParentNode = m.host) => {
  const found = [...root.querySelectorAll("button")].find((b) => b.textContent!.trim() === name);
  if (!found) throw new Error(`no button "${name}" in: ${texts(root.querySelectorAll("button")).join(" | ")}`);
  return found;
};
const text = () => m.host.textContent!;
const row = (id: string) => m.host.querySelector(`[data-check="${id}"]`)!;
const shown = (id: string) => row(id).querySelector(".gd-state")!.textContent;
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));

describe("on a phone", () => {
  beforeEach(() => (narrow = true));
  it("has a Step n of N select in place of the rail", async () => {
    await open(at(cube, WIRE));
    const select = m.host.querySelector<HTMLSelectElement>("select[aria-label='Guide step']")!;
    const steps = buildGuide(cube);
    const i = steps.findIndex((s) => s.id === WIRE);
    expect(m.host.querySelector("nav.rail")).toBeNull();
    expect(select.options).toHaveLength(steps.length);
    expect(select.selectedOptions[0].textContent).toContain(`Step ${i + 1} of ${steps.length}`);
    await act(async () => {
      select.value = "0";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(doc().commission!.currentId).toBe(steps[0].id);
  });
  it("shows one operation at a time; Next walks them, then ticks the step and goes on; Back comes back to the last one", async () => {
    await open(at(cube, WIRE));
    const step = buildGuide(cube).find((s) => s.id === WIRE)!;
    const n = step.instructions.length;
    for (let k = 0; k < n; k++) {
      expect(text()).toContain(`Operation ${k + 1} of ${n}`);
      expect(m.host.querySelector(".gd-op-text")!.textContent).toBe(step.instructions[k]);
      expect(m.host.querySelector("ol.instructions")).toBeNull();
      expect(doc().commission!.op).toBe(k);
      expect(guideTicks(doc()).has(WIRE)).toBe(false);
      await click(button(k === n - 1 ? "Next step" : "Next"));
    }
    expect(guideTicks(doc()).has(WIRE)).toBe(true);
    expect(doc().commission!.currentId).not.toBe(WIRE);
    await click(button("Back"));
    expect(doc().commission).toMatchObject({ currentId: WIRE, op: n - 1 });
  });
  it("Show all lists every operation, and goes back to one at a time", async () => {
    await open(at(cube, WIRE, 2));
    await click(button("Show all"));
    expect(m.host.querySelectorAll("ol.instructions li")).toHaveLength(buildGuide(cube).find((s) => s.id === WIRE)!.instructions.length);
    await click(button("Show one at a time"));
    expect(text()).toContain("Operation 3 of");
  });
  it("picks out the wire of the operation, and Replay draws that wire", async () => {
    await open(at(cube, WIRE, 0));
    while (view.props.focusWire === undefined) await click(button("Next"));
    const wire = view.props.focusWire;
    expect(view.props.anim).toEqual([expect.objectContaining({ kind: "wire", wire, from: 0 })]);
    const key = view.props.animKey;
    await click(button("▶ Replay"));
    expect(view.props.animKey).not.toBe(key);
  });
});

describe("from 640 px up", () => {
  it("keeps the rail and the full list, with the tools on a line of their own", async () => {
    await open(at(cube, "power"));
    expect(m.host.querySelector("nav.rail[aria-label='Guide steps']")).not.toBeNull();
    expect(m.host.querySelector("select")).toBeNull();
    expect(m.host.querySelectorAll("ol.instructions li").length).toBeGreaterThan(1);
    expect(text()).not.toContain("Show all");
    expect(m.host.querySelector(".gd-tools")!.textContent).toBe("Tools: Small screwdriver · Hot glue or double-sided tape");
    expect(text()).toContain("You'll need: 3 jumper wires");
    expect(view.props.focusWire).toBeUndefined();
    expect((view.props.anim as { kind: string }[]).filter((a) => a.kind === "wire").length).toBe((view.props.wires as unknown[]).length);
    expect(button("▶ Replay").disabled).toBe(false);
  });
  it("opening a guide nobody has started writes nothing to the design", async () => {
    openDesign(cube);
    const before = doc();
    m = await mount(<GuidePlayer onExit={() => {}} />);
    expect(doc()).toBe(before);
  });
});

describe("the changed-design note", () => {
  it("resumes on Wire the screen after a part was added, lists the new steps, links to them and can be accepted", async () => {
    const left = at(designWith(["clock", "face"], "rounded-cube"), WIRE);
    await open({ ...left, ...deriveFor(left, ["clock", "face", "dismiss-button"], "rounded-cube").patch });
    expect(m.host.querySelector("h1")!.textContent).toBe("Wire the screen");
    const note = m.host.querySelector(".gd-revision")!;
    expect(note.textContent).toContain("The design changed since you left. These steps need rechecking:");
    const title = buildGuide(doc()).find((s) => s.id === "wire-button-tact-12mm")!.title;
    await click(button(title, note));
    expect(m.host.querySelector("h1")!.textContent).toBe(title);
    await click(button("Got it"));
    expect(m.host.querySelector(".gd-revision")).toBeNull();
  });
});

describe("I replaced this part", () => {
  it("asks first; then clears the wire step, its checks and the Test tick, keeps the rest, and records it", async () => {
    let d = ticked(cube, "kit", WIRE, "servo", "test");
    const time = checksFor(d).find((c) => c.id === "person.time")!;
    d = { ...d, ...answerCheck(d, time, "yes", AT) };
    await open(at(d, WIRE));
    await click(button("I replaced this part"));
    expect(guideTicks(doc()).has(WIRE)).toBe(true);
    await click(button("Cancel"));
    await click(button("I replaced this part"));
    await click(button("Yes, I replaced it"));
    const done = guideTicks(doc());
    expect([done.has(WIRE), done.has("test"), done.has("kit"), done.has("servo")]).toEqual([false, false, true, true]);
    expect(state("person.time")).toBe("recheck");
    expect(Date.parse(doc().commission!.replaced!["ips-2.4-st7789"]!)).not.toBeNaN();
    expect(text()).toContain("Replaced on");
  });
});

describe("the Test step", () => {
  it("a No closes Done and lists what to try; a Yes opens it; an unanswered check does not close it", async () => {
    await open(at(cube, "test"));
    const box = () => m.host.querySelector<HTMLInputElement>(".done-box input")!;
    expect(box().disabled).toBe(false);
    await click(button("No", row("person.time")));
    expect(shown("person.time")).toBe("Fail");
    expect(box().disabled).toBe(true);
    expect(row("person.time").querySelectorAll(".fixes li").length).toBeGreaterThan(0);
    await click(button("Yes", row("person.time")));
    expect(shown("person.time")).toBe("Pass");
    expect(box().disabled).toBe(false);
  });
  it("a failed check of a feature that was switched off stays listed until it is removed", async () => {
    const nod = checksFor(cube).find((c) => c.id === "person.nod")!;
    const failed = { ...cube, ...answerCheck(cube, nod, "no", AT) };
    await open(at({ ...failed, features: failed.features.map((f) => (f.id === "nod" ? { ...f, enabled: false } : f)) }, "test"));
    expect(shown("person.nod")).toBe("Needs recheck");
    await click(button("Remove it from the list"));
    expect(row("person.nod")).toBeNull();
    expect(doc().commission!.checks!["person.nod"]).toBeUndefined();
  });
});

describe("Run checks", () => {
  const RUN = { wifi: true, ip: "192.168.1.20", clockSynced: true, time: "2026-12-21 14:05:09", buttonPresses: 3, uptimeMs: 90_000 };
  const plug = (handlers: FakeHandlers = {}, hello = {}) => {
    const l = fakeLink({ "check.run": () => RUN, ...handlers }, { hello: { fw: "v7", mac: "A0B1C2D3E4F5", ...hello } });
    link.current = l;
    return l;
  };
  const press = async () => {
    await click(button("Run checks"));
    await settle();
  };

  it("fills the checks from hello and check.run, and counts a press of the button", async () => {
    device.record = { mac: "A0B1C2D3E4F5" };
    const bot = plug();
    await open(at(cube, "test"));
    await press();
    for (const id of ["device.board", "device.firmware", "device.wifi", "device.clock"]) expect(shown(id), id).toBe("Pass");
    expect(row("device.clock").textContent).toContain("14:05");
    expect(shown("device.button")).toBe("Not checked");
    expect(m.host.querySelector(".gd-press")!.textContent).toContain("Press the button on your bot now");
    bot.handlers["check.run"] = () => ({ ...RUN, buttonPresses: 4 });
    await act(async () => void (await new Promise((r) => setTimeout(r, 700))));
    expect(shown("device.button")).toBe("Pass");
    expect(m.host.querySelector(".gd-press")).toBeNull();
    // what only a person can judge stays with the person
    expect(shown("person.time")).toBe("Not checked");
    // and neither the board nor its address went into the design
    expect(JSON.stringify(doc())).not.toMatch(/A0B1C2D3E4F5|192\.168\.1\.20/);
  });
  it("flags a different board and leaves the rest not checked", async () => {
    device.record = { mac: "FFFFFFFFFFFF" };
    plug();
    await open(at(cube, "test"));
    await press();
    expect(shown("device.board")).toBe("Fail");
    expect(row("device.board").textContent).toContain("different board");
    for (const id of ["device.firmware", "device.wifi", "device.clock", "device.button"]) expect(shown(id), id).toBe("Not checked");
    expect(m.host.querySelector<HTMLInputElement>(".done-box input")!.disabled).toBe(true);
  });
  it("a bot that does not answer hello is told about, never failed", async () => {
    link.current = { hello: async () => ({ ok: false, code: "timeout", message: "" }), request: async () => ({ ok: false, code: "timeout", message: "" }) };
    await open(at(cube, "test"));
    await press();
    expect(text()).toContain(NOT_ANSWERING);
    for (const c of checksFor(cube).filter((x) => x.source === "device")) expect(shown(c.id), c.id).toBe("Not checked");
    expect(doc().commission?.checks).toBeUndefined();
  });
  it("a port that can only be listened to leaves the checks not checked, with the reason", async () => {
    link.current = { hello: async () => ({ ok: false, code: "no-write", message: "" }) };
    await open(at(cube, "test"));
    await press();
    expect(m.host.querySelector(".gd-problem")!.textContent).toMatch(/can only listen/);
    expect(shown("device.wifi")).toBe("Not checked");
  });
  it("a closed port picker changes nothing; another port can be chosen", async () => {
    link.current = Object.assign(new Error("none"), { name: "NotFoundError" });
    await open(at(cube, "test"));
    await click(button("Choose another USB port"));
    expect(link.picked).toEqual([true]);
    expect(m.host.querySelector(".gd-problem")).toBeNull();
    expect(button("Run checks").disabled).toBe(false);
  });
  it("without Web Serial there is no button, only where it works", async () => {
    link.supported = false;
    await open(at(cube, "test"));
    expect(texts(m.host.querySelectorAll("button"))).not.toContain("Run checks");
    expect(m.host.querySelector(".gd-device")!.textContent).toContain("Chrome or Edge on a computer");
  });
});

describe("an install", () => {
  const passed = (d: ProjectDoc) => {
    const t = ticked(d, "kit", "test");
    return { ...t, ...recordFindings(t, { "device.wifi": { status: "pass" } }, AT) };
  };
  it("rechecks the design it was for, not the one that happens to be open", () => {
    openDesign(ticked(passed(cube), "servo"));
    const s = useProject.getState();
    const [first] = s.designs;
    const other = { ...first, id: "other", doc: passed(cube), updatedAt: AT, dirty: false };
    s.apply({ openId: first.id, designs: [first, other] });
    const later = "2026-12-22T09:00:00.000Z";
    onInstalled({ designId: "other", at: later });
    const [a, b] = useProject.getState().designs;
    expect(a).toBe(first);
    expect(state("device.wifi", b.doc)).toBe("recheck");
    expect([...guideTicks(b.doc)]).toEqual(["kit"]);
    expect(b).toMatchObject({ updatedAt: later, dirty: true });
    onInstalled({ designId: first.id, at: later });
    expect(state("device.wifi")).toBe("recheck");
    onInstalled({ designId: "gone", at: later });
  });
  it("is listened for by this stream's extension", () => {
    expect(ext.on?.["install:succeeded"]).toBe(onInstalled);
  });
});

describe("the desktop handoff", () => {
  it("is shown on the install step when this browser cannot install, with the three ways and the address", async () => {
    await open(at(cube, "flash")); // jsdom has no Web Serial
    const box = m.host.querySelector(".gd-handoff")!;
    expect(box.querySelector("h2")!.textContent).toBe("Installing needs Chrome or Edge on a computer");
    expect(button("Download project file", box)).toBeTruthy();
    expect(box.textContent).toContain("Sign in to sync");
    expect(box.querySelector(".gd-address")!.textContent).toBe(`${window.location.origin}/make`);
    expect(box.textContent).toContain("The guide picks up at this step on the computer.");
    await change(() => useProject.getState().set(savePosition(doc(), 0)));
    expect(m.host.querySelector(".gd-handoff")).toBeNull();
  });
});

describe("the phone styles", () => {
  it("live inside the 639 px query, so nothing about the desktop layout moves", () => {
    const css = readFileSync("src/app/v1/h.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const outside = css.slice(0, css.indexOf("@media (max-width: 639px)"));
    expect(outside).not.toMatch(/\.guide|\.panel-nav/);
  });
});
