// @vitest-environment jsdom
/** The Simulate tab's "Compare with my bot" with a bot that runs older rules, and with one whose rules it can't know. */
import { act } from "react";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { fakeLink } from "@/flash/fakeDevice";
import { useProject } from "@/model/store";
import type { Action, Behavior } from "@/model/v1/behavior";
import { eventsOf, formatTrace } from "@/sim/trace";
import { simulateScript } from "@/sim/script";
import { SimulateTab } from "@/ui/sim/SimulateTab";
import { designWith } from "../../_kit/docs";
import { click, mount, type Mounted } from "../../_kit/render";
import { openDesign } from "../../_kit/screens";

vi.mock("@/ui/Viewer", () => ({ Viewer: () => null }));
const device = vi.hoisted(() => ({ state: { supported: true, link: null as unknown, connect: async (): Promise<unknown> => null, release: async () => {} } }));
vi.mock("@/ui/ext/useDeviceLink", () => ({ useDeviceLink: () => device.state }));

let m: Mounted | null = null;
beforeEach(() => void (device.state = { supported: true, link: null, connect: async () => null, release: async () => {} }));
afterEach(async () => {
  await m?.unmount();
  m = null;
});

const pressing = (x: Action): Behavior => ({ rules: [{ id: "r1", on: true, when: { kind: "button" }, do: [x] }] });
const now = () => simulateScript(useProject.getState().project);
/** Opens the design with a rule that chimes, with this bot plugged in. */
async function show(handlers: Record<string, (a: unknown) => unknown> = {}) {
  const doc = { ...designWith(["clock", "alarm-sound", "dismiss-button"], "pod"), sim: { script: [{ at: 0, type: "power-on" as const }, { at: 60, type: "button" as const }] } };
  openDesign({ ...doc, behavior: pressing({ kind: "happy" }) }, "simulate");
  const older = now();
  openDesign({ ...doc, behavior: pressing({ kind: "sound", sound: "chime" }) }, "simulate");
  const link = fakeLink({ "sim.time": () => ({}), ...handlers });
  device.state = { ...device.state, link, connect: async () => link };
  m = await mount(<SimulateTab onGo={() => {}} />);
  const host = m.host;
  const button = (name: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === name)!;
  const emit = (t: typeof older, drop?: string) =>
    act(async () => eventsOf(t).forEach(({ event: { name, ...data } }) => link.emit(name, Object.fromEntries(Object.entries(data).filter(([k]) => k !== drop)))));
  const paste = async (text: string) => {
    const box = host.querySelector<HTMLTextAreaElement>(`[aria-label="Your bot's log"]`)!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, text);
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(button("Compare the log"));
  };
  return { older, button, emit, paste, result: () => host.querySelector(".sim-result")!.textContent! };
}

describe("a bot that was not installed again after a rule was edited", () => {
  it("live: says to install again, and never that it matches", async () => {
    const b = await show();
    await click(b.button("Connect my bot"));
    await b.emit(b.older);
    expect(b.result()).toContain("Your bot has other rules or quiet hours than this design. Install the design again, then compare.");
    expect(b.result()).not.toContain("match the simulation");
    expect(b.result()).not.toContain("✓");
  });
  it("live: is asked for its rules, so it is said before anything is played", async () => {
    let hash: string | null = "";
    const b = await show({ "beh.rules": () => ({ rules: 1, hash }) });
    hash = b.older.rulesHash;
    await click(b.button("Connect my bot"));
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    expect(b.result()).toContain("Your bot has other rules or quiet hours than this design.");
  });
  it("in a pasted log", async () => {
    const b = await show();
    await b.paste(eventsOf(b.older).map((e) => formatTrace(e.event)).join("\n"));
    expect(b.result()).toContain("Your bot has other rules or quiet hours than this design.");
  });
});

describe("a bot whose rules are not known", () => {
  it("firmware that doesn't say: the events match, without a check mark, and what was not compared is named", async () => {
    const b = await show();
    await click(b.button("Connect my bot"));
    await b.emit(now(), "hash");
    expect(b.result()).toContain("events match the simulation, in the same order.");
    expect(b.result()).toContain("Your bot's firmware doesn't say which rules it has");
    expect(b.result()).toContain("smiles, nods, chimes and later messages may be different");
    expect(b.result()).not.toContain("✓");
  });
  it("a log without the bot's start says so too", async () => {
    const b = await show();
    await b.paste(eventsOf(now()).slice(1).map((e) => formatTrace(e.event)).join("\n"));
    expect(b.result()).toContain("its start was not seen");
    expect(b.result()).not.toContain("✓");
  });
  it("with the design's own rules it is a match, and says what the bot doesn't report", async () => {
    const b = await show();
    await click(b.button("Connect my bot"));
    await b.emit(now());
    expect(b.result()).toContain("✓ Your bot matches the simulation");
    expect(b.result()).toContain("It doesn't report its smiles, nods, chimes and later messages");
  });
});
