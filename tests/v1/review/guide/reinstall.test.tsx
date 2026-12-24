// @vitest-environment jsdom
/** A design that changed after its install: the guide says to install again, and the bot's software check is no pass. */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act } from "react";

const device = vi.hoisted(() => ({ record: null as unknown }));
const link = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => ({ manifest: { version: "v7" } }) }));
vi.mock("@/devices/query", () => ({ deviceForDesign: () => device.record }));
vi.mock("@/ui/ext/useDeviceLink", () => ({ useDeviceLink: () => ({ supported: true, link: link.current, release: async () => {}, connect: async () => link.current }) }));

import { GuidePlayer } from "@/ui/guide/GuidePlayer";
import { useProject } from "@/model/store";
import { designSnapshot, revisionOf } from "@/model/v1/revision";
import type { Behavior } from "@/model/v1/behavior";
import type { FeatureId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { settingsFor } from "@/firmware/settings";
import { buildGuide } from "@/guide/steps";
import { shownDone, staleSteps, stepFingerprint, tick } from "@/guide/progress";
import { deriveFor } from "@/derive/design";
import { checksFor, recordFindings, settleChecks, stateOf } from "@/commission/checks";
import { revisionNote, savePosition } from "@/commission/resume";
import { fakeLink } from "@/flash/fakeDevice";
import { designWith, LEGACY_DOC } from "../../_kit/docs";
import { click, mount, type Mounted } from "../../_kit/render";
import { openDesign } from "../../_kit/screens";

const AT = "2026-12-21T10:00:00.000Z";
const MAC = "A0B1C2D3E4F5";
const FEATURES: FeatureId[] = ["clock", "reminders", "alarm-sound", "dismiss-button"];
const cube = designWith(FEATURES, "rounded-cube");
const tickAll = (d: ProjectDoc) => buildGuide(d).reduce((x, s) => ({ ...x, ...tick(x, s, true) }), d);
const at = (d: ProjectDoc, id: string): ProjectDoc => ({ ...d, ...savePosition(d, buildGuide(d).findIndex((s) => s.id === id)) });
const withFeatures = (d: ProjectDoc, features: FeatureId[]): ProjectDoc => ({ ...d, ...deriveFor(d, features, d.shell.styleId).patch });
const rules = (text: string): Behavior => ({ rules: [{ id: "r1", on: true, when: { kind: "startup" }, do: [{ kind: "message", text }] }] });
const done = (d: ProjectDoc) => shownDone(d, buildGuide(d));
const built = at(tickAll(cube), "test");
const nods = withFeatures(built, [...FEATURES, "nod"]);

describe("the install step after a change of the design", () => {
  it("is not done once a feature was added, and the note about the change lists it", () => {
    expect(settingsFor(nods).pins.servo).not.toBe(settingsFor(built).pins.servo);
    expect(done(built).has("flash")).toBe(true);
    expect(done(nods).has("flash")).toBe(false);
    expect(revisionNote(nods)!.steps.map((s) => s.id)).toContain("flash");
  });
  it("is not done, and neither is Test, after a change of the behavior alone", () => {
    const next = { ...built, behavior: rules("Hello") };
    expect(settingsFor(next).beh).toBeDefined();
    expect([...staleSteps(next, buildGuide(next))].sort()).toEqual(["flash", "test"]);
  });
  it("Test is not done when the change brought a check nobody has answered", () => {
    const next = withFeatures(built, [...FEATURES, "speech"]);
    expect(checksFor(next).some((c) => c.id === "person.chime")).toBe(true);
    expect(done(next).has("test")).toBe(false);
  });
  it("stays done after a change the bot's software does not see", () => {
    const params = { ...built.shell.params, width: built.shell.params.width + 4, color: "#000000" };
    const next = { ...built, prompt: "another name", shell: { ...built.shell, params }, features: [...built.features].reverse(), pins: [...built.pins].reverse() };
    expect(staleSteps(next, buildGuide(next)).has("flash")).toBe(false);
    expect(done({ ...built, behavior: { rules: [] } }).has("flash")).toBe(true);
  });
  it("is done again once ticked on the new design, or when the change is taken back", () => {
    const flash = buildGuide(nods).find((s) => s.id === "flash")!;
    expect(done({ ...nods, ...tick(nods, flash, true) }).has("flash")).toBe(true);
    expect(done({ ...nods, ...designSnapshot(built) }).has("flash")).toBe(true);
  });
  it("a tick from before this rule still counts", () => {
    const steps = buildGuide(cube);
    const old = { ...cube, guide: { completed: ["flash", "test"], current: 0, stamps: Object.fromEntries(steps.map((s) => [s.id, stepFingerprint(s)])) } };
    expect([...done(old)].sort()).toEqual(["flash", "test"]);
    const older = LEGACY_DOC as unknown as ProjectDoc;
    expect(done(older).has("flash")).toBe(true);
  });
});

describe("the bot's software check", () => {
  const passed = { ...built, ...recordFindings(built, { "device.firmware": { status: "pass" } }, AT) };
  const firmware = (d: ProjectDoc) => stateOf(d, checksFor(d).find((c) => c.id === "device.firmware")!).state;
  it("an earlier Pass needs a recheck when the design's settings change, and takes the Test tick with it", () => {
    expect(firmware(passed)).toBe("pass");
    const next = { ...passed, behavior: rules("Hello") };
    expect(firmware(next)).toBe("recheck");
    expect(done({ ...next, ...settleChecks(next, AT) }).has("test")).toBe(false);
  });
});

describe("on screen", () => {
  let m: Mounted;
  const RUN = { wifi: true, clockSynced: true, time: "2026-12-21 14:05:09", uptimeMs: 90_000 };
  beforeEach(() => {
    link.current = fakeLink({ "check.run": () => RUN }, { hello: { fw: "v7", mac: MAC } });
    device.record = null;
  });
  afterEach(async () => void (await m?.unmount()));
  const open = async (d: ProjectDoc) => {
    openDesign(d);
    m = await mount(<GuidePlayer onExit={() => {}} />);
  };
  const button = (name: string) => [...m.host.querySelectorAll("button")].find((b) => b.textContent!.trim() === name)!;
  const row = (id: string) => m.host.querySelector(`[data-check="${id}"]`)!;
  const run = async () => {
    await click(button("Run checks"));
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
  };
  const installed = (d: ProjectDoc) => ({ mac: MAC, installed: { revision: revisionOf(d), snapshot: designSnapshot(d), at: AT } });

  it("the right version with the old design's settings is no pass, and the reason says to install again", async () => {
    device.record = installed(built);
    await open(at(nods, "test"));
    await run();
    expect(row("device.firmware").querySelector(".gd-state")!.textContent).not.toBe("Pass");
    expect(row("device.firmware").textContent).toContain("Redo “Install the software”");
  });
  it("ticking the install step without installing does not turn it into a pass: this browser knows what it installed", async () => {
    device.record = installed(built);
    await open(at(tickAll(nods), "test"));
    await run();
    expect(row("device.firmware").querySelector(".gd-state")!.textContent).not.toBe("Pass");
  });
  it("an earlier pass is not said to still stand", async () => {
    device.record = installed(built);
    const passed = { ...built, ...recordFindings(built, { "device.firmware": { status: "pass" } }, AT) };
    await open(at({ ...passed, behavior: rules("Hello") }, "test"));
    await run();
    expect(row("device.firmware").querySelector(".gd-state")!.textContent).toBe("Needs recheck");
    expect(row("device.firmware").textContent).not.toContain("still stands");
  });
  it("after the new design was installed it passes", async () => {
    device.record = installed(nods);
    await open(at(tickAll(nods), "test"));
    await run();
    expect(row("device.firmware").querySelector(".gd-state")!.textContent).toBe("Pass");
  });
  it("another step says to install again, and links to the install step", async () => {
    await open(at({ ...built, behavior: rules("Hello") }, "close"));
    const note = m.host.querySelector(".gd-reinstall")!;
    expect(note.textContent).toContain("so the bot gets the new settings");
    await click(note.querySelector("button")!);
    expect(m.host.querySelector("h1")!.textContent).toBe("Install the software");
    expect(m.host.querySelector(".gd-reinstall")).toBeNull();
  });
  it("a tick from before this rule notices the next change once the guide has been open", async () => {
    const steps = buildGuide(cube);
    await open(at({ ...cube, guide: { completed: ["flash", "test"], current: 0, stamps: { flash: stepFingerprint(steps.find((s) => s.id === "flash")!) } } }, "close"));
    await act(async () => useProject.getState().set({ behavior: rules("Hello") }));
    const now = useProject.getState().project;
    expect(done(now).has("flash")).toBe(false);
    expect(done(now).has("test")).toBe(false);
  });
});
